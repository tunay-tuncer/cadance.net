"use client";

import React, { useState, useEffect } from "react";
import { format, parseISO } from "date-fns";
import { tr } from "date-fns/locale";
import { ProjectItem } from "@/lib/fireabase/projectService";
import {
    MdEdit,
    MdDelete,
    MdCheck,
    MdClose,
    MdTrendingUp,
    MdTrendingDown,
    MdContentCopy,
} from "react-icons/md";
import CustomDatePicker from "@/components/ui/CustomDatePicker/CustomDatePicker";
import CustomSelect, { SelectOption } from "@/components/ui/CustomSelect/CustomSelect";
import { FinanceItem, NewFinanceInput } from "@/lib/fireabase/financeService";
import styles from "./FinanceTableCard.module.css";

interface TableRowProps {
    item?: FinanceItem;
    projects: ProjectItem[];
    isNew?: boolean;
    isEditingExternal?: boolean;
    onSaveNew?: (record: NewFinanceInput) => Promise<void>;
    onCancelNew?: () => void;
    onUpdate?: (id: string, updates: Partial<NewFinanceInput>) => Promise<void>;
    onDelete?: (id: string) => Promise<void>;
    onDuplicate?: (item: FinanceItem) => Promise<void>;
}

const formatCurrency = (amount: number): string => {
    const absFormatted = Math.abs(Math.round(amount)).toLocaleString("tr-TR");
    return `₺${absFormatted}`;
};

const PROJECT_TYPE_LABEL_TR: Record<string, string> = {
    Renovation: "Tadilat",
    Drawing: "Çizim",
    Modelling: "Modelleme",
};

const getTransactionTypeLabel = (val: string) => {
    const lower = (val || "").toLowerCase();
    if (lower === "income") return "Gelir";
    if (lower === "expense") return "Gider";
    return val;
};

const getCategoryLabel = (val: string) => {
    switch (val) {
        case "Project":
            return "Proje";
        case "Tunay Salary":
        case "TunaySalary":
            return "Tunay Maaş";
        case "Gökcan Salary":
        case "GökcanSalary":
            return "Gökcan Maaş";
        case "Payment":
            return "Ödeme";
        case "General":
            return "Genel";
        default:
            return val;
    }
};

const getPaymentMethodLabel = (val: string) => {
    switch (val) {
        case "Bank Transfer":
            return "Banka Havalesi";
        case "Credit Card":
            return "Kredi Kartı";
        case "Cash":
            return "Nakit";
        default:
            return val;
    }
};

const getStatusLabel = (val: string) => {
    const lower = (val || "").toLowerCase();
    if (lower === "completed") return "Tamamlandı";
    if (lower === "pending") return "Beklemede";
    if (lower === "cancelled") return "İptal Edildi";
    if (lower === "failed") return "Başarısız";
    return val;
};

