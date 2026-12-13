"use client";

import React, { useState, useEffect, useMemo } from "react";
import BaseCard from "@/components/ui/BaseCard/BaseCard";
import { useAuth } from "@/context/AuthContext";
import Filter, { sortFinanceRecords, filterFinanceRecords, FilterCriteria } from "./Filter";
import TableRow from "./TableRow";
import AddTableRowButton from "./AddTableRowButton";
import {
    MdOutlineAttachMoney,
    MdCalendarToday,
    MdTune,
    MdOutlineFolder,
    MdOutlineTextSnippet,
    MdMoneyOff,
    MdCreditCard,
    MdCheckCircleOutline,
    MdAccountBalanceWallet,
} from "react-icons/md";
import { TbPlusMinus } from "react-icons/tb";
import {
    FinanceItem,
    NewFinanceInput,
    isRealizedFinanceStatus,
    subscribeToUserFinanceRecords,
    addFinanceRecordToUser,
    updateFinanceRecord,
    deleteFinanceRecord,
} from "@/lib/fireabase/financeService";
import { ProjectItem, subscribeToUserProjects } from "@/lib/fireabase/projectService";
import styles from "./FinanceTableCard.module.css";
import { IconType } from "react-icons";

interface TableHeader {
    id: string;
    label: string;
    icon: IconType;
}

const TABLE_HEADERS: TableHeader[] = [
    { id: "date", label: "Tarih", icon: MdCalendarToday },
    { id: "transactionType", label: "İşlem Türü", icon: MdTune },
    { id: "catagory", label: "Kategori", icon: MdOutlineFolder },
    { id: "explanation", label: "Açıklama", icon: MdOutlineTextSnippet },
    { id: "income", label: "Gelir", icon: MdOutlineAttachMoney },
    { id: "expense", label: "Gider", icon: MdMoneyOff },
    { id: "paymentMethod", label: "Ödeme Yöntemi", icon: MdCreditCard },
    { id: "status", label: "Durum", icon: MdCheckCircleOutline },
    { id: "summary", label: "Özet", icon: TbPlusMinus },
];

const formatCurrency = (amount: number): string => {
    const absFormatted = Math.abs(Math.round(amount)).toLocaleString("tr-TR");
    return `₺${absFormatted}`;
};

