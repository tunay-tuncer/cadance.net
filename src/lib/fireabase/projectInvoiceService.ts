import {
    collection,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    getDoc,
    query,
    orderBy,
    onSnapshot,
    serverTimestamp,
    Timestamp,
} from "firebase/firestore";
import { db } from "./client";
import { InvoiceData } from "@/app/(proposals)/proposals/types/invoice";
import { ProposalStatus, resolveProposalStatus } from "@/constants/workflowStatus";

export type { ProposalStatus };

export interface ProjectInvoiceRecord {
    id: string;
    projectId: string;
    projectName?: string;
    name: string; // Proposal name e.g. "Avan Proje Teklifi", "Revizyon 2", etc.
    invoiceNumber: string;
    totalAmount: string; // Formatted total e.g. "60.000,00"
    itemCount: number;
    isBilled: boolean;
    status: ProposalStatus;
    data: InvoiceData; // Complete form data to populate the invoice builder and PDF
    createdAt?: Timestamp | any;
    updatedAt?: Timestamp | any;
}

export type NewProjectInvoiceInput = {
    projectId: string;
    projectName?: string;
    name: string;
    invoiceNumber: string;
    totalAmount: string;
    itemCount: number;
    isBilled: boolean;
    status?: ProposalStatus;
    data: InvoiceData;
};

const INVOICES_SUBCOLLECTION = "invoices";

/**
 * Real-time subscription to saved proposals for a specific project
 * Path: users/{userId}/projects/{projectId}/invoices
 */
export const subscribeToProjectInvoices = (
    userId: string,
    projectId: string,
    callback: (invoices: ProjectInvoiceRecord[]) => void
) => {
    if (!userId || !projectId) {
        callback([]);
        return () => { };
    }

    const invoicesRef = collection(
        db,
        "users",
        userId,
        "projects",
        projectId,
        INVOICES_SUBCOLLECTION
    );
    const q = query(invoicesRef, orderBy("updatedAt", "desc"));

    const mapSnapshotDocs = (docs: any[]): ProjectInvoiceRecord[] =>
        docs.map((docSnap) => {
            const data = docSnap.data();
            return {
                id: docSnap.id,
                projectId: projectId,
                projectName: data.projectName || "",
                name: data.name || "İsimsiz Teklif",
                invoiceNumber: data.invoiceNumber || "",
                totalAmount: data.totalAmount || "0,00",
                itemCount: typeof data.itemCount === "number" ? data.itemCount : (data.data?.items?.length || 0),
                isBilled: Boolean(data.isBilled ?? data.data?.isBilled),
                status: resolveProposalStatus(data.status),
                data: data.data as InvoiceData,
                createdAt: data.createdAt,
                updatedAt: data.updatedAt,
            };
        });

    let isCancelled = false;
    let activeUnsub: (() => void) | null = null;

    activeUnsub = onSnapshot(
        q,
        (snapshot) => {
            if (isCancelled) return;
            callback(mapSnapshotDocs(snapshot.docs));
        },
        (error) => {
            console.error("Error subscribing to project invoices:", error);
            if (isCancelled) return;
            // Fallback without orderBy in case index is creating
            const fallbackQ = collection(db, "users", userId, "projects", projectId, INVOICES_SUBCOLLECTION);
            activeUnsub = onSnapshot(fallbackQ, (fallbackSnap) => {
                if (isCancelled) return;
                const invoices = mapSnapshotDocs(fallbackSnap.docs);
                invoices.sort((a, b) => {
                    const timeA = a.updatedAt?.toMillis?.() || a.updatedAt?.seconds || 0;
                    const timeB = b.updatedAt?.toMillis?.() || b.updatedAt?.seconds || 0;
                    return timeB - timeA;
                });
                callback(invoices);
            });
        }
    );

    return () => {
        isCancelled = true;
        if (activeUnsub) {
            activeUnsub();
            activeUnsub = null;
        }
    };
};

/**
 * Add a new saved proposal under a project
 */
export const addProjectInvoice = async (
    userId: string,
    projectId: string,
    input: NewProjectInvoiceInput
): Promise<string> => {
    if (!userId || !projectId) {
        throw new Error("Missing userId or projectId");
    }

    const invoicesRef = collection(
        db,
        "users",
        userId,
        "projects",
        projectId,
        INVOICES_SUBCOLLECTION
    );

    const docRef = await addDoc(invoicesRef, {
        projectId,
        projectName: input.projectName || "",
        name: input.name.trim() || "İsimsiz Teklif",
        invoiceNumber: input.invoiceNumber || "",
        totalAmount: input.totalAmount || "0,00",
        itemCount: input.itemCount || 0,
        isBilled: Boolean(input.isBilled),
        status: resolveProposalStatus(input.status),
        data: input.data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });

    return docRef.id;
};

/**
 * Update an existing proposal document
 */
