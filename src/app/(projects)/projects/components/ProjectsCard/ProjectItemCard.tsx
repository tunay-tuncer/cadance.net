"use client";

import React, { useState } from "react";
import { format, parseISO } from "date-fns";
import { tr } from "date-fns/locale";
import {
    MdCheckCircle,
    MdRadioButtonUnchecked,
    MdDelete,
    MdEdit,
    MdCheck,
    MdClose,
} from "react-icons/md";
import { ProjectItem, ProjectType } from "@/lib/fireabase/projectService";
import ProjectTypeDropdown, { getProjectTypeConfig } from "./ProjectTypeDropdown";
import CustomDatePicker from "@/components/ui/CustomDatePicker/CustomDatePicker";
import styles from "./ProjectsCard.module.css";
import Link from "next/link";

interface ProjectItemCardProps {
    project: ProjectItem;
    onToggleComplete: (id: string, currentStatus: boolean) => void;
    onToggleBilled: (id: string, currentStatus: boolean) => void;
    onUpdate: (id: string, updates: Partial<ProjectItem>) => Promise<void>;
    onDelete: (id: string) => void;
}

const formatCurrency = (amount: number): string => {
    const isNegative = amount < 0;
    const absFormatted = Math.abs(Math.round(amount)).toLocaleString("tr-TR");
    return isNegative ? `-₺${absFormatted}` : `₺${absFormatted}`;
};

