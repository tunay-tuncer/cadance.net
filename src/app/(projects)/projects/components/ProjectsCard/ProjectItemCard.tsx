"use client";

import React, { useState } from "react";
import { format, parseISO } from "date-fns";
import { tr } from "date-fns/locale";
import {
    MdDelete,
    MdEdit,
    MdCheck,
    MdClose,
    MdPersonOutline,
} from "react-icons/md";
import { ProjectItem, ProjectStage, ProjectType, resolveProjectContactIds } from "@/lib/fireabase/projectService";
import { PROJECT_STAGES } from "@/constants/workflowStatus";
import { ContactItem } from "@/types/contact";
import ContactMultiSelect from "@/components/ui/ContactMultiSelect/ContactMultiSelect";
import ProjectTypeDropdown, { getProjectTypeConfig } from "./ProjectTypeDropdown";
import CustomDatePicker from "@/components/ui/CustomDatePicker/CustomDatePicker";
import StatusDropdown from "@/components/ui/StatusDropdown/StatusDropdown";
import styles from "./ProjectsCard.module.css";
import Link from "next/link";

interface ProjectItemCardProps {
    project: ProjectItem;
    contacts: ContactItem[];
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
    contacts,
    onToggleBilled,
    onUpdate,
    onDelete,
}) => {
    const [isEditing, setIsEditing] = useState(false);
    const [editName, setEditName] = useState(project.name);
    const [editType, setEditType] = useState<ProjectType>(project.type || "Renovation");
    const [editAgreed, setEditAgreed] = useState(project.agreedPayment.toString());
    const [editStartDate, setEditStartDate] = useState(
        project.startDate || format(new Date(), "yyyy-MM-dd")
    );
    const projectContactIds = resolveProjectContactIds(project);
    const [editContactIds, setEditContactIds] = useState<string[]>(projectContactIds);

    const linkedContacts = projectContactIds
        .map((id) => contacts.find((c) => c.id === id))
        .filter((c): c is ContactItem => Boolean(c));
    const resolvedContactNames =
        linkedContacts.length > 0
            ? linkedContacts.map((c) => c.name)
            : project.contactNames && project.contactNames.length > 0
              ? project.contactNames
              : project.contactName
                ? [project.contactName]
                : [];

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
            setEditName(project.name);
            setEditType(project.type || "Renovation");
            setEditAgreed(project.agreedPayment.toString());
            setEditStartDate(project.startDate || format(new Date(), "yyyy-MM-dd"));
            setEditContactIds(projectContactIds);
        }
        setIsEditing(!isEditing);
    };

    const handleSaveEdit = async (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const trimmedName = editName.trim();
        const matchedContacts = editContactIds
            .map((id) => contacts.find((c) => c.id === id))
            .filter((c): c is ContactItem => Boolean(c));
        await onUpdate(project.id, {
            ...(trimmedName ? { name: trimmedName } : {}),
            type: editType,
            agreedPayment: Number(editAgreed) || 0,
            startDate: editStartDate,
            contactIds: matchedContacts.map((c) => c.id),
            contactNames: matchedContacts.map((c) => c.name),
        });
        setIsEditing(false);
    };

    const handleCancelEdit = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setEditName(project.name);
        setEditType(project.type || "Renovation");
        setEditAgreed(project.agreedPayment.toString());
        setEditStartDate(project.startDate || format(new Date(), "yyyy-MM-dd"));
        setEditContactIds(projectContactIds);
        setIsEditing(false);
    };

    const handleQuickStageChange = async (nextStage: ProjectStage) => {
        await onUpdate(project.id, { stage: nextStage });
    };

    return (
        <Link
            href={`/projects/${project.id}`}
            className={`${styles.projectCardItem} ${project.isComplete ? styles.projectComplete : ""}`}
        >
            {/* ROW 1: Fixed single-line Project Name + Percentage + Actions */}
            <div className={styles.projectTopRow}>
                <div className={styles.projectIdentity}>
                    <h4
                        className={`${styles.projectName} ${project.isComplete ? styles.strikeName : ""}`}
                        title={project.name}
                    >
                        {project.name}
                    </h4>
                    {resolvedContactNames.length > 0 && (
                        <span
                            className={styles.projectContactTag}
                            title={`Bağlı Kişiler: ${resolvedContactNames.join(", ")}`}
                        >
                            <MdPersonOutline size={13} />
                            <span>
                                {resolvedContactNames[0]}
                                {resolvedContactNames.length > 1
                                    ? ` +${resolvedContactNames.length - 1}`
                                    : ""}
                            </span>
                        </span>
                    )}
                </div>

                <div className={styles.topRightArea}>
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

            {/* ROW 2: Fixed-position Type Badge + Independent Stage Dropdown + Start Date */}
            <div className={styles.projectMetaBar}>
                <div className={styles.projectBadgeGroup}>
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

                    <StatusDropdown
                        options={PROJECT_STAGES}
                        value={project.stage}
                        onChange={handleQuickStageChange}
                        variant="pill"
                        useShortLabel
                        ariaLabel="Proje aşaması"
                    />
                </div>

                <span className={styles.startDateBadge}>{formattedStartDate}</span>
            </div>

            {/* PROGRESS BAR */}
            <div className={styles.progressBarContainer}>
                <div
                    className={`${styles.progressBarFill} ${project.isComplete ? styles.progressComplete : ""}`}
                    style={{ width: `${Math.min(Math.max(completionPercentage, 0), 100)}%` }}
                />
            </div>

            {/* QUICK EDIT INLINE DRAWER (Name, Type, Date, Agreed Payment — Stage stays independent above) */}
            {isEditing && (
                <div
                    className={styles.inlineEditArea}
                    onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                    }}
                >
                    <div className={styles.editFieldsGrid}>
                        <div className={`${styles.editField} ${styles.editNameField}`}>
                            <label className={styles.editLabel}>Proje Adı</label>
                            <input
                                type="text"
                                className={styles.inlineTextInput}
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                placeholder="Proje adı..."
                            />
                        </div>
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
                        <div className={`${styles.editField} ${styles.editNameField}`}>
                            <label className={styles.editLabel}>Bağlı Kişiler / Kurumlar</label>
                            <ContactMultiSelect
                                contacts={contacts}
                                selectedIds={editContactIds}
                                onChange={setEditContactIds}
                                placeholder="+ Kişi ekle..."
                                ariaLabel="Bağlı kişiler"
                            />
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

            {/* FINANCIAL STATS GRID */}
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
                        className={`${styles.statValue} ${
                            isProfitable ? styles.profitPositive : styles.profitNegative
                        }`}
                    >
                        {formatCurrency(profit)}
                    </span>
                </div>

                <div className={styles.statBox}>
                    <span className={styles.statLabel}>Fatura</span>
                    <button
                        type="button"
                        className={`${styles.billedBadge} ${
                            project.isBilled ? styles.isBilledTrue : styles.isBilledFalse
                        }`}
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onToggleBilled(project.id, project.isBilled);
                        }}
                        title={
                            project.isBilled
                                ? "Faturalı (%20 kesinti aktif) — değiştirmek için tıklayın"
                                : "Faturasız — faturalı olarak işaretlemek için tıklayın"
                        }
                    >
                        {project.isBilled ? "Faturalı" : "Faturasız"}
                    </button>
                </div>
            </div>
        </Link>
    );
};

export default ProjectItemCard;
