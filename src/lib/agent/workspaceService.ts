import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase-admin/admin";
import { writeAgentAuditLog } from "./auditLog";
import { saveAgentRevision } from "./revisionStore";
import { AuthenticatedAgentContext } from "./tokenStore";
import { ResourceNotFoundError } from "./dashboardService";
import {
    calculateTotal,
    InvoiceData,
    InvoiceItem,
} from "@/app/(proposals)/proposals/types/invoice";
import { calculateCalculationTotals } from "@/app/(proposals)/proposals/utils/calculatorMath";
import type { InvoiceWorkItem } from "@/lib/fireabase/invoiceWorkItemService";
import type { RenovationContractData } from "@/types/contract";
import {
    resolveContractKind,
    resolveContractStatus,
    resolveProjectStage,
    resolveProposalStatus,
} from "@/constants/workflowStatus";
import { computeContractFinancials } from "@/lib/contracts/contractUtils";
import {
    ContactEmail,
    ContactPhone,
    normalizeContactEmails,
    normalizeContactPhones,
    resolveContactRole,
    resolveContactType,
} from "@/types/contact";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const PROJECT_TYPES = ["Drawing", "Modelling", "Renovation"] as const;
const PROJECT_STAGE_VALUES = [
    "discovery",
    "proposal",
    "contract",
    "in_progress",
    "completed",
    "on_hold",
    "cancelled",
] as const;
const PROPOSAL_STATUS_VALUES = [
    "draft",
    "sent",
    "revised",
    "approved",
    "rejected",
] as const;
const CONTRACT_KIND_VALUES = ["main", "addendum"] as const;
const CONTRACT_STATUS_VALUES = [
    "draft",
    "pending_signature",
    "signed",
    "superseded",
] as const;
const ROUND_UP_STEPS = [0, 10, 50, 100, 250, 500, 1000, 5000] as const;

function todayYmd(): string {
    return new Date().toISOString().slice(0, 10);
}

function todayTrDate(): string {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const yyyy = now.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
}

function toIso(value: unknown): string | null {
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

function agentMeta(agent: AuthenticatedAgentContext) {
    return {
        type: "agent",
        agentName: agent.agentName,
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        at: FieldValue.serverTimestamp(),
    };
}

function cleanUndefined<T>(obj: T): T {
    if (obj === null || obj === undefined) return obj;
    if (Array.isArray(obj)) return obj.map((item) => cleanUndefined(item)) as unknown as T;
    if (typeof obj === "object" && !(obj instanceof Timestamp)) {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
            if (v !== undefined) out[k] = cleanUndefined(v);
        }
        return out as T;
    }
    return obj;
}

function isRealizedFinanceStatus(status?: string): boolean {
    return (status || "Completed").trim().toLowerCase() === "completed";
}

// ============================================================================
// 1. PROJECTS (projects + project notes + project tasks)
// ============================================================================

const CONTACT_TYPE_VALUES = ["individual", "corporate"] as const;
const CONTACT_ROLE_VALUES = ["client", "supplier", "partner", "other"] as const;

function resolveProjectContactIdsRaw(d: Record<string, unknown>): string[] {
    if (Array.isArray(d.contactIds)) {
        return Array.from(new Set(d.contactIds.map((v) => String(v || "").trim()).filter(Boolean)));
    }
    const single = d.contactId ? String(d.contactId).trim() : "";
    return single ? [single] : [];
}

function resolveProjectContactNamesRaw(d: Record<string, unknown>): string[] {
    if (Array.isArray(d.contactNames)) {
        return d.contactNames.map((v) => String(v || "").trim()).filter(Boolean);
    }
    const single = d.contactName ? String(d.contactName).trim() : "";
    return single ? [single] : [];
}

async function resolveContactNamesByIdsAdmin(
    ownerUid: string,
    contactIds: string[]
): Promise<{ ids: string[]; names: string[] }> {
    const cleanIds = Array.from(new Set(contactIds.map((id) => id.trim()).filter(Boolean)));
    if (cleanIds.length === 0) return { ids: [], names: [] };

    const db = getAdminDb();
    const contactsCol = db.collection("users").doc(ownerUid).collection("contacts");
    const snaps = await Promise.all(cleanIds.map((id) => contactsCol.doc(id).get()));

    const validIds: string[] = [];
    const validNames: string[] = [];
    for (const snap of snaps) {
        if (!snap.exists) {
            throw new ResourceNotFoundError(`Belirtilen kişi bulunamadı (id: ${snap.id}).`);
        }
        validIds.push(snap.id);
        validNames.push(String(snap.data()?.name || "İsimsiz Kişi"));
    }
    return { ids: validIds, names: validNames };
}

export const createProjectSchema = z
    .object({
        name: z.string().trim().min(1, "Proje adı boş olamaz.").max(160),
        type: z.enum(PROJECT_TYPES).optional(),
        stage: z.enum(PROJECT_STAGE_VALUES).optional(),
        startDate: z.string().regex(DATE_REGEX, "Tarih YYYY-MM-DD formatında olmalıdır.").optional(),
        agreedPayment: z.number().min(0).max(1_000_000_000).optional(),
        targetProfit: z.number().min(0).max(1_000_000_000).optional(),
        isComplete: z.boolean().optional(),
        isBilled: z.boolean().optional(),
        contactIds: z.array(z.string().trim().min(1).max(128)).max(50).optional(),
        notes: z.string().max(4000).optional(),
    })
    .strict();

export const updateProjectSchema = z
    .object({
        id: z.string().trim().min(1).max(128),
        name: z.string().trim().min(1).max(160).optional(),
        type: z.enum(PROJECT_TYPES).optional(),
        stage: z.enum(PROJECT_STAGE_VALUES).optional(),
        startDate: z.string().regex(DATE_REGEX, "Tarih YYYY-MM-DD formatında olmalıdır.").optional(),
        agreedPayment: z.number().min(0).max(1_000_000_000).optional(),
        targetProfit: z.number().min(0).max(1_000_000_000).optional(),
        isComplete: z.boolean().optional(),
        isBilled: z.boolean().optional(),
        contactIds: z.array(z.string().trim().min(1).max(128)).max(50).optional(),
        notes: z.string().max(4000).optional(),
    })
    .strict()
    .refine(
        (d) =>
            d.name !== undefined ||
            d.type !== undefined ||
            d.stage !== undefined ||
            d.startDate !== undefined ||
            d.agreedPayment !== undefined ||
            d.targetProfit !== undefined ||
            d.isComplete !== undefined ||
            d.isBilled !== undefined ||
            d.contactIds !== undefined ||
            d.notes !== undefined,
        { message: "Güncellenecek en az bir proje alanı gönderilmelidir." }
    );

export const createProjectNoteSchema = z
    .object({
        projectId: z.string().trim().min(1).max(128),
        note: z.string().trim().min(1, "Not boş olamaz.").max(4000),
    })
    .strict();

export const updateProjectNoteSchema = z
    .object({
        projectId: z.string().trim().min(1).max(128),
        noteId: z.string().trim().min(1).max(128),
        note: z.string().trim().min(1, "Not boş olamaz.").max(4000),
    })
    .strict();

export const createProjectTaskSchema = z
    .object({
        projectId: z.string().trim().min(1).max(128),
        title: z.string().trim().min(1, "Görev başlığı boş olamaz.").max(300),
        isCompleted: z.boolean().optional(),
    })
    .strict();

export const updateProjectTaskSchema = z
    .object({
        projectId: z.string().trim().min(1).max(128),
        taskId: z.string().trim().min(1).max(128),
        title: z.string().trim().min(1).max(300).optional(),
        isCompleted: z.boolean().optional(),
    })
    .strict()
    .refine((d) => d.title !== undefined || d.isCompleted !== undefined, {
        message: "Güncellenecek en az bir alan (title, isCompleted) gönderilmelidir.",
    });

export async function listProjects(
    ownerUid: string,
    options?: { isComplete?: boolean; stage?: string }
) {
    const db = getAdminDb();
    const snap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("projects")
        .orderBy("createdAt", "desc")
        .limit(200)
        .get();

    let items = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        const isComplete = Boolean(d.isComplete);
        const stage = resolveProjectStage(d.stage, isComplete);
        return {
            id: docSnap.id,
            name: String(d.name || "İsimsiz Proje"),
            type: String(d.type || "Drawing"),
            stage,
            startDate: String(d.startDate || ""),
            agreedPayment: Number(d.agreedPayment) || 0,
            totalMoneySpent: Number(d.totalMoneySpent) || 0,
            totalMoneyReceived: Number(d.totalMoneyReceived) || 0,
            targetProfit: Number(d.targetProfit) || 0,
            isComplete: stage === "completed" ? true : isComplete,
            isBilled: Boolean(d.isBilled),
            contactIds: resolveProjectContactIdsRaw(d),
            contactNames: resolveProjectContactNamesRaw(d),
            notes: String(d.notes || ""),
            createdAt: toIso(d.createdAt),
        };
    });

    if (typeof options?.isComplete === "boolean") {
        items = items.filter((p) => p.isComplete === options.isComplete);
    }
    if (options?.stage) {
        items = items.filter((p) => p.stage === options.stage);
    }
    return items;
}

export async function getProjectDetails(
    ownerUid: string,
    projectId: string,
    options?: { includeProposals?: boolean; includeContracts?: boolean }
) {
    const db = getAdminDb();
    const projRef = db.collection("users").doc(ownerUid).collection("projects").doc(projectId);
    const projSnap = await projRef.get();
    if (!projSnap.exists) {
        throw new ResourceNotFoundError("Belirtilen proje bulunamadı.");
    }

    const d = projSnap.data() || {};
    const isComplete = Boolean(d.isComplete);
    const stage = resolveProjectStage(d.stage, isComplete);
    const project = {
        id: projSnap.id,
        name: String(d.name || "İsimsiz Proje"),
        type: String(d.type || "Drawing"),
        stage,
        startDate: String(d.startDate || ""),
        agreedPayment: Number(d.agreedPayment) || 0,
        totalMoneySpent: Number(d.totalMoneySpent) || 0,
        totalMoneyReceived: Number(d.totalMoneyReceived) || 0,
        targetProfit: Number(d.targetProfit) || 0,
        isComplete: stage === "completed" ? true : isComplete,
        isBilled: Boolean(d.isBilled),
        contactIds: resolveProjectContactIdsRaw(d),
        contactNames: resolveProjectContactNamesRaw(d),
        notes: String(d.notes || ""),
        createdAt: toIso(d.createdAt),
    };

    const [notesSnap, tasksSnap] = await Promise.all([
        projRef.collection("notes").orderBy("createdAt", "desc").limit(100).get(),
        projRef.collection("tasks").orderBy("createdAt", "asc").limit(200).get(),
    ]);

    const notes = notesSnap.docs.map((s) => ({
        id: s.id,
        note: String(s.data().note || ""),
        createdAt: toIso(s.data().createdAt),
    }));

    const tasks = tasksSnap.docs
        .map((s, idx) => ({
            id: s.id,
            title: String(s.data().title || ""),
            isCompleted: Boolean(s.data().isCompleted),
            order: typeof s.data().order === "number" ? s.data().order : idx,
        }))
        .sort((a, b) => a.order - b.order);

    const response: Record<string, unknown> = { project, notes, tasks };

    if (options?.includeProposals) {
        const [proposals, calculations, workItems] = await Promise.all([
            listProposals(ownerUid, { projectId }),
            listCalculations(ownerUid, { projectId }),
            listWorkItems(ownerUid, projectId),
        ]);
        response.proposals = proposals;
        response.calculations = calculations;
        response.workItems = workItems;
    }

    if (options?.includeContracts) {
        const contracts = await listContracts(ownerUid, { projectId });
        response.contracts = contracts;
    }

    return response;
}