const ProjectItemCard: React.FC<ProjectItemCardProps> = ({
    project,
    onToggleComplete,
    onToggleBilled,
    onUpdate,
    onDelete,
}) => {
    const [isEditing, setIsEditing] = useState(false);
    const [editType, setEditType] = useState<ProjectType>(project.type || "Renovation");
    const [editAgreed, setEditAgreed] = useState(project.agreedPayment.toString());
    const [editStartDate, setEditStartDate] = useState(
        project.startDate || format(new Date(), "yyyy-MM-dd")
    );

    const typeConfig = getProjectTypeConfig(project.type);

    // If billed, invoice is automatically cut off: 20% of received amount
    const billedAmount = project.isBilled ? project.totalMoneyReceived * 0.2 : 0;
    const effectiveReceived = project.totalMoneyReceived - billedAmount;

    // Calculate completion percentage based on net received payment after invoice deduction vs agreed payment
    const completionPercentage = (() => {
        if (project.agreedPayment > 0) {
            return Math.round((project.totalMoneyReceived / project.agreedPayment) * 100);
        }
        return project.isComplete ? 100 : 0;
    })();

    // Total profit: effective received (after invoice cutoff) - spent
    const profit = effectiveReceived - project.totalMoneySpent;
    const isProfitable = profit >= 0;

    // Format start date safely
    const formattedStartDate = (() => {
        if (!project.startDate) return "Tarih yok";
        try {
            return format(parseISO(project.startDate), "d MMM yyyy", { locale: tr });
        } catch {
            return project.startDate;
        }
    })();

    const handleToggleEdit = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isEditing) {
            setEditType(project.type || "Renovation");
            setEditAgreed(project.agreedPayment.toString());
            setEditStartDate(project.startDate || format(new Date(), "yyyy-MM-dd"));
        }
        setIsEditing(!isEditing);
    };

    const handleSaveEdit = async (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        await onUpdate(project.id, {
            type: editType,
            agreedPayment: Number(editAgreed) || 0,
            startDate: editStartDate,
        });
        setIsEditing(false);
    };

    const handleCancelEdit = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setEditType(project.type || "Renovation");
        setEditAgreed(project.agreedPayment.toString());
        setEditStartDate(project.startDate || format(new Date(), "yyyy-MM-dd"));
        setIsEditing(false);
    };

    return (
        <Link
            href={`/projects/${project.id}`}
            className={`${styles.projectCardItem} ${project.isComplete ? styles.projectComplete : ""}`}
        >
            {/* TOP ROW: isComplete button, Name, Type Badge, Start Date, Percentage, and Actions */}
            <div className={styles.projectTopRow}>
                <div className={styles.projectIdentity}>
                    <button
                        type="button"
                        className={styles.completeToggleButton}
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onToggleComplete(project.id, project.isComplete);
                        }}
                        title={project.isComplete ? "Aktif olarak işaretle" : "Tamamlandı olarak işaretle"}
                        aria-label="Tamamlanma durumunu değiştir"
                    >
                        {project.isComplete ? (
                            <MdCheckCircle className={`${styles.statusIcon} ${styles.statusCompleted}`} />
                        ) : (
                            <MdRadioButtonUnchecked className={styles.statusIcon} />
                        )}
                    </button>

                    <div className={styles.nameAndDate}>
                        <div className={styles.nameHeaderRow}>
                            <h4 className={`${styles.projectName} ${project.isComplete ? styles.strikeName : ""}`}>
                                {project.name}
                            </h4>
                            <span
                                className={styles.projectTypeBadge}
                                style={{
                                    color: typeConfig.color,
                                    backgroundColor: typeConfig.bg,
                                    borderColor: typeConfig.border,
                                }}
                                title={`Tür: ${typeConfig.label}`}
                            >
                                <span className={styles.typeBadgeIcon}>{typeConfig.icon}</span>
                                <span>{typeConfig.label}</span>
                            </span>
                        </div>
                        <span className={styles.startDateBadge}>
                            Başlangıç: {formattedStartDate}
                        </span>
                    </div>
                </div>

                <div className={styles.topRightArea}>
                    {/* Percentage completion text based on payment received after invoice cutoff */}
                    <div className={styles.percentageWrapper}>
                        <span className={styles.percentageText}>
                            %{completionPercentage}
                        </span>
                        <span className={styles.percentageSubtext}>
                            {project.isBilled ? "net tahsilat" : "tahsil edildi"}
                        </span>
                    </div>

                    <div className={styles.itemActionButtons}>
                        <button
                            type="button"
                            className={styles.editButton}
                            onClick={handleToggleEdit}
                            title="Projeyi düzenle"
                            aria-label="Projeyi düzenle"
                        >
                            <MdEdit />
                        </button>
                        <button
                            type="button"
                            className={styles.deleteButton}
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onDelete(project.id);
                            }}
                            title="Projeyi sil"
                            aria-label="Projeyi sil"
                        >
                            <MdDelete />
                        </button>
                    </div>
                </div>
            </div>

            {/* PROGRESS BAR */}
            <div className={styles.progressBarContainer}>
                <div
                    className={`${styles.progressBarFill} ${project.isComplete ? styles.progressComplete : ""}`}
                    style={{ width: `${Math.min(Math.max(completionPercentage, 0), 100)}%` }}
                />
            </div>

            {/* QUICK EDIT INLINE DRAWER */}
            {isEditing && (
                <div
                    className={styles.inlineEditArea}
                    onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                    }}
                >
                    <div className={styles.editFieldsGrid}>
                        <div className={styles.editField}>
                            <label className={styles.editLabel}>Proje Türü</label>
                            <ProjectTypeDropdown value={editType} onChange={setEditType} />
                        </div>
                        <div className={styles.editField}>
                            <label className={styles.editLabel}>Başlangıç Tarihi</label>
                            <CustomDatePicker value={editStartDate} onChange={setEditStartDate} />
                        </div>
                        <div className={styles.editField}>
                            <label className={styles.editLabel}>Anlaşılan (₺)</label>
                            <div className={styles.currencyInputWrapper}>
                                <span className={styles.currencySymbol}>₺</span>
                                <input
                                    type="number"
                                    className={styles.subInputWithSymbol}
                                    value={editAgreed}
                                    onChange={(e) => setEditAgreed(e.target.value)}
                                />
                            </div>
                        </div>
                    </div>
                    <div className={styles.editButtonsRow}>
                        <button
                            type="button"
                            className={styles.saveEditBtn}
                            onClick={handleSaveEdit}
                        >
                            <MdCheck /> Kaydet
                        </button>
                        <button
                            type="button"
                            className={styles.cancelEditBtn}
                            onClick={handleCancelEdit}
                        >
                            <MdClose /> İptal
                        </button>
                    </div>
                </div>
            )}

            {/* FINANCIAL STATS GRID: agreed payment, total received, [billed amount if billed], total spent, total profit, isBilled */}
            <div className={styles.financialStatsGrid}>
                <div className={styles.statBox}>
                    <span className={styles.statLabel}>Anlaşılan</span>
                    <span className={styles.statValue}>{formatCurrency(project.agreedPayment)}</span>
                </div>

                <div className={styles.statBox}>
                    <span className={styles.statLabel}>Alınan</span>
                    <span className={`${styles.statValue} ${styles.statReceived}`}>
                        {formatCurrency(project.totalMoneyReceived)}
                    </span>
                </div>

                {/* Additional space if project is billed: billed amount = received * 0.2 */}
                {project.isBilled && (
                    <div className={`${styles.statBox} ${styles.billedAmountBox}`}>
                        <span className={styles.statLabel}>Fatura (%20)</span>
                        <span className={`${styles.statValue} ${styles.statBilledCut}`}>
                            -{formatCurrency(billedAmount)}
                        </span>
                    </div>
                )}

                <div className={styles.statBox}>
                    <span className={styles.statLabel}>Harcanan</span>
                    <span className={`${styles.statValue} ${styles.statSpent}`}>
                        {formatCurrency(project.totalMoneySpent)}
                    </span>
                </div>

                <div className={styles.statBox}>
                    <span className={styles.statLabel}>Toplam Kâr</span>
                    <span
                        className={`${styles.statValue} ${isProfitable ? styles.profitPositive : styles.profitNegative
                            }`}
                    >
                        {isProfitable && profit > 0 ? "+" : ""}
                        {formatCurrency(profit)}
                    </span>
                </div>

                <div className={styles.statBox}>
                    <span className={styles.statLabel}>Fatura</span>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onToggleBilled(project.id, project.isBilled);
                        }}
                        className={`${styles.billedBadge} ${project.isBilled ? styles.isBilledTrue : styles.isBilledFalse
                            }`}
                        title="Fatura durumunu değiştirmek için tıklayın"
                    >
                        {project.isBilled ? "Faturalı" : "Faturasız"}
                    </button>
                </div>
            </div>
        </Link>
    );
};

export default ProjectItemCard;
