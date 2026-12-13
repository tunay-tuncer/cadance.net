import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDocs,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { db } from "./client";
import { RenovationContractData } from "@/types/contract";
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
  grandTotal: number;
  isInvoiced: boolean;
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
  grandTotal: number;
  isInvoiced: boolean;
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
        grandTotal: Number(raw.grandTotal) || 0,
        isInvoiced: Boolean(raw.isInvoiced ?? contractData.isInvoiced ?? true),
        googleDocId:
          (raw.googleDocId as string) || contractData.googleDocId || "",
        googleDocUrl:
          (raw.googleDocUrl as string) || contractData.googleDocUrl || "",
        data: {
          ...contractData,
          id: docSnap.id,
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

export const addUserContract = async (
  userId: string,
  payload: SaveContractPayload
): Promise<string> => {
  if (!userId) throw new Error("Kullanıcı oturumu bulunamadı.");

  const contractsRef = collection(db, "users", userId, CONTRACTS_COLLECTION);
  const cleaned = cleanForFirestore({
    contractName: payload.contractName.trim() || "Tadilat Sözleşmesi",
    contractCode: payload.contractCode || "",
    contractDate: payload.contractDate || "",
    projectName: payload.projectName || "",
    clientName: payload.clientName || "",
    projectId: payload.projectId || "",
    proposalId: payload.proposalId || "",
    grandTotal: Number(payload.grandTotal) || 0,
    isInvoiced: Boolean(payload.isInvoiced),
    googleDocId: payload.googleDocId || "",
    googleDocUrl: payload.googleDocUrl || "",
    data: payload.data,
  });

  const docRef = await addDoc(contractsRef, {
    ...cleaned,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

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
  const cleaned = cleanForFirestore(updates);

  await updateDoc(docRef, {
    ...cleaned,
    updatedAt: serverTimestamp(),
  });
};

export const deleteUserContract = async (
  userId: string,
  contractId: string
): Promise<void> => {
  if (!userId || !contractId) {
    throw new Error("Sözleşme silme için kimlik bilgisi eksik.");
  }

  const docRef = doc(db, "users", userId, CONTRACTS_COLLECTION, contractId);
  await deleteDoc(docRef);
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
