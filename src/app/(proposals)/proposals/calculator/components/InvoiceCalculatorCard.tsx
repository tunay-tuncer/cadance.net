"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/context/AuthContext";
import {
    ProjectItem,
    subscribeToUserProjects,
    updateUserProject,
    toggleUserProjectBilled,
} from "@/lib/fireabase/projectService";
import {
    InvoiceWorkItem,
    NewWorkItemInput,
    subscribeToProjectWorkItems,
} from "@/lib/fireabase/invoiceWorkItemService";
import {
    ProjectCalculationRecord,
    subscribeToProjectCalculations,
    addProjectCalculation,
    updateProjectCalculation,
    deleteProjectCalculation,
    moveProjectCalculation,
} from "@/lib/fireabase/projectCalculationService";
import {
    calculateCalculationTotals,
    calculateProfitPricesExplicit,
    ROUND_UP_OPTIONS,
    roundUpAmount,
} from "../../utils/calculatorMath";
import { parseTurkishNumber } from "../../types/invoice";
import {
    exportCalculatorToExcel,
    exportCalculatorToGoogleSheets,
    exportCalculatorToCsv,
    SpreadsheetExportMode,
} from "../../utils/calculatorExport";
import MoveCalculationModal from "./MoveCalculationModal/MoveCalculationModal";
import {
    MdWorkOutline,
    MdFormatListNumbered,
    MdTitle,
    MdDescription,
    MdAttachMoney,
    MdBusiness,
    MdAdd,
    MdEdit,
    MdDelete,
    MdCheck,
    MdClose,
    MdContentCopy,
    MdSearch,
    MdTrendingUp,
    MdInfoOutline,
    MdDragIndicator,
    MdKeyboardArrowUp,
    MdKeyboardArrowDown,
    MdArchitecture,
    MdUndo,
} from "react-icons/md";
import { TbCalculator, TbReceiptTax } from "react-icons/tb";
import CalculatorCalculationBar from "./CalculatorCalculationBar";
import CustomBillableFilterDropdown from "./CustomBillableFilterDropdown";
import CustomBillableStatusDropdown from "./CustomBillableStatusDropdown";
import styles from "./InvoiceCalculatorCard.module.css";

const formatCurrency = (amount: number): string => {
    return `₺${Math.round(amount).toLocaleString("tr-TR")}`;
};

const renumberWorkItems = (items: InvoiceWorkItem[]): InvoiceWorkItem[] => {
    return items.map((item, idx) => ({
        ...item,
        number: String(idx + 1).padStart(2, "0"),
    }));
};

