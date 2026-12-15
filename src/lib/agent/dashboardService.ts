import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase-admin/admin";
import { writeAgentAuditLog } from "./auditLog";
import { AuthenticatedAgentContext } from "./tokenStore";
import { DashboardResource, getRequiredScope } from "./scopes";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const EVENT_TYPE_COLOR_MAP: Record<string, string> = {
    standard: "9",
    toGo: "5",
    call: "2",
    payment: "11",
};

const VALID_EVENT_TYPES = ["standard", "toGo", "call", "payment"] as const;

function todayDateString(): string {
    return new Date().toISOString().slice(0, 10);
}

function timestampToIso(value: unknown): string | null {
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

function buildAgentModifierMeta(agent: AuthenticatedAgentContext) {
    return {
        type: "agent",
        agentName: agent.agentName,
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        at: FieldValue.serverTimestamp(),
    };
}

// ============================================================================
// ZOD SCHEMAS (Strict allowlist — extra fields rejected, no delete operations)
// ============================================================================

export const createTodoSchema = z
    .object({
        task: z.string().trim().min(1, "Görev metni boş olamaz.").max(300),
        date: z.string().regex(DATE_REGEX, "Tarih YYYY-MM-DD formatında olmalıdır.").optional(),
        isFinished: z.boolean().optional(),
    })
    .strict();

export const updateTodoSchema = z
    .object({
        id: z.string().trim().min(1, "Görev ID gereklidir.").max(128),
        task: z.string().trim().min(1).max(300).optional(),
        date: z.string().regex(DATE_REGEX, "Tarih YYYY-MM-DD formatında olmalıdır.").optional(),
        isFinished: z.boolean().optional(),
    })
    .strict()
    .refine(
        (d) => d.task !== undefined || d.date !== undefined || d.isFinished !== undefined,
        { message: "Güncellenecek en az bir alan (task, date, isFinished) gönderilmelidir." }
    );

export const createNoteSchema = z
    .object({
        note: z.string().trim().min(1, "Not içeriği boş olamaz.").max(4000),
        colorIndex: z.number().int().min(0).max(2).optional(),
    })
    .strict();

export const updateNoteSchema = z
    .object({
        id: z.string().trim().min(1, "Not ID gereklidir.").max(128),
        note: z.string().trim().min(1).max(4000).optional(),
        colorIndex: z.number().int().min(0).max(2).optional(),
    })
    .strict()
    .refine((d) => d.note !== undefined || d.colorIndex !== undefined, {
        message: "Güncellenecek en az bir alan (note, colorIndex) gönderilmelidir.",
    });

export const createEventSchema = z
    .object({
        title: z.string().trim().min(1, "Etkinlik başlığı boş olamaz.").max(200),
        date: z.string().regex(DATE_REGEX, "Tarih YYYY-MM-DD formatında olmalıdır."),
        type: z.enum(VALID_EVENT_TYPES).optional(),
        colorId: z.string().trim().min(1).max(8).optional(),
    })
    .strict();

export const updateEventSchema = z
    .object({
        id: z.string().trim().min(1, "Etkinlik ID gereklidir.").max(128),
        title: z.string().trim().min(1).max(200).optional(),
        date: z.string().regex(DATE_REGEX, "Tarih YYYY-MM-DD formatında olmalıdır.").optional(),
        type: z.enum(VALID_EVENT_TYPES).optional(),
        colorId: z.string().trim().min(1).max(8).optional(),
    })
    .strict()
    .refine(
        (d) =>
            d.title !== undefined ||
            d.date !== undefined ||
            d.type !== undefined ||
            d.colorId !== undefined,
        { message: "Güncellenecek en az bir alan (title, date, type, colorId) gönderilmelidir." }
    );

export const createGoalSchema = z
    .object({
        goal: z.string().trim().min(1, "Hedef metni boş olamaz.").max(300),
        isFinished: z.boolean().optional(),
    })
    .strict();

export const updateGoalSchema = z
    .object({
        id: z.string().trim().min(1, "Hedef ID gereklidir.").max(128),
        goal: z.string().trim().min(1).max(300).optional(),
        isFinished: z.boolean().optional(),
    })
    .strict()
    .refine((d) => d.goal !== undefined || d.isFinished !== undefined, {
        message: "Güncellenecek en az bir alan (goal, isFinished) gönderilmelidir.",
    });

export const createPurchaseSchema = z
    .object({
        purchase: z.string().trim().min(1, "Alışveriş maddesi boş olamaz.").max(300),
        isFinished: z.boolean().optional(),
    })
    .strict();

export const updatePurchaseSchema = z
    .object({
        id: z.string().trim().min(1, "Madde ID gereklidir.").max(128),
        purchase: z.string().trim().min(1).max(300).optional(),
        isFinished: z.boolean().optional(),
    })
    .strict()
    .refine((d) => d.purchase !== undefined || d.isFinished !== undefined, {
        message: "Güncellenecek en az bir alan (purchase, isFinished) gönderilmelidir.",
    });

// ============================================================================
// READ OPERATIONS
// ============================================================================

export async function listTodos(ownerUid: string, options?: { date?: string; limit?: number }) {
    const db = getAdminDb();
    const limit = Math.min(Math.max(1, options?.limit ?? 100), 200);
    const snap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("todos")
        .orderBy("createdAt", "desc")
        .limit(limit)
        .get();

    const items = snap.docs.map((docSnap) => {
        const data = docSnap.data();
        const createdAtIso = timestampToIso(data.createdAt);
        const derivedDate =
            typeof data.date === "string" && data.date
                ? data.date
                : createdAtIso
                  ? createdAtIso.slice(0, 10)
                  : null;
        return {
            id: docSnap.id,
            task: String(data.task || ""),
            isFinished: Boolean(data.isFinished),
            date: derivedDate,
            source: typeof data.source === "string" ? data.source : "user",
            createdAt: createdAtIso,
        };
    });

    if (options?.date && DATE_REGEX.test(options.date)) {
        return items.filter((item) => item.date === options.date);
    }

    return items;
}

export async function listNotes(ownerUid: string, options?: { limit?: number }) {
    const db = getAdminDb();
    const limit = Math.min(Math.max(1, options?.limit ?? 100), 200);
    const snap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("notes")
        .orderBy("createdAt", "desc")
        .limit(limit)
        .get();

    return snap.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
            id: docSnap.id,
            note: String(data.note || ""),
            colorIndex: Number(data.colorIndex ?? 0),
            source: typeof data.source === "string" ? data.source : "user",
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
        };
    });
}

