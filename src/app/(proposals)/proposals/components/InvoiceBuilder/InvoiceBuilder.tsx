"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import {
    ProjectItem,
    resolveProjectContactIds,
    subscribeToUserProjects,
} from "@/lib/fireabase/projectService";
import {
    ContactItem,
    contactToProposalClient,
} from "@/types/contact";
import { subscribeToUserContacts } from "@/lib/fireabase/contactService";
import {
    ProjectInvoiceRecord,
    ProposalStatus,
    subscribeToProjectInvoices,
    addProjectInvoice,
    updateProjectInvoice,
    updateProjectInvoiceStatus,
    deleteProjectInvoice,
    moveProjectInvoice,
} from "@/lib/fireabase/projectInvoiceService";
import {
    subscribeToProjectWorkItems,
    InvoiceWorkItem,
} from "@/lib/fireabase/invoiceWorkItemService";
import {
    ProjectCalculationRecord,
    subscribeToProjectCalculations,
} from "@/lib/fireabase/projectCalculationService";
import {
    calculateCalculationTotals,
    calculateProfitPricesExplicit,
} from "../../utils/calculatorMath";
import InvoiceForm from "../InvoiceForm/InvoiceForm";
import InvoiceProposalBar from "../InvoiceProposalBar/InvoiceProposalBar";
import ImportCalculationModal from "../ImportCalculationModal/ImportCalculationModal";
import MoveProposalModal from "../MoveProposalModal/MoveProposalModal";
import {
    InvoiceData,
    InvoiceItem,
    initialInvoiceData,
    calculateTotal,
} from "../../types/invoice";
import viewerStyles from "../invoicePDF/InvoiceViewer.module.css";
import styles from "./InvoiceBuilder.module.css";

// Dynamically import the PDF viewer with ssr: false
const InvoiceViewer = dynamic(() => import("../invoicePDF/InvoiceViewer"), {
    ssr: false,
    loading: () => (
        <div className={viewerStyles.loadingWrapper}>
            <div className={viewerStyles.spinner} />
            <p className={viewerStyles.loadingText}>PDF önizleme motoru hazırlanıyor...</p>
        </div>
    ),
});

const createBlankInvoiceData = (
    project: ProjectItem | null,
    nextIndex: number = 1,
    linkedContact?: ContactItem | null
): InvoiceData => {
    const contactFields = linkedContact
        ? contactToProposalClient(linkedContact)
        : { clientName: "", clientEmail: "", clientAddress: "" };
    return {
        documentTitle: project?.name
            ? `${project.name} Teklifi`
            : "Mimari Tasarım ve Uygulama Teklifi",
        invoiceNumber: `TEK-${new Date().getFullYear()}-${String(nextIndex).padStart(3, "0")}`,
        issueDate: new Date().toISOString().split("T")[0],
        clientName: contactFields.clientName,
        clientEmail: contactFields.clientEmail,
        clientAddress: contactFields.clientAddress,
        isBilled: Boolean(project?.isBilled),
        showOnlyTotal: false,
        items: [
            {
                id: "1",
                itemNumber: "01",
                title: "",
                description: "",
                price: "",
            },
        ],
        notes: initialInvoiceData.notes,
    };
};

