import type { NextRequest } from "next/server";

export interface VerifiedFirebaseUser {
    uid: string;
    email: string;
    emailVerified: boolean;
}

export type AuthFailureCode =
    | "MISSING_TOKEN"
    | "INVALID_TOKEN"
    | "EMAIL_NOT_VERIFIED"
    | "ALLOWLIST_NOT_CONFIGURED"
    | "ACCESS_DENIED";

export type AuthorizedRequestResult =
    | { ok: true; user: VerifiedFirebaseUser }
    | { ok: false; status: number; code: AuthFailureCode; error: string };

/**
 * Parses server-only ALLOWED_USER_EMAILS environment variable.
 * Supports comma, semicolon, or newline separated email addresses.
 * Returns an empty set when unset (fail-closed).
 */
export function getAllowedUserEmails(): Set<string> {
    const raw = process.env.ALLOWED_USER_EMAILS || "";
    const emails = raw
        .split(/[,;\r\n]+/)
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean);

    return new Set(emails);
}

export function isAllowlistConfigured(): boolean {
    return getAllowedUserEmails().size > 0;
}

export function isEmailAllowed(email: string | undefined | null): boolean {
    if (!email) return false;
    const allowed = getAllowedUserEmails();
    if (allowed.size === 0) return false;
    return allowed.has(email.trim().toLowerCase());
}

/**
 * Verifies a Firebase ID token via Firebase Identity Toolkit REST API.
 * Rejects disabled accounts and accounts without a verified email address.
 */
export async function verifyFirebaseIdToken(
    idToken: string
): Promise<VerifiedFirebaseUser | null> {
    const apiKey =
        process.env.FIREBASE_API_KEY || process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    if (!apiKey) {
        console.error("Missing Firebase API key for token verification.");
        return null;
    }

    try {
        const res = await fetch(
            `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ idToken }),
                cache: "no-store",
            }
        );

        if (!res.ok) return null;

        const data = (await res.json()) as {
            users?: Array<{
                localId?: string;
                email?: string;
                emailVerified?: boolean;
                disabled?: boolean;
            }>;
        };

        const account = data?.users?.[0];
        if (!account?.localId || account.disabled || !account.email) {
            return null;
        }

        return {
            uid: account.localId,
            email: account.email.trim().toLowerCase(),
            emailVerified: Boolean(account.emailVerified),
        };
    } catch (error) {
        console.error("Firebase ID token verification failed:", error);
        return null;
    }
}

function extractTokenFromHeaders(
    headers: Headers,
    headerName: "authorization" | "x-firebase-id-token"
): string | null {
    if (headerName === "x-firebase-id-token") {
        const raw = headers.get("x-firebase-id-token")?.trim();
        return raw || null;
    }

    const authHeader = headers.get("authorization") || "";
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    return bearerMatch?.[1]?.trim() || null;
}

/**
 * Verifies both Firebase authentication AND the server-side email allowlist.
 * Fail-closed: if ALLOWED_USER_EMAILS is not configured, all requests are denied.
 */
export async function verifyAuthorizedUserFromRequest(
    req: Request | NextRequest,
    options?: { headerName?: "authorization" | "x-firebase-id-token" }
): Promise<AuthorizedRequestResult> {
    const headerName = options?.headerName ?? "authorization";
    const idToken = extractTokenFromHeaders(req.headers, headerName);

    if (!idToken) {
        return {
            ok: false,
            status: 401,
            code: "MISSING_TOKEN",
            error: "Bu işlem için oturum açmanız gerekiyor.",
        };
    }

    const verifiedUser = await verifyFirebaseIdToken(idToken);
    if (!verifiedUser) {
        return {
            ok: false,
            status: 401,
            code: "INVALID_TOKEN",
            error: "Oturumunuz doğrulanamadı veya süresi doldu. Lütfen tekrar giriş yapın.",
        };
    }

    if (!verifiedUser.emailVerified) {
        return {
            ok: false,
            status: 403,
            code: "EMAIL_NOT_VERIFIED",
            error: "E-posta adresiniz doğrulanmamış görünüyor.",
        };
    }

    if (!isAllowlistConfigured()) {
        console.error(
            "ALLOWED_USER_EMAILS is not configured. Denying access (fail-closed)."
        );
        return {
            ok: false,
            status: 503,
            code: "ALLOWLIST_NOT_CONFIGURED",
            error:
                "Sistemin izinli kullanıcı listesi henüz yapılandırılmamış. Lütfen yönetici ile iletişime geçin.",
        };
    }

    if (!isEmailAllowed(verifiedUser.email)) {
        return {
            ok: false,
            status: 403,
            code: "ACCESS_DENIED",
            error: "Bu hesabın Cadance paneline erişim izni bulunmuyor.",
        };
    }

    return { ok: true, user: verifiedUser };
}