export async function listEvents(
    ownerUid: string,
    options?: { date?: string; fromDate?: string; toDate?: string; limit?: number }
) {
    const db = getAdminDb();
    const limit = Math.min(Math.max(1, options?.limit ?? 150), 300);
    const snap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("events")
        .orderBy("createdAt", "desc")
        .limit(limit)
        .get();

    let items = snap.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
            id: docSnap.id,
            title: String(data.title || ""),
            date: String(data.date || ""),
            type: String(data.type || "standard"),
            colorId: String(data.colorId || "9"),
            source: typeof data.source === "string" ? data.source : "user",
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
        };
    });

    if (options?.date && DATE_REGEX.test(options.date)) {
        items = items.filter((item) => item.date === options.date);
    } else {
        if (options?.fromDate && DATE_REGEX.test(options.fromDate)) {
            items = items.filter((item) => item.date >= options.fromDate!);
        }
        if (options?.toDate && DATE_REGEX.test(options.toDate)) {
            items = items.filter((item) => item.date <= options.toDate!);
        }
    }

    return items;
}

export async function listGoals(ownerUid: string, options?: { limit?: number }) {
    const db = getAdminDb();
    const limit = Math.min(Math.max(1, options?.limit ?? 100), 200);
    const snap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("goals")
        .orderBy("createdAt", "desc")
        .limit(limit)
        .get();

    return snap.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
            id: docSnap.id,
            goal: String(data.task || ""),
            isFinished: Boolean(data.isFinished),
            source: typeof data.source === "string" ? data.source : "user",
            createdAt: timestampToIso(data.createdAt),
        };
    });
}