export async function createProject(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = createProjectSchema.parse(rawPayload);
    const db = getAdminDb();

    const stage = parsed.stage ?? (parsed.isComplete ? "completed" : "discovery");
    const isComplete = stage === "completed" || Boolean(parsed.isComplete ?? false);
    const resolvedContacts = parsed.contactIds
        ? await resolveContactNamesByIdsAdmin(agent.ownerUid, parsed.contactIds)
        : { ids: [], names: [] };

    const docData = {
        name: parsed.name,
        type: parsed.type || "Drawing",
        stage,
        startDate: parsed.startDate || todayYmd(),
        agreedPayment: parsed.agreedPayment ?? 0,
        totalMoneySpent: 0,
        totalMoneyReceived: 0,
        targetProfit: parsed.targetProfit ?? 0,
        isComplete,
        isBilled: parsed.isBilled ?? false,
        contactIds: resolvedContacts.ids,
        contactNames: resolvedContacts.names,
        contactId: resolvedContacts.ids[0] || "",
        contactName: resolvedContacts.names[0] || "",
        notes: parsed.notes ?? "",
        source: "hermes-agent",
        lastModifiedBy: agentMeta(agent),
        createdAt: FieldValue.serverTimestamp(),
    };

    const docRef = await db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("projects")
        .add(docData);

    const item = { id: docRef.id, ...docData, createdAt: new Date().toISOString() };
    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "project.create",
        resource: "projects",
        resourceId: docRef.id,
        summary: `Yeni proje oluşturuldu: "${parsed.name}" (${docData.type})`,
        after: { id: docRef.id, name: parsed.name, type: docData.type },
    });
    return { id: docRef.id, item };
}

export async function updateProject(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = updateProjectSchema.parse(rawPayload);
    const db = getAdminDb();
    const docPath = `users/${agent.ownerUid}/projects/${parsed.id}`;
    const docRef = db.doc(docPath);
    const snap = await docRef.get();
    if (!snap.exists) throw new ResourceNotFoundError("Belirtilen proje bulunamadı.");

    const prev = snap.data() || {};

    // Automatic pre-update backup snapshot
    const revisionId = await saveAgentRevision({
        ownerUid: agent.ownerUid,
        entityType: "project",
        documentPath: docPath,
        documentId: parsed.id,
        projectId: parsed.id,
        title: String(prev.name || "Proje"),
        summary: `Proje güncellenmeden önce otomatik yedek alındı (Önceki anlaşılan: ₺${Number(prev.agreedPayment || 0).toLocaleString("tr-TR")})`,
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        previousData: prev,
    });

    const updates: Record<string, unknown> = {
        lastModifiedBy: agentMeta(agent),
        updatedAt: FieldValue.serverTimestamp(),
    };
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.type !== undefined) updates.type = parsed.type;
    if (parsed.stage !== undefined) {
        updates.stage = parsed.stage;
        updates.isComplete = parsed.stage === "completed";
    }
    if (parsed.startDate !== undefined) updates.startDate = parsed.startDate;
    if (parsed.agreedPayment !== undefined) updates.agreedPayment = parsed.agreedPayment;
    if (parsed.targetProfit !== undefined) updates.targetProfit = parsed.targetProfit;
    if (parsed.isComplete !== undefined && parsed.stage === undefined) {
        updates.isComplete = parsed.isComplete;
        updates.stage = parsed.isComplete ? "completed" : "in_progress";
    }
    if (parsed.isBilled !== undefined) updates.isBilled = parsed.isBilled;
    if (parsed.contactIds !== undefined) {
        const resolvedContacts = await resolveContactNamesByIdsAdmin(
            agent.ownerUid,
            parsed.contactIds
        );
        updates.contactIds = resolvedContacts.ids;
        updates.contactNames = resolvedContacts.names;
        updates.contactId = resolvedContacts.ids[0] || "";
        updates.contactName = resolvedContacts.names[0] || "";
    }
    if (parsed.notes !== undefined) updates.notes = parsed.notes;

    await docRef.update(updates);

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "project.update",
        resource: "projects",
        resourceId: parsed.id,
        summary: `Proje güncellendi: "${parsed.name ?? prev.name}" (Yedek alındı)`,
        before: { name: prev.name, isComplete: prev.isComplete, agreedPayment: prev.agreedPayment },
        after: cleanUndefined({
            name: parsed.name ?? prev.name,
            isComplete: parsed.isComplete ?? prev.isComplete,
            agreedPayment: parsed.agreedPayment ?? prev.agreedPayment,
            revisionId,
        }),
    });

    return {
        id: parsed.id,
        updatedFields: Object.keys(parsed).filter((k) => k !== "id"),
        backupRevisionId: revisionId,
    };
}

export async function createProjectNote(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = createProjectNoteSchema.parse(rawPayload);
    const db = getAdminDb();
    const projRef = db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("projects")
        .doc(parsed.projectId);
    const projSnap = await projRef.get();
    if (!projSnap.exists) throw new ResourceNotFoundError("Belirtilen proje bulunamadı.");

    const noteRef = await projRef.collection("notes").add({
        note: parsed.note,
        source: "hermes-agent",
        lastModifiedBy: agentMeta(agent),
        createdAt: FieldValue.serverTimestamp(),
    });

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "project.note.create",
        resource: "projects",
        resourceId: `${parsed.projectId}/notes/${noteRef.id}`,
        summary: `"${projSnap.data()?.name || parsed.projectId}" projesine not eklendi: "${parsed.note.slice(0, 70)}"`,
        after: { id: noteRef.id, note: parsed.note },
    });

    return { id: noteRef.id, projectId: parsed.projectId, note: parsed.note };
}

export async function updateProjectNote(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = updateProjectNoteSchema.parse(rawPayload);
    const db = getAdminDb();
    const noteRef = db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("projects")
        .doc(parsed.projectId)
        .collection("notes")
        .doc(parsed.noteId);
    const snap = await noteRef.get();
    if (!snap.exists) throw new ResourceNotFoundError("Belirtilen proje notu bulunamadı.");

    const prevNote = String(snap.data()?.note || "");
    await noteRef.update({
        note: parsed.note,
        lastModifiedBy: agentMeta(agent),
        updatedAt: FieldValue.serverTimestamp(),
    });

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "project.note.update",
        resource: "projects",
        resourceId: `${parsed.projectId}/notes/${parsed.noteId}`,
        summary: `Proje notu güncellendi: "${parsed.note.slice(0, 70)}"`,
        before: { note: prevNote },
        after: { note: parsed.note },
    });

    return { id: parsed.noteId, projectId: parsed.projectId, note: parsed.note };
}

export async function createProjectTask(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = createProjectTaskSchema.parse(rawPayload);
    const db = getAdminDb();
    const projRef = db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("projects")
        .doc(parsed.projectId);
    const projSnap = await projRef.get();
    if (!projSnap.exists) throw new ResourceNotFoundError("Belirtilen proje bulunamadı.");

    const taskRef = await projRef.collection("tasks").add({
        title: parsed.title,
        isCompleted: parsed.isCompleted ?? false,
        order: Date.now(),
        source: "hermes-agent",
        lastModifiedBy: agentMeta(agent),
        createdAt: FieldValue.serverTimestamp(),
    });

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "project.task.create",
        resource: "projects",
        resourceId: `${parsed.projectId}/tasks/${taskRef.id}`,
        summary: `"${projSnap.data()?.name || parsed.projectId}" projesine görev eklendi: "${parsed.title}"`,
        after: { id: taskRef.id, title: parsed.title, isCompleted: parsed.isCompleted ?? false },
    });

    return { id: taskRef.id, projectId: parsed.projectId, title: parsed.title };
}

export async function updateProjectTask(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = updateProjectTaskSchema.parse(rawPayload);
    const db = getAdminDb();
    const taskRef = db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("projects")
        .doc(parsed.projectId)
        .collection("tasks")
        .doc(parsed.taskId);
    const snap = await taskRef.get();
    if (!snap.exists) throw new ResourceNotFoundError("Belirtilen proje görevi bulunamadı.");

    const prev = snap.data() || {};
    const updates: Record<string, unknown> = {
        lastModifiedBy: agentMeta(agent),
        updatedAt: FieldValue.serverTimestamp(),
    };
    if (parsed.title !== undefined) updates.title = parsed.title;
    if (parsed.isCompleted !== undefined) updates.isCompleted = parsed.isCompleted;

    await taskRef.update(updates);

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "project.task.update",
        resource: "projects",
        resourceId: `${parsed.projectId}/tasks/${parsed.taskId}`,
        summary: `Proje görevi güncellendi: "${parsed.title ?? prev.title}"`,
        before: { title: prev.title, isCompleted: Boolean(prev.isCompleted) },
        after: {
            title: parsed.title ?? prev.title,
            isCompleted: parsed.isCompleted ?? Boolean(prev.isCompleted),
        },
    });

    return { id: parsed.taskId, projectId: parsed.projectId };
}

// ============================================================================
// 2. PROPOSALS (invoices), CALCULATIONS (calculations), WORK ITEMS
// ============================================================================

const proposalItemSchema = z
    .object({
        id: z.string().trim().min(1).max(64).optional(),
        itemNumber: z.string().trim().max(16).optional(),
        title: z.string().trim().min(1, "Kalem başlığı boş olamaz.").max(250),
        description: z.string().max(2000).default(""),
        price: z.union([z.string().trim().max(40), z.number().min(0)]).transform((v) => {
            if (typeof v === "number") {
                return v.toLocaleString("tr-TR", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                });
            }
            return v;
        }),
    })
    .strict();

export const createProposalSchema = z
    .object({
        projectId: z.string().trim().min(1).max(128),
        name: z.string().trim().min(1, "Teklif adı boş olamaz.").max(200),
        documentTitle: z.string().trim().max(200).optional(),
        invoiceNumber: z.string().trim().max(80).optional(),
        issueDate: z.string().trim().max(32).optional(),
        clientName: z.string().trim().max(200).optional(),
        clientEmail: z.string().trim().max(200).optional(),
        clientAddress: z.string().trim().max(500).optional(),
        isBilled: z.boolean().optional(),
        showOnlyTotal: z.boolean().optional(),
        status: z.enum(PROPOSAL_STATUS_VALUES).optional(),
        notes: z.string().max(4000).optional(),
        items: z.array(proposalItemSchema).min(1, "Teklifte en az 1 kalem olmalıdır.").max(100),
    })
    .strict();

export const updateProposalSchema = z
    .object({
        projectId: z.string().trim().min(1).max(128),
        proposalId: z.string().trim().min(1).max(128),
        name: z.string().trim().min(1).max(200).optional(),
        documentTitle: z.string().trim().max(200).optional(),
        invoiceNumber: z.string().trim().max(80).optional(),
        issueDate: z.string().trim().max(32).optional(),
        clientName: z.string().trim().max(200).optional(),
        clientEmail: z.string().trim().max(200).optional(),
        clientAddress: z.string().trim().max(500).optional(),
        isBilled: z.boolean().optional(),
        showOnlyTotal: z.boolean().optional(),
        status: z.enum(PROPOSAL_STATUS_VALUES).optional(),
        notes: z.string().max(4000).optional(),
        items: z.array(proposalItemSchema).min(1).max(100).optional(),
    })
    .strict();

const calculationWorkItemSchema = z
    .object({
        id: z.string().trim().min(1).max(128).optional(),
        number: z.string().trim().max(16).optional(),
        name: z.string().trim().min(1, "İş kalemi adı boş olamaz.").max(200),
        description: z.string().max(2000).default(""),
        rawCost: z.number().min(0).max(1_000_000_000),
        canBeBilled: z.boolean().default(true),
        isConsultingFee: z.boolean().optional(),
    })
    .strict();

