import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { db } from "./client";
import {
  ContractKind,
  ContractStatus,
  RenovationContractData,
} from "@/types/contract";
import {
  resolveContractKind,
  resolveContractStatus,
} from "@/constants/workflowStatus";
import { computeContractFinancials } from "@/lib/contracts/contractUtils";
import { ProjectItem } from "./projectService";
import { ProjectInvoiceRecord } from "./projectInvoiceService";
import { ProjectCalculationRecord } from "./projectCalculationService";
import { InvoiceData } from "@/app/(proposals)/proposals/types/invoice";

export interface SavedContractRecord {
  id: string;
  contractName: string;
  contractCode: string;
  contractDate: string;
  projectName: string;
  clientName: string;
  projectId?: string;
  proposalId?: string;
  subtotal: number; // KDV hariç net bedel
  grandTotal: number;
  isInvoiced: boolean;
  contractKind: ContractKind;
  status: ContractStatus;
  googleDocId?: string;
  googleDocUrl?: string;
  data: RenovationContractData;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export type SaveContractPayload = {
  contractName: string;
  contractCode: string;
  contractDate: string;
  projectName: string;
  clientName: string;
  projectId?: string;
  proposalId?: string;
  subtotal?: number;
  grandTotal: number;
  isInvoiced: boolean;
  contractKind?: ContractKind;
  status?: ContractStatus;
  googleDocId?: string;
  googleDocUrl?: string;
  data: RenovationContractData;
};

const CONTRACTS_COLLECTION = "contracts";

/**
 * Strip undefined values recursively so Firestore write operations never fail on undefined fields.
 */
const cleanForFirestore = <T>(obj: T): T => {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => cleanForFirestore(item)) as unknown as T;
  }
  if (typeof obj === "object" && !(obj instanceof Timestamp)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = cleanForFirestore(v);
      }
    }
    return out as T;
  }
  return obj;
};

/**
 * Real-time subscription to user's saved renovation contracts.
 * Path: users/{userId}/contracts
 */