export async function listPurchaseItems(ownerUid: string, options?: { limit?: number }) {
    const db = getAdminDb();
    const limit = Math.min(Math.max(1, options?.limit ?? 100), 200);
    const snap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("purchase")
        .orderBy("createdAt", "desc")
        .limit(limit)
        .get();

    return snap.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
            id: docSnap.id,
            purchase: String(data.purchase ?? data.task ?? ""),
            isFinished: Boolean(data.isFinished),
            source: typeof data.source === "string" ? data.source : "user",
            createdAt: timestampToIso(data.createdAt),
        };
    });
}

export async function listDashboardResource(
    ownerUid: string,
    resource: DashboardResource,
    options?: { date?: string; fromDate?: string; toDate?: string; limit?: number }
) {
    switch (resource) {
        case "todos":
            return listTodos(ownerUid, options);
        case "notes":
            return listNotes(ownerUid, options);
        case "events":
            return listEvents(ownerUid, options);
        case "goals":
            return listGoals(ownerUid, options);
        case "purchase":
            return listPurchaseItems(ownerUid, options);
    }
}

export async function getDashboardOverview(
    agent: AuthenticatedAgentContext,
    options?: { date?: string }
) {
    const result: Record<string, unknown> = {};
    const scopeSet = new Set(agent.scopes);

    const tasks: Promise<void>[] = [];

    if (scopeSet.has(getRequiredScope("todos", "read"))) {
        tasks.push(
            listTodos(agent.ownerUid, { date: options?.date }).then((items) => {
                result.todos = items;
            })
        );
    }
    if (scopeSet.has(getRequiredScope("notes", "read"))) {
        tasks.push(
            listNotes(agent.ownerUid).then((items) => {
                result.notes = items;
            })
        );
    }
    if (scopeSet.has(getRequiredScope("events", "read"))) {
        tasks.push(
            listEvents(agent.ownerUid, { date: options?.date }).then((items) => {
                result.events = items;
            })
        );
    }
    if (scopeSet.has(getRequiredScope("goals", "read"))) {
        tasks.push(
            listGoals(agent.ownerUid).then((items) => {
                result.goals = items;
            })
        );
    }
    if (scopeSet.has(getRequiredScope("purchase", "read"))) {
        tasks.push(
            listPurchaseItems(agent.ownerUid).then((items) => {
                result.purchase = items;
            })
        );
    }

    await Promise.all(tasks);
    return result;
}

// ============================================================================
// WRITE OPERATIONS (Create & Update only — DELETE intentionally omitted)
// ============================================================================