export const createCalculationSchema = z
    .object({
        projectId: z.string().trim().min(1).max(128),
        name: z.string().trim().min(1, "Hesaplama adı boş olamaz.").max(200),
        targetProfit: z.number().min(0).max(1_000_000_000),
        useGrossUp: z.boolean().default(false),
        roundUpStep: z
            .number()
            .refine((v) => (ROUND_UP_STEPS as readonly number[]).includes(v), {
                message: `roundUpStep şu değerlerden biri olmalıdır: ${ROUND_UP_STEPS.join(", ")}`,
            })
            .default(0),
        items: z.array(calculationWorkItemSchema).min(1).max(150),
    })
    .strict();

export const updateCalculationSchema = z
    .object({
        projectId: z.string().trim().min(1).max(128),
        calculationId: z.string().trim().min(1).max(128),
        name: z.string().trim().min(1).max(200).optional(),
        targetProfit: z.number().min(0).max(1_000_000_000).optional(),
        useGrossUp: z.boolean().optional(),
        roundUpStep: z
            .number()
            .refine((v) => (ROUND_UP_STEPS as readonly number[]).includes(v), {
                message: `roundUpStep şu değerlerden biri olmalıdır: ${ROUND_UP_STEPS.join(", ")}`,
            })
            .optional(),
        items: z.array(calculationWorkItemSchema).min(1).max(150).optional(),
    })
    .strict();

export const createWorkItemSchema = z
    .object({
        projectId: z.string().trim().min(1).max(128),
        number: z.string().trim().max(16).optional(),
        name: z.string().trim().min(1, "İş kalemi adı boş olamaz.").max(200),
        description: z.string().max(2000).default(""),
        rawCost: z.number().min(0).max(1_000_000_000),
        canBeBilled: z.boolean().default(true),
        isConsultingFee: z.boolean().optional(),
    })
    .strict();

export const updateWorkItemSchema = z
    .object({
        projectId: z.string().trim().min(1).max(128),
        itemId: z.string().trim().min(1).max(128),
        number: z.string().trim().max(16).optional(),
        name: z.string().trim().min(1).max(200).optional(),
        description: z.string().max(2000).optional(),
        rawCost: z.number().min(0).max(1_000_000_000).optional(),
        canBeBilled: z.boolean().optional(),
        isConsultingFee: z.boolean().optional(),
    })
    .strict();

function normalizeInvoiceItems(
    items: Array<z.infer<typeof proposalItemSchema>>
): InvoiceItem[] {
    return items.map((item, idx) => ({
        id: item.id || String(idx + 1),
        itemNumber: item.itemNumber || String(idx + 1).padStart(2, "0"),
        title: item.title,
        description: item.description || "",
        price: item.price,
    }));
}

export async function listProposals(ownerUid: string, options?: { projectId?: string }) {
    const db = getAdminDb();
    const projectsRef = db.collection("users").doc(ownerUid).collection("projects");

    const projectDocs = options?.projectId
        ? [await projectsRef.doc(options.projectId).get()].filter((s) => s.exists)
        : (await projectsRef.limit(100).get()).docs;

    const all: Array<Record<string, unknown>> = [];

    for (const projSnap of projectDocs) {
        const projName = String(projSnap.data()?.name || "");
        const invSnap = await projSnap.ref.collection("invoices").limit(100).get();
        for (const docSnap of invSnap.docs) {
            const d = docSnap.data();
            all.push({
                id: docSnap.id,
                projectId: projSnap.id,
                projectName: String(d.projectName || projName),
                name: String(d.name || "İsimsiz Teklif"),
                invoiceNumber: String(d.invoiceNumber || ""),
                totalAmount: String(d.totalAmount || "0,00"),
                itemCount: Number(d.itemCount) || (d.data?.items?.length ?? 0),
                isBilled: Boolean(d.isBilled ?? d.data?.isBilled),
                status: resolveProposalStatus(d.status),
                clientName: String(d.data?.clientName || ""),
                updatedAt: toIso(d.updatedAt),
                createdAt: toIso(d.createdAt),
            });
        }
    }

    return all;
}

export async function getProposal(ownerUid: string, projectId: string, proposalId: string) {
    const db = getAdminDb();
    const docSnap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("projects")
        .doc(projectId)
        .collection("invoices")
        .doc(proposalId)
        .get();

    if (!docSnap.exists) {
        throw new ResourceNotFoundError("Belirtilen fiyat teklifi bulunamadı.");
    }

    const d = docSnap.data() || {};
    return {
        id: docSnap.id,
        projectId,
        projectName: String(d.projectName || ""),
        name: String(d.name || "İsimsiz Teklif"),
        invoiceNumber: String(d.invoiceNumber || ""),
        totalAmount: String(d.totalAmount || "0,00"),
        itemCount: Number(d.itemCount) || (d.data?.items?.length ?? 0),
        isBilled: Boolean(d.isBilled ?? d.data?.isBilled),
        status: resolveProposalStatus(d.status),
        data: d.data || null,
        updatedAt: toIso(d.updatedAt),
        createdAt: toIso(d.createdAt),
    };
}

export async function createProposal(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = createProposalSchema.parse(rawPayload);
    const db = getAdminDb();
    const projRef = db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("projects")
        .doc(parsed.projectId);
    const projSnap = await projRef.get();
    if (!projSnap.exists) throw new ResourceNotFoundError("Belirtilen proje bulunamadı.");

    const projectName = String(projSnap.data()?.name || "");
    const normalizedItems = normalizeInvoiceItems(parsed.items);
    const computedTotal = calculateTotal(normalizedItems);
    const isBilled = parsed.isBilled ?? Boolean(projSnap.data()?.isBilled ?? true);

    const invoiceData: InvoiceData = {
        documentTitle: parsed.documentTitle || "Mimari Tasarım ve Uygulama Teklifi",
        invoiceNumber: parsed.invoiceNumber || `TEK-${new Date().getFullYear()}-${Date.now().toString().slice(-3)}`,
        issueDate: parsed.issueDate || todayYmd(),
        clientName: parsed.clientName || "",
        clientEmail: parsed.clientEmail || "",
        clientAddress: parsed.clientAddress || "",
        isBilled,
        showOnlyTotal: parsed.showOnlyTotal ?? false,
        items: normalizedItems,
        notes: parsed.notes || "",
    };

    const status = parsed.status || "draft";

    const docRef = await projRef.collection("invoices").add({
        projectId: parsed.projectId,
        projectName,
        name: parsed.name,
        invoiceNumber: invoiceData.invoiceNumber,
        totalAmount: computedTotal,
        itemCount: normalizedItems.length,
        isBilled,
        status,
        data: invoiceData,
        source: "hermes-agent",
        lastModifiedBy: agentMeta(agent),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
    });

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "proposal.create",
        resource: "proposals",
        resourceId: `${parsed.projectId}/invoices/${docRef.id}`,
        summary: `"${projectName}" projesi için yeni fiyat teklifi oluşturuldu: "${parsed.name}" (Toplam: ₺${computedTotal})`,
        after: { id: docRef.id, name: parsed.name, totalAmount: computedTotal, itemCount: normalizedItems.length },
    });

    return {
        id: docRef.id,
        projectId: parsed.projectId,
        name: parsed.name,
        totalAmount: computedTotal,
        itemCount: normalizedItems.length,
    };
}

export async function updateProposal(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = updateProposalSchema.parse(rawPayload);
    const db = getAdminDb();
    const docPath = `users/${agent.ownerUid}/projects/${parsed.projectId}/invoices/${parsed.proposalId}`;
    const docRef = db.doc(docPath);
    const snap = await docRef.get();
    if (!snap.exists) throw new ResourceNotFoundError("Belirtilen fiyat teklifi bulunamadı.");

    const prev = snap.data() || {};
    const prevData = (prev.data || {}) as Partial<InvoiceData>;

    // Automatic pre-update backup snapshot
    const revisionId = await saveAgentRevision({
        ownerUid: agent.ownerUid,
        entityType: "proposal",
        documentPath: docPath,
        documentId: parsed.proposalId,
        projectId: parsed.projectId,
        title: String(prev.name || "Fiyat Teklifi"),
        summary: `Fiyat teklifi güncellenmeden önce otomatik yedek alındı (Önceki toplam: ₺${prev.totalAmount || "0,00"})`,
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        previousData: prev,
    });

    const nextItems = parsed.items
        ? normalizeInvoiceItems(parsed.items)
        : Array.isArray(prevData.items)
          ? prevData.items
          : [];

    // Server-side total recalculation
    const computedTotal = calculateTotal(nextItems);
    const nextIsBilled =
        parsed.isBilled ?? Boolean(prev.isBilled ?? prevData.isBilled ?? true);

    const mergedData: InvoiceData = {
        documentTitle: parsed.documentTitle ?? prevData.documentTitle ?? "Mimari Tasarım ve Uygulama Teklifi",
        invoiceNumber: parsed.invoiceNumber ?? prevData.invoiceNumber ?? String(prev.invoiceNumber || ""),
        issueDate: parsed.issueDate ?? prevData.issueDate ?? todayYmd(),
        clientName: parsed.clientName ?? prevData.clientName ?? "",
        clientEmail: parsed.clientEmail ?? prevData.clientEmail ?? "",
        clientAddress: parsed.clientAddress ?? prevData.clientAddress ?? "",
        isBilled: nextIsBilled,
        showOnlyTotal: parsed.showOnlyTotal ?? Boolean(prevData.showOnlyTotal),
        items: nextItems,
        notes: parsed.notes ?? prevData.notes ?? "",
    };

    const nextName = parsed.name ?? String(prev.name || "İsimsiz Teklif");
    const nextStatus = parsed.status ?? resolveProposalStatus(prev.status);

    await docRef.update({
        name: nextName,
        invoiceNumber: mergedData.invoiceNumber,
        totalAmount: computedTotal,
        itemCount: nextItems.length,
        isBilled: nextIsBilled,
        status: nextStatus,
        data: mergedData,
        lastModifiedBy: agentMeta(agent),
        updatedAt: FieldValue.serverTimestamp(),
    });

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "proposal.update",
        resource: "proposals",
        resourceId: `${parsed.projectId}/invoices/${parsed.proposalId}`,
        summary: `Fiyat teklifi güncellendi: "${nextName}" (Yeni toplam: ₺${computedTotal} · Yedek alındı)`,
        before: { name: prev.name, totalAmount: prev.totalAmount, itemCount: prev.itemCount },
        after: { name: nextName, totalAmount: computedTotal, itemCount: nextItems.length, revisionId },
    });

    return {
        id: parsed.proposalId,
        projectId: parsed.projectId,
        name: nextName,
        totalAmount: computedTotal,
        itemCount: nextItems.length,
        backupRevisionId: revisionId,
    };
}

export async function listCalculations(ownerUid: string, options?: { projectId?: string }) {
    const db = getAdminDb();
    const projectsRef = db.collection("users").doc(ownerUid).collection("projects");

    const projectDocs = options?.projectId
        ? [await projectsRef.doc(options.projectId).get()].filter((s) => s.exists)
        : (await projectsRef.limit(100).get()).docs;

    const all: Array<Record<string, unknown>> = [];

    for (const projSnap of projectDocs) {
        const projName = String(projSnap.data()?.name || "");
        const calcSnap = await projSnap.ref.collection("calculations").limit(100).get();
        for (const docSnap of calcSnap.docs) {
            const d = docSnap.data();
            all.push({
                id: docSnap.id,
                projectId: projSnap.id,
                projectName: String(d.projectName || projName),
                name: String(d.name || "İsimsiz Hesaplama"),
                targetProfit: Number(d.targetProfit) || 0,
                useGrossUp: Boolean(d.useGrossUp),
                roundUpStep: Number(d.roundUpStep) || 0,
                totalRawCost: Number(d.totalRawCost) || 0,
                effectiveProfit: Number(d.effectiveProfit) || 0,
                totalOfferedPrice: Number(d.totalOfferedPrice) || 0,
                itemCount: Number(d.itemCount) || (Array.isArray(d.items) ? d.items.length : 0),
                items: Array.isArray(d.items) ? d.items : [],
                updatedAt: toIso(d.updatedAt),
                createdAt: toIso(d.createdAt),
            });
        }
    }

    return all;
}