const FinanceTableCard = () => {
    const { user } = useAuth();
    const [records, setRecords] = useState<FinanceItem[]>([]);
    const [projects, setProjects] = useState<ProjectItem[]>([]);
    const [loading, setLoading] = useState<boolean>(Boolean(user?.uid));
    const [isAddingRow, setIsAddingRow] = useState<boolean>(false);
    const [sortType, setSortType] = useState<string>("dateUp");
    const [filterCriteria, setFilterCriteria] = useState<FilterCriteria>({
        field: "",
        operator: "",
        value: "",
    });

    // Real-time Firestore subscriptions (single shared projects listener for all rows)
    useEffect(() => {
        if (!user?.uid) {
            setRecords([]);
            setProjects([]);
            setLoading(false);
            return;
        }

        const unsubFinances = subscribeToUserFinanceRecords(user.uid, (fetched) => {
            setRecords(fetched);
            setLoading(false);
        });

        const unsubProjects = subscribeToUserProjects(user.uid, (fetchedProjects) => {
            setProjects(fetchedProjects);
        });

        return () => {
            unsubFinances();
            unsubProjects();
        };
    }, [user?.uid]);

    // 1. Filter records based on user-defined 3-step criteria
    const filteredRecords = useMemo(() => {
        return filterFinanceRecords(records, filterCriteria);
    }, [records, filterCriteria]);

    // 2. Immutably sort the filtered records based on selected sort option
    const displayedRecords = useMemo(() => {
        return sortFinanceRecords(filteredRecords, sortType);
    }, [filteredRecords, sortType]);

    // Financial calculations (exclude Pending/Cancelled unless user explicitly filters by status)
    const isFilteringByStatus = Boolean(
        filterCriteria.field === "status" && filterCriteria.operator && filterCriteria.value !== ""
    );
    const recordsForTotals = isFilteringByStatus
        ? filteredRecords
        : filteredRecords.filter((r) => isRealizedFinanceStatus(r.status));
    const totalIncome = recordsForTotals.reduce((sum, r) => sum + (Number(r.income) || 0), 0);
    const totalExpense = recordsForTotals.reduce((sum, r) => sum + (Number(r.expense) || 0), 0);
    const netBalance = totalIncome - totalExpense;

    const isFilterActive = Boolean(
        filterCriteria.field && filterCriteria.operator && filterCriteria.value !== ""
    );

    const [editingRecordId, setEditingRecordId] = useState<string | null>(null);

    // Handlers
    const handleSaveNewRecord = async (record: NewFinanceInput) => {
        if (!user?.uid) return;
        try {
            await addFinanceRecordToUser(user.uid, record);
            setIsAddingRow(false);
        } catch (error) {
            console.error("Error adding finance record:", error);
        }
    };

    const handleUpdateRecord = async (
        id: string,
        updates: Partial<NewFinanceInput>
    ) => {
        if (!user?.uid) return;
        try {
            await updateFinanceRecord(user.uid, id, updates);
            if (editingRecordId === id) {
                setEditingRecordId(null);
            }
        } catch (error) {
            console.error("Error updating finance record:", error);
        }
    };

    const handleDeleteRecord = async (id: string) => {
        if (!user?.uid) return;
        try {
            await deleteFinanceRecord(user.uid, id);
        } catch (error) {
            console.error("Error deleting finance record:", error);
        }
    };

    const handleDuplicateRecord = async (item: FinanceItem) => {
        if (!user?.uid) return;
        try {
            const duplicateData: NewFinanceInput = {
                date: item.date,
                transactionType: item.transactionType,
                catagory: item.catagory,
                explanation: item.explanation,
                income: item.income,
                expense: item.expense,
                paymentMethod: item.paymentMethod,
                status: item.status,
                summary: item.summary,
                projectId: item.projectId || "",
            };
            const docRef = await addFinanceRecordToUser(user.uid, duplicateData);
            if (docRef?.id) {
                setEditingRecordId(docRef.id);
            }
        } catch (error) {
            console.error("Error duplicating finance record:", error);
        }
    };

    const isLoading = user ? loading : false;

    return (
        <BaseCard className={styles.financeTableCard}>
            {/* HEADER AREA */}
            <div className={styles.headerArea}>
                <div className={styles.titleWrapper}>
                    <MdOutlineAttachMoney className={styles.headerIcon} />
                    <h3 className={styles.sectionTitle}>Finans</h3>
                    <span
                        className={`${styles.recordCountBadge} ${
                            isFilterActive ? styles.recordCountBadgeFiltered : ""
                        }`}
                        title={
                            isFilterActive
                                ? `Toplam ${records.length} kayıttan ${filteredRecords.length} tanesi gösteriliyor`
                                : `Toplam ${records.length} kayıt`
                        }
                    >
                        {isLoading
                            ? "..."
                            : isFilterActive
                            ? `${filteredRecords.length} / ${records.length} Kayıt`
                            : `${records.length} Kayıt`}
                    </span>
                </div>

                {/* FILTER & SORT OPTIONS */}
                <Filter
                    sortType={sortType}
                    onSortChange={setSortType}
                    filterCriteria={filterCriteria}
                    onFilterChange={setFilterCriteria}
                />

                {/* FINANCIAL METRICS CHIPS */}
                <div
                    className={styles.metricsGroup}
                    title={
                        isFilteringByStatus
                            ? "Filtrelenen durum için toplamlar"
                            : "Yalnızca tamamlanan işlemler (Beklemede ve İptal Edildi hariç)"
                    }
                >
                    <div className={styles.metricChip}>
                        <span className={styles.metricLabel}>Gelir:</span>
                        <span className={styles.metricIncome}>+{formatCurrency(totalIncome)}</span>
                    </div>

                    <div className={styles.metricChip}>
                        <span className={styles.metricLabel}>Gider:</span>
                        <span className={styles.metricExpense}>-{formatCurrency(totalExpense)}</span>
                    </div>

                    <div className={styles.metricChip}>
                        <span className={styles.metricLabel}>Bakiye:</span>
                        <span
                            className={
                                netBalance >= 0 ? styles.metricBalancePositive : styles.metricBalanceNegative
                            }
                        >
                            {netBalance >= 0 ? "+" : "-"}
                            {formatCurrency(netBalance)}
                        </span>
                    </div>
                </div>
            </div>

            {/* SCROLLABLE TABLE CONTAINER */}
            <div className={styles.tableScrollWrapper}>
                <table className={styles.tableContainer}>
                    <thead className={styles.tableHeader}>
                        <tr>
                            {TABLE_HEADERS.map((header) => (
                                <th key={header.id} className={styles.tableHeaderItem}>
                                    <header.icon className={styles.tableHeaderIcon} />
                                    <span className={styles.tableHeaderText}>
                                        {header.label}
                                    </span>
                                </th>
                            ))}
                            {/* Actions Column Header */}
                            <th className={`${styles.tableHeaderItem} ${styles.tableHeaderAction}`}>
                                <span>İşlemler</span>
                            </th>
                        </tr>
                    </thead>

                    <tbody className={styles.tableBody}>
                        {/* INLINE DRAFT ROW WHEN ADDING */}
                        {isAddingRow && (
                            <TableRow
                                isNew={true}
                                projects={projects}
                                onSaveNew={handleSaveNewRecord}
                                onCancelNew={() => setIsAddingRow(false)}
                            />
                        )}

                        {/* EXISTING ROWS (FILTERED & SORTED) */}
                        {displayedRecords.map((item) => (
                            <TableRow
                                key={item.id}
                                item={item}
                                projects={projects}
                                isEditingExternal={editingRecordId === item.id}
                                onUpdate={handleUpdateRecord}
                                onDelete={handleDeleteRecord}
                                onDuplicate={handleDuplicateRecord}
                            />
                        ))}
                    </tbody>
                </table>

                {/* LOADING STATE */}
                {isLoading && (
                    <div className={styles.loadingContainer}>
                        <div className={styles.spinner} />
                        <span>İşlemler yükleniyor...</span>
                    </div>
                )}

                {/* EMPTY STATE - NO RECORDS IN FIRESTORE */}
                {!isLoading && records.length === 0 && !isAddingRow && (
                    <div className={styles.emptyState}>
                        <MdAccountBalanceWallet className={styles.emptyIcon} />
                        <h4>Finans kaydı bulunamadı</h4>
                        <p>
                            {user
                                ? "Aşağıdan ilk satırınızı ekleyerek tüm gelir, gider ve nakit akışınızı takip edebilirsiniz."
                                : "Finans kayıtlarınızı görüntülemek ve yönetmek için lütfen giriş yapın."}
                        </p>
                    </div>
                )}

                {/* EMPTY STATE - NO RECORDS MATCH ACTIVE FILTER */}
                {!isLoading && records.length > 0 && displayedRecords.length === 0 && !isAddingRow && (
                    <div className={styles.emptyState}>
                        <MdAccountBalanceWallet className={styles.emptyIcon} />
                        <h4>Eşleşen kayıt yok</h4>
                        <p>Mevcut filtre kriterlerine uyan işlem bulunamadı.</p>
                        <button
                            type="button"
                            className={styles.clearFilterEmptyBtn}
                            onClick={() => setFilterCriteria({ field: "", operator: "", value: "" })}
                        >
                            Filtreyi Temizle
                        </button>
                    </div>
                )}
            </div>

            {/* FOOTER AREA WITH ADD BUTTON */}
            <div className={styles.footerArea}>
                <AddTableRowButton
                    onClick={() => setIsAddingRow(true)}
                    isAddingRow={isAddingRow}
                />
            </div>
        </BaseCard>
    );
};

export default FinanceTableCard;