export async function createDashboardItem(
    agent: AuthenticatedAgentContext,
    resource: DashboardResource,
    rawPayload: unknown
): Promise<{ id: string; item: Record<string, unknown> }> {
    const db = getAdminDb();
    const userRef = db.collection("users").doc(agent.ownerUid);

    if (resource === "todos") {
        const parsed = createTodoSchema.parse(rawPayload);
        const date = parsed.date || todayDateString();
        const isFinished = parsed.isFinished ?? false;

        const docRef = await userRef.collection("todos").add({
            task: parsed.task,
            isFinished,
            date,
            source: "hermes-agent",
            lastModifiedBy: buildAgentModifierMeta(agent),
            createdAt: FieldValue.serverTimestamp(),
        });

        const item = { id: docRef.id, task: parsed.task, isFinished, date, source: "hermes-agent" };
        await writeAgentAuditLog(agent.ownerUid, {
            tokenId: agent.tokenId,
            tokenLabel: agent.tokenLabel,
            action: "todo.create",
            resource: "todos",
            resourceId: docRef.id,
            summary: `Yeni görev eklendi (${date}): "${parsed.task}"`,
            after: item,
        });
        return { id: docRef.id, item };
    }

    if (resource === "notes") {
        const parsed = createNoteSchema.parse(rawPayload);
        const colorIndex = parsed.colorIndex ?? 0;

        const docRef = await userRef.collection("notes").add({
            note: parsed.note,
            colorIndex,
            source: "hermes-agent",
            lastModifiedBy: buildAgentModifierMeta(agent),
            createdAt: FieldValue.serverTimestamp(),
        });

        const item = { id: docRef.id, note: parsed.note, colorIndex, source: "hermes-agent" };
        await writeAgentAuditLog(agent.ownerUid, {
            tokenId: agent.tokenId,
            tokenLabel: agent.tokenLabel,
            action: "note.create",
            resource: "notes",
            resourceId: docRef.id,
            summary: `Yeni not eklendi: "${parsed.note.slice(0, 80)}"`,
            after: item,
        });
        return { id: docRef.id, item };
    }

    if (resource === "events") {
        const parsed = createEventSchema.parse(rawPayload);
        const type = parsed.type || "standard";
        const colorId = parsed.colorId || EVENT_TYPE_COLOR_MAP[type] || "9";

        const docRef = await userRef.collection("events").add({
            title: parsed.title,
            date: parsed.date,
            type,
            colorId,
            source: "hermes-agent",
            lastModifiedBy: buildAgentModifierMeta(agent),
            createdAt: FieldValue.serverTimestamp(),
        });

        const item = {
            id: docRef.id,
            title: parsed.title,
            date: parsed.date,
            type,
            colorId,
            source: "hermes-agent",
        };
        await writeAgentAuditLog(agent.ownerUid, {
            tokenId: agent.tokenId,
            tokenLabel: agent.tokenLabel,
            action: "event.create",
            resource: "events",
            resourceId: docRef.id,
            summary: `Yeni takvim etkinliği eklendi (${parsed.date}): "${parsed.title}"`,
            after: item,
        });
        return { id: docRef.id, item };
    }

    if (resource === "goals") {
        const parsed = createGoalSchema.parse(rawPayload);
        const isFinished = parsed.isFinished ?? false;

        // Note: existing goalService.ts stores goal text under Firestore field `task`
        const docRef = await userRef.collection("goals").add({
            task: parsed.goal,
            isFinished,
            source: "hermes-agent",
            lastModifiedBy: buildAgentModifierMeta(agent),
            createdAt: FieldValue.serverTimestamp(),
        });

        const item = { id: docRef.id, goal: parsed.goal, isFinished, source: "hermes-agent" };
        await writeAgentAuditLog(agent.ownerUid, {
            tokenId: agent.tokenId,
            tokenLabel: agent.tokenLabel,
            action: "goal.create",
            resource: "goals",
            resourceId: docRef.id,
            summary: `Yeni hedef eklendi: "${parsed.goal}"`,
            after: item,
        });
        return { id: docRef.id, item };
    }

    // purchase
    const parsed = createPurchaseSchema.parse(rawPayload);
    const isFinished = parsed.isFinished ?? false;

    const docRef = await userRef.collection("purchase").add({
        purchase: parsed.purchase,
        isFinished,
        source: "hermes-agent",
        lastModifiedBy: buildAgentModifierMeta(agent),
        createdAt: FieldValue.serverTimestamp(),
    });

    const item = { id: docRef.id, purchase: parsed.purchase, isFinished, source: "hermes-agent" };
    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "purchase.create",
        resource: "purchase",
        resourceId: docRef.id,
        summary: `Alışveriş listesine eklendi: "${parsed.purchase}"`,
        after: item,
    });
    return { id: docRef.id, item };
}