export async function createCalculation(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = createCalculationSchema.parse(rawPayload);
    const db = getAdminDb();
    const projRef = db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("projects")
        .doc(parsed.projectId);
    const projSnap = await projRef.get();
    if (!projSnap.exists) throw new ResourceNotFoundError("Belirtilen proje bulunamadı.");

    const projectName = String(projSnap.data()?.name || "");
    const isProjectBilled = Boolean(projSnap.data()?.isBilled);

    const normalizedItems: InvoiceWorkItem[] = parsed.items.map((item, idx) => ({
        id: item.id || `item_${idx + 1}`,
        projectId: parsed.projectId,
        number: item.number || String(idx + 1).padStart(2, "0"),
        name: item.name,
        description: item.description || "",
        rawCost: Number(item.rawCost) || 0,
        canBeBilled: Boolean(item.canBeBilled),
        isConsultingFee: Boolean(item.isConsultingFee),
    }));

    // Server-side financial math recalculation
    const totals = calculateCalculationTotals(
        normalizedItems,
        parsed.targetProfit,
        isProjectBilled,
        parsed.useGrossUp,
        parsed.roundUpStep
    );

    const docRef = await projRef.collection("calculations").add({
        projectId: parsed.projectId,
        projectName,
        name: parsed.name,
        targetProfit: parsed.targetProfit,
        useGrossUp: parsed.useGrossUp,
        roundUpStep: parsed.roundUpStep,
        totalRawCost: totals.totalRawCost,
        effectiveProfit: totals.effectiveProfit,
        totalOfferedPrice: totals.totalOfferedPrice,
        itemCount: normalizedItems.length,
        items: normalizedItems,
        source: "hermes-agent",
        lastModifiedBy: agentMeta(agent),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
    });

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "calculation.create",
        resource: "proposals",
        resourceId: `${parsed.projectId}/calculations/${docRef.id}`,
        summary: `"${projectName}" için maliyet planı oluşturuldu: "${parsed.name}" (Teklif Tutarı: ₺${totals.totalOfferedPrice.toLocaleString("tr-TR")})`,
        after: {
            id: docRef.id,
            name: parsed.name,
            totalRawCost: totals.totalRawCost,
            totalOfferedPrice: totals.totalOfferedPrice,
        },
    });

    return {
        id: docRef.id,
        projectId: parsed.projectId,
        name: parsed.name,
        totals,
    };
}

export async function updateCalculation(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = updateCalculationSchema.parse(rawPayload);
    const db = getAdminDb();
    const projRef = db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("projects")
        .doc(parsed.projectId);
    const projSnap = await projRef.get();
    if (!projSnap.exists) throw new ResourceNotFoundError("Belirtilen proje bulunamadı.");

    const docPath = `users/${agent.ownerUid}/projects/${parsed.projectId}/calculations/${parsed.calculationId}`;
    const docRef = db.doc(docPath);
    const snap = await docRef.get();
    if (!snap.exists) throw new ResourceNotFoundError("Belirtilen maliyet hesaplaması bulunamadı.");

    const prev = snap.data() || {};

    // Automatic pre-update backup snapshot
    const revisionId = await saveAgentRevision({
        ownerUid: agent.ownerUid,
        entityType: "calculation",
        documentPath: docPath,
        documentId: parsed.calculationId,
        projectId: parsed.projectId,
        title: String(prev.name || "Maliyet Hesaplaması"),
        summary: `Maliyet planı güncellenmeden önce otomatik yedek alındı (Önceki tutar: ₺${Number(prev.totalOfferedPrice || 0).toLocaleString("tr-TR")})`,
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        previousData: prev,
    });

    const isProjectBilled = Boolean(projSnap.data()?.isBilled);
    const nextName = parsed.name ?? String(prev.name || "İsimsiz Hesaplama");
    const nextTargetProfit = parsed.targetProfit ?? (Number(prev.targetProfit) || 0);
    const nextUseGrossUp = parsed.useGrossUp ?? Boolean(prev.useGrossUp);
    const nextRoundUpStep = parsed.roundUpStep ?? (Number(prev.roundUpStep) || 0);

    const nextItems: InvoiceWorkItem[] = parsed.items
        ? parsed.items.map((item, idx) => ({
              id: item.id || `item_${idx + 1}`,
              projectId: parsed.projectId,
              number: item.number || String(idx + 1).padStart(2, "0"),
              name: item.name,
              description: item.description || "",
              rawCost: Number(item.rawCost) || 0,
              canBeBilled: Boolean(item.canBeBilled),
              isConsultingFee: Boolean(item.isConsultingFee),
          }))
        : Array.isArray(prev.items)
          ? (prev.items as InvoiceWorkItem[])
          : [];

    const totals = calculateCalculationTotals(
        nextItems,
        nextTargetProfit,
        isProjectBilled,
        nextUseGrossUp,
        nextRoundUpStep
    );

    await docRef.update({
        name: nextName,
        targetProfit: nextTargetProfit,
        useGrossUp: nextUseGrossUp,
        roundUpStep: nextRoundUpStep,
        totalRawCost: totals.totalRawCost,
        effectiveProfit: totals.effectiveProfit,
        totalOfferedPrice: totals.totalOfferedPrice,
        itemCount: nextItems.length,
        items: nextItems,
        lastModifiedBy: agentMeta(agent),
        updatedAt: FieldValue.serverTimestamp(),
    });

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "calculation.update",
        resource: "proposals",
        resourceId: `${parsed.projectId}/calculations/${parsed.calculationId}`,
        summary: `Maliyet planı güncellendi: "${nextName}" (Yeni tutar: ₺${totals.totalOfferedPrice.toLocaleString("tr-TR")} · Yedek alındı)`,
        before: { name: prev.name, totalOfferedPrice: prev.totalOfferedPrice },
        after: { name: nextName, totalOfferedPrice: totals.totalOfferedPrice, revisionId },
    });

    return {
        id: parsed.calculationId,
        projectId: parsed.projectId,
        name: nextName,
        totals,
        backupRevisionId: revisionId,
    };
}

export async function listWorkItems(ownerUid: string, projectId: string) {
    const db = getAdminDb();
    const snap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("projects")
        .doc(projectId)
        .collection("invoiceWorkItems")
        .orderBy("number", "asc")
        .limit(200)
        .get();

    return snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
            id: docSnap.id,
            projectId,
            number: String(d.number || "01"),
            name: String(d.name || ""),
            description: String(d.description || ""),
            rawCost: Number(d.rawCost) || 0,
            canBeBilled: Boolean(d.canBeBilled),
            isConsultingFee: Boolean(d.isConsultingFee),
        };
    });
}

export async function createWorkItem(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = createWorkItemSchema.parse(rawPayload);
    const db = getAdminDb();
    const projRef = db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("projects")
        .doc(parsed.projectId);
    const projSnap = await projRef.get();
    if (!projSnap.exists) throw new ResourceNotFoundError("Belirtilen proje bulunamadı.");

    const existingSnap = await projRef.collection("invoiceWorkItems").get();
    const number = parsed.number || String(existingSnap.size + 1).padStart(2, "0");

    const docRef = await projRef.collection("invoiceWorkItems").add({
        projectId: parsed.projectId,
        number,
        name: parsed.name,
        description: parsed.description || "",
        rawCost: parsed.rawCost,
        canBeBilled: parsed.canBeBilled,
        isConsultingFee: Boolean(parsed.isConsultingFee),
        source: "hermes-agent",
        lastModifiedBy: agentMeta(agent),
        createdAt: FieldValue.serverTimestamp(),
    });

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "workItem.create",
        resource: "proposals",
        resourceId: `${parsed.projectId}/invoiceWorkItems/${docRef.id}`,
        summary: `Proje iş kalemi eklendi: "${parsed.name}" (Ham maliyet: ₺${parsed.rawCost.toLocaleString("tr-TR")})`,
        after: { id: docRef.id, name: parsed.name, rawCost: parsed.rawCost },
    });

    return { id: docRef.id, projectId: parsed.projectId, number, name: parsed.name, rawCost: parsed.rawCost };
}

export async function updateWorkItem(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = updateWorkItemSchema.parse(rawPayload);
    const db = getAdminDb();
    const itemRef = db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("projects")
        .doc(parsed.projectId)
        .collection("invoiceWorkItems")
        .doc(parsed.itemId);
    const snap = await itemRef.get();
    if (!snap.exists) throw new ResourceNotFoundError("Belirtilen iş kalemi bulunamadı.");

    const prev = snap.data() || {};
    const updates: Record<string, unknown> = {
        lastModifiedBy: agentMeta(agent),
        updatedAt: FieldValue.serverTimestamp(),
    };
    if (parsed.number !== undefined) updates.number = parsed.number;
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.description !== undefined) updates.description = parsed.description;
    if (parsed.rawCost !== undefined) updates.rawCost = parsed.rawCost;
    if (parsed.canBeBilled !== undefined) updates.canBeBilled = parsed.canBeBilled;
    if (parsed.isConsultingFee !== undefined) updates.isConsultingFee = parsed.isConsultingFee;

    await itemRef.update(updates);

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "workItem.update",
        resource: "proposals",
        resourceId: `${parsed.projectId}/invoiceWorkItems/${parsed.itemId}`,
        summary: `Proje iş kalemi güncellendi: "${parsed.name ?? prev.name}"`,
        before: { name: prev.name, rawCost: prev.rawCost },
        after: { name: parsed.name ?? prev.name, rawCost: parsed.rawCost ?? prev.rawCost },
    });

    return { id: parsed.itemId, projectId: parsed.projectId };
}

// ============================================================================
// 3. CONTRACTS (users/{uid}/contracts)
// ============================================================================

const contractInstallmentSchema = z
    .object({
        id: z.string().trim().min(1).max(64).optional(),
        orderLabel: z.string().trim().min(1).max(80),
        timing: z.string().trim().min(1).max(300),
        percentage: z.number().min(0).max(100),
    })
    .strict();

const contractScopeItemSchema = z
    .object({
        id: z.string().trim().min(1).max(64).optional(),
        no: z.string().trim().max(16).optional(),
        title: z.string().trim().min(1).max(250),
        description: z.string().max(2000).default(""),
        amount: z.number().min(0).max(1_000_000_000),
    })
    .strict();

const contractClientPatchSchema = z
    .object({
        type: z.enum(["individual", "corporate"]).optional(),
        name: z.string().trim().max(200).optional(),
        identityOrTaxNo: z.string().trim().max(40).optional(),
        taxOffice: z.string().trim().max(120).optional(),
        authorizedPerson: z.string().trim().max(160).optional(),
        address: z.string().trim().max(500).optional(),
        phone: z.string().trim().max(60).optional(),
        email: z.string().trim().max(200).optional(),
    })
    .strict();

