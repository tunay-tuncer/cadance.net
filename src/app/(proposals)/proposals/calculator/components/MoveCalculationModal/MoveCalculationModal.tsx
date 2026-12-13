"use client";

import React, { useState, useEffect } from "react";
import {
    TbArrowsRightLeft,
    TbX,
    TbCopy,
    TbFolderShare,
    TbCheck,
    TbAlertCircle,
    TbBuilding,
} from "react-icons/tb";
import { ProjectItem } from "@/lib/fireabase/projectService";
import CustomSelect from "@/components/ui/CustomSelect/CustomSelect";
import styles from "./MoveCalculationModal.module.css";

interface MoveCalculationModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentProjectId: string;
    currentProjectName: string;
    calculationName: string;
    itemCount: number;
    totalRawCost: number;
    totalOfferedPrice: number;
    projects: ProjectItem[];
    isSaving: boolean;
    onConfirmMove: (targetProjectId: string, isCopy: boolean) => Promise<void>;
}

const formatCurrency = (amount: number): string => {
    return `₺${Math.round(amount).toLocaleString("tr-TR")}`;
};

export default function MoveCalculationModal({
    isOpen,
    onClose,
    currentProjectId,
    currentProjectName,
    calculationName,
    itemCount,
    totalRawCost,
    totalOfferedPrice,
    projects,
    isSaving,
    onConfirmMove,
}: MoveCalculationModalProps) {
    const availableProjects = projects.filter((p) => p.id !== currentProjectId);

    const [targetProjectId, setTargetProjectId] = useState<string>("");
    const [isCopy, setIsCopy] = useState<boolean>(false);

    // Initialize target project when modal opens
    useEffect(() => {
        if (isOpen && availableProjects.length > 0) {
            setTargetProjectId(availableProjects[0].id);
            setIsCopy(false);
        }
    }, [isOpen, currentProjectId, projects]);

    // Handle ESC key
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !isSaving) {
                onClose();
            }
        };

        if (isOpen) {
            document.addEventListener("keydown", handleKeyDown);
            document.body.style.overflow = "hidden";
        }

        return () => {
            document.removeEventListener("keydown", handleKeyDown);
            document.body.style.overflow = "unset";
        };
    }, [isOpen, onClose, isSaving]);

    if (!isOpen) return null;

    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!targetProjectId || isSaving) return;
        await onConfirmMove(targetProjectId, isCopy);
    };

    const targetProject = projects.find((p) => p.id === targetProjectId);

    return (
        <div
            className={styles.modalOverlay}
            onClick={isSaving ? undefined : onClose}
            role="dialog"
            aria-modal="true"
        >
            <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
                {/* MODAL HEADER */}
                <div className={styles.modalHeader}>
                    <div className={styles.headerLeft}>
                        <div className={styles.headerIconWrapper}>
                            <TbArrowsRightLeft />
                        </div>
                        <div className={styles.titleGroup}>
                            <h2 className={styles.modalTitle}>Hesabı Başka Projeye Aktar</h2>
                            <p className={styles.modalSubtitle}>
                                Mevcut Proje: <strong>{currentProjectName || "Proje"}</strong>
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isSaving}
                        className={styles.closeButton}
                        aria-label="Kapat"
                    >
                        <TbX size={18} />
                    </button>
                </div>

                {/* MODAL BODY */}
                <form onSubmit={handleFormSubmit} className={styles.modalBody}>
                    {/* CALCULATION SUMMARY CARD */}
                    <div className={styles.summaryCard}>
                        <div className={styles.summaryRow}>
                            <div className={styles.summaryInfo}>
                                <span className={styles.summaryLabel}>Aktarılacak Hesap</span>
                                <span className={styles.calcTitle}>
                                    {calculationName || "İsimsiz Hesap"}
                                </span>
                            </div>
                            <div className={styles.summaryMeta}>
                                <span className={styles.metaBadge}>{itemCount} Kalem</span>
                                <span className={styles.costBadge}>Maliyet: {formatCurrency(totalRawCost)}</span>
                                <span className={styles.amountBadge}>{formatCurrency(totalOfferedPrice)}</span>
                            </div>
                        </div>
                    </div>

                    {availableProjects.length === 0 ? (
                        <div className={styles.emptyNotice}>
                            <TbAlertCircle className={styles.emptyIcon} />
                            <p>
                                Hesabı aktarabileceğiniz başka bir proje bulunamadı. Lütfen önce Projeler
                                sayfasından yeni bir proje oluşturun.
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* TARGET PROJECT SELECTION */}
                            <div className={styles.formGroup}>
                                <label className={styles.fieldLabel} htmlFor="calcTargetProjectSelect">
                                    <TbBuilding size={16} />
                                    Hedef Proje Seçin
                                </label>
                                <CustomSelect
                                    id="calcTargetProjectSelect"
                                    ariaLabel="Hedef proje seçin"
                                    value={targetProjectId}
                                    onChange={setTargetProjectId}
                                    options={availableProjects.map((p) => ({
                                        value: p.id,
                                        label: p.name,
                                        badge:
                                            p.type === "Renovation"
                                                ? "Tadilat"
                                                : p.type === "Drawing"
                                                    ? "Çizim"
                                                    : p.type === "Modelling"
                                                        ? "Modelleme"
                                                        : p.type || undefined,
                                        subtext: p.isBilled ? "Faturalı (+%25 Vergi)" : "Faturasız (%0 Vergi)",
                                    }))}
                                    placeholder="Hedef proje seçin..."
                                    icon={<TbBuilding size={15} />}
                                    disabled={isSaving}
                                    menuMinWidth={260}
                                />
                                <span className={styles.fieldHint}>
                                    Tüm iş kalemleri, birim maliyetleri, faturalandırılabilirlik durumları ve kâr hedefleri eksiksiz taşınacaktır.
                                </span>
                            </div>

                            {/* TRANSFER MODE (MOVE VS DUPLICATE) */}
                            <div className={styles.formGroup}>
                                <span className={styles.fieldLabel}>İşlem Türü</span>
                                <div className={styles.modeCards}>
                                    <div
                                        className={`${styles.modeCard} ${!isCopy ? styles.modeActive : ""}`}
                                        onClick={() => !isSaving && setIsCopy(false)}
                                    >
                                        <div className={styles.modeRadio}>
                                            <div className={styles.radioIndicator}>
                                                {!isCopy && <TbCheck size={13} />}
                                            </div>
                                        </div>
                                        <div className={styles.modeContent}>
                                            <div className={styles.modeHeader}>
                                                <TbFolderShare className={styles.modeIcon} />
                                                <strong>Projeye Taşı (Önerilen)</strong>
                                            </div>
                                            <p className={styles.modeDesc}>
                                                Hesap mevcut projeden (<strong>{currentProjectName}</strong>) silinir ve{" "}
                                                <strong>{targetProject?.name || "hedef projeye"}</strong> taşınır.
                                            </p>
                                        </div>
                                    </div>

                                    <div
                                        className={`${styles.modeCard} ${isCopy ? styles.modeActive : ""}`}
                                        onClick={() => !isSaving && setIsCopy(true)}
                                    >
                                        <div className={styles.modeRadio}>
                                            <div className={styles.radioIndicator}>
                                                {isCopy && <TbCheck size={13} />}
                                            </div>
                                        </div>
                                        <div className={styles.modeContent}>
                                            <div className={styles.modeHeader}>
                                                <TbCopy className={styles.modeIcon} />
                                                <strong>Kopya Olarak Aktar</strong>
                                            </div>
                                            <p className={styles.modeDesc}>
                                                Mevcut projedeki hesap olduğu gibi korunur. Hedef projede yeni bir kopyası oluşturulur.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </>
                    )}

                    {/* MODAL FOOTER */}
                    <div className={styles.modalFooter}>
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isSaving}
                            className={styles.cancelBtn}
                        >
                            Vazgeç
                        </button>

                        <button
                            type="submit"
                            disabled={isSaving || availableProjects.length === 0 || !targetProjectId}
                            className={styles.confirmBtn}
                        >
                            {isSaving ? (
                                <>
                                    <span className={styles.spinner} />
                                    <span>Aktarılıyor...</span>
                                </>
                            ) : (
                                <>
                                    <TbArrowsRightLeft size={16} />
                                    <span>{isCopy ? "Kopyala ve Hedefe Git" : "Projeye Taşı"}</span>
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