export const updateProjectInvoice = async (
    userId: string,
    projectId: string,
    invoiceId: string,
    updates: Partial<NewProjectInvoiceInput>
): Promise<void> => {
    if (!userId || !projectId || !invoiceId) {
        throw new Error("Missing identifiers for invoice update");
    }

    const docRef = doc(
        db,
        "users",
        userId,
        "projects",
        projectId,
        INVOICES_SUBCOLLECTION,
        invoiceId
    );

    const payload: Record<string, any> = {
        updatedAt: serverTimestamp(),
    };

    if (updates.name !== undefined) payload.name = updates.name.trim() || "İsimsiz Teklif";
    if (updates.projectName !== undefined) payload.projectName = updates.projectName;
    if (updates.invoiceNumber !== undefined) payload.invoiceNumber = updates.invoiceNumber;
    if (updates.totalAmount !== undefined) payload.totalAmount = updates.totalAmount;
    if (updates.itemCount !== undefined) payload.itemCount = updates.itemCount;
    if (updates.isBilled !== undefined) payload.isBilled = updates.isBilled;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.data !== undefined) payload.data = updates.data;

    await updateDoc(docRef, payload);
};

/**
 * Quick status update for a saved proposal (e.g. from Project Detail page)
 */
export const updateProjectInvoiceStatus = async (
    userId: string,
    projectId: string,
    invoiceId: string,
    status: ProposalStatus
): Promise<void> => {
    await updateProjectInvoice(userId, projectId, invoiceId, { status });
};

/**
 * Delete a proposal document
 */
export const deleteProjectInvoice = async (
    userId: string,
    projectId: string,
    invoiceId: string
): Promise<void> => {
    if (!userId || !projectId || !invoiceId) {
        throw new Error("Missing identifiers for invoice deletion");
    }

    const docRef = doc(
        db,
        "users",
        userId,
        "projects",
        projectId,
        INVOICES_SUBCOLLECTION,
        invoiceId
    );

    await deleteDoc(docRef);
};

/**
 * Move or duplicate a proposal from one project to another.
 * Preserves all proposal line items, pricing, notes, and metadata.
 */
export const moveProjectInvoice = async (
    userId: string,
    sourceProjectId: string,
    targetProjectId: string,
    invoiceId: string | null,
    input?: Partial<NewProjectInvoiceInput>,
    isCopy: boolean = false
): Promise<string> => {
    if (!userId || !targetProjectId) {
        throw new Error("Missing userId or targetProjectId for invoice transfer");
    }

    let payloadData: NewProjectInvoiceInput;

    if (input && input.data && input.name) {
        payloadData = input as NewProjectInvoiceInput;
    } else if (sourceProjectId && invoiceId) {
        const sourceDocRef = doc(
            db,
            "users",
            userId,
            "projects",
            sourceProjectId,
            INVOICES_SUBCOLLECTION,
            invoiceId
        );
        const sourceSnap = await getDoc(sourceDocRef);
        if (!sourceSnap.exists()) {
            throw new Error("Source proposal document does not exist");
        }
        const data = sourceSnap.data();
        payloadData = {
            projectId: targetProjectId,
            projectName: input?.projectName || data.projectName || "",
            name: input?.name || data.name || "İsimsiz Teklif",
            invoiceNumber: input?.invoiceNumber || data.invoiceNumber || "",
            totalAmount: input?.totalAmount || data.totalAmount || "0,00",
            itemCount: typeof data.itemCount === "number" ? data.itemCount : (data.data?.items?.length || 0),
            isBilled: Boolean(input?.isBilled ?? data.isBilled),
            data: data.data,
        };
    } else {
        throw new Error("Insufficient data to move proposal");
    }

    // 1. Add to target project invoices collection
    const targetInvoicesRef = collection(
        db,
        "users",
        userId,
        "projects",
        targetProjectId,
        INVOICES_SUBCOLLECTION
    );

    const docRef = await addDoc(targetInvoicesRef, {
        projectId: targetProjectId,
        projectName: payloadData.projectName || "",
        name: payloadData.name.trim() || "İsimsiz Teklif",
        invoiceNumber: payloadData.invoiceNumber || "",
        totalAmount: payloadData.totalAmount || "0,00",
        itemCount: payloadData.itemCount || 0,
        isBilled: Boolean(payloadData.isBilled),
        status: resolveProposalStatus(payloadData.status),
        data: payloadData.data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });

    // 2. If it's a move (not copy) and source doc exists in another project, delete from source project
    if (!isCopy && sourceProjectId && invoiceId && sourceProjectId !== targetProjectId) {
        const sourceDocRef = doc(
            db,
            "users",
            userId,
            "projects",
            sourceProjectId,
            INVOICES_SUBCOLLECTION,
            invoiceId
        );
        await deleteDoc(sourceDocRef);
    }

    return docRef.id;
};
