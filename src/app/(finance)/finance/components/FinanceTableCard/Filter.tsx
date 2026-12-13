"use client";

import React from "react";
import { MdSort, MdFilterAlt, MdClose, MdTrendingUp, MdTrendingDown } from "react-icons/md";
import { FinanceItem } from "@/lib/fireabase/financeService";
import CustomDatePicker from "@/components/ui/CustomDatePicker/CustomDatePicker";
import CustomSelect, { SelectOption } from "@/components/ui/CustomSelect/CustomSelect";
import styles from "./FinanceTableCard.module.css";

export interface SortOption {
    value: string;
    label: string;
}

export const SORT_OPTIONS: SortOption[] = [
    { value: "dateUp", label: "Tarih: En yeniden eskiye" },
    { value: "dateDown", label: "Tarih: En eskiden yeniye" },
    { value: "incomeHigh", label: "Gelir: En yüksekten düşüğe" },
    { value: "incomeLow", label: "Gelir: En düşükten yükseğe" },
    { value: "expenseHigh", label: "Gider: En yüksekten düşüğe" },
    { value: "expenseLow", label: "Gider: En düşükten yükseğe" },
];

export interface FilterCriteria {
    field: string;
    operator: string;
    value: string;
}

export interface FilterFieldConfig {
    id: string;
    label: string;
    type: "number" | "date" | "select" | "text";
    options?: string[];
}

export interface FilterOperatorConfig {
    value: string;
    label: string;
}

export const FILTER_FIELDS: FilterFieldConfig[] = [
    { id: "income", label: "Gelir", type: "number" },
    { id: "expense", label: "Gider", type: "number" },
    { id: "summary", label: "Özet", type: "number" },
    { id: "date", label: "Tarih", type: "date" },
    { id: "catagory", label: "Kategori", type: "select", options: ["Project", "Tunay Salary", "Gökcan Salary", "Payment"] },
    { id: "transactionType", label: "İşlem Türü", type: "select", options: ["Income", "Expense"] },
    { id: "status", label: "Durum", type: "select", options: ["Completed", "Pending", "Cancelled"] },
    { id: "paymentMethod", label: "Ödeme Yöntemi", type: "select", options: ["Bank Transfer", "Credit Card", "Cash"] },
    { id: "explanation", label: "Açıklama", type: "text" },
];

const SELECT_OPTION_LABELS_TR: Record<string, string> = {
    Project: "Proje",
    "Tunay Salary": "Tunay Maaş",
    "Gökcan Salary": "Gökcan Maaş",
    Payment: "Ödeme",
    Income: "Gelir",
    Expense: "Gider",
    Completed: "Tamamlandı",
    Pending: "Beklemede",
    Cancelled: "İptal Edildi",
    "Bank Transfer": "Banka Havalesi",
    "Credit Card": "Kredi Kartı",
    Cash: "Nakit",
};

export const OPERATORS_BY_TYPE: Record<string, FilterOperatorConfig[]> = {
    number: [
        { value: "greaterThan", label: "Büyüktür (>)" },
        { value: "lessThan", label: "Küçüktür (<)" },
        { value: "greaterThanOrEqual", label: "En az (≥)" },
        { value: "lessThanOrEqual", label: "En fazla (≤)" },
        { value: "equals", label: "Eşittir (=)" },
    ],
    date: [
        { value: "after", label: "Tarihinden sonra" },
        { value: "before", label: "Tarihinden önce" },
        { value: "equals", label: "Tam tarihinde" },
    ],
    select: [
        { value: "equals", label: "Eşittir" },
        { value: "notEquals", label: "Eşit değildir" },
    ],
    text: [
        { value: "contains", label: "İçerir" },
        { value: "equals", label: "Eşittir" },
        { value: "startsWith", label: "İle başlar" },
        { value: "notEquals", label: "Eşit değildir" },
    ],
};

/**
 * Safely parse date string into timestamp (fallback 0 to prevent NaN comparison issues)
 */
const safeGetTime = (dateStr?: string): number => {
    if (!dateStr) return 0;
    const time = new Date(dateStr).getTime();
    return isNaN(time) ? 0 : time;
};

/**
 * Pure function to sort finance records immutably
 */
