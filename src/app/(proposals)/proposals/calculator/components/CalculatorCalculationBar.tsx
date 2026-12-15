"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
    TbEdit,
    TbPlus,
    TbDeviceFloppy,
    TbCopy,
    TbCheck,
    TbArrowsRightLeft,
    TbFileExport,
    TbFileSpreadsheet,
    TbTableExport,
    TbFileText,
    TbFileCertificate,
    TbChevronDown,
} from "react-icons/tb";
import { ProjectItem } from "@/lib/fireabase/projectService";
import { ProjectCalculationRecord } from "@/lib/fireabase/projectCalculationService";
import CustomProjectDropdown from "./CustomProjectDropdown";
import CustomCalculationDropdown from "./CustomCalculationDropdown";
import styles from "./CalculatorCalculationBar.module.css";

interface CalculatorCalculationBarProps {
    projects: ProjectItem[];
    selectedProjectId: string;
    onSelectProject: (projectId: string) => void;
    projectsLoading?: boolean;

    calculations: ProjectCalculationRecord[];
    selectedCalculationId: string | null;
    activeCalculationName: string;
    onChangeCalculationName: (name: string) => void;
    onSelectCalculation: (calc: ProjectCalculationRecord) => void;
    onNewBlank: () => void;
    onDeleteCalculation: (calcId: string, calcName: string, e: React.MouseEvent) => void;
    onOpenMoveModal?: () => void;

    hasUnsavedChanges: boolean;
    isSaving: boolean;
    saveSuccess: boolean;
    onSave: () => void;
    onSaveAsNew: () => void;

    canExport?: boolean;
    isExporting?: boolean;
    linkedGoogleSheetFullUrl?: string;
    linkedGoogleSheetClientUrl?: string;
    onExportExcel?: () => void;
    onExportGoogleSheets?: (mode: "full" | "clientOnly", forceCreateNew?: boolean) => void;
    onExportCsv?: () => void;
}

