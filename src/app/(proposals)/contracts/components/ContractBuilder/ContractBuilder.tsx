"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  TbCheck,
  TbAlertTriangle,
  TbX,
  TbExternalLink,
} from "react-icons/tb";
import { useAuth } from "@/context/AuthContext";
import {
  ProjectItem,
  resolveProjectContactIds,
  subscribeToUserProjects,
} from "@/lib/fireabase/projectService";
import {
  ContactItem,
  contactToContractClient,
} from "@/types/contact";
import { subscribeToUserContacts } from "@/lib/fireabase/contactService";
import {
  ProjectInvoiceRecord,
  subscribeToProjectInvoices,
} from "@/lib/fireabase/projectInvoiceService";
import {
  SavedContractRecord,
  addUserContract,
  deleteUserContract,
  fetchAllUserProposals,
  fetchProjectCalculationById,
  subscribeToUserContracts,
  updateUserContract,
  updateUserContractMeta,
} from "@/lib/fireabase/contractService";
import type { ContractKind, ContractStatus } from "@/types/contract";
import { parseTurkishNumber } from "@/app/(proposals)/proposals/types/invoice";
import { calculateProfitPricesExplicit } from "@/app/(proposals)/proposals/utils/calculatorMath";
import {
  ContractClientInfo,
  ContractInstallment,
  ContractScopeItem,
  RenovationContractData,
} from "@/types/contract";
import {
  computeContractFinancials,
  computeScopeItemsTotal,
  createDefaultContractData,
  normalizeScopeItems,
} from "@/lib/contracts/contractUtils";
import {
  downloadContractPdf,
  exportContractToGoogleDocs,
} from "../../utils/contractExport";
import ContractTopBar from "../ContractTopBar/ContractTopBar";
import ContractForm from "../ContractForm/ContractForm";
import ImportProposalModal from "../ImportProposalModal/ImportProposalModal";
import viewerStyles from "../ContractPDF/ContractViewer.module.css";
import styles from "./ContractBuilder.module.css";

const ContractViewer = dynamic(() => import("../ContractPDF/ContractViewer"), {
  ssr: false,
  loading: () => (
    <div className={viewerStyles.loadingWrapper}>
      <div className={viewerStyles.spinner} />
      <p className={viewerStyles.loadingText}>
        Sözleşme PDF motoru hazırlanıyor...
      </p>
    </div>
  ),
});

interface ToastNotice {
  type: "success" | "error";
  title: string;
  message: string;
  actionLabel?: string;
  actionUrl?: string;
}

