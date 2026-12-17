import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin/admin";

export type RevisionEntityType =
    | "contract"
    | "proposal"
    | "calculation"
    | "project"
    | "finance"
    | "contact";

export interface AgentRevisionRecord {
    id: string;
    entityType: RevisionEntityType;
    documentPath: string;
    documentId: string;
    projectId: string | null;
    title: string;
    summary: string;
    tokenLabel: string;
    restoredAt: string | null;
    createdAt: string | null;
}

const REVISIONS_SUBCOLLECTION = "agentRevisions";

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

function serializeForSnapshot(value: unknown): unknown {
    if (value === null || value === undefined) return null;
    if (value instanceof Timestamp) {
        return value.toDate().toISOString();
    }
    if (Array.isArray(value)) {
        return value.map((item) => serializeForSnapshot(item));
    }
    if (typeof value === "object") {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            if (v !== undefined) {
                out[k] = serializeForSnapshot(v);
            }
        }
        return out;
    }
    return value;
}

export async function saveAgentRevision(params: {
    ownerUid: string;
    entityType: RevisionEntityType;
    documentPath: string;
    documentId: string;
    projectId?: string | null;
    title: string;
    summary: string;
    tokenId: string;
    tokenLabel: string;
    previousData: Record<string, unknown>;
}): Promise<string> {
    const db = getAdminDb();
    const snapshot = serializeForSnapshot(params.previousData) as Record<string, unknown>;

    const docRef = await db
        .collection("users")
        .doc(params.ownerUid)
        .collection(REVISIONS_SUBCOLLECTION)
        .add({
            entityType: params.entityType,
            documentPath: params.documentPath,
            documentId: params.documentId,
            projectId: params.projectId ?? null,
            title: params.title,
            summary: params.summary,
            tokenId: params.tokenId,
            tokenLabel: params.tokenLabel,
            snapshot,
            restoredAt: null,
            createdAt: FieldValue.serverTimestamp(),
        });

    return docRef.id;
}

export async function listAgentRevisions(
    ownerUid: string,
    limitCount = 30
): Promise<AgentRevisionRecord[]> {
    const db = getAdminDb();
    const safeLimit = Math.min(Math.max(1, limitCount), 60);

    const snap = await db
        .collection("users")
        .doc(ownerUid)
        .collection(REVISIONS_SUBCOLLECTION)
        .orderBy("createdAt", "desc")
        .limit(safeLimit)
        .get();

    return snap.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
            id: docSnap.id,
            entityType: (data.entityType as RevisionEntityType) || "contract",
            documentPath: String(data.documentPath || ""),
            documentId: String(data.documentId || ""),
            projectId: data.projectId ? String(data.projectId) : null,
            title: String(data.title || "Yedek Kayıt"),
            summary: String(data.summary || ""),
            tokenLabel: String(data.tokenLabel || "Hermes"),
            restoredAt: toIsoString(data.restoredAt),
            createdAt: toIsoString(data.createdAt),
        };
    });
}

export async function restoreAgentRevision(params: {
    ownerUid: string;
    revisionId: string;
}): Promise<{
    restored: boolean;
    title?: string;
    entityType?: RevisionEntityType;
    projectId?: string | null;
    snapshot?: Record<string, unknown>;
}> {
    const db = getAdminDb();
    const revRef = db
        .collection("users")
        .doc(params.ownerUid)
        .collection(REVISIONS_SUBCOLLECTION)
        .doc(params.revisionId);

    const revSnap = await revRef.get();
    if (!revSnap.exists) {
        return { restored: false };
    }

    const revData = revSnap.data() || {};
    const documentPath = String(revData.documentPath || "");
    const snapshot = revData.snapshot as Record<string, unknown> | undefined;

    // Strict ownership boundary check: path MUST stay under users/{ownerUid}/
    const expectedPrefix = `users/${params.ownerUid}/`;
    if (!documentPath.startsWith(expectedPrefix) || !snapshot) {
        throw new Error("Yedek kaydının hedef yolu doğrulanamadı.");
    }

    const targetRef = db.doc(documentPath);

    // Strip internal timestamp strings that shouldn't overwrite server timestamps
    const restorePayload: Record<string, unknown> = { ...snapshot };
    delete restorePayload.createdAt;
    restorePayload.updatedAt = FieldValue.serverTimestamp();
    restorePayload.restoredFromRevisionId = params.revisionId;

    await targetRef.set(restorePayload, { merge: true });
    await revRef.update({
        restoredAt: FieldValue.serverTimestamp(),
    });

    return {
        restored: true,
        title: String(revData.title || "Kayıt"),
        entityType: revData.entityType as RevisionEntityType,
        projectId: revData.projectId ? String(revData.projectId) : null,
        snapshot,
    };
}