export const sortFinanceRecords = (data: FinanceItem[], sortType: string): FinanceItem[] => {
    const copy = [...data];
    switch (sortType) {
        case "dateUp": // Newest first (descending date)
            return copy.sort((a, b) => safeGetTime(b.date) - safeGetTime(a.date));
        case "dateDown": // Oldest first (ascending date)
            return copy.sort((a, b) => safeGetTime(a.date) - safeGetTime(b.date));
        case "incomeHigh":
            return copy.sort((a, b) => {
                const diff = (Number(b.income) || 0) - (Number(a.income) || 0);
                return diff !== 0 ? diff : safeGetTime(b.date) - safeGetTime(a.date);
            });
        case "incomeLow":
            return copy.sort((a, b) => {
                const diff = (Number(a.income) || 0) - (Number(b.income) || 0);
                return diff !== 0 ? diff : safeGetTime(b.date) - safeGetTime(a.date);
            });
        case "expenseHigh":
            return copy.sort((a, b) => {
                const diff = (Number(b.expense) || 0) - (Number(a.expense) || 0);
                return diff !== 0 ? diff : safeGetTime(b.date) - safeGetTime(a.date);
            });
        case "expenseLow":
            return copy.sort((a, b) => {
                const diff = (Number(a.expense) || 0) - (Number(b.expense) || 0);
                return diff !== 0 ? diff : safeGetTime(b.date) - safeGetTime(a.date);
            });
        default:
            return copy;
    }
};

/**
 * Pure function to filter finance records by criteria
 */
export const filterFinanceRecords = (
    data: FinanceItem[],
    criteria: FilterCriteria
): FinanceItem[] => {
    const { field, operator, value } = criteria;
    if (!field || !operator || value === undefined || value === "") {
        return data;
    }

    const fieldConfig = FILTER_FIELDS.find((f) => f.id === field);
    if (!fieldConfig) return data;

    return data.filter((item) => {
        if (fieldConfig.type === "number") {
            const numVal = parseFloat(value);
            if (isNaN(numVal)) return true;

            const itemVal = Number((item as Record<string, any>)[field]) || 0;
            switch (operator) {
                case "greaterThan":
                    return itemVal > numVal;
                case "lessThan":
                    return itemVal < numVal;
                case "greaterThanOrEqual":
                    return itemVal >= numVal;
                case "lessThanOrEqual":
                    return itemVal <= numVal;
                case "equals":
                    return itemVal === numVal;
                default:
                    return true;
            }
        }

        if (fieldConfig.type === "date") {
            if (!item.date || !value) return true;
            switch (operator) {
                case "equals":
                    return item.date === value;
                case "after":
                    return item.date > value;
                case "before":
                    return item.date < value;
                default:
                    return true;
            }
        }

        if (fieldConfig.type === "select" || fieldConfig.type === "text") {
            const rawVal = (item as Record<string, any>)[field];
            const itemStr = rawVal ? String(rawVal).toLowerCase().trim() : "";
            const targetStr = value.toLowerCase().trim();

            switch (operator) {
                case "equals":
                    return itemStr === targetStr;
                case "notEquals":
                    return itemStr !== targetStr;
                case "contains":
                    return itemStr.includes(targetStr);
                case "startsWith":
                    return itemStr.startsWith(targetStr);
                default:
                    return true;
            }
        }

        return true;
    });
};

interface FilterProps {
    sortType: string;
    onSortChange: (sortType: string) => void;
    filterCriteria: FilterCriteria;
    onFilterChange: (criteria: FilterCriteria) => void;
}