export const subscribeToUserContracts = (
  userId: string,
  callback: (contracts: SavedContractRecord[]) => void
) => {
  if (!userId) {
    callback([]);
    return () => {};
  }

  const contractsRef = collection(db, "users", userId, CONTRACTS_COLLECTION);
  const q = query(contractsRef, orderBy("updatedAt", "desc"));

  const mapDocs = (
    docs: Array<{ id: string; data: () => Record<string, unknown> }>
  ): SavedContractRecord[] =>
    docs.map((docSnap) => {
      const raw = docSnap.data();
      const contractData = (raw.data || {}) as RenovationContractData;
      const computedSubtotal =
        raw.subtotal !== undefined && Number.isFinite(Number(raw.subtotal))
          ? Number(raw.subtotal)
          : computeContractFinancials(contractData).subtotal;
      return {
        id: docSnap.id,
        contractName:
          (raw.contractName as string) ||
          contractData.contractName ||
          "İsimsiz Sözleşme",
        contractCode:
          (raw.contractCode as string) || contractData.contractCode || "",
        contractDate:
          (raw.contractDate as string) || contractData.contractDate || "",
        projectName:
          (raw.projectName as string) || contractData.projectName || "",
        clientName:
          (raw.clientName as string) || contractData.client?.name || "",
        projectId: (raw.projectId as string) || contractData.projectId || "",
        proposalId: (raw.proposalId as string) || contractData.proposalId || "",
        subtotal: computedSubtotal,
        grandTotal: Number(raw.grandTotal) || 0,
        isInvoiced: Boolean(raw.isInvoiced ?? contractData.isInvoiced ?? true),
        contractKind: resolveContractKind(raw.contractKind ?? contractData.contractKind),
        status: resolveContractStatus(raw.status ?? contractData.status),
        googleDocId:
          (raw.googleDocId as string) || contractData.googleDocId || "",
        googleDocUrl:
          (raw.googleDocUrl as string) || contractData.googleDocUrl || "",
        data: {
          ...contractData,
          id: docSnap.id,
          projectId: (raw.projectId as string) || contractData.projectId || "",
          contractKind: resolveContractKind(raw.contractKind ?? contractData.contractKind),
          status: resolveContractStatus(raw.status ?? contractData.status),
          googleDocId:
            (raw.googleDocId as string) || contractData.googleDocId || "",
          googleDocUrl:
            (raw.googleDocUrl as string) || contractData.googleDocUrl || "",
        },
        createdAt: raw.createdAt,
        updatedAt: raw.updatedAt,
      };
    });

  let isCancelled = false;
  let activeUnsub: (() => void) | null = null;

  activeUnsub = onSnapshot(
    q,
    (snapshot) => {
      if (isCancelled) return;
      callback(mapDocs(snapshot.docs));
    },
    (error) => {
      console.error("Error subscribing to contracts:", error);
      if (isCancelled) return;
      activeUnsub = onSnapshot(contractsRef, (fallbackSnap) => {
        if (isCancelled) return;
        const list = mapDocs(fallbackSnap.docs);
        list.sort((a, b) => {
          const tA =
            (a.updatedAt as { toMillis?: () => number; seconds?: number })?.toMillis?.() ||
            (a.updatedAt as { seconds?: number })?.seconds ||
            0;
          const tB =
            (b.updatedAt as { toMillis?: () => number; seconds?: number })?.toMillis?.() ||
            (b.updatedAt as { seconds?: number })?.seconds ||
            0;
          return tB - tA;
        });
        callback(list);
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
 * Recalculates a project's `agreedPayment` from all linked contracts with status === 'signed'
 * (sum of Main + Addendum signed contracts). Preserves manual agreedPayment on projects
 * that have never had a signed contract.
 */
export const syncProjectAgreedPaymentFromContracts = async (
  userId: string,
  projectId?: string
): Promise<void> => {
  if (!userId || !projectId?.trim()) return;
  const cleanProjectId = projectId.trim();

  try {
    const projectRef = doc(db, "users", userId, "projects", cleanProjectId);
    const projectSnap = await getDoc(projectRef);
    if (!projectSnap.exists()) return;

    const contractsRef = collection(db, "users", userId, CONTRACTS_COLLECTION);
    const q = query(contractsRef, where("projectId", "==", cleanProjectId));
    const snap = await getDocs(q);

    let signedTotal = 0;
    let signedCount = 0;

    for (const docSnap of snap.docs) {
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
      await updateDoc(projectRef, {
        agreedPayment: Math.round(signedTotal * 100) / 100,
        agreedPaymentSyncedFromContracts: true,
      });
    } else if (projectSnap.data()?.agreedPaymentSyncedFromContracts) {
      await updateDoc(projectRef, {
        agreedPayment: 0,
        agreedPaymentSyncedFromContracts: false,
      });
    }
  } catch (error) {
    console.error("Error syncing project agreedPayment from contracts:", error);
  }
};

export const addUserContract = async (
  userId: string,
  payload: SaveContractPayload
): Promise<string> => {
  if (!userId) throw new Error("Kullanıcı oturumu bulunamadı.");

  const contractKind = resolveContractKind(payload.contractKind ?? payload.data?.contractKind);
  const status = resolveContractStatus(payload.status ?? payload.data?.status);

  const contractsRef = collection(db, "users", userId, CONTRACTS_COLLECTION);
  const cleaned = cleanForFirestore({
    contractName: payload.contractName.trim() || "Tadilat Sözleşmesi",
    contractCode: payload.contractCode || "",
    contractDate: payload.contractDate || "",
    projectName: payload.projectName || "",
    clientName: payload.clientName || "",
    projectId: payload.projectId || "",
    proposalId: payload.proposalId || "",
    subtotal:
      payload.subtotal !== undefined
        ? Number(payload.subtotal) || 0
        : computeContractFinancials(payload.data).subtotal,
    grandTotal: Number(payload.grandTotal) || 0,
    isInvoiced: Boolean(payload.isInvoiced),
    contractKind,
    status,
    googleDocId: payload.googleDocId || "",
    googleDocUrl: payload.googleDocUrl || "",
    data: {
      ...payload.data,
      projectId: payload.projectId || payload.data?.projectId || "",
      contractKind,
      status,
    },
  });

  const docRef = await addDoc(contractsRef, {
    ...cleaned,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (cleaned.projectId) {
    await syncProjectAgreedPaymentFromContracts(userId, cleaned.projectId);
  }

  return docRef.id;
};

export const updateUserContract = async (
  userId: string,
  contractId: string,
  updates: Partial<SaveContractPayload>
): Promise<void> => {
  if (!userId || !contractId) {
    throw new Error("Sözleşme güncelleme için kimlik bilgisi eksik.");
  }

  const docRef = doc(db, "users", userId, CONTRACTS_COLLECTION, contractId);
  const existingSnap = await getDoc(docRef);
  const previousProjectId = existingSnap.exists()
    ? String(existingSnap.data()?.projectId || "")
    : "";

  const cleaned = cleanForFirestore(updates);

  await updateDoc(docRef, {
    ...cleaned,
    updatedAt: serverTimestamp(),
  });

  const nextProjectId =
    updates.projectId !== undefined ? String(updates.projectId || "") : previousProjectId;

  if (previousProjectId && previousProjectId !== nextProjectId) {
    await syncProjectAgreedPaymentFromContracts(userId, previousProjectId);
  }
  if (nextProjectId) {
    await syncProjectAgreedPaymentFromContracts(userId, nextProjectId);
  }
};

/**
 * Quick update for contract kind, status, or project link (e.g. from Project Detail page).
 * Automatically recalculates the linked project(s)' agreedPayment.
 */
export const updateUserContractMeta = async (
  userId: string,
  contractId: string,
  meta: {
    contractKind?: ContractKind;
    status?: ContractStatus;
    projectId?: string;
    projectName?: string;
  }
): Promise<void> => {
  if (!userId || !contractId) return;

  const docRef = doc(db, "users", userId, CONTRACTS_COLLECTION, contractId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) return;

  const raw = snap.data() || {};
  const previousProjectId = String(raw.projectId || "");
  const existingData = (raw.data || {}) as RenovationContractData;

  const nextKind = meta.contractKind ?? resolveContractKind(raw.contractKind ?? existingData.contractKind);
  const nextStatus = meta.status ?? resolveContractStatus(raw.status ?? existingData.status);
  const nextProjectId = meta.projectId !== undefined ? meta.projectId : previousProjectId;
  const nextProjectName =
    meta.projectName !== undefined ? meta.projectName : String(raw.projectName || existingData.projectName || "");

  await updateDoc(docRef, {
    contractKind: nextKind,
    status: nextStatus,
    projectId: nextProjectId,
    projectName: nextProjectName,
    data: cleanForFirestore({
      ...existingData,
      projectId: nextProjectId,
      projectName: nextProjectName,
      contractKind: nextKind,
      status: nextStatus,
    }),
    updatedAt: serverTimestamp(),
  });

  if (previousProjectId && previousProjectId !== nextProjectId) {
    await syncProjectAgreedPaymentFromContracts(userId, previousProjectId);
  }
  if (nextProjectId) {
    await syncProjectAgreedPaymentFromContracts(userId, nextProjectId);
  }
};

export const deleteUserContract = async (
  userId: string,
  contractId: string
): Promise<void> => {
  if (!userId || !contractId) {
    throw new Error("Sözleşme silme için kimlik bilgisi eksik.");
  }

  const docRef = doc(db, "users", userId, CONTRACTS_COLLECTION, contractId);
  const snap = await getDoc(docRef);
  const linkedProjectId = snap.exists() ? String(snap.data()?.projectId || "") : "";

  await deleteDoc(docRef);

  if (linkedProjectId) {
    await syncProjectAgreedPaymentFromContracts(userId, linkedProjectId);
  }
};

export interface AggregatedProposalOption extends ProjectInvoiceRecord {
  resolvedProjectName: string;
}

/**
 * Fetches all saved proposals across all projects of the user for the "Select Proposal" importer.
 */
export const fetchAllUserProposals = async (
  userId: string,
  projects: ProjectItem[]
): Promise<AggregatedProposalOption[]> => {
  if (!userId || !projects.length) return [];

  const results = await Promise.all(
    projects.map(async (proj) => {
      try {
        const invoicesRef = collection(
          db,
          "users",
          userId,
          "projects",
          proj.id,
          "invoices"
        );
        const snap = await getDocs(invoicesRef);
        return snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            projectId: proj.id,
            projectName: d.projectName || proj.name,
            resolvedProjectName: proj.name || d.projectName || "Proje",
            name: d.name || "İsimsiz Teklif",
            invoiceNumber: d.invoiceNumber || "",
            totalAmount: d.totalAmount || "0,00",
            itemCount:
              typeof d.itemCount === "number"
                ? d.itemCount
                : d.data?.items?.length || 0,
            isBilled: Boolean(d.isBilled ?? d.data?.isBilled),
            data: d.data as InvoiceData,
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          } as AggregatedProposalOption;
        });
      } catch (err) {
        console.warn(`Could not fetch invoices for project ${proj.id}:`, err);
        return [];
      }
    })
  );

  const flat = results.flat();
  flat.sort((a, b) => {
    const tA = a.updatedAt?.toMillis?.() || a.updatedAt?.seconds || 0;
    const tB = b.updatedAt?.toMillis?.() || b.updatedAt?.seconds || 0;
    return tB - tA;
  });

  return flat;
};

/**
 * Fetches a single calculation record under a project when navigating from Proposal Calculator.
 */
export const fetchProjectCalculationById = async (
  userId: string,
  projectId: string,
  calculationId: string
): Promise<ProjectCalculationRecord | null> => {
  if (!userId || !projectId || !calculationId) return null;
  try {
    const calcsRef = collection(
      db,
      "users",
      userId,
      "projects",
      projectId,
      "calculations"
    );
    const snap = await getDocs(calcsRef);
    const found = snap.docs.find((d) => d.id === calculationId);
    if (!found) return null;
    const data = found.data();
    return {
      id: found.id,
      projectId: data.projectId || projectId,
      projectName: data.projectName,
      name: data.name || "Hesap",
      targetProfit: Number(data.targetProfit) || 0,
      useGrossUp: Boolean(data.useGrossUp),
      roundUpStep: Number(data.roundUpStep) || 0,
      totalRawCost: Number(data.totalRawCost) || 0,
      effectiveProfit: Number(data.effectiveProfit) || 0,
      totalOfferedPrice: Number(data.totalOfferedPrice) || 0,
      itemCount:
        Number(data.itemCount) ||
        (Array.isArray(data.items) ? data.items.length : 0),
      items: Array.isArray(data.items) ? data.items : [],
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  } catch (err) {
    console.error("Failed to fetch calculation for contract:", err);
    return null;
  }
};