export default function CalculatorCalculationBar({
    projects,
    selectedProjectId,
    onSelectProject,
    projectsLoading = false,

    calculations,
    selectedCalculationId,
    activeCalculationName,
    onChangeCalculationName,
    onSelectCalculation,
    onNewBlank,
    onDeleteCalculation,
    onOpenMoveModal,

    hasUnsavedChanges,
    isSaving,
    saveSuccess,
    onSave,
    onSaveAsNew,

    canExport = false,
    isExporting = false,
    linkedGoogleSheetFullUrl,
    linkedGoogleSheetClientUrl,
    onExportExcel,
    onExportGoogleSheets,
    onExportCsv,
}: CalculatorCalculationBarProps) {
    const [isExportMenuOpen, setIsExportMenuOpen] = useState<boolean>(false);
    const exportMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!isExportMenuOpen) return;

        const handleClickOutside = (event: MouseEvent) => {
            if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
                setIsExportMenuOpen(false);
            }
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                setIsExportMenuOpen(false);
            }
        };

        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener("keydown", handleKeyDown);

        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [isExportMenuOpen]);

    const hasExportHandlers = Boolean(onExportExcel || onExportGoogleSheets || onExportCsv);
    return (
        <div className={styles.calculationBarWrapper}>
            {/* ROW 1: PROJECT, SAVED CALCULATIONS & CALCULATION NAME */}
            <div className={styles.topRow}>
                <div className={styles.leftControls}>
                    {/* Project Selector */}
                    <div className={styles.selectorItem}>
                        <CustomProjectDropdown
                            projects={projects}
                            selectedProjectId={selectedProjectId}
                            onChange={onSelectProject}
                            loading={projectsLoading}
                        />
                    </div>

                    {/* Calculation Selector (when project selected) */}
                    {selectedProjectId && (
                        <div className={styles.selectorItem}>
                            <CustomCalculationDropdown
                                calculations={calculations}
                                selectedCalculationId={selectedCalculationId}
                                activeCalculationName={activeCalculationName}
                                onSelect={onSelectCalculation}
                                onNewBlank={onNewBlank}
                                onDelete={onDeleteCalculation}
                                disabled={isSaving}
                            />
                        </div>
                    )}

                    {/* Active Calculation Name Editable Input */}
                    {selectedProjectId && (
                        <div className={styles.calculationNameInputWrapper}>
                            <TbEdit className={styles.nameInputIcon} />
                            <input
                                type="text"
                                value={activeCalculationName}
                                onChange={(e) => onChangeCalculationName(e.target.value)}
                                placeholder="Hesap Adı (örn: Maliyet Planı v1)..."
                                className={styles.calculationNameInput}
                                aria-label="Hesap Adı"
                            />
                        </div>
                    )}
                </div>
            </div>

            {/* ROW 2: STATUS & TOOLS (LEFT) + EXPORT & PRIMARY ACTIONS (RIGHT) */}
            {selectedProjectId && (
                <div className={styles.bottomRow}>
                    <div className={styles.bottomLeftStatus}>
                        {/* Status Chip */}
                        {saveSuccess ? (
                            <span className={`${styles.statusChip} ${styles.statusSaved}`}>
                                <TbCheck size={13} />
                                Kaydedildi
                            </span>
                        ) : hasUnsavedChanges ? (
                            <span className={`${styles.statusChip} ${styles.statusUnsaved}`}>
                                ● Kaydedilmemiş
                            </span>
                        ) : selectedCalculationId ? (
                            <span className={`${styles.statusChip} ${styles.statusSaved}`}>
                                ● Güncel
                            </span>
                        ) : (
                            <span className={`${styles.statusChip} ${styles.statusNew}`}>
                                ● Yeni Hesap
                            </span>
                        )}

                        {/* New Blank Calculation Button */}
                        <button
                            type="button"
                            onClick={onNewBlank}
                            className={`${styles.btnBase} ${styles.btnSecondary}`}
                            title="Bu proje altında yeni boş bir hesap başlat"
                        >
                            <TbPlus size={15} />
                            <span>Yeni Hesap</span>
                        </button>

                        {/* Save As New Button (when existing calculation is active) */}
                        {selectedCalculationId && (
                            <button
                                type="button"
                                onClick={onSaveAsNew}
                                disabled={isSaving}
                                className={`${styles.btnBase} ${styles.btnSecondary}`}
                                title="Mevcut hesabı bozmadan yeni bir versiyon/kopya olarak kaydet"
                            >
                                <TbCopy size={15} />
                                <span>Farklı Kaydet</span>
                            </button>
                        )}

                        {/* Move / Reassign to Project Button */}
                        {onOpenMoveModal && projects.length > 1 && (
                            <button
                                type="button"
                                onClick={onOpenMoveModal}
                                disabled={isSaving}
                                className={`${styles.btnBase} ${styles.btnMove}`}
                                title="Bu hesabı başka bir projeye taşı veya kopyala"
                            >
                                <TbArrowsRightLeft size={15} />
                                <span>Projeye Taşı</span>
                            </button>
                        )}
                    </div>

                    <div className={styles.rightActions}>
                        {/* Export Dropdown (Excel / Google Sheets / CSV) */}
                        {hasExportHandlers && (
                            <div className={styles.exportDropdownWrapper} ref={exportMenuRef}>
                                <button
                                    type="button"
                                    onClick={() => setIsExportMenuOpen((prev) => !prev)}
                                    disabled={!canExport || isExporting}
                                    className={`${styles.btnBase} ${styles.btnExport} ${isExportMenuOpen ? styles.btnExportOpen : ""}`}
                                    aria-haspopup="menu"
                                    aria-expanded={isExportMenuOpen}
                                    title={
                                        !canExport
                                            ? "Dışa aktarmak için en az bir iş kalemi ekleyin"
                                            : "Hesabı Excel veya Google Sheets olarak dışa aktar"
                                    }
                                >
                                    <TbFileExport size={15} />
                                    <span>{isExporting ? "Aktarılıyor..." : "Dışa Aktar"}</span>
                                    <TbChevronDown
                                        size={13}
                                        className={`${styles.exportChevron} ${isExportMenuOpen ? styles.exportChevronOpen : ""}`}
                                    />
                                </button>

                                {isExportMenuOpen && (
                                    <div className={styles.exportMenu} role="menu">
                                        {onExportExcel && (
                                            <button
                                                type="button"
                                                role="menuitem"
                                                className={styles.exportMenuItem}
                                                onClick={() => {
                                                    setIsExportMenuOpen(false);
                                                    onExportExcel();
                                                }}
                                            >
                                                <span className={`${styles.exportItemIcon} ${styles.exportIconExcel}`}>
                                                    <TbFileSpreadsheet size={18} />
                                                </span>
                                                <span className={styles.exportItemText}>
                                                    <span className={styles.exportItemTitle}>Excel (.xlsx)</span>
                                                    <span className={styles.exportItemDesc}>
                                                        2 sayfa: İç maliyet + Müşteri teklifi
                                                    </span>
                                                </span>
                                            </button>
                                        )}

                                        {onExportGoogleSheets && (
                                            <>
                                                <div className={styles.exportMenuGroup}>
                                                    <button
                                                        type="button"
                                                        role="menuitem"
                                                        className={styles.exportMenuItem}
                                                        onClick={() => {
                                                            setIsExportMenuOpen(false);
                                                            onExportGoogleSheets("full", false);
                                                        }}
                                                    >
                                                        <span className={`${styles.exportItemIcon} ${styles.exportIconSheets}`}>
                                                            <TbTableExport size={18} />
                                                        </span>
                                                        <span className={styles.exportItemText}>
                                                            <span className={styles.exportItemTitle}>
                                                                {linkedGoogleSheetFullUrl
                                                                    ? "Google Sheets'i Güncelle (2 Sayfa)"
                                                                    : "Google Sheets (2 Sayfa)"}
                                                            </span>
                                                            <span className={styles.exportItemDesc}>
                                                                {linkedGoogleSheetFullUrl
                                                                    ? "Mevcut e-tablo üzerine yazar (aynı link)"
                                                                    : "İç maliyet + Müşteri teklifi Drive'a aktar"}
                                                            </span>
                                                        </span>
                                                    </button>
                                                    {linkedGoogleSheetFullUrl && (
                                                        <div className={styles.exportSubActions}>
                                                            <a
                                                                href={linkedGoogleSheetFullUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className={styles.exportSubActionBtn}
                                                                onClick={() => setIsExportMenuOpen(false)}
                                                            >
                                                                Mevcut Tabloyu Aç ↗
                                                            </a>
                                                            <button
                                                                type="button"
                                                                className={styles.exportSubActionBtn}
                                                                onClick={() => {
                                                                    setIsExportMenuOpen(false);
                                                                    onExportGoogleSheets("full", true);
                                                                }}
                                                            >
                                                                + Yeni Kopya
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>

                                                <div className={styles.exportMenuGroup}>
                                                    <button
                                                        type="button"
                                                        role="menuitem"
                                                        className={styles.exportMenuItem}
                                                        onClick={() => {
                                                            setIsExportMenuOpen(false);
                                                            onExportGoogleSheets("clientOnly", false);
                                                        }}
                                                    >
                                                        <span className={`${styles.exportItemIcon} ${styles.exportIconSheets}`}>
                                                            <TbTableExport size={18} />
                                                        </span>
                                                        <span className={styles.exportItemText}>
                                                            <span className={styles.exportItemTitle}>
                                                                {linkedGoogleSheetClientUrl
                                                                    ? "Google Sheets'i Güncelle (Müşteri)"
                                                                    : "Google Sheets (Müşteri Teklifi)"}
                                                            </span>
                                                            <span className={styles.exportItemDesc}>
                                                                {linkedGoogleSheetClientUrl
                                                                    ? "Mevcut müşteri teklifini günceller (aynı link)"
                                                                    : "Sadece müşteriye özel sayfa Drive'a aktar"}
                                                            </span>
                                                        </span>
                                                    </button>
                                                    {linkedGoogleSheetClientUrl && (
                                                        <div className={styles.exportSubActions}>
                                                            <a
                                                                href={linkedGoogleSheetClientUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className={styles.exportSubActionBtn}
                                                                onClick={() => setIsExportMenuOpen(false)}
                                                            >
                                                                Mevcut Tabloyu Aç ↗
                                                            </a>
                                                            <button
                                                                type="button"
                                                                className={styles.exportSubActionBtn}
                                                                onClick={() => {
                                                                    setIsExportMenuOpen(false);
                                                                    onExportGoogleSheets("clientOnly", true);
                                                                }}
                                                            >
                                                                + Yeni Kopya
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            </>
                                        )}

                                        {onExportCsv && (
                                            <button
                                                type="button"
                                                role="menuitem"
                                                className={styles.exportMenuItem}
                                                onClick={() => {
                                                    setIsExportMenuOpen(false);
                                                    onExportCsv();
                                                }}
                                            >
                                                <span className={`${styles.exportItemIcon} ${styles.exportIconCsv}`}>
                                                    <TbFileText size={18} />
                                                </span>
                                                <span className={styles.exportItemText}>
                                                    <span className={styles.exportItemTitle}>CSV İndir (.csv)</span>
                                                    <span className={styles.exportItemDesc}>
                                                        Google Sheets içe aktarma için UTF-8
                                                    </span>
                                                </span>
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Create Contract Button */}
                        <Link
                            href={`/contracts?projectId=${encodeURIComponent(selectedProjectId)}${selectedCalculationId ? `&calculationId=${encodeURIComponent(selectedCalculationId)}` : ""}`}
                            className={`${styles.btnBase} ${styles.btnMove}`}
                            title="Bu proje ve hesap verileriyle tadilat sözleşmesi oluştur"
                        >
                            <TbFileCertificate size={15} />
                            <span>Sözleşme Oluştur</span>
                        </Link>

                        {/* Main Save / Update Button */}
                        <button
                            type="button"
                            onClick={onSave}
                            disabled={isSaving}
                            className={`${styles.btnBase} ${saveSuccess ? styles.btnSuccess : styles.btnPrimary}`}
                            title={selectedCalculationId ? "Değişiklikleri mevcut hesaba kaydet" : "Hesabı kaydet"}
                        >
                            {saveSuccess ? (
                                <>
                                    <TbCheck size={16} />
                                    <span>Kaydedildi</span>
                                </>
                            ) : (
                                <>
                                    <TbDeviceFloppy size={16} />
                                    <span>{selectedCalculationId ? "Güncelle" : "Kaydet"}</span>
                                </>
                            )}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