const Filter: React.FC<FilterProps> = ({
    sortType,
    onSortChange,
    filterCriteria,
    onFilterChange,
}) => {
    const selectedFieldConfig = FILTER_FIELDS.find((f) => f.id === filterCriteria.field);
    const availableOperators = selectedFieldConfig
        ? OPERATORS_BY_TYPE[selectedFieldConfig.type] || []
        : [];

    const isStep2Enabled = Boolean(filterCriteria.field);
    const isStep3Enabled = Boolean(filterCriteria.field && filterCriteria.operator);
    const isFilterActive = Boolean(
        filterCriteria.field || filterCriteria.operator || filterCriteria.value
    );

    const handleFieldChange = (newField: string) => {
        onFilterChange({ field: newField, operator: "", value: "" });
    };

    const handleOperatorChange = (newOperator: string) => {
        onFilterChange({ ...filterCriteria, operator: newOperator, value: "" });
    };

    const handleValueChange = (newValue: string) => {
        onFilterChange({ ...filterCriteria, value: newValue });
    };

    const handleClear = () => {
        onFilterChange({ field: "", operator: "", value: "" });
    };

    const renderValueInput = () => {
        if (!isStep3Enabled) {
            return (
                <div className={`${styles.filterInputWrapper} ${styles.filterDisabled}`}>
                    <input
                        type="text"
                        placeholder="Değer..."
                        disabled
                        className={styles.filterTextInput}
                    />
                </div>
            );
        }

        if (selectedFieldConfig?.type === "date") {
            return (
                <div className={styles.filterDatePickerWrapper}>
                    <CustomDatePicker
                        value={filterCriteria.value}
                        onChange={handleValueChange}
                        compact={true}
                    />
                </div>
            );
        }

        if (selectedFieldConfig?.type === "number") {
            return (
                <div className={styles.filterCurrencyWrapper}>
                    <span className={styles.filterCurrencySymbol}>₺</span>
                    <input
                        type="number"
                        placeholder="Örn: 30000"
                        value={filterCriteria.value}
                        onChange={(e) => handleValueChange(e.target.value)}
                        className={styles.filterNumberInput}
                        step="any"
                    />
                </div>
            );
        }

        if (selectedFieldConfig?.type === "select") {
            const valueOptions: SelectOption[] = (selectedFieldConfig.options || []).map((opt) => {
                const trLabel = SELECT_OPTION_LABELS_TR[opt] || opt;
                if (selectedFieldConfig.id === "status") {
                    const color =
                        opt === "Completed"
                            ? "#34d399"
                            : opt === "Pending"
                            ? "#fbbf24"
                            : "#f87171";
                    return { value: opt, label: trLabel, dotColor: color, textColor: color };
                }
                if (selectedFieldConfig.id === "transactionType") {
                    const isIncome = opt === "Income";
                    return {
                        value: opt,
                        label: trLabel,
                        icon: isIncome ? <MdTrendingUp size={14} /> : <MdTrendingDown size={14} />,
                        textColor: isIncome ? "#4ade80" : "#f87171",
                    };
                }
                return { value: opt, label: trLabel };
            });

            return (
                <div className={styles.filterCustomSelectBox}>
                    <CustomSelect
                        value={filterCriteria.value}
                        onChange={handleValueChange}
                        options={valueOptions}
                        placeholder="Seçenek seçin..."
                        ariaLabel="Filtre değeri"
                        compact={true}
                        menuMinWidth={165}
                    />
                </div>
            );
        }

        return (
            <div className={styles.filterInputWrapper}>
                <input
                    type="text"
                    placeholder="Anahtar kelime..."
                    value={filterCriteria.value}
                    onChange={(e) => handleValueChange(e.target.value)}
                    className={styles.filterTextInput}
                />
            </div>
        );
    };

    return (
        <div className={styles.filterMainContainer}>
            {/* SEQUENTIAL 3-STEP FILTER TOOLBAR */}
            <div className={styles.filterContainer}>
                <div className={styles.filterLabelWrapper}>
                    <MdFilterAlt className={styles.filterIcon} />
                    <span className={styles.filterText}>Filtre:</span>
                </div>

                {/* 1. Field Dropdown */}
                <div className={styles.filterCustomSelectBox}>
                    <CustomSelect
                        value={filterCriteria.field}
                        onChange={handleFieldChange}
                        options={FILTER_FIELDS.map((f) => ({ value: f.id, label: f.label }))}
                        placeholder="Alan seçin..."
                        ariaLabel="Filtre alanı"
                        compact={true}
                        menuMinWidth={165}
                    />
                </div>

                {/* 2. Operator Dropdown */}
                <div className={styles.filterCustomSelectBox}>
                    <CustomSelect
                        value={filterCriteria.operator}
                        onChange={handleOperatorChange}
                        options={availableOperators.map((op) => ({ value: op.value, label: op.label }))}
                        placeholder={isStep2Enabled ? "Koşul seçin..." : "Koşul..."}
                        ariaLabel="Filtre koşulu"
                        disabled={!isStep2Enabled}
                        compact={true}
                        menuMinWidth={165}
                    />
                </div>

                {/* 3. Value Input */}
                <div className={styles.filterValueContainer}>{renderValueInput()}</div>

                {/* Clear Button */}
                {isFilterActive && (
                    <button
                        type="button"
                        onClick={handleClear}
                        className={styles.filterClearBtn}
                        title="Filtreyi temizle"
                        aria-label="Filtreyi temizle"
                    >
                        <MdClose />
                        <span>Temizle</span>
                    </button>
                )}
            </div>

            {/* SORT CONTROLS */}
            <div className={styles.sortContainer}>
                <MdSort className={styles.sortIcon} />
                <span className={styles.sortText}>Sırala:</span>
                <div className={styles.sortCustomSelectBox}>
                    <CustomSelect
                        value={sortType}
                        onChange={onSortChange}
                        options={SORT_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
                        ariaLabel="İşlemleri sırala"
                        compact={true}
                        menuMinWidth={185}
                    />
                </div>
            </div>
        </div>
    );
};

export default Filter;