export const createContractSchema = z
    .object({
        contractName: z.string().trim().min(1, "Sözleşme adı boş olamaz.").max(200),
        contractTitle: z.string().trim().max(240).optional(),
        contractCode: z.string().trim().max(80).optional(),
        contractDate: z.string().trim().max(32).optional(),
        projectName: z.string().trim().min(1, "Proje adı boş olamaz.").max(200),
        projectId: z.string().trim().max(128).optional(),
        proposalId: z.string().trim().max(128).optional(),
        proposalRef: z.string().trim().max(160).optional(),
        propertyAddress: z.string().trim().max(500).default(""),
        authorizedSigner: z.string().trim().max(160).optional(),
        client: z
            .object({
                type: z.enum(["individual", "corporate"]).default("individual"),
                name: z.string().trim().min(1, "Müşteri adı boş olamaz.").max(200),
                identityOrTaxNo: z.string().trim().max(40).default(""),
                taxOffice: z.string().trim().max(120).optional(),
                authorizedPerson: z.string().trim().max(160).optional(),
                address: z.string().trim().max(500).default(""),
                phone: z.string().trim().max(60).default(""),
                email: z.string().trim().max(200).optional(),
            })
            .strict(),
        items: z.array(contractScopeItemSchema).min(1, "En az 1 iş kapsamı kalemi gereklidir.").max(100),
        isInvoiced: z.boolean().default(true),
        contractKind: z.enum(CONTRACT_KIND_VALUES).default("main"),
        status: z.enum(CONTRACT_STATUS_VALUES).default("draft"),
        vatMode: z.enum(["excluded", "included"]).default("excluded"),
        vatRate: z.number().min(0).max(100).default(20),
        showItemPrices: z.boolean().default(false),
        showBankDetails: z.boolean().default(true),
        startWithinWorkDays: z.number().int().min(1).max(365).default(7),
        durationWorkDays: z.number().int().min(1).max(1000).default(28),
        installments: z.array(contractInstallmentSchema).min(1).max(12).optional(),
        extraWorkMarginPercent: z.number().min(0).max(100).default(30),
        warrantyYears: z.number().int().min(0).max(20).default(1),
        cancellationPenaltyPercent: z.number().min(0).max(100).default(15),
        stampTaxBearer: z.enum(["shared", "client", "contractor"]).default("shared"),
        allowPortfolioUsage: z.boolean().default(true),
        specialNotes: z.string().max(4000).optional(),
    })
    .strict();

export const updateContractSchema = z
    .object({
        id: z.string().trim().min(1).max(128),
        contractName: z.string().trim().min(1).max(200).optional(),
        contractTitle: z.string().trim().max(240).optional(),
        contractCode: z.string().trim().max(80).optional(),
        contractDate: z.string().trim().max(32).optional(),
        projectName: z.string().trim().min(1).max(200).optional(),
        projectId: z.string().trim().max(128).optional(),
        propertyAddress: z.string().trim().max(500).optional(),
        authorizedSigner: z.string().trim().max(160).optional(),
        client: contractClientPatchSchema.optional(),
        items: z.array(contractScopeItemSchema).min(1).max(100).optional(),
        isInvoiced: z.boolean().optional(),
        contractKind: z.enum(CONTRACT_KIND_VALUES).optional(),
        status: z.enum(CONTRACT_STATUS_VALUES).optional(),
        vatMode: z.enum(["excluded", "included"]).optional(),
        vatRate: z.number().min(0).max(100).optional(),
        showItemPrices: z.boolean().optional(),
        showBankDetails: z.boolean().optional(),
        startWithinWorkDays: z.number().int().min(1).max(365).optional(),
        durationWorkDays: z.number().int().min(1).max(1000).optional(),
        installments: z.array(contractInstallmentSchema).min(1).max(12).optional(),
        extraWorkMarginPercent: z.number().min(0).max(100).optional(),
        warrantyYears: z.number().int().min(0).max(20).optional(),
        cancellationPenaltyPercent: z.number().min(0).max(100).optional(),
        stampTaxBearer: z.enum(["shared", "client", "contractor"]).optional(),
        allowPortfolioUsage: z.boolean().optional(),
        specialNotes: z.string().max(4000).optional(),
    })
    .strict();

function computeContractTotals(params: {
    items: Array<{ amount: number }>;
    isInvoiced: boolean;
    vatMode: "excluded" | "included";
    vatRate: number;
    showItemPrices?: boolean;
    manualSubtotal?: number;
}) {
    const itemsSum = params.items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const rawSubtotal =
        !params.showItemPrices &&
        params.manualSubtotal !== undefined &&
        Number.isFinite(params.manualSubtotal)
            ? Math.max(0, params.manualSubtotal)
            : itemsSum;
    const netSubtotal =
        params.isInvoiced && params.vatMode === "included" && params.vatRate > 0
            ? rawSubtotal / (1 + params.vatRate / 100)
            : rawSubtotal;
    const grandTotal =
        params.isInvoiced && params.vatMode === "excluded"
            ? Math.round(rawSubtotal * (1 + params.vatRate / 100) * 100) / 100
            : Math.round(rawSubtotal * 100) / 100;
    return {
        rawSubtotal: Math.round(rawSubtotal * 100) / 100,
        subtotal: Math.round(netSubtotal * 100) / 100,
        grandTotal,
    };
}

function validateInstallmentsTotal(installments: Array<{ percentage: number }>) {
    const total = installments.reduce((sum, item) => sum + Number(item.percentage || 0), 0);
    if (Math.abs(total - 100) > 0.01) {
        throw new Error(
            `Ödeme taksitlerinin yüzdeleri toplamı tam %100 olmalıdır (şu an %${total}).`
        );
    }
}

export async function syncProjectAgreedPaymentFromContractsAdmin(
    ownerUid: string,
    projectId?: string
) {
    if (!projectId?.trim()) return;
    const cleanProjectId = projectId.trim();
    try {
        const db = getAdminDb();
        const projectRef = db
            .collection("users")
            .doc(ownerUid)
            .collection("projects")
            .doc(cleanProjectId);
        const projectSnap = await projectRef.get();
        if (!projectSnap.exists) return;

        const contractsSnap = await db
            .collection("users")
            .doc(ownerUid)
            .collection("contracts")
            .where("projectId", "==", cleanProjectId)
            .get();

        let signedTotal = 0;
        let signedCount = 0;

        for (const docSnap of contractsSnap.docs) {
            const raw = docSnap.data();
            const status = resolveContractStatus(raw.status ?? raw.data?.status);
            if (status === "signed") {
                signedCount += 1;
                const netSubtotal =
                    raw.subtotal !== undefined && Number.isFinite(Number(raw.subtotal))
                        ? Number(raw.subtotal)
                        : raw.data
                          ? computeContractFinancials(raw.data as RenovationContractData).subtotal
                          : Number(raw.grandTotal) || 0;
                signedTotal += netSubtotal;
            }
        }

        if (signedCount > 0) {
            await projectRef.update({
                agreedPayment: Math.round(signedTotal * 100) / 100,
                agreedPaymentSyncedFromContracts: true,
            });
        } else if (projectSnap.data()?.agreedPaymentSyncedFromContracts) {
            await projectRef.update({
                agreedPayment: 0,
                agreedPaymentSyncedFromContracts: false,
            });
        }
    } catch (error) {
        console.error("Admin agreedPayment sync error:", error);
    }
}

export async function listContracts(
    ownerUid: string,
    options?: { projectId?: string; status?: string; contractKind?: string }
) {
    const db = getAdminDb();
    const snap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("contracts")
        .orderBy("updatedAt", "desc")
        .limit(100)
        .get();

    let items = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        const netSubtotal =
            d.subtotal !== undefined && Number.isFinite(Number(d.subtotal))
                ? Number(d.subtotal)
                : d.data
                  ? computeContractFinancials(d.data as RenovationContractData).subtotal
                  : Number(d.grandTotal) || 0;
        return {
            id: docSnap.id,
            contractName: String(d.contractName || "İsimsiz Sözleşme"),
            contractCode: String(d.contractCode || ""),
            contractDate: String(d.contractDate || ""),
            projectName: String(d.projectName || ""),
            clientName: String(d.clientName || d.data?.client?.name || ""),
            projectId: String(d.projectId || ""),
            proposalId: String(d.proposalId || ""),
            subtotal: netSubtotal,
            grandTotal: Number(d.grandTotal) || 0,
            isInvoiced: Boolean(d.isInvoiced),
            contractKind: resolveContractKind(d.contractKind ?? d.data?.contractKind),
            status: resolveContractStatus(d.status ?? d.data?.status),
            updatedAt: toIso(d.updatedAt),
            createdAt: toIso(d.createdAt),
        };
    });

    if (options?.projectId) {
        items = items.filter((c) => c.projectId === options.projectId);
    }
    if (options?.status) {
        items = items.filter((c) => c.status === options.status);
    }
    if (options?.contractKind) {
        items = items.filter((c) => c.contractKind === options.contractKind);
    }
    return items;
}

export async function getContract(ownerUid: string, contractId: string) {
    const db = getAdminDb();
    const docSnap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("contracts")
        .doc(contractId)
        .get();

    if (!docSnap.exists) {
        throw new ResourceNotFoundError("Belirtilen sözleşme bulunamadı.");
    }

    const d = docSnap.data() || {};
    return {
        id: docSnap.id,
        contractName: String(d.contractName || "İsimsiz Sözleşme"),
        contractCode: String(d.contractCode || ""),
        contractDate: String(d.contractDate || ""),
        projectName: String(d.projectName || ""),
        clientName: String(d.clientName || d.data?.client?.name || ""),
        projectId: String(d.projectId || ""),
        proposalId: String(d.proposalId || ""),
        grandTotal: Number(d.grandTotal) || 0,
        isInvoiced: Boolean(d.isInvoiced),
        contractKind: resolveContractKind(d.contractKind ?? d.data?.contractKind),
        status: resolveContractStatus(d.status ?? d.data?.status),
        data: d.data || null,
        updatedAt: toIso(d.updatedAt),
        createdAt: toIso(d.createdAt),
    };
}

