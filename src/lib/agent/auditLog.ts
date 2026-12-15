import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin/admin";

export interface AgentAuditLogInput {
    tokenId: string;
    tokenLabel: string;
    agentName?: string;
    action: string;
    resource: string;
    resourceId?: string;
    summary: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
}

export interface AgentAuditLogRecord {
    id: string;
    tokenId: string;
    tokenLabel: string;
    agentName: string;
    action: string;
    resource: string;
    resourceId: string | null;
    summary: string;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
    createdAt: string | null;
}

const AUDIT_LOGS_SUBCOLLECTION = "agentAuditLogs";

function toIsoString(value: unknown): string | null {
    if (!value) return null;
    if (value instanceof Timestamp) {
        return value.toDate().toISOString();
    }
    if (typeof value === "object" && "toDate" in value && typeof (value as { toDate: () => Date }).toDate === "function") {
        return (value as { toDate: () => Date }).toDate().toISOString();
    }
    if (typeof value === "string") {
        return value;
    }
    return null;
}

export async function writeAgentAuditLog(
    ownerUid: string,
    entry: AgentAuditLogInput
): Promise<void> {
    try {
        const db = getAdminDb();
        await db
            .collection("users")
            .doc(ownerUid)
            .collection(AUDIT_LOGS_SUBCOLLECTION)
            .add({
                actorType: "agent",
                agentName: entry.agentName || "hermes",
                tokenId: entry.tokenId,
                tokenLabel: entry.tokenLabel,
                action: entry.action,
                resource: entry.resource,
                resourceId: entry.resourceId ?? null,
                summary: entry.summary,
                before: entry.before ?? null,
                after: entry.after ?? null,
                createdAt: FieldValue.serverTimestamp(),
            });
    } catch (error) {
        console.error("Failed to write agent audit log:", error);
    }
}

export async function listAgentAuditLogs(
    ownerUid: string,
    limitCount = 50
): Promise<AgentAuditLogRecord[]> {
    const db = getAdminDb();
    const safeLimit = Math.min(Math.max(1, limitCount), 100);

    const snapshot = await db
        .collection("users")
        .doc(ownerUid)
        .collection(AUDIT_LOGS_SUBCOLLECTION)
        .orderBy("createdAt", "desc")
        .limit(safeLimit)
        .get();

    return snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
            id: docSnap.id,
            tokenId: String(data.tokenId || ""),
            tokenLabel: String(data.tokenLabel || "Hermes"),
            agentName: String(data.agentName || "hermes"),
            action: String(data.action || ""),
            resource: String(data.resource || ""),
            resourceId: data.resourceId ? String(data.resourceId) : null,
            summary: String(data.summary || ""),
            before: (data.before as Record<string, unknown> | null) ?? null,
            after: (data.after as Record<string, unknown> | null) ?? null,
            createdAt: toIsoString(data.createdAt),
        };
    });
}