export default function ContractBuilder() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const urlProposalId = searchParams.get("proposalId");
  const urlProjectId = searchParams.get("projectId");
  const urlCalculationId = searchParams.get("calculationId");
  const urlContractId = searchParams.get("contractId");

  // Projects & Project-scoped Proposals (for 2-step Project -> Proposal import)
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [projectsLoadedUid, setProjectsLoadedUid] = useState<string>("");
  const [selectedImportProjectId, setSelectedImportProjectId] =
    useState<string>("");
  const [projectProposals, setProjectProposals] = useState<
    ProjectInvoiceRecord[]
  >([]);
  const [proposalsLoadedKey, setProposalsLoadedKey] = useState<string>("");

  // Saved Contracts (Firestore users/{uid}/contracts)
  const [contracts, setContracts] = useState<SavedContractRecord[]>([]);
  const [contractsLoadedUid, setContractsLoadedUid] = useState<string>("");
  const [selectedContractId, setSelectedContractId] = useState<string | null>(
    null
  );

  const userUid = user?.uid || "";
  const activeProjects = useMemo(
    () => (userUid ? projects : []),
    [userUid, projects]
  );
  const activeContacts = useMemo(
    () => (userUid ? contacts : []),
    [userUid, contacts]
  );
  const projectsLoading = Boolean(userUid && projectsLoadedUid !== userUid);

  const effectiveImportProjectId = useMemo(() => {
    if (
      selectedImportProjectId &&
      activeProjects.some((p) => p.id === selectedImportProjectId)
    ) {
      return selectedImportProjectId;
    }
    if (
      urlProjectId &&
      activeProjects.some((p) => p.id === urlProjectId)
    ) {
      return urlProjectId;
    }
    return "";
  }, [selectedImportProjectId, urlProjectId, activeProjects]);

  const proposalsFetchKey =
    userUid && effectiveImportProjectId
      ? `${userUid}:${effectiveImportProjectId}`
      : "";
  const activeProjectProposals = useMemo(
    () =>
      proposalsFetchKey && proposalsLoadedKey === proposalsFetchKey
        ? projectProposals
        : [],
    [proposalsFetchKey, proposalsLoadedKey, projectProposals]
  );
  const proposalsLoading = Boolean(
    proposalsFetchKey && proposalsLoadedKey !== proposalsFetchKey
  );
  const activeContracts = useMemo(
    () => (userUid ? contracts : []),
    [userUid, contracts]
  );
  const contractsLoading = Boolean(
    userUid && contractsLoadedUid !== userUid
  );

  // Active Contract Form State + 300ms Debounced PDF State
  const [contractData, setContractData] = useState<RenovationContractData>(() =>
    createDefaultContractData()
  );
  const [debouncedData, setDebouncedData] = useState<RenovationContractData>(
    () => createDefaultContractData()
  );

  // Status & Export States
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);
  const [isExportingDocs, setIsExportingDocs] = useState<boolean>(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [formSessionKey, setFormSessionKey] = useState<number>(0);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const saveSuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handledQueryRef = useRef<string>("");

  const financials = useMemo(
    () => computeContractFinancials(contractData),
    [contractData]
  );

  const showToast = (notice: ToastNotice, durationMs = 7000) => {
    setToast(notice);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, durationMs);
  };

  useEffect(() => {
    return () => {
      if (saveSuccessTimerRef.current)
        clearTimeout(saveSuccessTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // 1. Subscribe to user's projects & contacts
  useEffect(() => {
    if (!userUid) return;
    const unsubProjects = subscribeToUserProjects(userUid, (fetched) => {
      setProjects(fetched);
      setProjectsLoadedUid(userUid);
    });
    const unsubContacts = subscribeToUserContacts(userUid, (fetched) => {
      setContacts(fetched);
    });
    return () => {
      unsubProjects();
      unsubContacts();
    };
  }, [userUid]);

  // 2. Subscribe ONLY to the selected project's saved proposals
  useEffect(() => {
    if (!userUid || !effectiveImportProjectId) return;
    const key = `${userUid}:${effectiveImportProjectId}`;
    let active = true;
    const unsub = subscribeToProjectInvoices(
      userUid,
      effectiveImportProjectId,
      (fetchedInvoices) => {
        if (!active) return;
        setProjectProposals(fetchedInvoices);
        setProposalsLoadedKey(key);
      }
    );
    return () => {
      active = false;
      unsub();
    };
  }, [userUid, effectiveImportProjectId]);

  // 3. Subscribe to user's saved contracts
  useEffect(() => {
    if (!userUid) return;
    const unsub = subscribeToUserContracts(userUid, (fetched) => {
      setContracts(fetched);
      setContractsLoadedUid(userUid);
    });
    return () => unsub();
  }, [userUid]);

  // Helper: map a saved proposal into RenovationContractData
  const applyProposalToContract = (
    proposal: ProjectInvoiceRecord,
    resolvedProjectName?: string,
    resetContractSelection = false
  ) => {
    const rawItems = proposal.data?.items || [];
    const mappedItems: ContractScopeItem[] =
      rawItems.length > 0
        ? rawItems.map((item, idx) => {
            const parsedAmount = parseTurkishNumber(item.price);
            return {
              id: item.id || `scope_${idx + 1}`,
              no: String(idx + 1).padStart(2, "0"),
              title: item.title || "",
              description: item.description || "",
              amount: Number.isFinite(parsedAmount) ? parsedAmount : 0,
            };
          })
        : [{ id: "scope_1", no: "01", title: "", description: "", amount: 0 }];

    const computedSubtotal = mappedItems.reduce(
      (sum, item) => sum + (Number(item.amount) || 0),
      0
    );

    const projectLabel =
      resolvedProjectName ||
      proposal.projectName ||
      proposal.data?.documentTitle ||
      "";
    const suggestedName = projectLabel
      ? `${projectLabel} — Tadilat Sözleşmesi`
      : proposal.name
        ? `${proposal.name} — Sözleşme`
        : "Anahtar Teslim Tadilat ve Uygulama Sözleşmesi";

    const isInvoiced = Boolean(proposal.isBilled ?? proposal.data?.isBilled ?? true);
    const clientAddr = proposal.data?.clientAddress || "";

    if (resetContractSelection) {
      setSelectedContractId(null);
    }

    setContractData((prev) => {
      const base = resetContractSelection ? createDefaultContractData() : prev;
      const matchedProj = activeProjects.find((p) => p.id === proposal.projectId);
      const firstContactId = matchedProj ? resolveProjectContactIds(matchedProj)[0] : "";
      const matchedContact = firstContactId
        ? activeContacts.find((c) => c.id === firstContactId)
        : null;
      const mappedContactClient = matchedContact
        ? contactToContractClient(matchedContact)
        : null;

      return {
        ...base,
        projectId: proposal.projectId,
        proposalId: proposal.id,
        proposalRef:
          proposal.invoiceNumber || proposal.data?.invoiceNumber || proposal.name,
        contractName: suggestedName,
        projectName: projectLabel || proposal.data?.documentTitle || base.projectName,
        propertyAddress: clientAddr || mappedContactClient?.address || base.propertyAddress,
        client: {
          ...base.client,
          ...(mappedContactClient || {}),
          name: proposal.data?.clientName || mappedContactClient?.name || base.client.name,
          email: proposal.data?.clientEmail || mappedContactClient?.email || base.client.email,
          address: clientAddr || mappedContactClient?.address || base.client.address,
        },
        items: normalizeScopeItems(mappedItems),
        subtotal: computedSubtotal,
        isInvoiced,
        vatMode: "excluded",
        showBankDetails: isInvoiced ? true : base.showBankDetails,
      };
    });
    setFormSessionKey((k) => k + 1);
    setHasUnsavedChanges(true);
  };

  // 4. Handle incoming URL params (?contractId=..., ?proposalId=..., ?calculationId=...&projectId=...)
  useEffect(() => {
    const queryKey = `${urlContractId || ""}|${urlProposalId || ""}|${urlProjectId || ""}|${urlCalculationId || ""}`;
    if (!queryKey.replace(/\|/g, "")) return;
    if (handledQueryRef.current === queryKey) return;

    let cancelled = false;

    const applyFromQuery = async () => {
      // Case A: Open saved contract by ID
      if (urlContractId && activeContracts.length > 0) {
        const found = activeContracts.find((c) => c.id === urlContractId);
        if (found && !cancelled) {
          handledQueryRef.current = queryKey;
          setSelectedContractId(found.id);
          if (found.projectId) {
            setSelectedImportProjectId(found.projectId);
          }
          setContractData(
            createDefaultContractData({
              ...found.data,
              id: found.id,
              googleDocId: found.googleDocId,
              googleDocUrl: found.googleDocUrl,
            })
          );
          setFormSessionKey((k) => k + 1);
          setHasUnsavedChanges(false);
        }
        return;
      }

      // Case B: Import from Proposal Builder (?proposalId=... & optional projectId=...)
      if (urlProposalId && userUid && activeProjects.length > 0) {
        if (urlProjectId && activeProjectProposals.length > 0) {
          const found = activeProjectProposals.find(
            (p) => p.id === urlProposalId
          );
          if (found && !cancelled) {
            const proj = activeProjects.find((p) => p.id === urlProjectId);
            handledQueryRef.current = queryKey;
            setSelectedImportProjectId(urlProjectId);
            applyProposalToContract(found, proj?.name, true);
            showToast({
              type: "success",
              title: "Teklif Verileri Aktarıldı",
              message: `"${found.name}" teklifindeki müşteri, proje ve iş kalemleri sözleşmeye yüklendi.`,
            });
          }
          return;
        }

        // Fallback if only ?proposalId=... was passed without projectId
        if (!urlProjectId) {
          handledQueryRef.current = queryKey;
          const allProps = await fetchAllUserProposals(userUid, activeProjects);
          const found = allProps.find((p) => p.id === urlProposalId);
          if (found && !cancelled) {
            setSelectedImportProjectId(found.projectId);
            applyProposalToContract(found, found.resolvedProjectName, true);
            showToast({
              type: "success",
              title: "Teklif Verileri Aktarıldı",
              message: `"${found.name}" teklifindeki müşteri, proje ve iş kalemleri sözleşmeye yüklendi.`,
            });
          }
          return;
        }
      }

      // Case C: Import from Proposal Calculator (?projectId=...&calculationId=...)
      if (
        urlProjectId &&
        urlCalculationId &&
        userUid &&
        activeProjects.length > 0
      ) {
        const proj = activeProjects.find((p) => p.id === urlProjectId);
        handledQueryRef.current = queryKey;
        const calc = await fetchProjectCalculationById(
          userUid,
          urlProjectId,
          urlCalculationId
        );
        if (!calc || cancelled) return;

        const isProjectBilled = Boolean(proj?.isBilled);
        const profitMap = calculateProfitPricesExplicit(
          calc.items,
          calc.targetProfit || 0,
          isProjectBilled,
          calc.useGrossUp || false,
          calc.roundUpStep || 0
        );

        const mappedItems: ContractScopeItem[] = calc.items.map((item, idx) => {
          const detail = profitMap.get(item.id || String(idx));
          const amount = detail
            ? detail.profitPrice
            : Number(item.rawCost || 0);
          return {
            id: item.id || `scope_${idx + 1}`,
            no: String(idx + 1).padStart(2, "0"),
            title: item.name,
            description: item.description || "",
            amount: Math.round(amount * 100) / 100,
          };
        });

        const total = mappedItems.reduce((s, i) => s + i.amount, 0);
        const projName = proj?.name || calc.projectName || "";
        const firstContactId = proj ? resolveProjectContactIds(proj)[0] : "";
        const matchedContact = firstContactId
          ? activeContacts.find((c) => c.id === firstContactId)
          : null;
        const mappedContactClient = matchedContact
          ? contactToContractClient(matchedContact)
          : undefined;

        setSelectedImportProjectId(urlProjectId);
        setSelectedContractId(null);
        setContractData(
          createDefaultContractData({
            projectId: urlProjectId,
            proposalRef: calc.name,
            contractName: projName
              ? `${projName} — Tadilat Sözleşmesi`
              : `${calc.name} — Tadilat Sözleşmesi`,
            projectName: projName,
            ...(mappedContactClient ? { client: mappedContactClient } : {}),
            items: normalizeScopeItems(mappedItems),
            subtotal: total,
            isInvoiced: isProjectBilled,
            vatMode: "excluded",
            showBankDetails: true,
          })
        );
        setFormSessionKey((k) => k + 1);
        setHasUnsavedChanges(true);
        showToast({
          type: "success",
          title: "Hesaplayıcı Verileri Aktarıldı",
          message: `"${calc.name}" hesabındaki ${mappedItems.length} iş kalemi sözleşmeye yüklendi.`,
        });
        return;
      }

      // Case D: Only ?projectId=... (no specific proposalId or calculationId)
      if (
        urlProjectId &&
        !urlProposalId &&
        !urlCalculationId &&
        activeProjects.length > 0
      ) {
        const proj = activeProjects.find((p) => p.id === urlProjectId);
        if (proj && !cancelled) {
          handledQueryRef.current = queryKey;
          setSelectedImportProjectId(proj.id);
          const isProjectBilled = Boolean(proj.isBilled);
          const firstContactId = resolveProjectContactIds(proj)[0] || "";
          const matchedContact = firstContactId
            ? activeContacts.find((c) => c.id === firstContactId)
            : null;
          const mappedContactClient = matchedContact
            ? contactToContractClient(matchedContact)
            : undefined;
          setSelectedContractId(null);
          setContractData(
            createDefaultContractData({
              projectId: proj.id,
              projectName: proj.name,
              contractName: `${proj.name} — Tadilat Sözleşmesi`,
              ...(mappedContactClient ? { client: mappedContactClient } : {}),
              isInvoiced: isProjectBilled,
              showBankDetails: true,
            })
          );
        }
      }
    };

    const timer = setTimeout(() => {
      void applyFromQuery();
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    urlContractId,
    urlProposalId,
    urlProjectId,
    urlCalculationId,
    activeContracts,
    activeProjectProposals,
    activeProjects,
    activeContacts,
    userUid,
  ]);

  // 5. Debounce live PDF preview (~300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedData(contractData);
    }, 300);
    return () => clearTimeout(timer);
  }, [contractData]);

  const isPreviewPending = contractData !== debouncedData;

  const confirmDiscard = (): boolean => {
    if (!hasUnsavedChanges) return true;
    return window.confirm(
      "Kaydedilmemiş değişiklikleriniz var. Devam ederseniz bu değişiklikler kaybolacak. Devam etmek istiyor musunuz?"
    );
  };

  // Field update handlers
  const handleFieldChange = <K extends keyof RenovationContractData>(
    field: K,
    value: RenovationContractData[K]
  ) => {
    setContractData((prev) => {
      if (field === "showItemPrices" && value === true) {
        return {
          ...prev,
          showItemPrices: true,
          subtotal: computeScopeItemsTotal(prev.items),
        };
      }
      return {
        ...prev,
        [field]: value,
      };
    });
    setHasUnsavedChanges(true);
  };

  const handleClientChange = <K extends keyof ContractClientInfo>(
    field: K,
    value: ContractClientInfo[K]
  ) => {
    setContractData((prev) => ({
      ...prev,
      client: {
        ...prev.client,
        [field]: value,
      },
    }));
    setHasUnsavedChanges(true);
  };

  const handleApplyContact = (contact: ContactItem) => {
    const mapped = contactToContractClient(contact);
    setContractData((prev) => ({
      ...prev,
      client: mapped,
    }));
    setHasUnsavedChanges(true);
  };

  const handleAddScopeItem = (): string => {
    const newId = `scope_${Date.now()}`;
    setContractData((prev) => {
      const nextIdx = prev.items.length + 1;
      const newItem: ContractScopeItem = {
        id: newId,
        no: String(nextIdx).padStart(2, "0"),
        title: "",
        description: "",
        amount: 0,
      };
      return {
        ...prev,
        items: normalizeScopeItems([...prev.items, newItem]),
      };
    });
    setHasUnsavedChanges(true);
    return newId;
  };

  const handleDeleteScopeItem = (index: number) => {
    setContractData((prev) => {
      const nextItems = normalizeScopeItems(
        prev.items.filter((_, idx) => idx !== index)
      );
      return {
        ...prev,
        items: nextItems,
        subtotal: prev.showItemPrices
          ? computeScopeItemsTotal(nextItems)
          : prev.subtotal,
      };
    });
    setHasUnsavedChanges(true);
  };

  const handleScopeItemChange = (
    index: number,
    field: keyof ContractScopeItem,
    value: string | number
  ) => {
    setContractData((prev) => {
      const nextItems = prev.items.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item
      );
      const shouldSyncSubtotal =
        field === "amount" && Boolean(prev.showItemPrices);
      return {
        ...prev,
        items: normalizeScopeItems(nextItems),
        subtotal: shouldSyncSubtotal
          ? computeScopeItemsTotal(nextItems)
          : prev.subtotal,
      };
    });
    setHasUnsavedChanges(true);
  };

  const handleAddInstallment = () => {
    setContractData((prev) => {
      const nextOrder = prev.installments.length + 1;
      const currentSum = prev.installments.reduce(
        (sum, i) => sum + (Number(i.percentage) || 0),
        0
      );
      const remaining = Math.max(0, Math.round((100 - currentSum) * 100) / 100);
      const newInst: ContractInstallment = {
        id: `inst_${Date.now()}`,
        orderLabel: `${nextOrder}. ÖDEME`,
        timing: "",
        percentage: remaining,
      };
      return {
        ...prev,
        installments: [...prev.installments, newInst],
      };
    });
    setHasUnsavedChanges(true);
  };

  const handleDeleteInstallment = (id: string) => {
    setContractData((prev) => ({
      ...prev,
      installments: prev.installments.filter((i) => i.id !== id),
    }));
    setHasUnsavedChanges(true);
  };

  const handleInstallmentChange = (
    id: string,
    field: keyof ContractInstallment,
    value: string | number
  ) => {
    setContractData((prev) => ({
      ...prev,
      installments: prev.installments.map((inst) =>
        inst.id === id ? { ...inst, [field]: value } : inst
      ),
    }));
    setHasUnsavedChanges(true);
  };

  const triggerSaveSuccess = () => {
    setSaveSuccess(true);
    if (saveSuccessTimerRef.current) clearTimeout(saveSuccessTimerRef.current);
    saveSuccessTimerRef.current = setTimeout(() => setSaveSuccess(false), 2400);
  };

  // Select / New / Save / Save As New / Delete handlers
  const handleSelectContract = (record: SavedContractRecord) => {
    if (record.id === selectedContractId) return;
    if (!confirmDiscard()) return;
    setSelectedContractId(record.id);
    setContractData(
      createDefaultContractData({
        ...record.data,
        id: record.id,
        projectId: record.projectId || record.data?.projectId || "",
        contractKind: record.contractKind,
        status: record.status,
        googleDocId: record.googleDocId,
        googleDocUrl: record.googleDocUrl,
      })
    );
    setFormSessionKey((k) => k + 1);
    setHasUnsavedChanges(false);
  };

  const handleNewBlank = (skipConfirm = false) => {
    if (!skipConfirm && !confirmDiscard()) return;
    setSelectedContractId(null);
    setContractData(createDefaultContractData());
    setFormSessionKey((k) => k + 1);
    setHasUnsavedChanges(false);
  };

  const persistContract = async (
    overrideData?: RenovationContractData,
    forceNew = false
  ): Promise<string | null> => {
    if (!user?.uid) {
      showToast({
        type: "error",
        title: "Oturum Bulunamadı",
        message: "Sözleşme kaydetmek için lütfen giriş yapın.",
      });
      return null;
    }

    const dataToSave = overrideData || contractData;
    const normalizedItems = normalizeScopeItems(dataToSave.items || []);
    const effectiveData: RenovationContractData = {
      ...dataToSave,
      items: normalizedItems,
      subtotal: dataToSave.showItemPrices
        ? computeScopeItemsTotal(normalizedItems)
        : dataToSave.subtotal,
    };
    const calcFinancials = computeContractFinancials(effectiveData);

    const payload = {
      contractName:
        effectiveData.contractName.trim() || "Anahtar Teslim Tadilat Sözleşmesi",
      contractCode: effectiveData.contractCode || "",
      contractDate: effectiveData.contractDate || "",
      projectName: effectiveData.projectName || "",
      clientName: effectiveData.client?.name || "",
      projectId: effectiveData.projectId || "",
      proposalId: effectiveData.proposalId || "",
      subtotal: calcFinancials.subtotal,
      grandTotal: calcFinancials.grandTotal,
      isInvoiced: Boolean(effectiveData.isInvoiced),
      contractKind: effectiveData.contractKind || "main",
      status: effectiveData.status || "draft",
      googleDocId: effectiveData.googleDocId || "",
      googleDocUrl: effectiveData.googleDocUrl || "",
      data: {
        ...effectiveData,
        contractKind: effectiveData.contractKind || "main",
        status: effectiveData.status || "draft",
        items: normalizedItems,
      },
    };

    if (selectedContractId && !forceNew) {
      await updateUserContract(user.uid, selectedContractId, payload);
      return selectedContractId;
    } else {
      const newId = await addUserContract(user.uid, payload);
      setSelectedContractId(newId);
      setContractData((prev) => ({ ...prev, id: newId }));
      return newId;
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await persistContract();
      setHasUnsavedChanges(false);
      triggerSaveSuccess();
    } catch (err) {
      console.error("Sözleşme kaydetme hatası:", err);
      showToast({
        type: "error",
        title: "Kaydetme Hatası",
        message:
          err instanceof Error
            ? err.message
            : "Sözleşme kaydedilirken bir hata oluştu.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAsNew = async () => {
    const defaultName = `${contractData.contractName || "Sözleşme"} (Kopya)`;
    const enteredName = window.prompt(
      "Yeni sözleşme kopyası için bir ad belirleyin:",
      defaultName
    );
    if (!enteredName || !enteredName.trim()) return;

    setIsSaving(true);
    try {
      const forkedData: RenovationContractData = {
        ...contractData,
        id: undefined,
        contractName: enteredName.trim(),
        googleDocId: "",
        googleDocUrl: "",
      };
      await persistContract(forkedData, true);
      setContractData((prev) => ({
        ...prev,
        contractName: enteredName.trim(),
        googleDocId: "",
        googleDocUrl: "",
      }));
      setHasUnsavedChanges(false);
      triggerSaveSuccess();
    } catch (err) {
      console.error("Farklı kaydetme hatası:", err);
      showToast({
        type: "error",
        title: "Farklı Kaydetme Hatası",
        message: "Yeni kopya oluşturulurken bir hata oluştu.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteContract = async (contractId: string) => {
    if (!user?.uid) return;
    try {
      await deleteUserContract(user.uid, contractId);
      if (selectedContractId === contractId) {
        handleNewBlank(true);
      }
      showToast({
        type: "success",
        title: "Sözleşme Silindi",
        message: "Kayıtlı sözleşme Firestore'dan kaldırıldı.",
      });
    } catch (err) {
      console.error("Sözleşme silme hatası:", err);
      showToast({
        type: "error",
        title: "Silme Hatası",
        message: "Sözleşme silinirken bir hata oluştu.",
      });
    }
  };

  const handleDownloadPdf = async () => {
    if (!financials.isInstallmentValid) return;
    setIsDownloadingPdf(true);
    try {
      const fileName = await downloadContractPdf(contractData);
      showToast({
        type: "success",
        title: "PDF İndirildi",
        message: `"${fileName}" dosyası başarıyla indirildi.`,
      });
    } catch (err) {
      console.error("PDF indirme hatası:", err);
      showToast({
        type: "error",
        title: "PDF İndirme Hatası",
        message: "PDF oluşturulurken bir hata oluştu.",
      });
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleExportGoogleDocs = async () => {
    if (!financials.isInstallmentValid) return;
    setIsExportingDocs(true);
    try {
      const result = await exportContractToGoogleDocs(contractData, {
        existingFileId: contractData.googleDocId || undefined,
        contractId: selectedContractId || undefined,
      });

      const updatedData: RenovationContractData = {
        ...contractData,
        googleDocId: result.id,
        googleDocUrl: result.webViewLink,
      };
      setContractData(updatedData);

      // Persist googleDocId & googleDocUrl to Firestore so user can reopen/update later
      if (user?.uid) {
        try {
          await persistContract(updatedData, false);
          setHasUnsavedChanges(false);
        } catch (saveErr) {
          console.warn(
            "Google Doc oluşturuldu ancak Firestore kaydı güncellenemedi:",
            saveErr
          );
        }
      }

      showToast(
        {
          type: "success",
          title: result.wasUpdated
            ? "Google Docs Güncellendi"
            : "Google Docs Oluşturuldu",
          message: `"${result.name}" belgesi Google Drive hesabınızda hazır.`,
          actionLabel: "Google Docs'ta Aç",
          actionUrl: result.webViewLink,
        },
        12000
      );
    } catch (err) {
      console.error("Google Docs oluşturma hatası:", err);
      showToast(
        {
          type: "error",
          title: "Google Docs Hatası",
          message:
            err instanceof Error
              ? err.message
              : "Google Dokümanı oluşturulurken bir hata oluştu.",
        },
        9000
      );
    } finally {
      setIsExportingDocs(false);
    }
  };

  const handleQuickContractKindChange = async (nextKind: ContractKind) => {
    setContractData((prev) => ({ ...prev, contractKind: nextKind }));
    if (selectedContractId && user?.uid) {
      try {
        await updateUserContractMeta(user.uid, selectedContractId, {
          contractKind: nextKind,
        });
        triggerSaveSuccess();
      } catch (err) {
        console.error("Sözleşme türü güncelleme hatası:", err);
      }
    } else {
      setHasUnsavedChanges(true);
    }
  };

  const handleQuickContractStatusChange = async (nextStatus: ContractStatus) => {
    setContractData((prev) => ({ ...prev, status: nextStatus }));
    if (selectedContractId && user?.uid) {
      try {
        await updateUserContractMeta(user.uid, selectedContractId, {
          status: nextStatus,
        });
        triggerSaveSuccess();
      } catch (err) {
        console.error("Sözleşme durumu güncelleme hatası:", err);
      }
    } else {
      setHasUnsavedChanges(true);
    }
  };

  return (
    <div className={styles.builderWrapper}>
      {/* TOP MANAGEMENT BAR: SAVED CONTRACTS, PROJECT/PROPOSAL IMPORT, STATUS, NEW / SAVE AS NEW */}
      <ContractTopBar
        contracts={activeContracts}
        contractsLoading={contractsLoading}
        selectedContractId={selectedContractId}
        activeContractName={contractData.contractName}
        onChangeContractName={(name) => handleFieldChange("contractName", name)}
        activeContractKind={(contractData.contractKind || "main") as ContractKind}
        activeContractStatus={(contractData.status || "draft") as ContractStatus}
        onChangeContractKind={handleQuickContractKindChange}
        onChangeContractStatus={handleQuickContractStatusChange}
        projects={activeProjects}
        projectsLoading={projectsLoading}
        selectedImportProjectId={effectiveImportProjectId}
        onSelectImportProject={(projectId) =>
          setSelectedImportProjectId(projectId)
        }
        onOpenImportModal={() => setIsImportModalOpen(true)}
        hasUnsavedChanges={hasUnsavedChanges}
        isSaving={isSaving}
        saveSuccess={saveSuccess}
        onSelectContract={handleSelectContract}
        onNewBlank={() => handleNewBlank(false)}
        onSave={handleSave}
        onSaveAsNew={handleSaveAsNew}
        onDeleteContract={(id) => handleDeleteContract(id)}
      />

      {/* SPLIT-SCREEN: LEFT INPUT FORM + RIGHT LIVE PDF PREVIEW & ACTIONS */}
      <div className={styles.splitContainer}>
        <ContractForm
          key={formSessionKey}
          data={contractData}
          projects={activeProjects}
          contacts={activeContacts}
          onApplyContact={handleApplyContact}
          onChange={handleFieldChange}
          onClientChange={handleClientChange}
          onAddScopeItem={handleAddScopeItem}
          onDeleteScopeItem={handleDeleteScopeItem}
          onScopeItemChange={handleScopeItemChange}
          onAddInstallment={handleAddInstallment}
          onDeleteInstallment={handleDeleteInstallment}
          onInstallmentChange={handleInstallmentChange}
        />

        <ContractViewer
          data={debouncedData}
          isPendingUpdate={isPreviewPending}
          canExport={financials.isInstallmentValid}
          installmentTotalPercent={financials.installmentTotalPercent}
          isSaving={isSaving}
          saveSuccess={saveSuccess}
          isDownloadingPdf={isDownloadingPdf}
          isExportingDocs={isExportingDocs}
          googleDocUrl={contractData.googleDocUrl || undefined}
          onSave={handleSave}
          onDownloadPdf={handleDownloadPdf}
          onExportGoogleDocs={handleExportGoogleDocs}
        />
      </div>

      {/* IMPORT PROPOSAL MODAL (Project-scoped + Searchable) */}
      <ImportProposalModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        projects={activeProjects}
        projectsLoading={projectsLoading}
        selectedProjectId={effectiveImportProjectId}
        onSelectProject={(projectId) => setSelectedImportProjectId(projectId)}
        proposals={activeProjectProposals}
        proposalsLoading={proposalsLoading}
        onImport={(prop) => {
          const proj = activeProjects.find(
            (p) => p.id === (prop.projectId || effectiveImportProjectId)
          );
          applyProposalToContract(prop, proj?.name, false);
          showToast({
            type: "success",
            title: "Teklif Aktarıldı",
            message: `"${prop.name}" teklifinden veriler forma yüklendi.`,
          });
        }}
      />

      {/* FLOATING TOAST NOTIFICATION */}
      {toast &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className={`${styles.toast} ${
              toast.type === "error" ? styles.toastError : styles.toastSuccess
            }`}
            role="status"
            aria-live="polite"
          >
            <div className={styles.toastHeader}>
              <div className={styles.toastTitleRow}>
                {toast.type === "error" ? (
                  <TbAlertTriangle size={18} color="#f87171" />
                ) : (
                  <TbCheck size={18} color="#34d399" />
                )}
                <span>{toast.title}</span>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className={styles.toastCloseBtn}
                aria-label="Bildirimi kapat"
              >
                <TbX size={16} />
              </button>
            </div>
            <p className={styles.toastMessage}>{toast.message}</p>
            {toast.actionLabel && toast.actionUrl && (
              <div className={styles.toastActionRow}>
                <a
                  href={toast.actionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.toastActionLink}
                >
                  <TbExternalLink size={15} />
                  <span>{toast.actionLabel}</span>
                </a>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