export async function createContract(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = createContractSchema.parse(rawPayload);
    const db = getAdminDb();

    const defaultInstallments = [
        { id: "inst_1", orderLabel: "1. ÖDEME", timing: "Sözleşme imzası ile birlikte (Peşinat)", percentage: 50 },
        { id: "inst_2", orderLabel: "2. ÖDEME", timing: "İşlerin ara tesliminde", percentage: 30 },
        { id: "inst_3", orderLabel: "3. ÖDEME", timing: "Kesin kabul ve teslimde", percentage: 20 },
    ];

    const installments = (parsed.installments || defaultInstallments).map((inst, idx) => ({
        id: inst.id || `inst_${idx + 1}`,
        orderLabel: inst.orderLabel,
        timing: inst.timing,
        percentage: inst.percentage,
    }));
    validateInstallmentsTotal(installments);

    const normalizedItems = parsed.items.map((item, idx) => ({
        id: item.id || `scope_${idx + 1}`,
        no: String(idx + 1).padStart(2, "0"),
        title: item.title,
        description: item.description || "",
        amount: Number(item.amount) || 0,
    }));

    const { subtotal, grandTotal } = computeContractTotals({
        items: normalizedItems,
        isInvoiced: parsed.isInvoiced,
        vatMode: parsed.vatMode,
        vatRate: parsed.vatRate,
    });

    const contractData: RenovationContractData = cleanUndefined({
        projectId: parsed.projectId,
        proposalId: parsed.proposalId,
        proposalRef: parsed.proposalRef,
        contractTitle: parsed.contractTitle || "ANAHTAR TESLİM TADİLAT VE UYGULAMA SÖZLEŞMESİ",
        contractName: parsed.contractName,
        contractCode: parsed.contractCode || "",
        contractDate: parsed.contractDate || todayTrDate(),
        projectName: parsed.projectName,
        propertyAddress: parsed.propertyAddress,
        authorizedSigner: parsed.authorizedSigner,
        client: parsed.client,
        items: normalizedItems,
        subtotal,
        isInvoiced: parsed.isInvoiced,
        contractKind: parsed.contractKind,
        status: parsed.status,
        vatMode: parsed.vatMode,
        vatRate: parsed.vatRate,
        showItemPrices: parsed.showItemPrices,
        showBankDetails: parsed.isInvoiced ? true : parsed.showBankDetails,
        startWithinWorkDays: parsed.startWithinWorkDays,
        durationWorkDays: parsed.durationWorkDays,
        installments,
        extraWorkMarginPercent: parsed.extraWorkMarginPercent,
        warrantyYears: parsed.warrantyYears,
        cancellationPenaltyPercent: parsed.cancellationPenaltyPercent,
        stampTaxBearer: parsed.stampTaxBearer,
        allowPortfolioUsage: parsed.allowPortfolioUsage,
        specialNotes: parsed.specialNotes,
    });

    const docRef = await db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("contracts")
        .add({
            contractName: contractData.contractName,
            contractCode: contractData.contractCode,
            contractDate: contractData.contractDate,
            projectName: contractData.projectName,
            clientName: contractData.client.name,
            projectId: parsed.projectId || "",
            proposalId: parsed.proposalId || "",
            subtotal,
            grandTotal,
            isInvoiced: contractData.isInvoiced,
            contractKind: parsed.contractKind,
            status: parsed.status,
            googleDocId: "",
            googleDocUrl: "",
            data: contractData,
            source: "hermes-agent",
            lastModifiedBy: agentMeta(agent),
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
        });

    if (parsed.projectId) {
        await syncProjectAgreedPaymentFromContractsAdmin(agent.ownerUid, parsed.projectId);
    }

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "contract.create",
        resource: "contracts",
        resourceId: docRef.id,
        summary: `Yeni sözleşme oluşturuldu: "${contractData.contractName}" (Toplam: ₺${grandTotal.toLocaleString("tr-TR")})`,
        after: { id: docRef.id, contractName: contractData.contractName, grandTotal },
    });

    return {
        id: docRef.id,
        contractName: contractData.contractName,
        subtotal,
        grandTotal,
    };
}

export async function updateContract(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = updateContractSchema.parse(rawPayload);
    const db = getAdminDb();
    const docPath = `users/${agent.ownerUid}/contracts/${parsed.id}`;
    const docRef = db.doc(docPath);
    const snap = await docRef.get();
    if (!snap.exists) throw new ResourceNotFoundError("Belirtilen sözleşme bulunamadı.");

    const prev = snap.data() || {};
    const prevData = (prev.data || {}) as RenovationContractData;

    // Validate installments BEFORE saving backup or writing
    const nextInstallments = parsed.installments
        ? parsed.installments.map((inst, idx) => ({
              id: inst.id || `inst_${idx + 1}`,
              orderLabel: inst.orderLabel,
              timing: inst.timing,
              percentage: inst.percentage,
          }))
        : prevData.installments || [];
    if (nextInstallments.length > 0) {
        validateInstallmentsTotal(nextInstallments);
    }

    // Automatic pre-update backup snapshot
    const revisionId = await saveAgentRevision({
        ownerUid: agent.ownerUid,
        entityType: "contract",
        documentPath: docPath,
        documentId: parsed.id,
        projectId: prev.projectId ? String(prev.projectId) : null,
        title: String(prev.contractName || "Sözleşme"),
        summary: `Sözleşme güncellenmeden önce otomatik yedek alındı (Önceki toplam: ₺${Number(prev.grandTotal || 0).toLocaleString("tr-TR")})`,
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        previousData: prev,
    });

    const nextItems = parsed.items
        ? parsed.items.map((item, idx) => ({
              id: item.id || `scope_${idx + 1}`,
              no: String(idx + 1).padStart(2, "0"),
              title: item.title,
              description: item.description || "",
              amount: Number(item.amount) || 0,
          }))
        : prevData.items || [];

    const nextIsInvoiced = parsed.isInvoiced ?? Boolean(prev.isInvoiced ?? prevData.isInvoiced ?? true);
    const nextContractKind = parsed.contractKind ?? resolveContractKind(prev.contractKind ?? prevData.contractKind);
    const nextStatus = parsed.status ?? resolveContractStatus(prev.status ?? prevData.status);
    const previousProjectId = String(prev.projectId || prevData.projectId || "");
    const nextProjectId = parsed.projectId !== undefined ? parsed.projectId : previousProjectId;
    const nextVatMode = parsed.vatMode ?? prevData.vatMode ?? "excluded";
    const nextVatRate = parsed.vatRate ?? (Number(prevData.vatRate) || 20);
    const nextShowItemPrices = parsed.showItemPrices ?? Boolean(prevData.showItemPrices);

    const { rawSubtotal, subtotal, grandTotal } = computeContractTotals({
        items: nextItems,
        isInvoiced: nextIsInvoiced,
        vatMode: nextVatMode,
        vatRate: nextVatRate,
        showItemPrices: nextShowItemPrices,
        manualSubtotal:
            !nextShowItemPrices && !parsed.items && Number.isFinite(Number(prevData.subtotal))
                ? Number(prevData.subtotal)
                : undefined,
    });

    const mergedClient = cleanUndefined({
        ...(prevData.client || {
            type: "individual",
            name: String(prev.clientName || ""),
            identityOrTaxNo: "",
            address: "",
            phone: "",
        }),
        ...(parsed.client || {}),
    });

    const mergedData: RenovationContractData = cleanUndefined({
        ...prevData,
        contractName: parsed.contractName ?? prevData.contractName ?? String(prev.contractName || ""),
        contractTitle: parsed.contractTitle ?? prevData.contractTitle,
        contractCode: parsed.contractCode ?? prevData.contractCode ?? String(prev.contractCode || ""),
        contractDate: parsed.contractDate ?? prevData.contractDate ?? String(prev.contractDate || ""),
        projectName: parsed.projectName ?? prevData.projectName ?? String(prev.projectName || ""),
        projectId: nextProjectId,
        propertyAddress: parsed.propertyAddress ?? prevData.propertyAddress ?? "",
        authorizedSigner: parsed.authorizedSigner ?? prevData.authorizedSigner,
        client: mergedClient,
        items: nextItems,
        subtotal: rawSubtotal,
        isInvoiced: nextIsInvoiced,
        contractKind: nextContractKind,
        status: nextStatus,
        vatMode: nextVatMode,
        vatRate: nextVatRate,
        showItemPrices: nextShowItemPrices,
        showBankDetails: nextIsInvoiced
            ? true
            : (parsed.showBankDetails ?? Boolean(prevData.showBankDetails)),
        startWithinWorkDays: parsed.startWithinWorkDays ?? (Number(prevData.startWithinWorkDays) || 7),
        durationWorkDays: parsed.durationWorkDays ?? (Number(prevData.durationWorkDays) || 28),
        installments: nextInstallments,
        extraWorkMarginPercent:
            parsed.extraWorkMarginPercent ?? (Number(prevData.extraWorkMarginPercent) || 30),
        warrantyYears: parsed.warrantyYears ?? (Number(prevData.warrantyYears) || 1),
        cancellationPenaltyPercent:
            parsed.cancellationPenaltyPercent ?? (Number(prevData.cancellationPenaltyPercent) || 15),
        stampTaxBearer: parsed.stampTaxBearer ?? prevData.stampTaxBearer ?? "shared",
        allowPortfolioUsage: parsed.allowPortfolioUsage ?? Boolean(prevData.allowPortfolioUsage ?? true),
        specialNotes: parsed.specialNotes ?? prevData.specialNotes,
        // Preserve Google Docs link untouched
        googleDocId: prevData.googleDocId || (prev.googleDocId ? String(prev.googleDocId) : undefined),
        googleDocUrl: prevData.googleDocUrl || (prev.googleDocUrl ? String(prev.googleDocUrl) : undefined),
    });

    await docRef.update({
        contractName: mergedData.contractName,
        contractCode: mergedData.contractCode,
        contractDate: mergedData.contractDate,
        projectName: mergedData.projectName,
        projectId: nextProjectId,
        clientName: mergedData.client.name,
        subtotal,
        grandTotal,
        isInvoiced: nextIsInvoiced,
        contractKind: nextContractKind,
        status: nextStatus,
        data: mergedData,
        lastModifiedBy: agentMeta(agent),
        updatedAt: FieldValue.serverTimestamp(),
    });

    if (previousProjectId && previousProjectId !== nextProjectId) {
        await syncProjectAgreedPaymentFromContractsAdmin(agent.ownerUid, previousProjectId);
    }
    if (nextProjectId) {
        await syncProjectAgreedPaymentFromContractsAdmin(agent.ownerUid, nextProjectId);
    }

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "contract.update",
        resource: "contracts",
        resourceId: parsed.id,
        summary: `Sözleşme güncellendi: "${mergedData.contractName}" (Yeni toplam: ₺${grandTotal.toLocaleString("tr-TR")} · Yedek alındı)`,
        before: { contractName: prev.contractName, grandTotal: prev.grandTotal },
        after: { contractName: mergedData.contractName, grandTotal, revisionId },
    });

    return {
        id: parsed.id,
        contractName: mergedData.contractName,
        subtotal,
        grandTotal,
        backupRevisionId: revisionId,
    };
}

// ============================================================================
// 4. FINANCE (users/{uid}/finances + project totals sync)
// ============================================================================

export const createFinanceSchema = z
    .object({
        date: z.string().regex(DATE_REGEX, "Tarih YYYY-MM-DD formatında olmalıdır.").optional(),
        transactionType: z.enum(["Income", "Expense"]).optional(),
        category: z.string().trim().min(1).max(80).default("General"),
        explanation: z.string().trim().min(1, "Açıklama boş olamaz.").max(400),
        income: z.number().min(0).max(1_000_000_000).default(0),
        expense: z.number().min(0).max(1_000_000_000).default(0),
        paymentMethod: z.string().trim().max(80).default("Bank Transfer"),
        status: z.enum(["Completed", "Pending", "Cancelled"]).default("Completed"),
        projectId: z.string().trim().max(128).optional(),
    })
    .strict()
    .refine((d) => d.income > 0 || d.expense > 0, {
        message: "Gelir (income) veya gider (expense) tutarından biri 0'dan büyük olmalıdır.",
    });

export const updateFinanceSchema = z
    .object({
        id: z.string().trim().min(1).max(128),
        date: z.string().regex(DATE_REGEX, "Tarih YYYY-MM-DD formatında olmalıdır.").optional(),
        transactionType: z.enum(["Income", "Expense"]).optional(),
        category: z.string().trim().min(1).max(80).optional(),
        explanation: z.string().trim().min(1).max(400).optional(),
        income: z.number().min(0).max(1_000_000_000).optional(),
        expense: z.number().min(0).max(1_000_000_000).optional(),
        paymentMethod: z.string().trim().max(80).optional(),
        status: z.enum(["Completed", "Pending", "Cancelled"]).optional(),
        projectId: z.string().trim().max(128).optional(),
    })
    .strict();

