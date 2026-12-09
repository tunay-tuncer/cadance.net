import {
    GoogleAuthProvider,
    reauthenticateWithPopup,
    signInWithPopup,
} from "firebase/auth";
import { auth } from "@/lib/fireabase/client";

const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const STORAGE_KEY = "cadance_gdrive_access_token";
const TOKEN_TTL_MS = 55 * 60 * 1000; // Google OAuth access tokens expire after 60 min

interface CachedDriveToken {
    accessToken: string;
    expiresAt: number;
    uid: string;
}

let memoryToken: CachedDriveToken | null = null;

const readCachedToken = (uid: string): string | null => {
    const now = Date.now();

    if (memoryToken && memoryToken.uid === uid && memoryToken.expiresAt > now) {
        return memoryToken.accessToken;
    }

    if (typeof window === "undefined") return null;

    try {
        const raw = window.sessionStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as CachedDriveToken;
        if (parsed.uid === uid && parsed.expiresAt > now && parsed.accessToken) {
            memoryToken = parsed;
            return parsed.accessToken;
        }
        window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
        // Ignore storage access failures
    }

    return null;
};

const writeCachedToken = (uid: string, accessToken: string) => {
    const entry: CachedDriveToken = {
        uid,
        accessToken,
        expiresAt: Date.now() + TOKEN_TTL_MS,
    };
    memoryToken = entry;

    if (typeof window !== "undefined") {
        try {
            window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entry));
        } catch {
            // Ignore storage quota / privacy mode failures
        }
    }
};

export const hasCachedGoogleDriveAccessToken = (): boolean => {
    const uid = auth.currentUser?.uid || "anonymous";
    return Boolean(readCachedToken(uid));
};

export const clearCachedDriveAccessToken = () => {
    memoryToken = null;
    if (typeof window !== "undefined") {
        try {
            window.sessionStorage.removeItem(STORAGE_KEY);
        } catch {
            // Ignore
        }
    }
};

/**
 * Acquires a Google OAuth access token scoped solely to `drive.file`
 * (access limited exclusively to files created by this app).
 */
export async function getGoogleDriveAccessToken(
    forceRefresh: boolean = false
): Promise<string> {
    const currentUser = auth.currentUser;
    const uid = currentUser?.uid || "anonymous";

    if (!forceRefresh) {
        const cached = readCachedToken(uid);
        if (cached) return cached;
    }

    const provider = new GoogleAuthProvider();
    provider.addScope(DRIVE_FILE_SCOPE);
    if (currentUser?.email) {
        provider.setCustomParameters({ login_hint: currentUser.email });
    }

    const isGoogleUser = Boolean(
        currentUser?.providerData?.some((p) => p.providerId === "google.com")
    );

    const result =
        currentUser && isGoogleUser
            ? await reauthenticateWithPopup(currentUser, provider)
            : await signInWithPopup(auth, provider);

    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;

    if (!accessToken) {
        throw new Error(
            "Google Drive erişim anahtarı alınamadı. Lütfen Google hesabınızla tekrar deneyin."
        );
    }

    writeCachedToken(result.user.uid, accessToken);
    return accessToken;
}
