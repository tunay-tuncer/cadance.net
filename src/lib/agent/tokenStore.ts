import crypto from "crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import type { NextRequest } from "next/server";
import {
    FirebaseAdminNotConfiguredError,
    getAdminDb,
} from "@/lib/firebase-admin/admin";
import { isEmailAllowed } from "@/lib/auth/serverAuth";
import { AgentScope, sanitizeAgentScopes } from "./scopes";

const TOKEN_PREFIX_TAG = "cad_hermes_";
const TOKENS_SUBCOLLECTION = "agentTokens";
const TOKEN_INDEX_COLLECTION = "agentTokenIndex";
const RATE_LIMIT_COLLECTION = "agentRateLimits";

const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 dakika
const MAX_READS_PER_WINDOW = 60;
const MAX_WRITES_PER_WINDOW = 20;

export interface AgentTokenPublicRecord {
    id: string;
    label: string;
    agentName: string;
    tokenPrefix: string;
    scopes: AgentScope[];
    status: "active" | "revoked";
    createdAt: string | null;
    expiresAt: string | null;
    lastUsedAt: string | null;
    revokedAt: string | null;
    requestCount: number;
}

export interface AuthenticatedAgentContext {
    tokenId: string;
    tokenLabel: string;
    agentName: string;
    ownerUid: string;
    ownerEmail: string;
    scopes: AgentScope[];
}

export type AgentAuthResult =
    | { ok: true; agent: AuthenticatedAgentContext }
    | { ok: false; status: number; code: string; error: string };

function hashToken(plainToken: string): string {
    return crypto.createHash("sha256").update(plainToken, "utf8").digest("hex");
}

function toIsoString(value: unknown): string | null {
    if (!value) return null;
    if (value instanceof Timestamp) return value.toDate().toISOString();
    if (
        typeof value === "object" &&
        "toDate" in value &&
        typeof (value as { toDate: () => Date }).toDate === "function"
    ) {
        return (value as { toDate: () => Date }).toDate().toISOString();
    }
    if (typeof value === "string") return value;
    return null;
}