export async function syncProjectFinanceTotalsAdmin(ownerUid: string, projectIdOrName?: string) {
    if (!projectIdOrName?.trim()) return;
    try {
        const db = getAdminDb();
        const trimmed = projectIdOrName.trim();
        const projectsRef = db.collection("users").doc(ownerUid).collection("projects");

        let targetProjectId: string | null = null;
        let targetProjectName = "";

        const directSnap = await projectsRef.doc(trimmed).get();
        if (directSnap.exists) {
            targetProjectId = directSnap.id;
            targetProjectName = String(directSnap.data()?.name || "");
        } else {
            const byName = await projectsRef.where("name", "==", trimmed).limit(1).get();
            if (!byName.empty) {
                targetProjectId = byName.docs[0].id;
                targetProjectName = String(byName.docs[0].data().name || "");
            }
        }

        if (!targetProjectId) return;

        const finSnap = await db
            .collection("users")
            .doc(ownerUid)
            .collection("finances")
            .where("catagory", "==", "Project")
            .get();

        let totalReceived = 0;
        let totalSpent = 0;

        for (const docSnap of finSnap.docs) {
            const d = docSnap.data();
            if (!isRealizedFinanceStatus(d.status)) continue;

            const matchesId = d.projectId && d.projectId === targetProjectId;
            const matchesName =
                d.explanation &&
                String(d.explanation).trim().toLowerCase() ===
                    targetProjectName.trim().toLowerCase();

            if (matchesId || matchesName) {
                totalReceived += Number(d.income) || 0;
                totalSpent += Number(d.expense) || 0;
            }
        }

        await projectsRef.doc(targetProjectId).update({
            totalMoneyReceived: totalReceived,
            totalMoneySpent: totalSpent,
        });
    } catch (error) {
        console.error("Admin project finance sync error:", error);
    }
}

export async function listFinances(
    ownerUid: string,
    options?: {
        fromDate?: string;
        toDate?: string;
        category?: string;
        status?: string;
        projectId?: string;
        limit?: number;
    }
) {
    const db = getAdminDb();
    const limit = Math.min(Math.max(1, options?.limit ?? 150), 300);
    const snap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("finances")
        .orderBy("createdAt", "desc")
        .limit(limit)
        .get();

    let records = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        const income = Number(d.income) || 0;
        const expense = Number(d.expense) || 0;
        const createdAtIso = toIso(d.createdAt);
        const date =
            typeof d.date === "string" && d.date
                ? d.date
                : createdAtIso
                  ? createdAtIso.slice(0, 10)
                  : "";
        return {
            id: docSnap.id,
            date,
            transactionType: String(d.transactionType || (income >= expense ? "Income" : "Expense")),
            category: String(d.catagory ?? d.category ?? "General"),
            explanation: String(d.explanation || ""),
            income,
            expense,
            summary: d.summary !== undefined ? Number(d.summary) : income - expense,
            paymentMethod: String(d.paymentMethod || "Bank Transfer"),
            status: String(d.status || "Completed"),
            projectId: String(d.projectId || ""),
            createdAt: createdAtIso,
        };
    });

    if (options?.fromDate && DATE_REGEX.test(options.fromDate)) {
        records = records.filter((r) => r.date >= options.fromDate!);
    }
    if (options?.toDate && DATE_REGEX.test(options.toDate)) {
        records = records.filter((r) => r.date <= options.toDate!);
    }
    if (options?.category) {
        const c = options.category.trim().toLowerCase();
        records = records.filter((r) => r.category.toLowerCase() === c);
    }
    if (options?.status) {
        const s = options.status.trim().toLowerCase();
        records = records.filter((r) => r.status.toLowerCase() === s);
    }
    if (options?.projectId) {
        records = records.filter((r) => r.projectId === options.projectId);
    }

    const realized = records.filter((r) => isRealizedFinanceStatus(r.status));
    const realizedIncome = realized.reduce((acc, r) => acc + r.income, 0);
    const realizedExpense = realized.reduce((acc, r) => acc + r.expense, 0);

    return {
        count: records.length,
        summary: {
            realizedIncome,
            realizedExpense,
            realizedNet: realizedIncome - realizedExpense,
        },
        records,
    };
}

export async function createFinance(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = createFinanceSchema.parse(rawPayload);
    const db = getAdminDb();

    const date = parsed.date || todayYmd();
    const transactionType =
        parsed.transactionType || (parsed.income >= parsed.expense ? "Income" : "Expense");
    const summary = parsed.income - parsed.expense;

    // Keep exact existing Firestore field name `catagory` for full UI compatibility
    const docRef = await db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("finances")
        .add({
            date,
            transactionType,
            catagory: parsed.category,
            explanation: parsed.explanation,
            income: parsed.income,
            expense: parsed.expense,
            paymentMethod: parsed.paymentMethod,
            status: parsed.status,
            summary,
            projectId: parsed.projectId || "",
            source: "hermes-agent",
            lastModifiedBy: agentMeta(agent),
            createdAt: FieldValue.serverTimestamp(),
        });

    if (parsed.category === "Project") {
        await syncProjectFinanceTotalsAdmin(
            agent.ownerUid,
            parsed.projectId || parsed.explanation
        );
    }

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "finance.create",
        resource: "finance",
        resourceId: docRef.id,
        summary: `Finans kaydı eklendi (${date}): "${parsed.explanation}" (${transactionType === "Income" ? `+₺${parsed.income.toLocaleString("tr-TR")}` : `-₺${parsed.expense.toLocaleString("tr-TR")}`} · ${parsed.status})`,
        after: { id: docRef.id, date, category: parsed.category, income: parsed.income, expense: parsed.expense, status: parsed.status },
    });

    return {
        id: docRef.id,
        date,
        transactionType,
        category: parsed.category,
        income: parsed.income,
        expense: parsed.expense,
        summary,
        status: parsed.status,
    };
}

export async function updateFinance(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = updateFinanceSchema.parse(rawPayload);
    const db = getAdminDb();
    const docPath = `users/${agent.ownerUid}/finances/${parsed.id}`;
    const docRef = db.doc(docPath);
    const snap = await docRef.get();
    if (!snap.exists) throw new ResourceNotFoundError("Belirtilen finans kaydı bulunamadı.");

    const prev = snap.data() || {};

    // Automatic pre-update backup snapshot
    const prevIncome = Number(prev.income) || 0;
    const prevExpense = Number(prev.expense) || 0;
    const revisionId = await saveAgentRevision({
        ownerUid: agent.ownerUid,
        entityType: "finance",
        documentPath: docPath,
        documentId: parsed.id,
        projectId: prev.projectId ? String(prev.projectId) : null,
        title: String(prev.explanation || "Finans Kaydı"),
        summary: `Finans kaydı güncellenmeden önce otomatik yedek alındı (Önceki: ${prevIncome >= prevExpense ? `+₺${prevIncome.toLocaleString("tr-TR")}` : `-₺${prevExpense.toLocaleString("tr-TR")}`} · ${prev.status || "Completed"})`,
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        previousData: prev,
    });

    const nextIncome = parsed.income ?? prevIncome;
    const nextExpense = parsed.expense ?? prevExpense;
    const nextSummary = nextIncome - nextExpense;
    const nextCategory = parsed.category ?? String(prev.catagory ?? prev.category ?? "General");
    const nextExplanation = parsed.explanation ?? String(prev.explanation || "");
    const nextProjectId = parsed.projectId ?? String(prev.projectId || "");
    const nextStatus = parsed.status ?? String(prev.status || "Completed");

    const updates: Record<string, unknown> = {
        income: nextIncome,
        expense: nextExpense,
        summary: nextSummary,
        lastModifiedBy: agentMeta(agent),
        updatedAt: FieldValue.serverTimestamp(),
    };
    if (parsed.date !== undefined) updates.date = parsed.date;
    if (parsed.transactionType !== undefined) updates.transactionType = parsed.transactionType;
    if (parsed.category !== undefined) updates.catagory = parsed.category;
    if (parsed.explanation !== undefined) updates.explanation = parsed.explanation;
    if (parsed.paymentMethod !== undefined) updates.paymentMethod = parsed.paymentMethod;
    if (parsed.status !== undefined) updates.status = parsed.status;
    if (parsed.projectId !== undefined) updates.projectId = parsed.projectId;

    await docRef.update(updates);

    if (prev.catagory === "Project" || nextCategory === "Project") {
        await syncProjectFinanceTotalsAdmin(agent.ownerUid, prev.projectId || prev.explanation);
        await syncProjectFinanceTotalsAdmin(agent.ownerUid, nextProjectId || nextExplanation);
    }

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "finance.update",
        resource: "finance",
        resourceId: parsed.id,
        summary: `Finans kaydı güncellendi: "${nextExplanation}" (Durum: ${nextStatus} · Yedek alındı)`,
        before: { income: prev.income, expense: prev.expense, status: prev.status },
        after: { income: nextIncome, expense: nextExpense, status: nextStatus, revisionId },
    });

    return {
        id: parsed.id,
        income: nextIncome,
        expense: nextExpense,
        summary: nextSummary,
        status: nextStatus,
        backupRevisionId: revisionId,
    };
}

// ============================================================================
// 5. CONTACTS (users/{uid}/contacts — multi-phone, multi-email, auto-backup)
// ============================================================================

const contactPhoneInputSchema = z
    .object({
        id: z.string().trim().max(64).optional(),
        number: z.string().trim().min(1, "Telefon numarası boş olamaz.").max(60),
        label: z.string().trim().max(60).optional(),
        isPrimary: z.boolean().optional(),
    })
    .strict();

const contactEmailInputSchema = z
    .object({
        id: z.string().trim().max(64).optional(),
        address: z.string().trim().email("Geçerli bir e-posta adresi girilmelidir.").max(200),
        label: z.string().trim().max(60).optional(),
        isPrimary: z.boolean().optional(),
        receiveAutoMails: z.boolean().optional(),
    })
    .strict();

export const createContactSchema = z
    .object({
        name: z.string().trim().min(1, "Kişi veya kurum adı boş olamaz.").max(200),
        type: z.enum(CONTACT_TYPE_VALUES).default("individual"),
        role: z.enum(CONTACT_ROLE_VALUES).default("client"),
        phone: z.string().trim().max(60).optional(),
        phones: z.array(contactPhoneInputSchema).max(20).optional(),
        email: z.string().trim().email("Geçerli bir e-posta adresi girilmelidir.").max(200).optional(),
        emails: z.array(contactEmailInputSchema).max(20).optional(),
        address: z.string().trim().max(500).default(""),
        identityOrTaxNo: z.string().trim().max(40).default(""),
        taxOffice: z.string().trim().max(120).default(""),
        authorizedPerson: z.string().trim().max(160).default(""),
        notes: z.string().trim().max(4000).default(""),
    })
    .strict();

export const updateContactSchema = z
    .object({
        id: z.string().trim().min(1).max(128),
        name: z.string().trim().min(1).max(200).optional(),
        type: z.enum(CONTACT_TYPE_VALUES).optional(),
        role: z.enum(CONTACT_ROLE_VALUES).optional(),
        phone: z.string().trim().max(60).optional(),
        phones: z.array(contactPhoneInputSchema).max(20).optional(),
        email: z.string().trim().email("Geçerli bir e-posta adresi girilmelidir.").max(200).optional(),
        emails: z.array(contactEmailInputSchema).max(20).optional(),
        address: z.string().trim().max(500).optional(),
        identityOrTaxNo: z.string().trim().max(40).optional(),
        taxOffice: z.string().trim().max(120).optional(),
        authorizedPerson: z.string().trim().max(160).optional(),
        notes: z.string().trim().max(4000).optional(),
    })
    .strict()
    .refine(
        (d) =>
            d.name !== undefined ||
            d.type !== undefined ||
            d.role !== undefined ||
            d.phone !== undefined ||
            d.phones !== undefined ||
            d.email !== undefined ||
            d.emails !== undefined ||
            d.address !== undefined ||
            d.identityOrTaxNo !== undefined ||
            d.taxOffice !== undefined ||
            d.authorizedPerson !== undefined ||
            d.notes !== undefined,
        { message: "Güncellenecek en az bir kişi alanı gönderilmelidir." }
    );

