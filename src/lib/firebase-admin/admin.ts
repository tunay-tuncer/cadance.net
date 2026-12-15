import { cert, getApp, getApps, initializeApp, type App, type ServiceAccount } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

export class FirebaseAdminNotConfiguredError extends Error {
    code = "FIREBASE_ADMIN_NOT_CONFIGURED" as const;

    constructor(message?: string) {
        super(
            message ||
                "Sunucu veritabanı anahtarı (Firebase Service Account) henüz ayarlanmamış. Lütfen ortam değişkenlerini tamamlayın."
        );
        this.name = "FirebaseAdminNotConfiguredError";
    }
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
    const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    if (rawJson) {
        try {
            const decoded = rawJson.startsWith("{")
                ? rawJson
                : Buffer.from(rawJson, "base64").toString("utf8");
            const parsed = JSON.parse(decoded) as {
                project_id?: string;
                projectId?: string;
                client_email?: string;
                clientEmail?: string;
                private_key?: string;
                privateKey?: string;
            };

            const projectId = parsed.project_id || parsed.projectId;
            const clientEmail = parsed.client_email || parsed.clientEmail;
            const privateKey = (parsed.private_key || parsed.privateKey)?.replace(/\\n/g, "\n");

            if (projectId && clientEmail && privateKey) {
                return { projectId, clientEmail, privateKey };
            }
        } catch (error) {
            console.error("Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON:", error);
            return null;
        }
    }

    const projectId =
        process.env.FIREBASE_ADMIN_PROJECT_ID?.trim() ||
        process.env.FIREBASE_PROJECT_ID?.trim() ||
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
    const clientEmail =
        process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim() ||
        process.env.FIREBASE_CLIENT_EMAIL?.trim();
    const rawPrivateKey =
        process.env.FIREBASE_ADMIN_PRIVATE_KEY || process.env.FIREBASE_PRIVATE_KEY;

    if (projectId && clientEmail && rawPrivateKey) {
        const cleanedKey = rawPrivateKey
            .trim()
            .replace(/^["']|["']$/g, "")
            .replace(/\\n/g, "\n");

        return {
            projectId,
            clientEmail,
            privateKey: cleanedKey,
        };
    }

    return null;
}

export function isFirebaseAdminConfigured(): boolean {
    return parseServiceAccountFromEnv() !== null;
}

function getFirebaseAdminApp(): App {
    if (getApps().length > 0) {
        return getApp();
    }

    const serviceAccount = parseServiceAccountFromEnv();
    if (!serviceAccount) {
        throw new FirebaseAdminNotConfiguredError();
    }

    return initializeApp({
        credential: cert(serviceAccount),
        projectId: serviceAccount.projectId,
    });
}

let cachedDb: Firestore | null = null;

export function getAdminDb(): Firestore {
    if (cachedDb) {
        return cachedDb;
    }

    const app = getFirebaseAdminApp();
    cachedDb = getFirestore(app);
    return cachedDb;
}