export class ResourceNotFoundError extends Error {
    code = "NOT_FOUND" as const;
    constructor(message: string) {
        super(message);
        this.name = "ResourceNotFoundError";
    }
}

export async function updateDashboardItem(
    agent: AuthenticatedAgentContext,
    resource: DashboardResource,
    rawPayload: unknown
): Promise<{ id: string; item: Record<string, unknown> }> {
    const db = getAdminDb();
    const userRef = db.collection("users").doc(agent.ownerUid);

    if (resource === "todos") {
        const parsed = updateTodoSchema.parse(rawPayload);
        const docRef = userRef.collection("todos").doc(parsed.id);
        const snap = await docRef.get();
        if (!snap.exists) throw new ResourceNotFoundError("Belirtilen görev bulunamadı.");

        const prev = snap.data() || {};
        const before = {
            task: String(prev.task || ""),
            date: prev.date ?? null,
            isFinished: Boolean(prev.isFinished),
        };

        const updates: Record<string, unknown> = {
            lastModifiedBy: buildAgentModifierMeta(agent),
            updatedAt: FieldValue.serverTimestamp(),
        };
        if (parsed.task !== undefined) updates.task = parsed.task;
        if (parsed.date !== undefined) updates.date = parsed.date;
        if (parsed.isFinished !== undefined) updates.isFinished = parsed.isFinished;

        await docRef.update(updates);

        const after = {
            id: parsed.id,
            task: parsed.task ?? before.task,
            date: parsed.date ?? before.date,
            isFinished: parsed.isFinished ?? before.isFinished,
        };

        await writeAgentAuditLog(agent.ownerUid, {
            tokenId: agent.tokenId,
            tokenLabel: agent.tokenLabel,
            action: "todo.update",
            resource: "todos",
            resourceId: parsed.id,
            summary: `Görev güncellendi: "${after.task}" (${after.isFinished ? "Tamamlandı" : "Açık"})`,
            before,
            after,
        });
        return { id: parsed.id, item: after };
    }

    if (resource === "notes") {
        const parsed = updateNoteSchema.parse(rawPayload);
        const docRef = userRef.collection("notes").doc(parsed.id);
        const snap = await docRef.get();
        if (!snap.exists) throw new ResourceNotFoundError("Belirtilen not bulunamadı.");

        const prev = snap.data() || {};
        const before = {
            note: String(prev.note || ""),
            colorIndex: Number(prev.colorIndex ?? 0),
        };

        const updates: Record<string, unknown> = {
            lastModifiedBy: buildAgentModifierMeta(agent),
            updatedAt: FieldValue.serverTimestamp(),
        };
        if (parsed.note !== undefined) updates.note = parsed.note;
        if (parsed.colorIndex !== undefined) updates.colorIndex = parsed.colorIndex;

        await docRef.update(updates);

        const after = {
            id: parsed.id,
            note: parsed.note ?? before.note,
            colorIndex: parsed.colorIndex ?? before.colorIndex,
        };

        await writeAgentAuditLog(agent.ownerUid, {
            tokenId: agent.tokenId,
            tokenLabel: agent.tokenLabel,
            action: "note.update",
            resource: "notes",
            resourceId: parsed.id,
            summary: `Not güncellendi: "${after.note.slice(0, 80)}"`,
            before,
            after,
        });
        return { id: parsed.id, item: after };
    }

    if (resource === "events") {
        const parsed = updateEventSchema.parse(rawPayload);
        const docRef = userRef.collection("events").doc(parsed.id);
        const snap = await docRef.get();
        if (!snap.exists) throw new ResourceNotFoundError("Belirtilen takvim etkinliği bulunamadı.");

        const prev = snap.data() || {};
        const before = {
            title: String(prev.title || ""),
            date: String(prev.date || ""),
            type: String(prev.type || "standard"),
            colorId: String(prev.colorId || "9"),
        };

        const nextType = parsed.type ?? before.type;
        const nextColorId =
            parsed.colorId ??
            (parsed.type ? EVENT_TYPE_COLOR_MAP[parsed.type] || before.colorId : before.colorId);

        const updates: Record<string, unknown> = {
            lastModifiedBy: buildAgentModifierMeta(agent),
            updatedAt: FieldValue.serverTimestamp(),
        };
        if (parsed.title !== undefined) updates.title = parsed.title;
        if (parsed.date !== undefined) updates.date = parsed.date;
        if (parsed.type !== undefined) updates.type = nextType;
        if (parsed.colorId !== undefined || parsed.type !== undefined) {
            updates.colorId = nextColorId;
        }

        await docRef.update(updates);

        const after = {
            id: parsed.id,
            title: parsed.title ?? before.title,
            date: parsed.date ?? before.date,
            type: nextType,
            colorId: nextColorId,
        };

        await writeAgentAuditLog(agent.ownerUid, {
            tokenId: agent.tokenId,
            tokenLabel: agent.tokenLabel,
            action: "event.update",
            resource: "events",
            resourceId: parsed.id,
            summary: `Takvim etkinliği güncellendi (${after.date}): "${after.title}"`,
            before,
            after,
        });
        return { id: parsed.id, item: after };
    }

    if (resource === "goals") {
        const parsed = updateGoalSchema.parse(rawPayload);
        const docRef = userRef.collection("goals").doc(parsed.id);
        const snap = await docRef.get();
        if (!snap.exists) throw new ResourceNotFoundError("Belirtilen hedef bulunamadı.");

        const prev = snap.data() || {};
        const before = {
            goal: String(prev.task || ""),
            isFinished: Boolean(prev.isFinished),
        };

        const updates: Record<string, unknown> = {
            lastModifiedBy: buildAgentModifierMeta(agent),
            updatedAt: FieldValue.serverTimestamp(),
        };
        if (parsed.goal !== undefined) updates.task = parsed.goal;
        if (parsed.isFinished !== undefined) updates.isFinished = parsed.isFinished;

        await docRef.update(updates);

        const after = {
            id: parsed.id,
            goal: parsed.goal ?? before.goal,
            isFinished: parsed.isFinished ?? before.isFinished,
        };

        await writeAgentAuditLog(agent.ownerUid, {
            tokenId: agent.tokenId,
            tokenLabel: agent.tokenLabel,
            action: "goal.update",
            resource: "goals",
            resourceId: parsed.id,
            summary: `Hedef güncellendi: "${after.goal}" (${after.isFinished ? "Tamamlandı" : "Devam ediyor"})`,
            before,
            after,
        });
        return { id: parsed.id, item: after };
    }

    // purchase
    const parsed = updatePurchaseSchema.parse(rawPayload);
    const docRef = userRef.collection("purchase").doc(parsed.id);
    const snap = await docRef.get();
    if (!snap.exists) throw new ResourceNotFoundError("Belirtilen alışveriş maddesi bulunamadı.");

    const prev = snap.data() || {};
    const before = {
        purchase: String(prev.purchase ?? prev.task ?? ""),
        isFinished: Boolean(prev.isFinished),
    };

    const updates: Record<string, unknown> = {
        lastModifiedBy: buildAgentModifierMeta(agent),
        updatedAt: FieldValue.serverTimestamp(),
    };
    if (parsed.purchase !== undefined) updates.purchase = parsed.purchase;
    if (parsed.isFinished !== undefined) updates.isFinished = parsed.isFinished;

    await docRef.update(updates);

    const after = {
        id: parsed.id,
        purchase: parsed.purchase ?? before.purchase,
        isFinished: parsed.isFinished ?? before.isFinished,
    };

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "purchase.update",
        resource: "purchase",
        resourceId: parsed.id,
        summary: `Alışveriş maddesi güncellendi: "${after.purchase}" (${after.isFinished ? "Alındı" : "Bekliyor"})`,
        before,
        after,
    });
    return { id: parsed.id, item: after };
}