function mapAdminContactDoc(id: string, d: Record<string, unknown>) {
    const rawPhones: ContactPhone[] = Array.isArray(d.phones)
        ? (d.phones as ContactPhone[])
        : typeof d.phone === "string" && d.phone.trim()
          ? [{ id: "phone_1", number: d.phone.trim(), label: "", isPrimary: true }]
          : [];
    const phones = normalizeContactPhones(rawPhones);
    const primaryPhone = phones.find((p) => p.isPrimary)?.number || phones[0]?.number || "";

    const rawEmails: ContactEmail[] = Array.isArray(d.emails)
        ? (d.emails as ContactEmail[])
        : typeof d.email === "string" && d.email.trim()
          ? [{ id: "email_1", address: d.email.trim(), label: "", isPrimary: true, receiveAutoMails: true }]
          : [];
    const emails = normalizeContactEmails(rawEmails);
    const primaryEmail = emails.find((e) => e.isPrimary)?.address || emails[0]?.address || "";

    const type = resolveContactType(d.type);

    return {
        id,
        name: String(d.name || "İsimsiz Kişi"),
        type,
        role: resolveContactRole(d.role),
        phone: primaryPhone,
        phones,
        primaryEmail,
        emails,
        address: String(d.address || ""),
        identityOrTaxNo: String(d.identityOrTaxNo || ""),
        taxOffice: type === "corporate" ? String(d.taxOffice || "") : "",
        authorizedPerson: type === "corporate" ? String(d.authorizedPerson || "") : "",
        notes: String(d.notes || ""),
        createdAt: toIso(d.createdAt),
        updatedAt: toIso(d.updatedAt),
    };
}

export async function listContacts(
    ownerUid: string,
    options?: { type?: string; role?: string; search?: string }
) {
    const db = getAdminDb();
    const snap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("contacts")
        .limit(300)
        .get();

    let items = snap.docs
        .map((docSnap) => mapAdminContactDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => a.name.localeCompare(b.name, "tr-TR", { sensitivity: "base" }));

    if (options?.type) {
        items = items.filter((c) => c.type === options.type);
    }
    if (options?.role) {
        items = items.filter((c) => c.role === options.role);
    }
    if (options?.search && options.search.trim()) {
        const q = options.search.trim().toLocaleLowerCase("tr-TR");
        items = items.filter((c) => {
            const haystack = [
                c.name,
                c.phone,
                ...c.phones.map((p) => `${p.number} ${p.label || ""}`),
                ...c.emails.map((e) => `${e.address} ${e.label || ""}`),
                c.address,
                c.identityOrTaxNo,
                c.taxOffice,
                c.authorizedPerson,
                c.notes,
            ]
                .join(" ")
                .toLocaleLowerCase("tr-TR");
            return haystack.includes(q);
        });
    }

    return items;
}

export async function getContact(ownerUid: string, contactId: string) {
    const db = getAdminDb();
    const docSnap = await db
        .collection("users")
        .doc(ownerUid)
        .collection("contacts")
        .doc(contactId)
        .get();

    if (!docSnap.exists) {
        throw new ResourceNotFoundError("Belirtilen kişi bulunamadı.");
    }

    const contact = mapAdminContactDoc(docSnap.id, docSnap.data() || {});

    // Also include projects linked to this contact
    const projectsCol = db.collection("users").doc(ownerUid).collection("projects");
    const [arraySnap, legacySnap] = await Promise.all([
        projectsCol.where("contactIds", "array-contains", contactId).get(),
        projectsCol.where("contactId", "==", contactId).get(),
    ]);
    const projMap = new Map<string, Record<string, unknown>>();
    for (const p of [...arraySnap.docs, ...legacySnap.docs]) {
        if (!projMap.has(p.id)) {
            const pd = p.data();
            projMap.set(p.id, {
                id: p.id,
                name: String(pd.name || "İsimsiz Proje"),
                stage: resolveProjectStage(pd.stage, Boolean(pd.isComplete)),
                agreedPayment: Number(pd.agreedPayment) || 0,
            });
        }
    }

    return {
        contact,
        linkedProjects: Array.from(projMap.values()),
    };
}

export async function createContact(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = createContactSchema.parse(rawPayload);
    const db = getAdminDb();

    const phonesInput: ContactPhone[] =
        parsed.phones && parsed.phones.length > 0
            ? parsed.phones.map((p, idx) => ({
                  id: p.id || `phone_${idx + 1}`,
                  number: p.number,
                  label: p.label || "",
                  isPrimary: Boolean(p.isPrimary),
              }))
            : parsed.phone
              ? [{ id: "phone_1", number: parsed.phone, label: "", isPrimary: true }]
              : [];
    const normalizedPhones = normalizeContactPhones(phonesInput);
    const primaryPhone =
        normalizedPhones.find((p) => p.isPrimary)?.number || normalizedPhones[0]?.number || "";

    const emailsInput: ContactEmail[] =
        parsed.emails && parsed.emails.length > 0
            ? parsed.emails.map((e, idx) => ({
                  id: e.id || `email_${idx + 1}`,
                  address: e.address,
                  label: e.label || "",
                  isPrimary: Boolean(e.isPrimary),
                  receiveAutoMails: e.receiveAutoMails ?? true,
              }))
            : parsed.email
              ? [{ id: "email_1", address: parsed.email, label: "", isPrimary: true, receiveAutoMails: true }]
              : [];
    const normalizedEmails = normalizeContactEmails(emailsInput);

    const docData = {
        type: parsed.type,
        role: parsed.role,
        name: parsed.name,
        phone: primaryPhone,
        phones: normalizedPhones,
        emails: normalizedEmails,
        address: parsed.address,
        identityOrTaxNo: parsed.identityOrTaxNo,
        taxOffice: parsed.type === "corporate" ? parsed.taxOffice : "",
        authorizedPerson: parsed.type === "corporate" ? parsed.authorizedPerson : "",
        notes: parsed.notes,
        source: "hermes-agent",
        lastModifiedBy: agentMeta(agent),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
    };

    const docRef = await db
        .collection("users")
        .doc(agent.ownerUid)
        .collection("contacts")
        .add(docData);

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "contact.create",
        resource: "contacts",
        resourceId: docRef.id,
        summary: `Yeni kişi oluşturuldu: "${parsed.name}" (${parsed.type === "corporate" ? "Kurumsal" : "Bireysel"})`,
        after: { id: docRef.id, name: parsed.name, type: parsed.type, role: parsed.role },
    });

    return {
        id: docRef.id,
        contact: mapAdminContactDoc(docRef.id, docData),
    };
}

export async function updateContact(agent: AuthenticatedAgentContext, rawPayload: unknown) {
    const parsed = updateContactSchema.parse(rawPayload);
    const db = getAdminDb();
    const docPath = `users/${agent.ownerUid}/contacts/${parsed.id}`;
    const docRef = db.doc(docPath);
    const snap = await docRef.get();
    if (!snap.exists) throw new ResourceNotFoundError("Belirtilen kişi bulunamadı.");

    const prev = snap.data() || {};

    // Automatic pre-update backup snapshot
    const revisionId = await saveAgentRevision({
        ownerUid: agent.ownerUid,
        entityType: "contact",
        documentPath: docPath,
        documentId: parsed.id,
        projectId: null,
        title: String(prev.name || "Kişi"),
        summary: `Kişi kaydı güncellenmeden önce otomatik yedek alındı (${prev.type === "corporate" ? "Kurumsal" : "Bireysel"})`,
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        previousData: prev,
    });

    const nextType = parsed.type ?? resolveContactType(prev.type);
    const updates: Record<string, unknown> = {
        lastModifiedBy: agentMeta(agent),
        updatedAt: FieldValue.serverTimestamp(),
    };

    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.type !== undefined) {
        updates.type = nextType;
        if (nextType === "individual") {
            updates.taxOffice = "";
            updates.authorizedPerson = "";
        }
    }
    if (parsed.role !== undefined) updates.role = parsed.role;

    if (parsed.phones !== undefined) {
        const normalizedPhones = normalizeContactPhones(
            parsed.phones.map((p, idx) => ({
                id: p.id || `phone_${idx + 1}`,
                number: p.number,
                label: p.label || "",
                isPrimary: Boolean(p.isPrimary),
            }))
        );
        updates.phones = normalizedPhones;
        updates.phone =
            normalizedPhones.find((p) => p.isPrimary)?.number || normalizedPhones[0]?.number || "";
    } else if (parsed.phone !== undefined) {
        const normalizedPhones = parsed.phone
            ? [{ id: "phone_1", number: parsed.phone, label: "", isPrimary: true }]
            : [];
        updates.phones = normalizedPhones;
        updates.phone = parsed.phone;
    }

    if (parsed.emails !== undefined) {
        updates.emails = normalizeContactEmails(
            parsed.emails.map((e, idx) => ({
                id: e.id || `email_${idx + 1}`,
                address: e.address,
                label: e.label || "",
                isPrimary: Boolean(e.isPrimary),
                receiveAutoMails: e.receiveAutoMails ?? true,
            }))
        );
    } else if (parsed.email !== undefined) {
        updates.emails = [
            { id: "email_1", address: parsed.email, label: "", isPrimary: true, receiveAutoMails: true },
        ];
    }

    if (parsed.address !== undefined) updates.address = parsed.address;
    if (parsed.identityOrTaxNo !== undefined) updates.identityOrTaxNo = parsed.identityOrTaxNo;
    if (parsed.taxOffice !== undefined && nextType !== "individual") {
        updates.taxOffice = parsed.taxOffice;
    }
    if (parsed.authorizedPerson !== undefined && nextType !== "individual") {
        updates.authorizedPerson = parsed.authorizedPerson;
    }
    if (parsed.notes !== undefined) updates.notes = parsed.notes;

    await docRef.update(updates);

    // Sync contactNames on linked projects if name changed
    if (parsed.name !== undefined) {
        const projectsCol = db.collection("users").doc(agent.ownerUid).collection("projects");
        const [arraySnap, legacySnap] = await Promise.all([
            projectsCol.where("contactIds", "array-contains", parsed.id).get(),
            projectsCol.where("contactId", "==", parsed.id).get(),
        ]);
        const seen = new Set<string>();
        const batch = db.batch();
        let hasUpdates = false;
        for (const pDoc of [...arraySnap.docs, ...legacySnap.docs]) {
            if (seen.has(pDoc.id)) continue;
            seen.add(pDoc.id);
            const pd = pDoc.data();
            const ids = resolveProjectContactIdsRaw(pd);
            const names = resolveProjectContactNamesRaw(pd);
            const nextNames = ids.map((id, idx) => (id === parsed.id ? parsed.name! : names[idx] || ""));
            batch.update(pDoc.ref, {
                contactIds: ids,
                contactNames: nextNames,
                contactId: ids[0] || "",
                contactName: nextNames[0] || "",
            });
            hasUpdates = true;
        }
        if (hasUpdates) {
            await batch.commit();
        }
    }

    await writeAgentAuditLog(agent.ownerUid, {
        tokenId: agent.tokenId,
        tokenLabel: agent.tokenLabel,
        action: "contact.update",
        resource: "contacts",
        resourceId: parsed.id,
        summary: `Kişi güncellendi: "${parsed.name ?? prev.name}" (Yedek alındı)`,
        before: { name: prev.name, type: prev.type, role: prev.role },
        after: cleanUndefined({
            name: parsed.name ?? prev.name,
            type: nextType,
            role: parsed.role ?? prev.role,
            revisionId,
        }),
    });

    return {
        id: parsed.id,
        updatedFields: Object.keys(parsed).filter((k) => k !== "id"),
        backupRevisionId: revisionId,
    };
}