export default function InvoiceCalculatorCard() {
    const { user } = useAuth();

    // 1. Projects State
    const [projects, setProjects] = useState<ProjectItem[]>([]);
    const [selectedProjectId, setSelectedProjectId] = useState<string>("");
    const [projectsLoading, setProjectsLoading] = useState<boolean>(true);

    // 2. Calculations (Multiple Calculation Scenarios per Project)
    const [calculations, setCalculations] = useState<ProjectCalculationRecord[]>([]);
    const [calculationsLoadedProjectId, setCalculationsLoadedProjectId] = useState<string>("");
    const [selectedCalculationId, setSelectedCalculationId] = useState<string | null>(null);
    const [activeCalculationName, setActiveCalculationName] = useState<string>("");
    const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
    const saveSuccessTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const [isMoveModalOpen, setIsMoveModalOpen] = useState<boolean>(false);
    const pendingMovedCalculationIdRef = useRef<string | null>(null);

    // 3. Target Profit, Tax Mode & Round-Up State (for active calculation)
    const [targetProfit, setTargetProfit] = useState<number>(0);
    const [targetProfitInput, setTargetProfitInput] = useState<string>("");
    const [useGrossUp, setUseGrossUp] = useState<boolean>(false);
    const [roundUpStep, setRoundUpStep] = useState<number>(0);

    // 4. Work Items State (for active calculation)
    const [workItems, setWorkItems] = useState<InvoiceWorkItem[]>([]);
    const [legacyWorkItems, setLegacyWorkItems] = useState<InvoiceWorkItem[]>([]);
    const [legacyItemsLoadedProjectId, setLegacyItemsLoadedProjectId] = useState<string>("");

    // 5. Search & Filter State
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [billableFilter, setBillableFilter] = useState<"ALL" | "BILLABLE" | "NON_BILLABLE">("ALL");

    // 6. Inline Add Row State
    const [isAddingRow, setIsAddingRow] = useState<boolean>(false);
    const [newNumber, setNewNumber] = useState<string>("");
    const [newName, setNewName] = useState<string>("");
    const [newDescription, setNewDescription] = useState<string>("");
    const [newRawCost, setNewRawCost] = useState<string>("");
    const [newCanBeBilled, setNewCanBeBilled] = useState<boolean>(true);
    const [newIsConsultingFee, setNewIsConsultingFee] = useState<boolean>(false);
    const newNameInputRef = useRef<HTMLInputElement>(null);

    // 7. Inline Edit Row State
    const [editingItemId, setEditingItemId] = useState<string | null>(null);
    const [editNumber, setEditNumber] = useState<string>("");
    const [editName, setEditName] = useState<string>("");
    const [editDescription, setEditDescription] = useState<string>("");
    const [editRawCost, setEditRawCost] = useState<string>("");
    const [editCanBeBilled, setEditCanBeBilled] = useState<boolean>(true);
    const [editIsConsultingFee, setEditIsConsultingFee] = useState<boolean>(false);

    // 8. Drag & Drop Reorder State
    const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
    const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);
    const [dragOverPosition, setDragOverPosition] = useState<"above" | "below" | null>(null);

    // 9. Export State, Linked Google Sheets & Toast Notice
    const [googleSheetFullId, setGoogleSheetFullId] = useState<string>("");
    const [googleSheetFullUrl, setGoogleSheetFullUrl] = useState<string>("");
    const [googleSheetClientId, setGoogleSheetClientId] = useState<string>("");
    const [googleSheetClientUrl, setGoogleSheetClientUrl] = useState<string>("");
    const [isExporting, setIsExporting] = useState<boolean>(false);
    const [showTaxNoticeDetails, setShowTaxNoticeDetails] = useState<boolean>(false);
    const [exportNotice, setExportNotice] = useState<{
        type: "success" | "info" | "error";
        title: string;
        message: string;
        actionUrl?: string;
        actionLabel?: string;
        onAction?: () => void;
    } | null>(null);
    const exportNoticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // 10. Undo Buffer for Deleted Work Item
    const [lastDeletedItem, setLastDeletedItem] = useState<{
        item: InvoiceWorkItem;
        index: number;
    } | null>(null);
    const undoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (exportNoticeTimeoutRef.current) {
                clearTimeout(exportNoticeTimeoutRef.current);
            }
            if (undoTimeoutRef.current) {
                clearTimeout(undoTimeoutRef.current);
            }
        };
    }, []);

    // Subscribe to user projects
    useEffect(() => {
        if (!user?.uid) {
            setProjects([]);
            setProjectsLoading(false);
            return;
        }

        const unsubscribe = subscribeToUserProjects(user.uid, (fetched) => {
            setProjects(fetched);
            setProjectsLoading(false);
            if (fetched.length > 0) {
                setSelectedProjectId((prev) => prev || fetched[0].id);
            }
        });

        return () => unsubscribe();
    }, [user?.uid]);

    // Helpers to cleanly apply or reset active calculation state
    const resetActiveCalculationState = () => {
        setSelectedCalculationId(null);
        setActiveCalculationName("");
        setTargetProfit(0);
        setTargetProfitInput("");
        setUseGrossUp(false);
        setRoundUpStep(0);
        setWorkItems([]);
        setGoogleSheetFullId("");
        setGoogleSheetFullUrl("");
        setGoogleSheetClientId("");
        setGoogleSheetClientUrl("");
        setEditingItemId(null);
        setIsAddingRow(false);
        setLastDeletedItem(null);
        setHasUnsavedChanges(false);
    };

    const applyCalculationRecord = (calc: ProjectCalculationRecord) => {
        setSelectedCalculationId(calc.id);
        setActiveCalculationName(calc.name);
        setTargetProfit(calc.targetProfit || 0);
        setTargetProfitInput(
            calc.targetProfit > 0 ? calc.targetProfit.toLocaleString("tr-TR") : ""
        );
        setUseGrossUp(Boolean(calc.useGrossUp));
        setRoundUpStep(Number(calc.roundUpStep) || 0);
        setWorkItems(calc.items || []);
        setGoogleSheetFullId(calc.googleSheetFullId || "");
        setGoogleSheetFullUrl(calc.googleSheetFullUrl || "");
        setGoogleSheetClientId(calc.googleSheetClientId || "");
        setGoogleSheetClientUrl(calc.googleSheetClientUrl || "");
        setEditingItemId(null);
        setIsAddingRow(false);
        setLastDeletedItem(null);
        setHasUnsavedChanges(false);
    };

    // Subscribe to calculations for selected project
    useEffect(() => {
        if (!user?.uid || !selectedProjectId) {
            setCalculations([]);
            setCalculationsLoadedProjectId("");
            setSelectedCalculationId(null);
            return;
        }

        let isActive = true;
        setCalculations([]);
        setCalculationsLoadedProjectId("");

        const unsubscribe = subscribeToProjectCalculations(
            user.uid,
            selectedProjectId,
            (fetchedCalcs) => {
                if (!isActive) return;
                setCalculations(fetchedCalcs);
                setCalculationsLoadedProjectId(selectedProjectId);
            }
        );

        return () => {
            isActive = false;
            unsubscribe();
        };
    }, [user?.uid, selectedProjectId]);

    // Fallback: Subscribe to legacy work items for project if needed
    useEffect(() => {
        if (!user?.uid || !selectedProjectId) {
            setLegacyWorkItems([]);
            setLegacyItemsLoadedProjectId("");
            return;
        }

        let isActive = true;
        setLegacyWorkItems([]);
        setLegacyItemsLoadedProjectId("");

        const unsubscribe = subscribeToProjectWorkItems(
            user.uid,
            selectedProjectId,
            (fetched) => {
                if (!isActive) return;
                setLegacyWorkItems(fetched);
                setLegacyItemsLoadedProjectId(selectedProjectId);
            }
        );

        return () => {
            isActive = false;
            unsubscribe();
        };
    }, [user?.uid, selectedProjectId]);

    // Currently selected project
    const selectedProject = useMemo(() => {
        return projects.find((p) => p.id === selectedProjectId) || null;
    }, [projects, selectedProjectId]);

    // Project switch & initial calculation load tracker
    const loadedProjectIdRef = useRef<string>("");

    // Reset loadedProjectIdRef when selectedProjectId changes
    useEffect(() => {
        if (!pendingMovedCalculationIdRef.current) {
            loadedProjectIdRef.current = "";
        }
    }, [selectedProjectId]);

    // Auto-select latest calculation ONLY after Firestore snapshot for THIS project has arrived
    useEffect(() => {
        if (!selectedProjectId) return;
        if (calculationsLoadedProjectId !== selectedProjectId) return;

        // If a calculation was just moved/reassigned to this project, latch onto it
        if (pendingMovedCalculationIdRef.current) {
            const movedCalc = calculations.find((c) => c.id === pendingMovedCalculationIdRef.current);
            if (movedCalc) {
                pendingMovedCalculationIdRef.current = null;
                loadedProjectIdRef.current = selectedProjectId;
                applyCalculationRecord(movedCalc);
            }
            return;
        }

        // Only auto-load if we haven't loaded the initial calculation for this project yet
        if (loadedProjectIdRef.current !== selectedProjectId) {
            if (calculations.length > 0) {
                loadedProjectIdRef.current = selectedProjectId;
                applyCalculationRecord(calculations[0]);
            } else if (selectedProject) {
                // Wait for legacy work items snapshot for this project before falling back to blank
                if (legacyItemsLoadedProjectId !== selectedProjectId) return;

                loadedProjectIdRef.current = selectedProjectId;
                if (legacyWorkItems.length > 0) {
                    const profit = Number(selectedProject.targetProfit) || 0;
                    setSelectedCalculationId(null);
                    setActiveCalculationName(`${selectedProject.name} - Hesap 1`);
                    setTargetProfit(profit);
                    setTargetProfitInput(profit > 0 ? profit.toLocaleString("tr-TR") : "");
                    setUseGrossUp(false);
                    setRoundUpStep(0);
                    setWorkItems(legacyWorkItems);
                    setGoogleSheetFullId("");
                    setGoogleSheetFullUrl("");
                    setGoogleSheetClientId("");
                    setGoogleSheetClientUrl("");
                    setEditingItemId(null);
                    setIsAddingRow(false);
                    setHasUnsavedChanges(false);
                } else {
                    resetActiveCalculationState();
                }
            }
        }
    }, [
        selectedProjectId,
        calculations,
        calculationsLoadedProjectId,
        selectedProject,
        legacyWorkItems,
        legacyItemsLoadedProjectId,
    ]);

    // Financial Metrics Calculations (Single Source of Truth from calculatorMath)
    const agreedPayment = selectedProject?.agreedPayment || 0;
    const isProjectBilled = Boolean(selectedProject?.isBilled);

    const calculationTotals = useMemo(() => {
        return calculateCalculationTotals(
            workItems,
            targetProfit,
            isProjectBilled,
            useGrossUp,
            roundUpStep
        );
    }, [workItems, targetProfit, isProjectBilled, useGrossUp, roundUpStep]);

    const itemProfitMap = useMemo(() => {
        return calculateProfitPricesExplicit(
            workItems,
            targetProfit,
            isProjectBilled,
            useGrossUp,
            roundUpStep
        );
    }, [workItems, targetProfit, isProjectBilled, useGrossUp, roundUpStep]);

    const {
        totalRawCost,
        billableCost,
        nonBillableCost,
        consultingFeeTotal,
        profitTax,
        nonBillableTaxCompensation,
        effectiveProfit,
        distributableProfit,
        totalTaxAmount,
    } = calculationTotals;

    const estimatedMargin = agreedPayment - totalRawCost;
    const marginPercent = agreedPayment > 0 ? ((estimatedMargin / agreedPayment) * 100).toFixed(0) : "0";

    // Filtered Work Items
    const displayedItems = useMemo(() => {
        return workItems.filter((item) => {
            const matchesSearch =
                item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                item.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
                item.number.toLowerCase().includes(searchQuery.toLowerCase());

            if (!matchesSearch) return false;

            if (billableFilter === "BILLABLE") return !item.isConsultingFee && item.canBeBilled;
            if (billableFilter === "NON_BILLABLE") return !item.isConsultingFee && !item.canBeBilled;
            return true;
        });
    }, [workItems, searchQuery, billableFilter]);

    // Handle target profit input change
    const handleTargetProfitChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const raw = e.target.value;
        setTargetProfitInput(raw);
        const parsed = parseTurkishNumber(raw);
        setTargetProfit(!isNaN(parsed) && parsed >= 0 ? parsed : 0);
        setHasUnsavedChanges(true);
    };

    const handleTargetProfitFocus = () => {
        if (targetProfit > 0) {
            setTargetProfitInput(String(targetProfit).replace(".", ","));
        }
    };

    const handleTargetProfitBlur = () => {
        if (targetProfit > 0) {
            setTargetProfitInput(targetProfit.toLocaleString("tr-TR"));
        } else {
            setTargetProfitInput("");
        }
    };

    // Toggle project billed status
    const handleToggleProjectBilled = async () => {
        if (!user?.uid || !selectedProjectId || !selectedProject) return;
        try {
            await toggleUserProjectBilled(user.uid, selectedProjectId, selectedProject.isBilled);
        } catch (error) {
            console.error("Error toggling project billed:", error);
        }
    };

    // Quick percentage presets (e.g. 10%, 20%, 30%, 50% over raw cost)
    const handleQuickPercent = (percent: number) => {
        if (totalRawCost <= 0) return;
        const calc = Math.round(totalRawCost * (percent / 100));
        setTargetProfit(calc);
        setTargetProfitInput(calc.toLocaleString("tr-TR"));
        setHasUnsavedChanges(true);
    };

    // Prepare new row auto-number (regular work item or architectural consulting fee)
    const handleStartAddRow = (asConsultingFee: boolean = false) => {
        const nextNumber = String(workItems.length + 1).padStart(2, "0");
        setNewNumber(nextNumber);
        setNewName(asConsultingFee ? "Mimari Danışmanlık Ücreti" : "");
        setNewDescription(
            asConsultingFee ? "Mimari tasarım, proje yönetimi ve danışmanlık hizmeti" : ""
        );
        setNewRawCost("");
        setNewCanBeBilled(true);
        setNewIsConsultingFee(asConsultingFee);
        setIsAddingRow(true);
    };

    // Save new work item to active calculation (Shift+Enter keeps row open for fast batch entry)
    const handleSaveNewItem = (keepAdding: boolean = false) => {
        if (!newName.trim()) return;

        const nextCount = workItems.length + 1;
        const newItem: InvoiceWorkItem = {
            id: `item_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            projectId: selectedProjectId,
            number: newNumber.trim() || String(nextCount).padStart(2, "0"),
            name: newName.trim(),
            description: newDescription.trim(),
            rawCost: Math.max(0, parseTurkishNumber(newRawCost) || 0),
            canBeBilled: newIsConsultingFee ? true : newCanBeBilled,
            isConsultingFee: newIsConsultingFee,
        };

        setWorkItems((prev) => [...prev, newItem]);
        setHasUnsavedChanges(true);

        if (keepAdding) {
            setNewNumber(String(nextCount + 1).padStart(2, "0"));
            setNewName("");
            setNewDescription("");
            setNewRawCost("");
            setNewCanBeBilled(true);
            setNewIsConsultingFee(false);
            requestAnimationFrame(() => newNameInputRef.current?.focus());
        } else {
            setIsAddingRow(false);
        }
    };

    const handleNewRowKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
            e.preventDefault();
            handleSaveNewItem(e.shiftKey);
        } else if (e.key === "Escape") {
            e.preventDefault();
            setIsAddingRow(false);
        }
    };

    const handleNewRowTextareaKeyDown = (
        e: React.KeyboardEvent<HTMLTextAreaElement>
    ) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            handleSaveNewItem(e.shiftKey);
        } else if (e.key === "Escape") {
            e.preventDefault();
            setIsAddingRow(false);
        }
    };

    const handleEditRowKeyDown = (
        e: React.KeyboardEvent<HTMLInputElement>,
        itemId: string
    ) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
            e.preventDefault();
            handleSaveEdit(itemId);
        } else if (e.key === "Escape") {
            e.preventDefault();
            setEditingItemId(null);
        }
    };

    const handleEditRowTextareaKeyDown = (
        e: React.KeyboardEvent<HTMLTextAreaElement>,
        itemId: string
    ) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            handleSaveEdit(itemId);
        } else if (e.key === "Escape") {
            e.preventDefault();
            setEditingItemId(null);
        }
    };

    // Start editing item
    const handleStartEdit = (item: InvoiceWorkItem) => {
        setEditingItemId(item.id);
        setEditNumber(item.number);
        setEditName(item.name);
        setEditDescription(item.description);
        setEditRawCost(String(item.rawCost));
        setEditCanBeBilled(item.canBeBilled);
        setEditIsConsultingFee(Boolean(item.isConsultingFee));
    };

    // Save edited item
    const handleSaveEdit = (id: string) => {
        setWorkItems((prev) =>
            prev.map((item) => {
                if (item.id !== id) return item;
                return {
                    ...item,
                    number: editNumber.trim() || item.number,
                    name: editName.trim() || item.name,
                    description: editDescription.trim(),
                    rawCost: Math.max(0, parseTurkishNumber(editRawCost) || 0),
                    canBeBilled: editIsConsultingFee ? true : editCanBeBilled,
                    isConsultingFee: editIsConsultingFee,
                };
            })
        );
        setEditingItemId(null);
        setHasUnsavedChanges(true);
    };

    // Duplicate item
    const handleDuplicate = (item: InvoiceWorkItem) => {
        const nextNumber = String(workItems.length + 1).padStart(2, "0");
        const duplicated: InvoiceWorkItem = {
            ...item,
            id: `item_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            number: nextNumber,
            name: `${item.name} (Kopya)`,
        };
        setWorkItems((prev) => [...prev, duplicated]);
        setHasUnsavedChanges(true);
    };

    // Restore the most recently deleted work item to its original position
    const handleUndoDelete = (target?: { item: InvoiceWorkItem; index: number }) => {
        const snapshot = target || lastDeletedItem;
        if (!snapshot) return;

        if (undoTimeoutRef.current) {
            clearTimeout(undoTimeoutRef.current);
            undoTimeoutRef.current = null;
        }

        setWorkItems((prev) => {
            if (prev.some((w) => w.id === snapshot.item.id)) return prev;
            const next = [...prev];
            const insertAt = Math.min(snapshot.index, next.length);
            next.splice(insertAt, 0, snapshot.item);
            return renumberWorkItems(next);
        });
        setLastDeletedItem(null);
        setHasUnsavedChanges(true);
        setExportNotice(null);
    };

    // Delete item (renumbers remaining items sequentially and offers 7s Undo toast)
    const handleDelete = (id: string) => {
        const deletedIndex = workItems.findIndex((item) => item.id === id);
        if (deletedIndex === -1) return;
        const deletedItem = workItems[deletedIndex];

        setWorkItems((prev) => renumberWorkItems(prev.filter((item) => item.id !== id)));
        setHasUnsavedChanges(true);

        const undoSnapshot = { item: deletedItem, index: deletedIndex };
        setLastDeletedItem(undoSnapshot);

        if (undoTimeoutRef.current) {
            clearTimeout(undoTimeoutRef.current);
        }
        undoTimeoutRef.current = setTimeout(() => {
            setLastDeletedItem(null);
            undoTimeoutRef.current = null;
        }, 7000);

        showExportNotice(
            "info",
            "İş kalemi silindi",
            `"${deletedItem.name}" listeden kaldırıldı.`,
            7000,
            {
                label: "Geri Al (Ctrl+Z)",
                onAction: () => handleUndoDelete(undoSnapshot),
            }
        );
    };

    // Reorder Helpers (Drag-and-Drop + Up/Down controls)
    const isFilterActive = searchQuery.trim().length > 0 || billableFilter !== "ALL";
    const canReorder = !isFilterActive && editingItemId === null && !isAddingRow && workItems.length > 1;

    const handleMoveItem = (itemId: string, direction: -1 | 1) => {
        if (!canReorder) return;
        const index = workItems.findIndex((item) => item.id === itemId);
        const targetIndex = index + direction;
        if (index === -1 || targetIndex < 0 || targetIndex >= workItems.length) {
            return;
        }
        const next = [...workItems];
        const [moved] = next.splice(index, 1);
        next.splice(targetIndex, 0, moved);
        setWorkItems(renumberWorkItems(next));
        setHasUnsavedChanges(true);
    };

    const handleDragStart = (e: React.DragEvent<HTMLTableRowElement>, itemId: string) => {
        if (!canReorder) {
            e.preventDefault();
            return;
        }
        setDraggedItemId(itemId);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", itemId);
    };

    const handleDragOver = (e: React.DragEvent<HTMLTableRowElement>, targetItemId: string) => {
        if (!canReorder || !draggedItemId || draggedItemId === targetItemId) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";

        const rect = e.currentTarget.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        const position: "above" | "below" = e.clientY < midY ? "above" : "below";

        if (dragOverItemId !== targetItemId || dragOverPosition !== position) {
            setDragOverItemId(targetItemId);
            setDragOverPosition(position);
        }
    };

    const handleDrop = (e: React.DragEvent<HTMLTableRowElement>, targetItemId: string) => {
        e.preventDefault();
        const sourceId = draggedItemId || e.dataTransfer.getData("text/plain");
        const position = dragOverPosition || "above";

        setDraggedItemId(null);
        setDragOverItemId(null);
        setDragOverPosition(null);

        if (!canReorder || !sourceId || sourceId === targetItemId) return;

        const fromIndex = workItems.findIndex((item) => item.id === sourceId);
        if (fromIndex === -1) return;

        const next = [...workItems];
        const [moved] = next.splice(fromIndex, 1);
        const targetIndex = next.findIndex((item) => item.id === targetItemId);
        if (targetIndex === -1) return;

        const insertIndex = position === "below" ? targetIndex + 1 : targetIndex;
        if (insertIndex === fromIndex) return;

        next.splice(insertIndex, 0, moved);
        setWorkItems(renumberWorkItems(next));
        setHasUnsavedChanges(true);
    };

    const handleDragEnd = () => {
        setDraggedItemId(null);
        setDragOverItemId(null);
        setDragOverPosition(null);
    };

    // Calculation Management Handlers
    const handleSelectCalculation = (calc: ProjectCalculationRecord) => {
        if (hasUnsavedChanges) {
            const confirmSwitch = window.confirm(
                "Mevcut hesapta kaydedilmemiş değişiklikler var. Başka bir hesaba geçmek istediğinize emin misiniz?"
            );
            if (!confirmSwitch) return;
        }

        setSelectedCalculationId(calc.id);
        setActiveCalculationName(calc.name);
        setTargetProfit(calc.targetProfit || 0);
        setTargetProfitInput(calc.targetProfit > 0 ? calc.targetProfit.toLocaleString("tr-TR") : "");
        setUseGrossUp(Boolean(calc.useGrossUp));
        setRoundUpStep(Number(calc.roundUpStep) || 0);
        setWorkItems(calc.items || []);
        setGoogleSheetFullId(calc.googleSheetFullId || "");
        setGoogleSheetFullUrl(calc.googleSheetFullUrl || "");
        setGoogleSheetClientId(calc.googleSheetClientId || "");
        setGoogleSheetClientUrl(calc.googleSheetClientUrl || "");
        setHasUnsavedChanges(false);
    };

    const handleNewBlankCalculation = () => {
        if (hasUnsavedChanges) {
            const confirmDiscard = window.confirm(
                "Mevcut hesapta kaydedilmemiş değişiklikler var. Yeni boş bir hesap başlatmak istediğinize emin misiniz?"
            );
            if (!confirmDiscard) return;
        }

        setSelectedCalculationId(null);
        setActiveCalculationName("");
        setWorkItems([]);
        setTargetProfit(0);
        setTargetProfitInput("");
        setUseGrossUp(false);
        setRoundUpStep(0);
        setGoogleSheetFullId("");
        setGoogleSheetFullUrl("");
        setGoogleSheetClientId("");
        setGoogleSheetClientUrl("");
        setHasUnsavedChanges(false);
    };

    const handleSaveCalculation = async () => {
        if (!user?.uid || !selectedProjectId) return;

        setIsSaving(true);
        try {
            const totals = calculateCalculationTotals(workItems, targetProfit, isProjectBilled, useGrossUp, roundUpStep);
            const calcName = activeCalculationName.trim() || `${selectedProject?.name || "Proje"} - Hesap ${calculations.length + 1}`;
            setActiveCalculationName(calcName);

            if (selectedCalculationId) {
                await updateProjectCalculation(user.uid, selectedProjectId, selectedCalculationId, {
                    name: calcName,
                    targetProfit,
                    useGrossUp,
                    roundUpStep,
                    items: workItems,
                    totalRawCost: totals.totalRawCost,
                    effectiveProfit: totals.effectiveProfit,
                    totalOfferedPrice: totals.totalOfferedPrice,
                    itemCount: workItems.length,
                    googleSheetFullId,
                    googleSheetFullUrl,
                    googleSheetClientId,
                    googleSheetClientUrl,
                });
            } else {
                const newId = await addProjectCalculation(user.uid, selectedProjectId, {
                    projectId: selectedProjectId,
                    projectName: selectedProject?.name || "",
                    name: calcName,
                    targetProfit,
                    useGrossUp,
                    roundUpStep,
                    items: workItems,
                    totalRawCost: totals.totalRawCost,
                    effectiveProfit: totals.effectiveProfit,
                    totalOfferedPrice: totals.totalOfferedPrice,
                    itemCount: workItems.length,
                    googleSheetFullId,
                    googleSheetFullUrl,
                    googleSheetClientId,
                    googleSheetClientUrl,
                });
                if (newId) {
                    setSelectedCalculationId(newId);
                }
            }

            // Also keep project's targetProfit in sync
            await updateUserProject(user.uid, selectedProjectId, {
                targetProfit: targetProfit,
            });

            setHasUnsavedChanges(false);
            setSaveSuccess(true);
            if (saveSuccessTimeoutRef.current) clearTimeout(saveSuccessTimeoutRef.current);
            saveSuccessTimeoutRef.current = setTimeout(() => {
                setSaveSuccess(false);
            }, 3000);
        } catch (error) {
            console.error("Error saving calculation:", error);
            alert("Hesap kaydedilirken bir hata oluştu.");
        } finally {
            setIsSaving(false);
        }
    };

    const handleSaveAsNewCalculation = async () => {
        if (!user?.uid || !selectedProjectId) return;

        const defaultNewName = `${activeCalculationName} (Kopya)`;
        const newName = window.prompt("Yeni hesap için bir isim giriniz:", defaultNewName);
        if (!newName || !newName.trim()) return;

        setIsSaving(true);
        try {
            const totals = calculateCalculationTotals(workItems, targetProfit, isProjectBilled, useGrossUp, roundUpStep);
            const newId = await addProjectCalculation(user.uid, selectedProjectId, {
                projectId: selectedProjectId,
                projectName: selectedProject?.name || "",
                name: newName.trim(),
                targetProfit,
                useGrossUp,
                roundUpStep,
                items: workItems,
                totalRawCost: totals.totalRawCost,
                effectiveProfit: totals.effectiveProfit,
                totalOfferedPrice: totals.totalOfferedPrice,
                itemCount: workItems.length,
            });

            if (newId) {
                setSelectedCalculationId(newId);
                setActiveCalculationName(newName.trim());
                setGoogleSheetFullId("");
                setGoogleSheetFullUrl("");
                setGoogleSheetClientId("");
                setGoogleSheetClientUrl("");
            }

            setHasUnsavedChanges(false);
            setSaveSuccess(true);
            if (saveSuccessTimeoutRef.current) clearTimeout(saveSuccessTimeoutRef.current);
            saveSuccessTimeoutRef.current = setTimeout(() => {
                setSaveSuccess(false);
            }, 3000);
        } catch (error) {
            console.error("Error creating duplicate calculation:", error);
            alert("Yeni hesap kaydedilirken bir hata oluştu.");
        } finally {
            setIsSaving(false);
        }
    };

    const handleDeleteCalculation = async (calcId: string, calcName: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (!user?.uid || !selectedProjectId) return;

        const confirmDelete = window.confirm(
            `"${calcName}" hesabını silmek istediğinize emin misiniz? Bu işlem geri alınamaz.`
        );
        if (!confirmDelete) return;

        try {
            await deleteProjectCalculation(user.uid, selectedProjectId, calcId);
            if (selectedCalculationId === calcId) {
                const remaining = calculations.filter((c) => c.id !== calcId);
                if (remaining.length > 0) {
                    handleSelectCalculation(remaining[0]);
                } else {
                    handleNewBlankCalculation();
                }
            }
        } catch (error) {
            console.error("Error deleting calculation:", error);
            alert("Hesap silinirken bir hata oluştu.");
        }
    };

    // Spreadsheet Export Handlers (Excel / Google Sheets / CSV)
    const showExportNotice = (
        type: "success" | "info" | "error",
        title: string,
        message: string,
        durationMs: number = 6000,
        action?: { url?: string; label: string; onAction?: () => void }
    ) => {
        setExportNotice({
            type,
            title,
            message,
            actionUrl: action?.url,
            actionLabel: action?.label,
            onAction: action?.onAction,
        });
        if (exportNoticeTimeoutRef.current) {
            clearTimeout(exportNoticeTimeoutRef.current);
        }
        exportNoticeTimeoutRef.current = setTimeout(() => {
            setExportNotice(null);
        }, durationMs);
    };

    const getExportPayload = () => ({
        projectId: selectedProjectId,
        calculationId: selectedCalculationId,
        projectName: selectedProject?.name || "Proje",
        calculationName:
            activeCalculationName.trim() || `${selectedProject?.name || "Proje"} - Maliyet Hesabı`,
        workItems,
        targetProfit,
        isProjectBilled,
        useGrossUp,
        roundUpStep,
        agreedPayment,
    });

    const handleExportExcel = async () => {
        if (workItems.length === 0) return;
        setIsExporting(true);
        try {
            await exportCalculatorToExcel(getExportPayload());
            showExportNotice(
                "success",
                "Excel dosyası indirildi",
                "2 sayfalı (.xlsx) çalışma kitabı hatasız oluşturuldu.",
                5000
            );
        } catch (error) {
            console.error("Excel dışa aktarma hatası:", error);
            showExportNotice(
                "error",
                "Excel dışa aktarma hatası",
                "Excel dosyası oluşturulurken bir hata oluştu."
            );
        } finally {
            setIsExporting(false);
        }
    };

    const handleExportGoogleSheets = async (
        mode: SpreadsheetExportMode,
        forceCreateNew: boolean = false
    ) => {
        if (workItems.length === 0) return;
        setIsExporting(true);
        try {
            const existingFileId =
                mode === "clientOnly" ? googleSheetClientId : googleSheetFullId;

            const result = await exportCalculatorToGoogleSheets(getExportPayload(), {
                mode,
                existingFileId: existingFileId || undefined,
                forceCreateNew,
            });

            // Save linked sheet ID & URL in local state and Firestore (if calculation is saved)
            if (mode === "clientOnly") {
                setGoogleSheetClientId(result.id);
                setGoogleSheetClientUrl(result.url);
                if (user?.uid && selectedProjectId && selectedCalculationId) {
                    updateProjectCalculation(user.uid, selectedProjectId, selectedCalculationId, {
                        googleSheetClientId: result.id,
                        googleSheetClientUrl: result.url,
                    }).catch((err) => console.warn("Google Sheet bağlantısı kaydedilemedi:", err));
                }
            } else {
                setGoogleSheetFullId(result.id);
                setGoogleSheetFullUrl(result.url);
                if (user?.uid && selectedProjectId && selectedCalculationId) {
                    updateProjectCalculation(user.uid, selectedProjectId, selectedCalculationId, {
                        googleSheetFullId: result.id,
                        googleSheetFullUrl: result.url,
                    }).catch((err) => console.warn("Google Sheet bağlantısı kaydedilemedi:", err));
                }
            }

            const title =
                mode === "clientOnly"
                    ? result.wasUpdated
                        ? "Müşteri Teklifi hatasız güncellendi"
                        : "Müşteri Teklifi hatasız oluşturuldu"
                    : result.wasUpdated
                        ? "Google Sheets dosyası hatasız güncellendi"
                        : "Google Sheets dosyası hatasız oluşturuldu";

            const detail = result.popupOpened
                ? `"${result.name}" yeni sekmede açıldı.`
                : `"${result.name}" hazır. Tarayıcınız yeni sekmeyi engellediyse aşağıdaki butonla açabilirsiniz.`;

            showExportNotice("success", title, detail, 12000, {
                url: result.url,
                label: "Google Sheets'te Aç ↗",
            });
        } catch (error: unknown) {
            const code =
                typeof error === "object" && error !== null && "code" in error
                    ? String((error as { code?: unknown }).code)
                    : "";
            if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
                showExportNotice(
                    "info",
                    "İşlem iptal edildi",
                    "Google izin penceresi kapatıldı. Dilediğiniz zaman tekrar deneyebilirsiniz.",
                    4500
                );
            } else {
                console.error("Google Sheets dışa aktarma hatası:", error);
                const msg =
                    error instanceof Error && error.message
                        ? error.message
                        : "Google Sheets aktarımı sırasında bir hata oluştu.";
                showExportNotice("error", "Google Sheets hatası", msg, 9000);
            }
        } finally {
            setIsExporting(false);
        }
    };

    const handleExportCsv = () => {
        if (workItems.length === 0) return;
        try {
            exportCalculatorToCsv(getExportPayload());
            showExportNotice(
                "success",
                "CSV dosyası indirildi",
                "UTF-8 CSV dosyası hatasız oluşturuldu.",
                5500
            );
        } catch (error) {
            console.error("CSV dışa aktarma hatası:", error);
            showExportNotice(
                "error",
                "CSV dışa aktarma hatası",
                "CSV dosyası oluşturulurken bir hata oluştu."
            );
        }
    };

    // Move / Reassign Calculation to another project
    const handleMoveCalculation = async (targetProjectId: string, isCopy: boolean) => {
        if (!user?.uid || !selectedProjectId || !targetProjectId) return;
        const targetProject = projects.find((p) => p.id === targetProjectId);
        if (!targetProject) return;

        setIsSaving(true);
        try {
            const totals = calculateCalculationTotals(
                workItems,
                targetProfit,
                Boolean(targetProject.isBilled),
                useGrossUp,
                roundUpStep
            );
            const calcName = activeCalculationName.trim() || `${targetProject.name} - Hesap Planı`;

            const newDocId = await moveProjectCalculation(
                user.uid,
                selectedProjectId,
                targetProjectId,
                selectedCalculationId,
                {
                    projectId: targetProjectId,
                    projectName: targetProject.name,
                    name: calcName,
                    targetProfit,
                    useGrossUp,
                    roundUpStep,
                    items: workItems,
                    totalRawCost: totals.totalRawCost,
                    effectiveProfit: totals.effectiveProfit,
                    totalOfferedPrice: totals.totalOfferedPrice,
                    itemCount: workItems.length,
                    googleSheetFullId,
                    googleSheetFullUrl,
                    googleSheetClientId,
                    googleSheetClientUrl,
                },
                isCopy
            );

            // Set ref to ensure we select this calculation when target project's calculations snapshot arrives
            pendingMovedCalculationIdRef.current = newDocId;
            loadedProjectIdRef.current = targetProjectId;

            // Switch to target project
            setSelectedProjectId(targetProjectId);
            setSelectedCalculationId(newDocId);
            setActiveCalculationName(calcName);
            setHasUnsavedChanges(false);
            setIsMoveModalOpen(false);

            setSaveSuccess(true);
            if (saveSuccessTimeoutRef.current) clearTimeout(saveSuccessTimeoutRef.current);
            saveSuccessTimeoutRef.current = setTimeout(() => {
                setSaveSuccess(false);
            }, 3000);
        } catch (error) {
            console.error("Error moving calculation:", error);
            alert("Hesap aktarılırken bir hata oluştu. Lütfen tekrar deneyin.");
        } finally {
            setIsSaving(false);
        }
    };

    // Global Keyboard Shortcuts (Ctrl/Cmd+S to Save, Ctrl/Cmd+Z to Undo Delete) & Unsaved Tab Guard
    const saveHandlerRef = useRef(handleSaveCalculation);
    saveHandlerRef.current = handleSaveCalculation;
    const undoHandlerRef = useRef(() => handleUndoDelete());
    undoHandlerRef.current = () => handleUndoDelete();

    useEffect(() => {
        const handleGlobalKeyDown = (e: KeyboardEvent) => {
            const isMod = e.ctrlKey || e.metaKey;
            if (!isMod) return;

            const key = e.key.toLowerCase();

            // Ctrl/Cmd + S => Save current calculation
            if (key === "s") {
                if (!selectedProjectId || isSaving) return;
                e.preventDefault();
                saveHandlerRef.current();
                return;
            }

            // Ctrl/Cmd + Z => Undo recently deleted item (only when not typing in a text field)
            if (key === "z" && !e.shiftKey && lastDeletedItem) {
                const activeEl = document.activeElement as HTMLElement | null;
                const tag = activeEl?.tagName?.toLowerCase();
                const isEditable =
                    tag === "input" ||
                    tag === "textarea" ||
                    Boolean(activeEl?.isContentEditable);
                if (!isEditable) {
                    e.preventDefault();
                    undoHandlerRef.current();
                }
            }
        };

        window.addEventListener("keydown", handleGlobalKeyDown);
        return () => window.removeEventListener("keydown", handleGlobalKeyDown);
    }, [selectedProjectId, isSaving, lastDeletedItem]);

    useEffect(() => {
        if (!hasUnsavedChanges) return;
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = "";
        };
        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }, [hasUnsavedChanges]);

    return (
        <div className={styles.calculatorCard}>
            {/* TOP MANAGEMENT BAR: PROJECT SELECTION, CALCULATION SELECTOR, NAME & ACTIONS */}
            <CalculatorCalculationBar
                projects={projects}
                selectedProjectId={selectedProjectId}
                onSelectProject={(id) => {
                    if (id === selectedProjectId) return;
                    if (hasUnsavedChanges) {
                        const confirmSwitch = window.confirm(
                            "Mevcut hesapta kaydedilmemiş değişiklikler var. Başka bir projeye geçmek istediğinize emin misiniz?"
                        );
                        if (!confirmSwitch) return;
                    }
                    loadedProjectIdRef.current = "";
                    pendingMovedCalculationIdRef.current = null;
                    setCalculations([]);
                    setCalculationsLoadedProjectId("");
                    setLegacyWorkItems([]);
                    setLegacyItemsLoadedProjectId("");
                    resetActiveCalculationState();
                    setSelectedProjectId(id);
                }}
                projectsLoading={projectsLoading}
                calculations={calculations}
                selectedCalculationId={selectedCalculationId}
                activeCalculationName={activeCalculationName}
                onChangeCalculationName={(name) => {
                    setActiveCalculationName(name);
                    setHasUnsavedChanges(true);
                }}
                onSelectCalculation={handleSelectCalculation}
                onNewBlank={handleNewBlankCalculation}
                onDeleteCalculation={handleDeleteCalculation}
                onOpenMoveModal={() => setIsMoveModalOpen(true)}
                hasUnsavedChanges={hasUnsavedChanges}
                isSaving={isSaving}
                saveSuccess={saveSuccess}
                onSave={handleSaveCalculation}
                onSaveAsNew={handleSaveAsNewCalculation}
                canExport={workItems.length > 0}
                isExporting={isExporting}
                linkedGoogleSheetFullUrl={googleSheetFullUrl || undefined}
                linkedGoogleSheetClientUrl={googleSheetClientUrl || undefined}
                onExportExcel={handleExportExcel}
                onExportGoogleSheets={handleExportGoogleSheets}
                onExportCsv={handleExportCsv}
            />

            {/* FLOATING EXPORT FEEDBACK TOAST (rendered in document.body to avoid backdrop-filter/overflow clipping) */}
            {exportNotice &&
                typeof document !== "undefined" &&
                createPortal(
                    <div
                        className={`${styles.exportToast} ${exportNotice.type === "error"
                                ? styles.exportNoticeError
                                : exportNotice.type === "info"
                                    ? styles.exportNoticeInfo
                                    : styles.exportNoticeSuccess
                            }`}
                        role="status"
                        aria-live="polite"
                    >
                        <div className={styles.exportToastHeader}>
                            <div className={styles.exportToastTitleRow}>
                                <span className={styles.exportToastIcon}>
                                    {exportNotice.type === "error" ? (
                                        <MdInfoOutline size={17} />
                                    ) : (
                                        <MdCheck size={17} />
                                    )}
                                </span>
                                <span className={styles.exportToastTitle}>{exportNotice.title}</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setExportNotice(null)}
                                className={styles.exportNoticeClose}
                                aria-label="Bildirimi kapat"
                            >
                                <MdClose size={15} />
                            </button>
                        </div>
                        <p className={styles.exportToastMessage}>{exportNotice.message}</p>
                        {exportNotice.actionLabel && (exportNotice.actionUrl || exportNotice.onAction) && (
                            <div className={styles.exportNoticeActions}>
                                {exportNotice.actionUrl ? (
                                    <a
                                        href={exportNotice.actionUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={styles.exportNoticeActionLink}
                                    >
                                        {exportNotice.actionLabel}
                                    </a>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={exportNotice.onAction}
                                        className={styles.exportNoticeUndoBtn}
                                    >
                                        <MdUndo size={15} />
                                        <span>{exportNotice.actionLabel}</span>
                                    </button>
                                )}
                            </div>
                        )}
                    </div>,
                    document.body
                )}

            {/* HEADER & INLINE FILTER TOOLBAR */}
            <div className={styles.headerArea}>
                <div className={styles.titleWrapper}>
                    <TbCalculator className={styles.headerIcon} />
                    <h1 className={styles.sectionTitle}>Teklif Hesaplayıcı</h1>
                    <span className={styles.itemCountBadge}>
                        {workItems.length} İş Kalemi
                    </span>
                </div>

                <div className={styles.headerToolbar}>
                    <div className={styles.searchInputBox}>
                        <MdSearch className={styles.searchIcon} size={15} aria-hidden="true" />
                        <input
                            type="text"
                            placeholder="İş kalemi ara..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className={styles.searchInput}
                        />
                    </div>
                    <CustomBillableFilterDropdown
                        value={billableFilter}
                        onChange={(val) => setBillableFilter(val)}
                    />
                    {selectedProject && (
                        <button
                            type="button"
                            onClick={handleToggleProjectBilled}
                            className={styles.projectBilledToggleBtn}
                            title="Proje faturalandırma durumunu değiştir (Faturalı projelerde %25 gelir vergisi hesaba katılır)"
                        >
                            <span
                                className={
                                    selectedProject.isBilled
                                        ? styles.projectBilledActive
                                        : styles.projectBilledInactive
                                }
                            >
                                <TbReceiptTax size={13} />
                                {selectedProject.isBilled
                                    ? "Faturalı (+%25 Vergi)"
                                    : "Faturasız (%0 Vergi)"}
                            </span>
                        </button>
                    )}
                </div>
            </div>

            {/* PRICING & PROFIT STUDIO DASHBOARD */}
            {selectedProject && (() => {
                const hasRoundingGain = roundUpStep > 0 && calculationTotals.roundingExtra > 0;
                const netMarginPercent =
                    calculationTotals.totalOfferedPrice > 0
                        ? ((calculationTotals.netProfitAfterRounding / calculationTotals.totalOfferedPrice) * 100).toFixed(1)
                        : "0";

                return (
                    <>
                        <div className={styles.pricingDashboard}>
                            {/* LEFT: STRUCTURED CONTROLS (2 CLEAN ROWS) */}
                            <div className={styles.pricingControlsPanel}>
                                {/* Row 1: Target Profit + Quick % + Gross-Up */}
                                <div className={styles.controlRow}>
                                    <div className={styles.controlGroup}>
                                        <div className={styles.profitLabelWrapper}>
                                            <MdTrendingUp className={styles.profitIcon} />
                                            <span className={styles.profitSectionLabel}>Hedef Net Kâr</span>
                                        </div>
                                        <div className={styles.profitInputWrapper}>
                                            <span className={styles.profitCurrencyPrefix}>₺</span>
                                            <input
                                                type="text"
                                                value={targetProfitInput}
                                                onChange={handleTargetProfitChange}
                                                onFocus={handleTargetProfitFocus}
                                                onBlur={handleTargetProfitBlur}
                                                placeholder="0"
                                                className={styles.profitInput}
                                            />
                                        </div>
                                        <div className={styles.quickPercentGroup}>
                                            {[10, 20, 30, 50].map((pct) => (
                                                <button
                                                    key={pct}
                                                    type="button"
                                                    onClick={() => handleQuickPercent(pct)}
                                                    className={styles.quickPercentBtn}
                                                    title={`Toplam maliyetin %${pct}'i kadar net kâr ekle`}
                                                >
                                                    %{pct}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {isProjectBilled && (targetProfit > 0 || nonBillableCost > 0 || consultingFeeTotal > 0) && (
                                        <label
                                            className={`${styles.grossUpToggleWrapper} ${useGrossUp ? styles.grossUpToggleActive : ""}`}
                                            title="Vergi telafisinin de vergisini hesaba katarak kasanıza net hedef kârın kalmasını sağlayan tam brütleştirme yöntemi."
                                        >
                                            <input
                                                type="checkbox"
                                                checked={useGrossUp}
                                                onChange={(e) => {
                                                    setUseGrossUp(e.target.checked);
                                                    setHasUnsavedChanges(true);
                                                }}
                                                className={styles.grossUpToggleInput}
                                            />
                                            <span>Tam Net Koruma</span>
                                        </label>
                                    )}
                                </div>

                                <div className={styles.controlRowDivider} />

                                {/* Row 2: Round-Up Segmented Selector */}
                                <div className={styles.controlRow}>
                                    <div className={styles.roundUpBar}>
                                        <span className={styles.roundUpLabel}>Yukarı Yuvarla</span>
                                        <div
                                            className={styles.roundUpOptionsGroup}
                                            role="group"
                                            aria-label="Yukarı yuvarlama seçenekleri"
                                        >
                                            {ROUND_UP_OPTIONS.map((opt) => {
                                                const isActive = roundUpStep === opt.value;
                                                return (
                                                    <button
                                                        key={opt.value}
                                                        type="button"
                                                        onClick={() => {
                                                            const nextStep =
                                                                opt.value !== 0 && isActive ? 0 : opt.value;
                                                            setRoundUpStep(nextStep);
                                                            setHasUnsavedChanges(true);
                                                        }}
                                                        aria-pressed={isActive}
                                                        className={`${styles.roundUpOptionBtn} ${isActive ? styles.roundUpOptionBtnActive : ""}`}
                                                        title={
                                                            opt.value === 0
                                                                ? "Yuvarlamayı kapat (tam hesaplanan fiyatlar)"
                                                                : `Her kalemin kârlı fiyatını en yakın ${opt.label} katına yukarı yuvarla`
                                                        }
                                                    >
                                                        {opt.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {hasRoundingGain && (
                                        <span
                                            className={styles.roundUpBonusBadge}
                                            title={
                                                isProjectBilled
                                                    ? `Yuvarlama brüt farkı: +${formatCurrency(calculationTotals.roundingExtra)} | %25 vergi: -${formatCurrency(calculationTotals.roundingTax)} | Net kâr katkısı: +${formatCurrency(calculationTotals.roundingNetGain)}`
                                                    : `Kalemlerin yukarı yuvarlanmasından gelen ek net kâr: +${formatCurrency(calculationTotals.roundingExtra)}`
                                            }
                                        >
                                            ↑ +{formatCurrency(calculationTotals.roundingExtra)} brüt
                                        </span>
                                    )}
                                </div>
                            </div>

                            {/* RIGHT: HERO KPI CARDS (NET PROFIT AFTER ROUNDING + OFFERED TOTAL) */}
                            <div className={styles.pricingKpiGrid}>
                                {/* KPI 1: Net Profit After Rounding */}
                                <div
                                    className={`${styles.kpiCard} ${hasRoundingGain ? styles.kpiCardNetRounded : styles.kpiCardNet}`}
                                >
                                    <div className={styles.kpiCardHeader}>
                                        <span className={styles.kpiLabel}>
                                            {hasRoundingGain
                                                ? "Yuvarlama Sonrası Net Kâr"
                                                : "Net Kâr"}
                                        </span>
                                        <span className={styles.kpiMarginPill}>%{netMarginPercent}</span>
                                    </div>
                                    <span className={styles.kpiValueNet}>
                                        {formatCurrency(calculationTotals.netProfitAfterRounding)}
                                    </span>
                                    <span className={styles.kpiSubtext}>
                                        {hasRoundingGain ? (
                                            <>
                                                Baz {formatCurrency(calculationTotals.netProfitAfterRounding - calculationTotals.roundingNetGain)} +{" "}
                                                <strong>{formatCurrency(calculationTotals.roundingNetGain)}</strong> net
                                                {isProjectBilled && calculationTotals.roundingTax > 0
                                                    ? ` (-${formatCurrency(calculationTotals.roundingTax)} vergi)`
                                                    : ""}
                                            </>
                                        ) : consultingFeeTotal > 0 ? (
                                            <>
                                                Danışmanlık {formatCurrency(consultingFeeTotal)} dahil
                                                {isProjectBilled ? " (vergi sonrası net)" : ""}
                                            </>
                                        ) : isProjectBilled ? (
                                            "Vergi sonrası net hedef kazanç"
                                        ) : (
                                            "Vergisiz net proje kazancı"
                                        )}
                                    </span>
                                </div>

                                {/* KPI 2: Total Offered Price */}
                                <div className={`${styles.kpiCard} ${styles.kpiCardTotal}`}>
                                    <div className={styles.kpiCardHeader}>
                                        <span className={styles.kpiLabel}>Müşteriye Teklif Toplamı</span>
                                        {isProjectBilled && (
                                            <span className={styles.kpiBilledPill}>+KDV</span>
                                        )}
                                    </div>
                                    <span className={styles.kpiValueTotal}>
                                        {formatCurrency(calculationTotals.totalOfferedPrice)}
                                    </span>
                                    <span className={styles.kpiSubtext}>
                                        {consultingFeeTotal > 0 ? (
                                            <>
                                                Ham {formatCurrency(totalRawCost)} + Danışmanlık{" "}
                                                {formatCurrency(consultingFeeTotal)} + Dağıtılan{" "}
                                                {formatCurrency(distributableProfit + calculationTotals.roundingExtra)}
                                            </>
                                        ) : (
                                            <>
                                                Ham {formatCurrency(totalRawCost)} + Marj{" "}
                                                {formatCurrency(effectiveProfit + calculationTotals.roundingExtra)}
                                            </>
                                        )}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* COMPACT COST & TAX BREAKDOWN STRIP */}
                        <div className={styles.metricsGroup}>
                            <div className={styles.metricChip}>
                                <span className={styles.metricLabel}>Ham Maliyet:</span>
                                <span className={styles.metricValueTotal}>
                                    {formatCurrency(totalRawCost)}
                                </span>
                                <span className={styles.metricSubSplit}>
                                    <span className={styles.metricValueBillable}>
                                        F: {formatCurrency(billableCost)}
                                    </span>
                                    <span className={styles.metricSplitDot}>·</span>
                                    <span className={styles.metricValueNonBillable}>
                                        Fs: {formatCurrency(nonBillableCost)}
                                    </span>
                                </span>
                            </div>

                            {consultingFeeTotal > 0 && (
                                <>
                                    <div
                                        className={`${styles.metricChip} ${styles.metricChipConsulting}`}
                                        title="Mimari danışmanlık kalemleri hedef kârın içinden sayılır; üzerine ek kâr dağıtılmaz."
                                    >
                                        <MdArchitecture size={14} />
                                        <span className={styles.metricLabel}>Mimari Danışmanlık:</span>
                                        <span className={styles.metricValueConsulting}>
                                            {formatCurrency(consultingFeeTotal)}
                                        </span>
                                    </div>
                                    <div
                                        className={styles.metricChip}
                                        title="Mimari danışmanlık ücreti düşüldükten sonra diğer iş kalemlerine orantılı dağıtılan kâr ve vergi payı"
                                    >
                                        <span className={styles.metricLabel}>Kalemlere Dağıtılan:</span>
                                        <span className={styles.metricValueDistributed}>
                                            {formatCurrency(distributableProfit)}
                                        </span>
                                    </div>
                                </>
                            )}

                            {isProjectBilled && (
                                <div
                                    className={styles.metricChip}
                                    title={
                                        useGrossUp
                                            ? `Tam Net Koruma aktif • Resmi matrah (${formatCurrency(calculationTotals.totalOfferedPrice - billableCost)}) × %25 = ${formatCurrency(totalTaxAmount)}`
                                            : `Kâr Vergisi: ${formatCurrency(profitTax)}${nonBillableCost > 0 ? ` • Faturasız Telafi: ${formatCurrency(nonBillableTaxCompensation)}` : ""}${calculationTotals.roundingTax > 0 ? ` • Yuvarlama Vergisi: ${formatCurrency(calculationTotals.roundingTax)}` : ""}`
                                    }
                                >
                                    <span className={styles.metricLabel}>Toplam Vergi Payı (%25):</span>
                                    <span className={styles.metricValueTax}>
                                        {formatCurrency(totalTaxAmount)}
                                    </span>
                                </div>
                            )}

                            {isProjectBilled && nonBillableCost > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setShowTaxNoticeDetails((prev) => !prev)}
                                    className={`${styles.metricChip} ${styles.metricChipWarningBtn}`}
                                    aria-expanded={showTaxNoticeDetails}
                                    title="Faturasız kalem vergi telafisi detayını göster/gizle"
                                >
                                    <MdInfoOutline size={14} />
                                    <span>
                                        Faturasız Telafi: +{formatCurrency(nonBillableTaxCompensation)}
                                    </span>
                                </button>
                            )}

                            {agreedPayment > 0 && (
                                <>
                                    <div className={styles.metricChip}>
                                        <span className={styles.metricLabel}>Anlaşılan:</span>
                                        <span className={styles.metricValuePrimary}>
                                            {formatCurrency(agreedPayment)}
                                        </span>
                                    </div>
                                    <div className={styles.metricChip}>
                                        <span className={styles.metricLabel}>Net Kalan:</span>
                                        <span
                                            className={
                                                estimatedMargin >= 0
                                                    ? styles.metricValueMarginPositive
                                                    : styles.metricValueMarginNegative
                                            }
                                        >
                                            {formatCurrency(estimatedMargin)} (%{marginPercent})
                                        </span>
                                    </div>
                                </>
                            )}
                        </div>

                        {/* EXPANDABLE NON-BILLABLE TAX EXPLANATION */}
                        {isProjectBilled && nonBillableCost > 0 && showTaxNoticeDetails && (
                            <div className={styles.taxAlertBox}>
                                <div className={styles.taxAlertIconWrapper}>
                                    <MdInfoOutline size={17} />
                                </div>
                                <div className={styles.taxAlertContent}>
                                    <span className={styles.taxAlertTitle}>
                                        Faturasız Kalem Vergi Telafisi Devrede
                                    </span>
                                    <span className={styles.taxAlertDesc}>
                                        Bu proje müşteriye <strong>Faturalı</strong> kesilecektir ancak iş kalemleri içinde toplam <strong>{formatCurrency(nonBillableCost)}</strong> tutarında <strong>fatura kesemeyen (şirketsiz)</strong> iş kalemi bulunmaktadır. Gider yazılamayan bu tutar resmi muhasebede kâr gibi görünerek <strong>%25 = {formatCurrency(nonBillableTaxCompensation)}</strong> vergi yükü doğurur. Net kârınızın erimemesi için bu tutar teklif fiyatlarına otomatik dağıtılmıştır.
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowTaxNoticeDetails(false)}
                                    className={styles.exportNoticeClose}
                                    aria-label="Açıklamayı kapat"
                                >
                                    <MdClose size={15} />
                                </button>
                            </div>
                        )}
                    </>
                );
            })()}

            {/* TABLE SCROLL CONTAINER */}
            <div className={styles.tableScrollWrapper}>
                {!selectedProjectId ? (
                    <div className={styles.emptyStateContainer}>
                        <MdWorkOutline className={styles.emptyStateIcon} />
                        <h3 className={styles.emptyStateTitle}>Lütfen Bir Proje Seçiniz</h3>
                        <p className={styles.emptyStateDesc}>
                            İş kalemlerini görüntülemek ve maliyet hesaplaması yapmak için
                            yukarıdaki listeden bir proje seçin.
                        </p>
                    </div>
                ) : (
                    <table className={styles.tableContainer}>
                        <thead>
                            <tr>
                                <th className={styles.tableHeaderCell} style={{ width: "112px" }}>
                                    <div className={styles.headerCellContent}>
                                        <MdFormatListNumbered size={14} />
                                        <span>No</span>
                                    </div>
                                </th>
                                <th className={styles.tableHeaderCell} style={{ width: "220px" }}>
                                    <div className={styles.headerCellContent}>
                                        <MdTitle size={14} />
                                        <span>İş / Kalem Adı</span>
                                    </div>
                                </th>
                                <th className={styles.tableHeaderCell}>
                                    <div className={styles.headerCellContent}>
                                        <MdDescription size={14} />
                                        <span>Açıklama & Notlar</span>
                                    </div>
                                </th>
                                <th className={styles.tableHeaderCell} style={{ width: "125px" }}>
                                    <div className={styles.headerCellContent}>
                                        <MdAttachMoney size={14} />
                                        <span>Ham Maliyet</span>
                                    </div>
                                </th>
                                <th className={styles.tableHeaderCell} style={{ width: "145px" }}>
                                    <div className={styles.headerCellContent}>
                                        <MdTrendingUp size={14} />
                                        <span>Kârlı Fiyat</span>
                                    </div>
                                </th>
                                <th className={styles.tableHeaderCell} style={{ width: "180px" }}>
                                    <div className={styles.headerCellContent}>
                                        <MdBusiness size={14} />
                                        <span>Faturalandırma Durumu</span>
                                    </div>
                                </th>
                                <th
                                    className={styles.tableHeaderCell}
                                    style={{ width: "110px", textAlign: "right" }}
                                >
                                    <span>İşlemler</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {/* INLINE NEW ROW */}
                            {isAddingRow && (
                                <tr className={`${styles.tableRow} ${styles.editingRow}`}>
                                    <td className={styles.tableCell}>
                                        <input
                                            type="text"
                                            value={newNumber}
                                            onChange={(e) => setNewNumber(e.target.value)}
                                            onKeyDown={handleNewRowKeyDown}
                                            placeholder="01"
                                            className={styles.rowInput}
                                            style={{ width: "55px", textAlign: "center" }}
                                        />
                                    </td>
                                    <td className={styles.tableCell}>
                                        <input
                                            ref={newNameInputRef}
                                            type="text"
                                            value={newName}
                                            onChange={(e) => setNewName(e.target.value)}
                                            onKeyDown={handleNewRowKeyDown}
                                            placeholder="İş veya kalem adı..."
                                            className={styles.rowInput}
                                            autoFocus
                                        />
                                    </td>
                                    <td className={styles.tableCell}>
                                        <textarea
                                            value={newDescription}
                                            onChange={(e) => setNewDescription(e.target.value)}
                                            onKeyDown={handleNewRowTextareaKeyDown}
                                            placeholder="Hizmet kapsamı veya açıklaması..."
                                            rows={3}
                                            className={styles.rowTextarea}
                                            aria-label="Açıklama ve notlar"
                                        />
                                        <span className={styles.textareaHint}>
                                            Yeni satır: Enter · Kaydet: Ctrl+Enter
                                        </span>
                                    </td>
                                    <td className={styles.tableCell}>
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            value={newRawCost}
                                            onChange={(e) => setNewRawCost(e.target.value)}
                                            onKeyDown={handleNewRowKeyDown}
                                            placeholder="0"
                                            className={styles.rowInput}
                                        />
                                    </td>
                                    <td className={styles.tableCell}>
                                        <div className={styles.cellProfitContainer}>
                                            {newIsConsultingFee ? (
                                                <span className={styles.consultingPreviewPrice}>
                                                    {formatCurrency(Math.max(0, parseTurkishNumber(newRawCost) || 0))}
                                                    <small className={styles.consultingPreviewHint}> (Ek kâr yok)</small>
                                                </span>
                                            ) : (
                                                <span className={styles.previewProfitPrice}>
                                                    {distributableProfit > 0 || roundUpStep > 0
                                                        ? `~${formatCurrency(
                                                            roundUpAmount(
                                                                Math.max(0, parseTurkishNumber(newRawCost) || 0) +
                                                                (distributableProfit > 0
                                                                    ? totalRawCost > 0
                                                                        ? Math.round(
                                                                            distributableProfit *
                                                                            (Math.max(0, parseTurkishNumber(newRawCost) || 0) /
                                                                                (totalRawCost + Math.max(0, parseTurkishNumber(newRawCost) || 0)))
                                                                        )
                                                                        : distributableProfit
                                                                    : 0),
                                                                roundUpStep
                                                            )
                                                        )}`
                                                        : "—"}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className={styles.tableCell}>
                                        {newIsConsultingFee ? (
                                            <span
                                                className={styles.statusBadgeConsulting}
                                                title="Mimari danışmanlık ücreti: Kendi tutarıyla teklife girer, hedef kârdan düşülür (ek kâr eklenmez)"
                                            >
                                                <MdArchitecture size={13} />
                                                Mimari Danışmanlık
                                            </span>
                                        ) : (
                                            <CustomBillableStatusDropdown
                                                value={newCanBeBilled}
                                                onChange={(val) => setNewCanBeBilled(val)}
                                                compact
                                            />
                                        )}
                                    </td>
                                    <td className={styles.tableCell}>
                                        <div className={styles.actionsCell}>
                                            <button
                                                type="button"
                                                onClick={() => handleSaveNewItem(false)}
                                                className={`${styles.actionBtn} ${styles.actionBtnSave}`}
                                                title="Kaydet (Enter) • Kaydet & Yeni Satır (Shift+Enter)"
                                            >
                                                <MdCheck size={18} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setIsAddingRow(false)}
                                                className={`${styles.actionBtn} ${styles.actionBtnCancel}`}
                                                title="İptal (Esc)"
                                            >
                                                <MdClose size={18} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            )}

                            {/* LIST ROWS */}
                            {displayedItems.length === 0 && !isAddingRow ? (
                                <tr>
                                    <td colSpan={7} className={styles.tableCell}>
                                        <div className={styles.emptyStateContainer} style={{ padding: "2.5rem" }}>
                                            <TbReceiptTax className={styles.emptyStateIcon} />
                                            <h4 className={styles.emptyStateTitle}>
                                                İş Kalemi Bulunmuyor
                                            </h4>
                                            <p className={styles.emptyStateDesc}>
                                                Bu projeye henüz bir iş kalemi eklenmemiş. Aşağıdaki
                                                butonu kullanarak ilk kalemi ekleyebilirsiniz.
                                            </p>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                displayedItems.map((item) => {
                                    const isEditing = editingItemId === item.id;

                                    if (isEditing) {
                                        return (
                                            <tr
                                                key={item.id}
                                                className={`${styles.tableRow} ${styles.editingRow}`}
                                            >
                                                <td className={styles.tableCell}>
                                                    <input
                                                        type="text"
                                                        value={editNumber}
                                                        onChange={(e) => setEditNumber(e.target.value)}
                                                        onKeyDown={(e) => handleEditRowKeyDown(e, item.id)}
                                                        className={styles.rowInput}
                                                        style={{ width: "55px", textAlign: "center" }}
                                                    />
                                                </td>
                                                <td className={styles.tableCell}>
                                                    <input
                                                        type="text"
                                                        value={editName}
                                                        onChange={(e) => setEditName(e.target.value)}
                                                        onKeyDown={(e) => handleEditRowKeyDown(e, item.id)}
                                                        className={styles.rowInput}
                                                    />
                                                </td>
                                                <td className={styles.tableCell}>
                                                    <textarea
                                                        value={editDescription}
                                                        onChange={(e) =>
                                                            setEditDescription(e.target.value)
                                                        }
                                                        onKeyDown={(e) =>
                                                            handleEditRowTextareaKeyDown(e, item.id)
                                                        }
                                                        placeholder="Hizmet kapsamı veya açıklaması..."
                                                        rows={3}
                                                        className={styles.rowTextarea}
                                                        aria-label="Açıklama ve notlar"
                                                    />
                                                    <span className={styles.textareaHint}>
                                                        Yeni satır: Enter · Kaydet: Ctrl+Enter
                                                    </span>
                                                </td>
                                                <td className={styles.tableCell}>
                                                    <input
                                                        type="text"
                                                        inputMode="decimal"
                                                        value={editRawCost}
                                                        onChange={(e) =>
                                                            setEditRawCost(e.target.value)
                                                        }
                                                        onKeyDown={(e) => handleEditRowKeyDown(e, item.id)}
                                                        className={styles.rowInput}
                                                    />
                                                </td>
                                                <td className={styles.tableCell}>
                                                    <div className={styles.cellProfitContainer}>
                                                        {editIsConsultingFee ? (
                                                            <span className={styles.consultingPreviewPrice}>
                                                                {formatCurrency(Math.max(0, parseTurkishNumber(editRawCost) || 0))}
                                                                <small className={styles.consultingPreviewHint}> (Ek kâr yok)</small>
                                                            </span>
                                                        ) : (
                                                            <span className={styles.previewProfitPrice}>
                                                                {distributableProfit > 0 || roundUpStep > 0
                                                                    ? `~${formatCurrency(
                                                                        roundUpAmount(
                                                                            Math.max(0, parseTurkishNumber(editRawCost) || 0) +
                                                                            (distributableProfit > 0
                                                                                ? totalRawCost > 0
                                                                                    ? Math.round(
                                                                                        distributableProfit *
                                                                                        (Math.max(0, parseTurkishNumber(editRawCost) || 0) /
                                                                                            totalRawCost)
                                                                                    )
                                                                                    : distributableProfit
                                                                                : 0),
                                                                            roundUpStep
                                                                        )
                                                                    )}`
                                                                    : "—"}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className={styles.tableCell}>
                                                    {editIsConsultingFee ? (
                                                        <span
                                                            className={styles.statusBadgeConsulting}
                                                            title="Mimari danışmanlık ücreti: Kendi tutarıyla teklife girer, hedef kârdan düşülür (ek kâr eklenmez)"
                                                        >
                                                            <MdArchitecture size={13} />
                                                            Mimari Danışmanlık
                                                        </span>
                                                    ) : (
                                                        <CustomBillableStatusDropdown
                                                            value={editCanBeBilled}
                                                            onChange={(val) => setEditCanBeBilled(val)}
                                                            compact
                                                        />
                                                    )}
                                                </td>
                                                <td className={styles.tableCell}>
                                                    <div className={styles.actionsCell}>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleSaveEdit(item.id)}
                                                            className={`${styles.actionBtn} ${styles.actionBtnSave}`}
                                                            title="Kaydet (Enter / Ctrl+Enter)"
                                                        >
                                                            <MdCheck size={18} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingItemId(null)}
                                                            className={`${styles.actionBtn} ${styles.actionBtnCancel}`}
                                                            title="İptal (Esc)"
                                                        >
                                                            <MdClose size={18} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    }

                                    const itemIndex = workItems.findIndex((w) => w.id === item.id);
                                    const isDragging = draggedItemId === item.id;
                                    const isDragOverAbove = dragOverItemId === item.id && dragOverPosition === "above";
                                    const isDragOverBelow = dragOverItemId === item.id && dragOverPosition === "below";

                                    return (
                                        <tr
                                            key={item.id}
                                            draggable={canReorder}
                                            onDragStart={(e) => handleDragStart(e, item.id)}
                                            onDragOver={(e) => handleDragOver(e, item.id)}
                                            onDrop={(e) => handleDrop(e, item.id)}
                                            onDragEnd={handleDragEnd}
                                            className={`${styles.tableRow} ${item.isConsultingFee ? styles.consultingRow : ""} ${canReorder ? styles.draggableRow : ""} ${isDragging ? styles.draggingRow : ""} ${isDragOverAbove ? styles.dragOverAbove : ""} ${isDragOverBelow ? styles.dragOverBelow : ""}`}
                                        >
                                            <td className={`${styles.tableCell} ${styles.cellNo}`}>
                                                <div className={styles.noCellWrapper}>
                                                    <span
                                                        className={`${styles.dragHandle} ${!canReorder ? styles.dragHandleDisabled : ""}`}
                                                        title={
                                                            isFilterActive
                                                                ? "Sıralamayı değiştirmek için aramayı/filtreyi temizleyin"
                                                                : "Sıralamak için sürükleyin"
                                                        }
                                                        aria-hidden="true"
                                                    >
                                                        <MdDragIndicator size={16} />
                                                    </span>
                                                    <span className={styles.noNumberText}>{item.number}</span>
                                                    <div className={styles.reorderArrows}>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleMoveItem(item.id, -1)}
                                                            disabled={!canReorder || itemIndex <= 0}
                                                            className={styles.reorderArrowBtn}
                                                            title={
                                                                isFilterActive
                                                                    ? "Sıralamayı değiştirmek için aramayı/filtreyi temizleyin"
                                                                    : "Yukarı taşı"
                                                            }
                                                            aria-label="Yukarı taşı"
                                                        >
                                                            <MdKeyboardArrowUp size={15} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleMoveItem(item.id, 1)}
                                                            disabled={!canReorder || itemIndex >= workItems.length - 1}
                                                            className={styles.reorderArrowBtn}
                                                            title={
                                                                isFilterActive
                                                                    ? "Sıralamayı değiştirmek için aramayı/filtreyi temizleyin"
                                                                    : "Aşağı taşı"
                                                            }
                                                            aria-label="Aşağı taşı"
                                                        >
                                                            <MdKeyboardArrowDown size={15} />
                                                        </button>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className={`${styles.tableCell} ${styles.cellTitle}`}>
                                                {item.name}
                                            </td>
                                            <td className={`${styles.tableCell} ${styles.cellDesc}`}>
                                                {item.description || "—"}
                                            </td>
                                            <td className={`${styles.tableCell} ${styles.cellPrice}`}>
                                                {item.isConsultingFee ? (
                                                    <div className={styles.cellConsultingCost}>
                                                        <span className={styles.consultingCostAmount}>
                                                            {formatCurrency(item.rawCost)}
                                                        </span>
                                                        <span className={styles.consultingCostTag}>
                                                            Danışmanlık ücreti
                                                        </span>
                                                    </div>
                                                ) : (
                                                    formatCurrency(item.rawCost)
                                                )}
                                            </td>
                                            {(() => {
                                                const detail = itemProfitMap.get(item.id);
                                                const profitPrice = detail?.profitPrice ?? item.rawCost;
                                                const profitShare = detail?.profitShare ?? 0;
                                                const roundingDelta = detail?.roundingDelta ?? 0;
                                                const profitPercent = detail?.profitPercent ?? "0";

                                                if (item.isConsultingFee) {
                                                    return (
                                                        <td className={styles.tableCell}>
                                                            <div className={styles.cellProfitContainer}>
                                                                <span className={styles.cellConsultingPrice}>
                                                                    {formatCurrency(profitPrice)}
                                                                </span>
                                                                <span className={styles.cellConsultingBadge}>
                                                                    Hedef kârdan düşülür • Ek kâr yok
                                                                </span>
                                                            </div>
                                                        </td>
                                                    );
                                                }

                                                return (
                                                    <td className={styles.tableCell}>
                                                        <div className={styles.cellProfitContainer}>
                                                            {distributableProfit > 0 || profitShare > 0 ? (
                                                                <>
                                                                    <span className={styles.cellProfitPrice}>
                                                                        {formatCurrency(profitPrice)}
                                                                    </span>
                                                                    <span className={styles.cellProfitBadge}>
                                                                        {distributableProfit > 0
                                                                            ? `+${formatCurrency(profitShare)} kâr${isProjectBilled ? " (Vergi dahil)" : ""} (%${profitPercent})`
                                                                            : `+${formatCurrency(profitShare)} yuvarlama (%${profitPercent})`}
                                                                        {roundingDelta > 0 && distributableProfit > 0
                                                                            ? ` • ↑+${formatCurrency(roundingDelta)}`
                                                                            : ""}
                                                                    </span>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <span className={styles.cellProfitPriceMuted}>
                                                                        {formatCurrency(item.rawCost)}
                                                                    </span>
                                                                    <span className={styles.cellProfitBadgeMuted}>
                                                                        {consultingFeeTotal > 0 && targetProfit > 0
                                                                            ? "Hedef kâr danışmanlıkla karşılandı"
                                                                            : "Kâr eklenmedi"}
                                                                    </span>
                                                                </>
                                                            )}
                                                        </div>
                                                    </td>
                                                );
                                            })()}
                                            <td className={styles.tableCell}>
                                                {item.isConsultingFee ? (
                                                    <span
                                                        className={styles.statusBadgeConsulting}
                                                        title="Mimari danışmanlık kendi hizmet bedelinizdir; taşeron maliyeti sayılmaz, doğrudan hedef kârdan düşülür."
                                                    >
                                                        <MdArchitecture size={13} />
                                                        Mimari Danışmanlık
                                                    </span>
                                                ) : item.canBeBilled ? (
                                                    <span className={styles.statusBadgeBillable}>
                                                        <MdCheck size={12} />
                                                        Faturalı (Şirketi Var)
                                                    </span>
                                                ) : (
                                                    <span
                                                        className={styles.statusBadgeNonBillable}
                                                        title={
                                                            isProjectBilled
                                                                ? "Fatura temin edilemediği için bu gider resmi muhasebede kâr gibi görünür ve %25 vergi doğurur."
                                                                : undefined
                                                        }
                                                    >
                                                        <MdClose size={12} />
                                                        Faturasız (Şirketi Yok)
                                                        {isProjectBilled && (
                                                            <span style={{ fontSize: "0.625rem", opacity: 0.85, fontWeight: 700, marginLeft: "3px" }}>
                                                                (+%25 Vergi)
                                                            </span>
                                                        )}
                                                    </span>
                                                )}
                                            </td>
                                            <td className={styles.tableCell}>
                                                <div className={styles.actionsCell}>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleStartEdit(item)}
                                                        className={styles.actionBtn}
                                                        title="Düzenle"
                                                    >
                                                        <MdEdit size={16} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDuplicate(item)}
                                                        className={styles.actionBtn}
                                                        title="Çoğalt"
                                                    >
                                                        <MdContentCopy size={15} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(item.id)}
                                                        className={`${styles.actionBtn} ${styles.actionBtnDelete}`}
                                                        title="Sil"
                                                    >
                                                        <MdDelete size={16} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                )}
            </div>

            {/* ADD ROW BUTTONS */}
            {selectedProjectId && !isAddingRow && (
                <div className={styles.addRowContainer}>
                    <button
                        type="button"
                        onClick={() => handleStartAddRow(false)}
                        className={styles.addRowBtn}
                    >
                        <MdAdd size={18} />
                        <span>Yeni İş Kalemi Ekle</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => handleStartAddRow(true)}
                        className={`${styles.addRowBtn} ${styles.addConsultingBtn}`}
                        title="Mimari danışmanlık ücreti ekle (kendi tutarıyla teklife girer, hedef kârdan düşülür)"
                    >
                        <MdArchitecture size={17} />
                        <span>Mimari Danışmanlık Ekle</span>
                    </button>
                    <span className={styles.shortcutHint}>
                        Kısayollar: <kbd>Enter</kbd> kaydet · <kbd>Shift+Enter</kbd> kaydet &amp; yeni satır · <kbd>Esc</kbd> iptal · <kbd>Ctrl+S</kbd> hesabı kaydet
                    </span>
                </div>
            )}

            {/* MODAL: MOVE CALCULATION TO ANOTHER PROJECT */}
            <MoveCalculationModal
                isOpen={isMoveModalOpen}
                onClose={() => setIsMoveModalOpen(false)}
                currentProjectId={selectedProjectId}
                currentProjectName={selectedProject?.name || ""}
                calculationName={activeCalculationName || "Hesap Planı"}
                itemCount={workItems.length}
                totalRawCost={calculationTotals.totalRawCost}
                totalOfferedPrice={calculationTotals.totalOfferedPrice}
                projects={projects}
                isSaving={isSaving}
                onConfirmMove={handleMoveCalculation}
            />
        </div>
    );
}