export async function createAgentToken(params: {
    ownerUid: string;
    ownerEmail: string;
    label: string;
    scopes: AgentScope[];
    expiresInDays: number;
}): Promise<{ plainToken: string; record: AgentTokenPublicRecord }> {
    const db = getAdminDb();

    const cleanLabel = params.label.trim().slice(0, 80) || "Hermes Asistan";
    const cleanScopes = sanitizeAgentScopes(params.scopes);
    if (cleanScopes.length === 0) {
        throw new Error("En az bir erişim yetkisi seçmelisiniz.");
    }

    const safeDays = Math.min(Math.max(1, Math.round(params.expiresInDays)), 365);
    const expiresDate = new Date(Date.now() + safeDays * 24 * 60 * 60 * 1000);
    const expiresTimestamp = Timestamp.fromDate(expiresDate);

    const randomSecret = crypto.randomBytes(32).toString("hex");
    const plainToken = `${TOKEN_PREFIX_TAG}${randomSecret}`;
    const tokenHash = hashToken(plainToken);
    const tokenPrefix = `${plainToken.slice(0, 17)}...${plainToken.slice(-4)}`;

    const tokenDocRef = db
        .collection("users")
        .doc(params.ownerUid)
        .collection(TOKENS_SUBCOLLECTION)
        .doc();
    const indexDocRef = db.collection(TOKEN_INDEX_COLLECTION).doc(tokenHash);

    const batch = db.batch();
    batch.set(tokenDocRef, {
        id: tokenDocRef.id,
        ownerUid: params.ownerUid,
        ownerEmail: params.ownerEmail.trim().toLowerCase(),
        agentName: "hermes",
        label: cleanLabel,
        tokenPrefix,
        tokenHash,
        scopes: cleanScopes,
        status: "active",
        expiresAt: expiresTimestamp,
        createdAt: FieldValue.serverTimestamp(),
        lastUsedAt: null,
        revokedAt: null,
        requestCount: 0,
    });

    batch.set(indexDocRef, {
        tokenId: tokenDocRef.id,
        ownerUid: params.ownerUid,
        ownerEmail: params.ownerEmail.trim().toLowerCase(),
        agentName: "hermes",
        label: cleanLabel,
        scopes: cleanScopes,
        status: "active",
        expiresAt: expiresTimestamp,
        createdAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    return {
        plainToken,
        record: {
            id: tokenDocRef.id,
            label: cleanLabel,
            agentName: "hermes",
            tokenPrefix,
            scopes: cleanScopes,
            status: "active",
            createdAt: new Date().toISOString(),
            expiresAt: expiresDate.toISOString(),
            lastUsedAt: null,
            revokedAt: null,
            requestCount: 0,
        },
    };
}

export async function listAgentTokens(
    ownerUid: string
): Promise<AgentTokenPublicRecord[]> {
    const db = getAdminDb();
    const snap = await db
        .collection("users")
        .doc(ownerUid)
        .collection(TOKENS_SUBCOLLECTION)
        .orderBy("createdAt", "desc")
        .get();

    return snap.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
            id: docSnap.id,
            label: String(data.label || "Hermes Asistan"),
            agentName: String(data.agentName || "hermes"),
            tokenPrefix: String(data.tokenPrefix || "cad_hermes_..."),
            scopes: sanitizeAgentScopes(data.scopes),
            status: data.status === "revoked" ? "revoked" : "active",
            createdAt: toIsoString(data.createdAt),
            expiresAt: toIsoString(data.expiresAt),
            lastUsedAt: toIsoString(data.lastUsedAt),
            revokedAt: toIsoString(data.revokedAt),
            requestCount: Number(data.requestCount) || 0,
        };
    });
}