const TableRow: React.FC<TableRowProps> = ({
    item,
    projects,
    isNew = false,
    isEditingExternal = false,
    onSaveNew,
    onCancelNew,
    onUpdate,
    onDelete,
    onDuplicate,
}) => {
    const [isEditing, setIsEditing] = useState<boolean>(isNew || isEditingExternal);
    const [duplicating, setDuplicating] = useState<boolean>(false);

    useEffect(() => {
        if (isEditingExternal) {
            setIsEditing(true);
        }
    }, [isEditingExternal]);

    // Form states
    const [date, setDate] = useState<string>(
        item?.date || format(new Date(), "yyyy-MM-dd")
    );
    const [transactionType, setTransactionType] = useState<string>(
        item?.transactionType || "Income"
    );
    const [catagory, setCatagory] = useState<string>(item?.catagory || "Project");
    const [explanation, setExplanation] = useState<string>(
        item?.explanation || ""
    );
    const [income, setIncome] = useState<string>(
        item ? item.income.toString() : "0"
    );
    const [expense, setExpense] = useState<string>(
        item ? item.expense.toString() : "0"
    );
    const [paymentMethod, setPaymentMethod] = useState<string>(
        item?.paymentMethod || "Bank Transfer"
    );
    const [status, setStatus] = useState<string>(item?.status || "Completed");
    const [saving, setSaving] = useState<boolean>(false);

    // Calculate dynamic summary during editing
    const currentSummary = (Number(income) || 0) - (Number(expense) || 0);

    // Default project selection for new rows once shared projects list arrives
    useEffect(() => {
        if (isNew && catagory === "Project" && projects.length > 0) {
            setExplanation((prev) => (!prev ? projects[0].name : prev));
        }
    }, [isNew, catagory, projects]);


    const handleSave = async () => {
        setSaving(true);
        try {
            const matchedProject =
                catagory === "Project"
                    ? projects.find((p) => p.name.trim().toLowerCase() === explanation.trim().toLowerCase())
                    : null;

            const payload: NewFinanceInput = {
                date: date || format(new Date(), "yyyy-MM-dd"),
                transactionType,
                catagory: catagory.trim() || "General",
                explanation: explanation.trim(),
                income: Number(income) || 0,
                expense: Number(expense) || 0,
                paymentMethod,
                status,
                summary: currentSummary,
                projectId: matchedProject?.id || "",
            };

            if (isNew && onSaveNew) {
                await onSaveNew(payload);
            } else if (item && onUpdate) {
                await onUpdate(item.id, payload);
                setIsEditing(false);
            }
        } catch (error) {
            console.error("Error saving finance row:", error);
        } finally {
            setSaving(false);
        }
    };

    const handleCancel = () => {
        if (isNew && onCancelNew) {
            onCancelNew();
        } else if (item) {
            setDate(item.date);
            setTransactionType(item.transactionType);
            setCatagory(item.catagory);
            setExplanation(item.explanation);
            setIncome(item.income.toString());
            setExpense(item.expense.toString());
            setPaymentMethod(item.paymentMethod);
            setStatus(item.status);
            setIsEditing(false);
        }
    };

    const handleDuplicate = async () => {
        if (!item || !onDuplicate || duplicating) return;
        try {
            setDuplicating(true);
            await onDuplicate(item);
        } catch (error) {
            console.error("Error duplicating finance row:", error);
        } finally {
            setDuplicating(false);
        }
    };

    const formattedDate = (() => {
        if (!item?.date) return "-";
        try {
            return format(parseISO(item.date), "d MMM yyyy", { locale: tr });
        } catch {
            return item.date;
        }
    })();

    // Status pill style helper
    const getStatusClass = (statusStr: string) => {
        const lower = statusStr.toLowerCase();
        if (lower === "completed") return styles.statusCompleted;
        if (lower === "pending") return styles.statusPending;
        if (lower === "cancelled" || lower === "failed") return styles.statusCancelled;
        return styles.statusDefault;
    };

    // Type pill style helper
    const getTypeClass = (typeStr: string) => {
        const lower = typeStr.toLowerCase();
        if (lower === "income") return styles.typeIncome;
        if (lower === "expense") return styles.typeExpense;
        return styles.typeDefault;
    };

    const handleCategoryChange = (newCat: string) => {
        setCatagory(newCat);
        if (newCat === "Project") {
            const matchesProject = projects.some((p) => p.name === explanation);
            if (!matchesProject && projects.length > 0) {
                setExplanation(projects[0].name);
            }
        } else {
            const matchesProject = projects.some((p) => p.name === explanation);
            if (matchesProject) {
                setExplanation("");
            }
        }
    };

    const transactionTypeOptions: SelectOption[] = [
        {
            value: "Income",
            label: "Gelir",
            icon: <MdTrendingUp size={14} />,
            textColor: "#4ade80",
        },
        {
            value: "Expense",
            label: "Gider",
            icon: <MdTrendingDown size={14} />,
            textColor: "#f87171",
        },
    ];

    const categoryOptions: SelectOption[] = [
        { value: "Project", label: "Proje" },
        { value: "Tunay Salary", label: "Tunay Maaş" },
        { value: "Gökcan Salary", label: "Gökcan Maaş" },
        { value: "Payment", label: "Ödeme" },
        ...(catagory &&
        !["Project", "Tunay Salary", "TunaySalary", "Gökcan Salary", "GökcanSalary", "Payment"].includes(
            catagory
        )
            ? [{ value: catagory, label: getCategoryLabel(catagory) }]
            : []),
    ];

    const projectOptions: SelectOption[] = projects.map((proj) => ({
        value: proj.name,
        label: proj.name,
        badge: proj.type ? PROJECT_TYPE_LABEL_TR[proj.type] || proj.type : undefined,
    }));

    const paymentMethodOptions: SelectOption[] = [
        { value: "Bank Transfer", label: "Banka Havalesi" },
        { value: "Credit Card", label: "Kredi Kartı" },
        { value: "Cash", label: "Nakit" },
        ...(paymentMethod && !["Bank Transfer", "Credit Card", "Cash"].includes(paymentMethod)
            ? [{ value: paymentMethod, label: getPaymentMethodLabel(paymentMethod) }]
            : []),
    ];

    const statusOptions: SelectOption[] = [
        { value: "Completed", label: "Tamamlandı", dotColor: "#34d399", textColor: "#34d399" },
        { value: "Pending", label: "Beklemede", dotColor: "#fbbf24", textColor: "#fbbf24" },
        { value: "Cancelled", label: "İptal Edildi", dotColor: "#f87171", textColor: "#f87171" },
    ];

    // EDIT / NEW ROW VIEW
    if (isEditing) {
        return (
            <tr className={`${styles.tableRow} ${styles.tableRowEditing} ${isNew ? styles.tableRowNew : ""}`}>
                {/* 1. Date */}
                <td className={styles.tableRowItem}>
                    <CustomDatePicker
                        value={date}
                        onChange={setDate}
                        compact={true}
                    />
                </td>

                {/* 2. Transaction Type */}
                <td className={styles.tableRowItem}>
                    <div className={styles.rowSelectWrapper}>
                        <CustomSelect
                            value={transactionType}
                            onChange={setTransactionType}
                            options={transactionTypeOptions}
                            ariaLabel="İşlem türü"
                            disabled={saving}
                            compact={true}
                            menuMinWidth={135}
                        />
                    </div>
                </td>

                {/* 3. Category */}
                <td className={styles.tableRowItem}>
                    <div className={styles.rowSelectWrapper}>
                        <CustomSelect
                            value={catagory}
                            onChange={handleCategoryChange}
                            options={categoryOptions}
                            ariaLabel="Kategori"
                            disabled={saving}
                            compact={true}
                            menuMinWidth={155}
                        />
                    </div>
                </td>

                {/* 4. Explanation */}
                <td className={styles.tableRowItem}>
                    {catagory === "Project" ? (
                        <div className={styles.rowSelectWrapper}>
                            <CustomSelect
                                value={explanation}
                                onChange={setExplanation}
                                options={projectOptions}
                                placeholder={
                                    projects.length === 0
                                        ? "Proje bulunamadı"
                                        : "Proje seçin..."
                                }
                                emptyText="Proje bulunamadı"
                                ariaLabel="Bağlı proje"
                                disabled={saving || projects.length === 0}
                                compact={true}
                                menuMinWidth={220}
                            />
                        </div>
                    ) : (
                        <input
                            type="text"
                            placeholder="Açıklama..."
                            className={styles.rowInput}
                            value={explanation}
                            onChange={(e) => setExplanation(e.target.value)}
                            disabled={saving}
                        />
                    )}
                </td>

                {/* 5. Income */}
                <td className={styles.tableRowItem}>
                    <div className={styles.currencyInputWrapper}>
                        <span className={styles.currencySymbol}>₺</span>
                        <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="0"
                            className={styles.subInputWithSymbol}
                            value={income}
                            onChange={(e) => setIncome(e.target.value)}
                            disabled={saving}
                        />
                    </div>
                </td>

                {/* 6. Expense */}
                <td className={styles.tableRowItem}>
                    <div className={styles.currencyInputWrapper}>
                        <span className={styles.currencySymbol}>₺</span>
                        <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="0"
                            className={styles.subInputWithSymbol}
                            value={expense}
                            onChange={(e) => setExpense(e.target.value)}
                            disabled={saving}
                        />
                    </div>
                </td>

                {/* 7. Payment Method */}
                <td className={styles.tableRowItem}>
                    <div className={styles.rowSelectWrapper}>
                        <CustomSelect
                            value={paymentMethod}
                            onChange={setPaymentMethod}
                            options={paymentMethodOptions}
                            ariaLabel="Ödeme yöntemi"
                            disabled={saving}
                            compact={true}
                            menuMinWidth={150}
                        />
                    </div>
                </td>

                {/* 8. Status */}
                <td className={styles.tableRowItem}>
                    <div className={styles.rowSelectWrapper}>
                        <CustomSelect
                            value={status}
                            onChange={setStatus}
                            options={statusOptions}
                            ariaLabel="İşlem durumu"
                            disabled={saving}
                            compact={true}
                            menuMinWidth={140}
                        />
                    </div>
                </td>

                {/* 9. Summary (live preview) */}
                <td className={styles.tableRowItem}>
                    <span
                        className={`${styles.summaryText} ${currentSummary >= 0 ? styles.summaryPositive : styles.summaryNegative
                            }`}
                    >
                        {currentSummary >= 0 ? "+" : "-"}
                        {formatCurrency(currentSummary)}
                    </span>
                </td>

                {/* 10. Actions */}
                <td className={`${styles.tableRowItem} ${styles.tableRowActions}`}>
                    <div className={styles.actionButtonGroup}>
                        <button
                            type="button"
                            className={styles.actionSaveBtn}
                            onClick={handleSave}
                            disabled={saving}
                            title="Kaydet"
                            aria-label="Satırı kaydet"
                        >
                            <MdCheck />
                        </button>
                        <button
                            type="button"
                            className={styles.actionCancelBtn}
                            onClick={handleCancel}
                            disabled={saving}
                            title="İptal"
                            aria-label="Düzenlemeyi iptal et"
                        >
                            <MdClose />
                        </button>
                    </div>
                </td>
            </tr>
        );
    }

    if (!item) return null;

    const isPositiveSummary = item.summary >= 0;

    // READ-ONLY VIEW ROW
    return (
        <tr className={styles.tableRow}>
            {/* 1. Date */}
            <td className={styles.tableRowItem}>
                <span className={styles.tableRowText} title={item.date}>
                    {formattedDate}
                </span>
            </td>

            {/* 2. Transaction Type */}
            <td className={styles.tableRowItem}>
                <span className={`${styles.typeBadge} ${getTypeClass(item.transactionType)}`}>
                    {item.transactionType.toLowerCase() === "income" ? (
                        <MdTrendingUp className={styles.typeBadgeIcon} />
                    ) : (
                        <MdTrendingDown className={styles.typeBadgeIcon} />
                    )}
                    <span>{getTransactionTypeLabel(item.transactionType)}</span>
                </span>
            </td>

            {/* 3. Catagory */}
            <td className={styles.tableRowItem}>
                <span className={styles.categoryBadge}>
                    {getCategoryLabel(item.catagory)}
                </span>
            </td>

            {/* 4. Explanation */}
            <td className={styles.tableRowItem}>
                <span className={styles.explanationText} title={item.explanation}>
                    {item.explanation || <span className={styles.mutedPlaceholder}>Açıklama yok</span>}
                </span>
            </td>

            {/* 5. Income */}
            <td className={styles.tableRowItem}>
                {item.income > 0 ? (
                    <span className={styles.incomeAmount}>+{formatCurrency(item.income)}</span>
                ) : (
                    <span className={styles.zeroAmount}>-</span>
                )}
            </td>

            {/* 6. Expense */}
            <td className={styles.tableRowItem}>
                {item.expense > 0 ? (
                    <span className={styles.expenseAmount}>-{formatCurrency(item.expense)}</span>
                ) : (
                    <span className={styles.zeroAmount}>-</span>
                )}
            </td>

            {/* 7. Payment Method */}
            <td className={styles.tableRowItem}>
                <span className={styles.paymentMethodBadge}>{getPaymentMethodLabel(item.paymentMethod)}</span>
            </td>

            {/* 8. Status */}
            <td className={styles.tableRowItem}>
                <span className={`${styles.statusBadge} ${getStatusClass(item.status)}`}>
                    <span className={styles.statusDot} />
                    <span>{getStatusLabel(item.status)}</span>
                </span>
            </td>

            {/* 9. Summary */}
            <td className={styles.tableRowItem}>
                <span
                    className={`${styles.summaryText} ${isPositiveSummary ? styles.summaryPositive : styles.summaryNegative
                        }`}
                >
                    {isPositiveSummary && item.summary > 0 ? "+" : ""}
                    {formatCurrency(item.summary)}
                </span>
            </td>

            {/* 10. Actions */}
            <td className={`${styles.tableRowItem} ${styles.tableRowActions}`}>
                <div className={styles.actionButtonGroup}>
                    <button
                        type="button"
                        className={styles.actionEditBtn}
                        onClick={() => setIsEditing(true)}
                        title="Kaydı düzenle"
                        aria-label="Kaydı düzenle"
                    >
                        <MdEdit />
                    </button>
                    <button
                        type="button"
                        className={styles.actionDuplicateBtn}
                        onClick={handleDuplicate}
                        disabled={duplicating}
                        title="Kaydı çoğalt"
                        aria-label="Kaydı çoğalt"
                    >
                        <MdContentCopy />
                    </button>
                    <button
                        type="button"
                        className={styles.actionDeleteBtn}
                        onClick={() => onDelete && onDelete(item.id)}
                        title="Kaydı sil"
                        aria-label="Kaydı sil"
                    >
                        <MdDelete />
                    </button>
                </div>
            </td>
        </tr>
    );
};

export default TableRow;