export default function InvoiceBuilder() {
    const { user } = useAuth();
    const searchParams = useSearchParams();
    const urlProjectId = searchParams.get("projectId");
    const urlInvoiceId = searchParams.get("invoiceId");

    // 1. Projects & Contacts State
    const [projects, setProjects] = useState<ProjectItem[]>([]);
    const [contacts, setContacts] = useState<ContactItem[]>([]);
    const [selectedProjectId, setSelectedProjectId] = useState<string>("");
    const [projectsLoading, setProjectsLoading] = useState<boolean>(true);

    // 2. Project Invoices (Proposals) State
    const [invoices, setInvoices] = useState<ProjectInvoiceRecord[]>([]);
    const [invoicesLoading, setInvoicesLoading] = useState<boolean>(false);
    const [invoicesLoadedProjectId, setInvoicesLoadedProjectId] = useState<string>("");
    const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
    const [activeProposalName, setActiveProposalName] = useState<string>("");
    const [activeProposalStatus, setActiveProposalStatus] = useState<ProposalStatus>("draft");

    // 3. Current Invoice Form State
    const [invoiceData, setInvoiceData] = useState<InvoiceData>(() => createBlankInvoiceData(null, 1));
    const [debouncedData, setDebouncedData] = useState<InvoiceData>(() => createBlankInvoiceData(null, 1));

    // 4. Save & Feedback Status
    const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
    const saveSuccessTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    // 5. Calculator Work Items & Calculations for optional import
    const [calculatorWorkItems, setCalculatorWorkItems] = useState<InvoiceWorkItem[]>([]);
    const [calculations, setCalculations] = useState<ProjectCalculationRecord[]>([]);
    const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
    const [isMoveModalOpen, setIsMoveModalOpen] = useState<boolean>(false);
    const pendingMovedInvoiceIdRef = useRef<string | null>(null);

    // Subscribe to User Projects
    useEffect(() => {
        if (!user?.uid) {
            setProjects([]);
            setProjectsLoading(false);
            return;
        }

        setProjectsLoading(true);
        const unsubscribe = subscribeToUserProjects(user.uid, (fetchedProjects) => {
            setProjects(fetchedProjects);
            setProjectsLoading(false);

            // If URL specified a projectId, select that; otherwise fallback
            setSelectedProjectId((prev) => {
                if (urlProjectId && fetchedProjects.some((p) => p.id === urlProjectId)) {
                    return urlProjectId;
                }
                if (prev && fetchedProjects.some((p) => p.id === prev)) {
                    return prev;
                }
                return fetchedProjects.length > 0 ? fetchedProjects[0].id : "";
            });
        });

        return () => unsubscribe();
    }, [user?.uid, urlProjectId]);

    // Subscribe to User Contacts
    useEffect(() => {
        if (!user?.uid) {
            setContacts([]);
            return;
        }
        const unsub = subscribeToUserContacts(user.uid, (fetched) => {
            setContacts(fetched);
        });
        return () => unsub();
    }, [user?.uid]);

    // Subscribe to Proposals of the Selected Project
    useEffect(() => {
        if (!user?.uid || !selectedProjectId) {
            setInvoices([]);
            setInvoicesLoadedProjectId("");
            setSelectedInvoiceId(null);
            setInvoicesLoading(false);
            return;
        }

        let isActive = true;
        setInvoices([]);
        setInvoicesLoadedProjectId("");
        setInvoicesLoading(true);
        const unsubscribe = subscribeToProjectInvoices(
            user.uid,
            selectedProjectId,
            (fetchedInvoices) => {
                if (!isActive) return;
                setInvoices(fetchedInvoices);
                setInvoicesLoadedProjectId(selectedProjectId);
                setInvoicesLoading(false);
            }
        );

        return () => {
            isActive = false;
            unsubscribe();
        };
    }, [user?.uid, selectedProjectId]);

    // Subscribe to Calculator items of the Selected Project (for import feature fallback)
    useEffect(() => {
        if (!user?.uid || !selectedProjectId) {
            setCalculatorWorkItems([]);
            return;
        }

        let isActive = true;
        setCalculatorWorkItems([]);
        const unsubscribe = subscribeToProjectWorkItems(
            user.uid,
            selectedProjectId,
            (items) => {
                if (!isActive) return;
                setCalculatorWorkItems(items);
            }
        );

        return () => {
            isActive = false;
            unsubscribe();
        };
    }, [user?.uid, selectedProjectId]);

    // Subscribe to Multiple Calculations of the Selected Project
    useEffect(() => {
        if (!user?.uid || !selectedProjectId) {
            setCalculations([]);
            return;
        }

        let isActive = true;
        setCalculations([]);
        const unsubscribe = subscribeToProjectCalculations(
            user.uid,
            selectedProjectId,
            (fetchedCalcs) => {
                if (!isActive) return;
                setCalculations(fetchedCalcs);
            }
        );

        return () => {
            isActive = false;
            unsubscribe();
        };
    }, [user?.uid, selectedProjectId]);

    // Currently selected project object & its linked contact
    const selectedProject = useMemo(() => {
        return projects.find((p) => p.id === selectedProjectId) || null;
    }, [projects, selectedProjectId]);

    const selectedProjectContacts = useMemo(() => {
        if (!selectedProject) return [];
        const ids = resolveProjectContactIds(selectedProject);
        return ids
            .map((id) => contacts.find((c) => c.id === id))
            .filter((c): c is ContactItem => Boolean(c));
    }, [contacts, selectedProject]);

    const selectedProjectContact = selectedProjectContacts[0] || null;

    // Auto-load latest proposal or initialize defaults when project changes
    const previousProjectIdRef = useRef<string>("");
    const handledUrlInvoiceIdRef = useRef<string | null>(null);

    // Clean up pending timeout on unmount
    useEffect(() => {
        return () => {
            if (saveSuccessTimeoutRef.current) {
                clearTimeout(saveSuccessTimeoutRef.current);
            }
        };
    }, []);

    // Warn before closing tab if there are unsaved proposal edits
    useEffect(() => {
        if (!hasUnsavedChanges) return;
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = "";
        };
        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }, [hasUnsavedChanges]);

    useEffect(() => {
        if (!selectedProjectId) return;
        // Wait until Firestore has delivered the snapshot for the currently selected project
        if (invoicesLoadedProjectId !== selectedProjectId) return;

        // If a proposal was just moved/reassigned to this project, latch onto it
        if (pendingMovedInvoiceIdRef.current) {
            const movedInvoice = invoices.find((inv) => inv.id === pendingMovedInvoiceIdRef.current);
            if (movedInvoice) {
                pendingMovedInvoiceIdRef.current = null;
                previousProjectIdRef.current = selectedProjectId;
                setSelectedInvoiceId(movedInvoice.id);
                setActiveProposalName(movedInvoice.name);
                setActiveProposalStatus(movedInvoice.status);
                if (movedInvoice.data) {
                    setInvoiceData(movedInvoice.data);
                }
                setHasUnsavedChanges(false);
                return;
            }
        }

        // If a specific invoiceId is passed in URL query and matching invoice exists in current project
        if (
            urlInvoiceId &&
            invoices.length > 0 &&
            handledUrlInvoiceIdRef.current !== urlInvoiceId
        ) {
            const foundInvoice = invoices.find((inv) => inv.id === urlInvoiceId);
            if (foundInvoice) {
                handledUrlInvoiceIdRef.current = urlInvoiceId;
                previousProjectIdRef.current = selectedProjectId;
                setSelectedInvoiceId(foundInvoice.id);
                setActiveProposalName(foundInvoice.name);
                setActiveProposalStatus(foundInvoice.status);
                if (foundInvoice.data) {
                    setInvoiceData(foundInvoice.data);
                }
                setHasUnsavedChanges(false);
                return;
            }
        }

        // When switching to a different project (only once its snapshot has loaded)
        if (previousProjectIdRef.current !== selectedProjectId) {
            if (pendingMovedInvoiceIdRef.current) {
                // Moving in progress; hold current form state until snapshot arrives
                return;
            }

            previousProjectIdRef.current = selectedProjectId;

            if (invoices.length > 0) {
                const latest = invoices[0];
                setSelectedInvoiceId(latest.id);
                setActiveProposalName(latest.name);
                setActiveProposalStatus(latest.status);
                if (latest.data) {
                    setInvoiceData(latest.data);
                }
                setHasUnsavedChanges(false);
            } else {
                // Initialize clean blank invoice customized with project name & linked contact
                setSelectedInvoiceId(null);
                const defaultName = `${selectedProject?.name || "Proje"} - Teklif 1`;
                setActiveProposalName(defaultName);
                setActiveProposalStatus("draft");
                setInvoiceData(
                    createBlankInvoiceData(selectedProject, 1, selectedProjectContact)
                );
                setHasUnsavedChanges(false);
            }
        }
    }, [
        selectedProjectId,
        invoicesLoadedProjectId,
        invoices,
        selectedProject,
        selectedProjectContact,
        urlInvoiceId,
    ]);

    // Debounce PDF re-render so typing smoothly batches changes instead of rebuilding on every keystroke
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedData(invoiceData);
        }, 700);

        return () => clearTimeout(timer);
    }, [invoiceData]);

    const isPreviewPending = invoiceData !== debouncedData;

    const confirmDiscardUnsaved = (): boolean => {
        if (!hasUnsavedChanges) return true;
        return window.confirm(
            "Kaydedilmemiş değişiklikleriniz var. Devam ederseniz bu değişiklikler kaybolacak. Devam etmek istiyor musunuz?"
        );
    };

    // Project change handler
    const handleSelectProject = (projectId: string) => {
        if (projectId === selectedProjectId) return;
        if (!confirmDiscardUnsaved()) return;
        setSelectedProjectId(projectId);
        setSelectedInvoiceId(null);
        setHasUnsavedChanges(false);
    };

    // Form input change handlers
    const handleFieldChange = <K extends keyof InvoiceData>(
        field: K,
        value: InvoiceData[K]
    ) => {
        setInvoiceData((prev) => ({
            ...prev,
            [field]: value,
        }));
        setHasUnsavedChanges(true);
    };

    const handleAddItem = () => {
        setInvoiceData((prev) => {
            const nextIndex = prev.items.length + 1;
            const newItem: InvoiceItem = {
                id: Date.now().toString(),
                itemNumber: String(nextIndex).padStart(2, "0"),
                title: "",
                description: "",
                price: "",
            };
            return {
                ...prev,
                items: [...prev.items, newItem],
            };
        });
        setHasUnsavedChanges(true);
    };

    const handleDeleteItem = (id: string) => {
        setInvoiceData((prev) => ({
            ...prev,
            items: prev.items.filter((item) => item.id !== id),
        }));
        setHasUnsavedChanges(true);
    };

    const handleItemChange = (
        id: string,
        field: keyof InvoiceItem,
        value: string
    ) => {
        setInvoiceData((prev) => ({
            ...prev,
            items: prev.items.map((item) =>
                item.id === id ? { ...item, [field]: value } : item
            ),
        }));
        setHasUnsavedChanges(true);
    };

    // Trigger visual success confirmation
    const triggerSaveSuccess = () => {
        setSaveSuccess(true);
        if (saveSuccessTimeoutRef.current) {
            clearTimeout(saveSuccessTimeoutRef.current);
        }
        saveSuccessTimeoutRef.current = setTimeout(() => {
            setSaveSuccess(false);
        }, 2200);
    };

    // 1. Select a Saved Proposal
    const handleSelectInvoice = (invoice: ProjectInvoiceRecord) => {
        if (invoice.id === selectedInvoiceId) return;
        if (!confirmDiscardUnsaved()) return;
        setSelectedInvoiceId(invoice.id);
        setActiveProposalName(invoice.name);
        setActiveProposalStatus(invoice.status);
        if (invoice.data) {
            setInvoiceData(invoice.data);
        }
        setHasUnsavedChanges(false);
    };

    // 2. Start a New Blank Proposal under the current project
    const handleNewBlank = (skipUnsavedCheck: boolean = false) => {
        if (!skipUnsavedCheck && !confirmDiscardUnsaved()) return;
        setSelectedInvoiceId(null);
        const nextIndex = invoices.length + 1;
        const newName = `${selectedProject?.name || "Proje"} - Teklif ${nextIndex}`;
        setActiveProposalName(newName);
        setActiveProposalStatus("draft");
        setInvoiceData(
            createBlankInvoiceData(selectedProject, nextIndex, selectedProjectContact)
        );
        setHasUnsavedChanges(false);
    };

    const handleApplyContact = (contact: ContactItem) => {
        const mapped = contactToProposalClient(contact);
        setInvoiceData((prev) => ({
            ...prev,
            clientName: mapped.clientName,
            clientEmail: mapped.clientEmail,
            clientAddress: mapped.clientAddress,
        }));
        setHasUnsavedChanges(true);
    };

    // 3. Save / Update Proposal
    const handleSave = async () => {
        if (!user?.uid || !selectedProjectId) {
            alert("Lütfen önce bir proje seçiniz.");
            return;
        }

        const totalFormatted = calculateTotal(invoiceData.items);
        const proposalName =
            activeProposalName.trim() ||
            invoiceData.documentTitle.trim() ||
            `${selectedProject?.name || "Proje"} Teklifi`;

        setIsSaving(true);
        try {
            if (selectedInvoiceId) {
                // Update existing proposal
                await updateProjectInvoice(user.uid, selectedProjectId, selectedInvoiceId, {
                    name: proposalName,
                    projectName: selectedProject?.name || "",
                    invoiceNumber: invoiceData.invoiceNumber,
                    totalAmount: totalFormatted,
                    itemCount: invoiceData.items.length,
                    isBilled: invoiceData.isBilled,
                    status: activeProposalStatus,
                    data: invoiceData,
                });
            } else {
                // Create new proposal
                const newDocId = await addProjectInvoice(user.uid, selectedProjectId, {
                    projectId: selectedProjectId,
                    projectName: selectedProject?.name || "",
                    name: proposalName,
                    invoiceNumber: invoiceData.invoiceNumber,
                    totalAmount: totalFormatted,
                    itemCount: invoiceData.items.length,
                    isBilled: invoiceData.isBilled,
                    status: activeProposalStatus,
                    data: invoiceData,
                });
                setSelectedInvoiceId(newDocId);
            }

            setHasUnsavedChanges(false);
            triggerSaveSuccess();
        } catch (error) {
            console.error("Error saving proposal:", error);
            alert("Teklif kaydedilirken bir hata oluştu. Lütfen tekrar deneyin.");
        } finally {
            setIsSaving(false);
        }
    };

    // 4. Save As New (Fork / Versioning)
    const handleSaveAsNew = async () => {
        if (!user?.uid || !selectedProjectId) return;

        const defaultName = `${activeProposalName} (Revize)`;
        const newName = window.prompt(
            "Yeni teklif versiyonu için bir isim belirleyiniz:",
            defaultName
        );

        if (!newName || !newName.trim()) return;

        const totalFormatted = calculateTotal(invoiceData.items);
        setIsSaving(true);
        try {
            const newDocId = await addProjectInvoice(user.uid, selectedProjectId, {
                projectId: selectedProjectId,
                projectName: selectedProject?.name || "",
                name: newName.trim(),
                invoiceNumber: invoiceData.invoiceNumber,
                totalAmount: totalFormatted,
                itemCount: invoiceData.items.length,
                isBilled: invoiceData.isBilled,
                status: activeProposalStatus,
                data: invoiceData,
            });

            setSelectedInvoiceId(newDocId);
            setActiveProposalName(newName.trim());
            setHasUnsavedChanges(false);
            triggerSaveSuccess();
        } catch (error) {
            console.error("Error saving as new proposal:", error);
            alert("Farklı kaydetme sırasında bir hata oluştu.");
        } finally {
            setIsSaving(false);
        }
    };

    // 5. Delete Proposal
    const handleDeleteInvoice = async (invoiceId: string, invoiceName: string) => {
        if (!user?.uid || !selectedProjectId) return;

        try {
            await deleteProjectInvoice(user.uid, selectedProjectId, invoiceId);

            // If the currently open proposal was deleted, reset to blank
            if (selectedInvoiceId === invoiceId) {
                handleNewBlank(true);
            }
        } catch (error) {
            console.error("Error deleting proposal:", error);
            alert("Teklif silinirken bir hata oluştu.");
        }
    };

    // 6. Move / Reassign Proposal to another project
    const handleMoveProposal = async (targetProjectId: string, isCopy: boolean) => {
        if (!user?.uid || !selectedProjectId || !targetProjectId) return;
        const targetProject = projects.find((p) => p.id === targetProjectId);
        if (!targetProject) return;

        const totalFormatted = calculateTotal(invoiceData.items);
        const proposalName =
            activeProposalName.trim() ||
            invoiceData.documentTitle.trim() ||
            `${targetProject.name} Teklifi`;

        setIsSaving(true);
        try {
            const newDocId = await moveProjectInvoice(
                user.uid,
                selectedProjectId,
                targetProjectId,
                selectedInvoiceId,
                {
                    projectId: targetProjectId,
                    projectName: targetProject.name,
                    name: proposalName,
                    invoiceNumber: invoiceData.invoiceNumber,
                    totalAmount: totalFormatted,
                    itemCount: invoiceData.items.length,
                    isBilled: invoiceData.isBilled,
                    data: invoiceData,
                },
                isCopy
            );

            // Set pending invoice ref to ensure we stay on this proposal when target invoices load
            pendingMovedInvoiceIdRef.current = newDocId;
            previousProjectIdRef.current = targetProjectId;
            handledUrlInvoiceIdRef.current = newDocId;

            // Switch to target project
            setSelectedProjectId(targetProjectId);
            setSelectedInvoiceId(newDocId);
            setActiveProposalName(proposalName);
            setHasUnsavedChanges(false);
            setIsMoveModalOpen(false);
            triggerSaveSuccess();

            // Seamlessly update browser URL without page reload
            if (typeof window !== "undefined") {
                window.history.replaceState(
                    null,
                    "",
                    `/proposals?projectId=${targetProjectId}&invoiceId=${newDocId}`
                );
            }
        } catch (error) {
            console.error("Error moving proposal:", error);
            alert("Teklif aktarılırken bir hata oluştu. Lütfen tekrar deneyin.");
        } finally {
            setIsSaving(false);
        }
    };

    // 7. Optional: Import Work Items from Selected Calculation
    const handleSelectCalculationForImport = (calc: ProjectCalculationRecord) => {
        const isProjectBilled = Boolean(selectedProject?.isBilled);
        const profitMap = calculateProfitPricesExplicit(
            calc.items,
            calc.targetProfit || 0,
            isProjectBilled,
            calc.useGrossUp || false,
            calc.roundUpStep || 0
        );

        const importedItems: InvoiceItem[] = calc.items.map((item, index) => {
            const detail = profitMap.get(item.id || String(index));
            const finalPrice = detail ? detail.profitPrice : Number(item.rawCost || 0);

            return {
                id: item.id || String(index + 1),
                itemNumber: item.number || String(index + 1).padStart(2, "0"),
                title: item.name,
                description: item.description || "",
                price: finalPrice.toLocaleString("tr-TR", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                }),
            };
        });

        setInvoiceData((prev) => ({
            ...prev,
            isBilled: isProjectBilled,
            items: importedItems,
        }));
        setHasUnsavedChanges(true);
        setIsImportModalOpen(false);
    };

    // Synthesize displayCalculations (including legacy items fallback if any)
    const displayCalculations = useMemo(() => {
        if (calculations.length > 0) return calculations;
        if (calculatorWorkItems.length > 0 && selectedProject) {
            const totals = calculateCalculationTotals(
                calculatorWorkItems,
                Number(selectedProject.targetProfit) || 0,
                Boolean(selectedProject.isBilled),
                false
            );
            return [
                {
                    id: "legacy_calc",
                    projectId: selectedProjectId,
                    name: "Varsayılan Hesap (Mevcut Kalemler)",
                    targetProfit: Number(selectedProject.targetProfit) || 0,
                    useGrossUp: false,
                    totalRawCost: totals.totalRawCost,
                    effectiveProfit: totals.effectiveProfit,
                    totalOfferedPrice: totals.totalOfferedPrice,
                    itemCount: calculatorWorkItems.length,
                    items: calculatorWorkItems,
                } as ProjectCalculationRecord,
            ];
        }
        return [];
    }, [calculations, calculatorWorkItems, selectedProject, selectedProjectId]);

    const handleChangeProposalStatus = async (nextStatus: ProposalStatus) => {
        setActiveProposalStatus(nextStatus);
        if (selectedInvoiceId && user?.uid && selectedProjectId) {
            try {
                await updateProjectInvoiceStatus(
                    user.uid,
                    selectedProjectId,
                    selectedInvoiceId,
                    nextStatus
                );
                triggerSaveSuccess();
            } catch (error) {
                console.error("Error updating proposal status:", error);
            }
        } else {
            setHasUnsavedChanges(true);
        }
    };

    return (
        <div className={styles.builderWrapper}>
            {/* TOP MANAGEMENT BAR: PROJECT SELECTION, PROPOSAL SELECTOR, NAME & ACTIONS */}
            <InvoiceProposalBar
                projects={projects}
                selectedProjectId={selectedProjectId}
                onSelectProject={handleSelectProject}
                projectsLoading={projectsLoading}
                invoices={invoices}
                invoicesLoading={invoicesLoading}
                selectedInvoiceId={selectedInvoiceId}
                activeProposalName={activeProposalName}
                onChangeProposalName={(name) => {
                    setActiveProposalName(name);
                    setHasUnsavedChanges(true);
                }}
                activeProposalStatus={activeProposalStatus}
                onChangeProposalStatus={handleChangeProposalStatus}
                onSelectInvoice={handleSelectInvoice}
                onNewBlank={() => handleNewBlank(false)}
                onSave={handleSave}
                onSaveAsNew={handleSaveAsNew}
                onDeleteInvoice={handleDeleteInvoice}
                onOpenMoveModal={() => setIsMoveModalOpen(true)}
                onImportFromCalculator={() => setIsImportModalOpen(true)}
                hasCalculatorItems={displayCalculations.length > 0}
                isSaving={isSaving}
                hasUnsavedChanges={hasUnsavedChanges}
                saveSuccess={saveSuccess}
            />

            {/* MAIN 2-COLUMN DISPLAY: FORM & LIVE PDF */}
            <div className={styles.invoiceContainer}>
                {/* Component 1: Form Inputs */}
                <InvoiceForm
                    data={invoiceData}
                    contacts={contacts}
                    projectLinkedContacts={selectedProjectContacts}
                    onApplyContact={handleApplyContact}
                    onChange={handleFieldChange}
                    onAddItem={handleAddItem}
                    onDeleteItem={handleDeleteItem}
                    onItemChange={handleItemChange}
                />

                {/* Component 2: Rendered PDF Viewer receiving input values */}
                <InvoiceViewer data={debouncedData} isPendingUpdate={isPreviewPending} />
            </div>

            {/* MODAL: SELECT CALCULATION TO IMPORT */}
            <ImportCalculationModal
                isOpen={isImportModalOpen}
                onClose={() => setIsImportModalOpen(false)}
                projectName={selectedProject?.name || ""}
                isProjectBilled={Boolean(selectedProject?.isBilled)}
                calculations={displayCalculations}
                onSelectCalculation={handleSelectCalculationForImport}
            />

            {/* MODAL: MOVE / REASSIGN PROPOSAL TO ANOTHER PROJECT */}
            <MoveProposalModal
                isOpen={isMoveModalOpen}
                onClose={() => setIsMoveModalOpen(false)}
                currentProjectId={selectedProjectId}
                currentProjectName={selectedProject?.name || ""}
                proposalName={activeProposalName || invoiceData.documentTitle || "Teklif"}
                itemCount={invoiceData.items.length}
                totalAmount={calculateTotal(invoiceData.items)}
                projects={projects}
                isSaving={isSaving}
                onConfirmMove={handleMoveProposal}
            />
        </div>
    );
}