export async function revokeAgentToken(params: {
    ownerUid: string;
    tokenId: string;
}): Promise<boolean> {
    const db = getAdminDb();
    const tokenDocRef = db
        .collection("users")
        .doc(params.ownerUid)
        .collection(TOKENS_SUBCOLLECTION)
        .doc(params.tokenId);

    const tokenSnap = await tokenDocRef.get();
    if (!tokenSnap.exists) {
        return false;
    }

    const tokenData = tokenSnap.data();
    const tokenHash = typeof tokenData?.tokenHash === "string" ? tokenData.tokenHash : null;

    const batch = db.batch();
    batch.update(tokenDocRef, {
        status: "revoked",
        revokedAt: FieldValue.serverTimestamp(),
    });

    if (tokenHash) {
        const indexDocRef = db.collection(TOKEN_INDEX_COLLECTION).doc(tokenHash);
        batch.set(
            indexDocRef,
            {
                status: "revoked",
                revokedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
        );
    }

    await batch.commit();
    return true;
}

export async function updateAgentTokenScopes(params: {
    ownerUid: string;
    tokenId: string;
    scopes: AgentScope[];
}): Promise<AgentTokenPublicRecord | null> {
    const db = getAdminDb();
    const cleanScopes = sanitizeAgentScopes(params.scopes);
    if (cleanScopes.length === 0) {
        throw new Error("En az bir erişim yetkisi seçmelisiniz.");
    }

    const tokenDocRef = db
        .collection("users")
        .doc(params.ownerUid)
        .collection(TOKENS_SUBCOLLECTION)
        .doc(params.tokenId);

    const tokenSnap = await tokenDocRef.get();
    if (!tokenSnap.exists) {
        return null;
    }

    const tokenData = tokenSnap.data() || {};
    if (tokenData.status === "revoked") {
        throw new Error("İptal edilmiş bir kartın izinleri değiştirilemez.");
    }

    const tokenHash =
        typeof tokenData.tokenHash === "string" ? tokenData.tokenHash : null;

    const batch = db.batch();
    batch.update(tokenDocRef, {
        scopes: cleanScopes,
        updatedAt: FieldValue.serverTimestamp(),
    });

    if (tokenHash) {
        const indexDocRef = db.collection(TOKEN_INDEX_COLLECTION).doc(tokenHash);
        batch.set(
            indexDocRef,
            {
                scopes: cleanScopes,
                updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
        );
    }

    await batch.commit();

    return {
        id: tokenSnap.id,
        label: String(tokenData.label || "Hermes Asistan"),
        agentName: String(tokenData.agentName || "hermes"),
        tokenPrefix: String(tokenData.tokenPrefix || "cad_hermes_..."),
        scopes: cleanScopes,
        status: "active",
        createdAt: toIsoString(tokenData.createdAt),
        expiresAt: toIsoString(tokenData.expiresAt),
        lastUsedAt: toIsoString(tokenData.lastUsedAt),
        revokedAt: toIsoString(tokenData.revokedAt),
        requestCount: Number(tokenData.requestCount) || 0,
    };
}

export async function deleteAgentToken(params: {
    ownerUid: string;
    tokenId: string;
}): Promise<boolean> {
    const db = getAdminDb();
    const tokenDocRef = db
        .collection("users")
        .doc(params.ownerUid)
        .collection(TOKENS_SUBCOLLECTION)
        .doc(params.tokenId);

    const tokenSnap = await tokenDocRef.get();
    if (!tokenSnap.exists) {
        return false;
    }

    const tokenData = tokenSnap.data() || {};
    const tokenHash =
        typeof tokenData.tokenHash === "string" ? tokenData.tokenHash : null;

    const batch = db.batch();
    batch.delete(tokenDocRef);
    batch.delete(db.collection(RATE_LIMIT_COLLECTION).doc(params.tokenId));

    if (tokenHash) {
        batch.delete(db.collection(TOKEN_INDEX_COLLECTION).doc(tokenHash));
    }

    await batch.commit();
    return true;
}

async function consumeAgentRateLimit(
    tokenId: string,
    kind: "read" | "write"
): Promise<boolean> {
    const db = getAdminDb();
    const limitRef = db.collection(RATE_LIMIT_COLLECTION).doc(tokenId);
    const maxAllowed = kind === "write" ? MAX_WRITES_PER_WINDOW : MAX_READS_PER_WINDOW;
    const windowField = kind === "write" ? "writeWindowStart" : "readWindowStart";
    const countField = kind === "write" ? "writeCount" : "readCount";

    return db.runTransaction(async (tx) => {
        const snap = await tx.get(limitRef);
        const now = Date.now();
        const data = snap.exists ? snap.data() || {} : {};
        const windowStart = Number(data[windowField]) || 0;
        const currentCount = Number(data[countField]) || 0;

        if (now - windowStart >= RATE_LIMIT_WINDOW_MS) {
            tx.set(
                limitRef,
                {
                    [windowField]: now,
                    [countField]: 1,
                    updatedAt: now,
                },
                { merge: true }
            );
            return true;
        }

        if (currentCount >= maxAllowed) {
            return false;
        }

        tx.set(
            limitRef,
            {
                [countField]: currentCount + 1,
                updatedAt: now,
            },
            { merge: true }
        );
        return true;
    });
}

function touchTokenUsage(ownerUid: string, tokenId: string) {
    const db = getAdminDb();
    db.collection("users")
        .doc(ownerUid)
        .collection(TOKENS_SUBCOLLECTION)
        .doc(tokenId)
        .update({
            lastUsedAt: FieldValue.serverTimestamp(),
            requestCount: FieldValue.increment(1),
        })
        .catch((err) => {
            console.error("Failed to update token lastUsedAt:", err);
        });
}

export async function authenticateAgentRequest(
    req: Request | NextRequest,
    options?: {
        requiredScope?: AgentScope;
        rateLimitKind?: "read" | "write";
    }
): Promise<AgentAuthResult> {
    try {
        const authHeader = req.headers.get("authorization") || "";
        const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
        const plainToken = bearerMatch?.[1]?.trim();

        if (!plainToken) {
            return {
                ok: false,
                status: 401,
                code: "MISSING_AGENT_TOKEN",
                error: "Authorization: Bearer <token> başlığı eksik.",
            };
        }

        if (!plainToken.startsWith(TOKEN_PREFIX_TAG) || plainToken.length < 40) {
            return {
                ok: false,
                status: 401,
                code: "INVALID_AGENT_TOKEN",
                error: "Geçersiz Hermes erişim anahtarı formatı.",
            };
        }

        const db = getAdminDb();
        const tokenHash = hashToken(plainToken);
        const indexSnap = await db
            .collection(TOKEN_INDEX_COLLECTION)
            .doc(tokenHash)
            .get();

        if (!indexSnap.exists) {
            return {
                ok: false,
                status: 401,
                code: "INVALID_AGENT_TOKEN",
                error: "Hermes erişim anahtarı tanınmadı.",
            };
        }

        const data = indexSnap.data() || {};
        if (data.status !== "active") {
            return {
                ok: false,
                status: 401,
                code: "TOKEN_REVOKED",
                error: "Bu Hermes erişim anahtarı iptal edilmiş.",
            };
        }

        const expiresAt = data.expiresAt as Timestamp | undefined;
        if (expiresAt && expiresAt.toMillis() <= Date.now()) {
            return {
                ok: false,
                status: 401,
                code: "TOKEN_EXPIRED",
                error: "Bu Hermes erişim anahtarının süresi dolmuş.",
            };
        }

        const ownerUid = String(data.ownerUid || "");
        const ownerEmail = String(data.ownerEmail || "").trim().toLowerCase();
        if (!ownerUid || !ownerEmail || !isEmailAllowed(ownerEmail)) {
            return {
                ok: false,
                status: 403,
                code: "OWNER_NOT_ALLOWED",
                error: "Bu anahtarın bağlı olduğu hesap artık erişim iznine sahip değil.",
            };
        }

        const scopes = sanitizeAgentScopes(data.scopes);
        if (options?.requiredScope && !scopes.includes(options.requiredScope)) {
            return {
                ok: false,
                status: 403,
                code: "INSUFFICIENT_SCOPE",
                error: `Bu işlem için '${options.requiredScope}' yetkisi gerekiyor.`,
            };
        }

        const rateKind =
            options?.rateLimitKind ??
            (options?.requiredScope?.endsWith(":write") ? "write" : "read");

        const tokenId = String(data.tokenId || "");
        const withinLimit = await consumeAgentRateLimit(tokenId, rateKind);
        if (!withinLimit) {
            return {
                ok: false,
                status: 429,
                code: "RATE_LIMITED",
                error:
                    rateKind === "write"
                        ? "Dakikalık yazma limiti aşıldı. Lütfen kısa süre sonra tekrar deneyin."
                        : "Dakikalık okuma limiti aşıldı. Lütfen kısa süre sonra tekrar deneyin.",
            };
        }

        touchTokenUsage(ownerUid, tokenId);

        return {
            ok: true,
            agent: {
                tokenId,
                tokenLabel: String(data.label || "Hermes Asistan"),
                agentName: String(data.agentName || "hermes"),
                ownerUid,
                ownerEmail,
                scopes,
            },
        };
    } catch (error) {
        if (error instanceof FirebaseAdminNotConfiguredError) {
            return {
                ok: false,
                status: 503,
                code: error.code,
                error: error.message,
            };
        }

        console.error("Agent authentication error:", error);
        return {
            ok: false,
            status: 500,
            code: "AGENT_AUTH_ERROR",
            error: "Kimlik doğrulama sırasında beklenmeyen bir hata oluştu.",
        };
    }
}
