"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { TbFileImport, TbSearch, TbX } from "react-icons/tb";
import { ProjectItem } from "@/lib/fireabase/projectService";
import { ProjectInvoiceRecord } from "@/lib/fireabase/projectInvoiceService";
import { getProposalStatusMeta } from "@/constants/workflowStatus";
import CustomProjectDropdown from "@/app/(proposals)/proposals/calculator/components/CustomProjectDropdown";
import styles from "./ImportProposalModal.module.css";

interface ImportProposalModalProps {
    isOpen: boolean;
    onClose: () => void;
    projects: ProjectItem[];
    projectsLoading: boolean;
    selectedProjectId: string;
    onSelectProject: (projectId: string) => void;
    proposals: ProjectInvoiceRecord[];
    proposalsLoading: boolean;
    onImport: (proposal: ProjectInvoiceRecord) => void;
}

export default function ImportProposalModal({
    isOpen,
    onClose,
    projects,
    projectsLoading,
    selectedProjectId,
    onSelectProject,
    proposals,
    proposalsLoading,
    onImport,
}: ImportProposalModalProps) {
    const [searchQuery, setSearchQuery] = useState("");

    useEffect(() => {
        if (!isOpen) return;
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        document.addEventListener("keydown", handleEsc);
        return () => document.removeEventListener("keydown", handleEsc);
    }, [isOpen, onClose]);

    const filteredProposals = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const filtered = q
            ? proposals.filter((p) => {
                  const hay = [
                      p.name,
                      p.invoiceNumber,
                      p.data?.clientName || "",
                      p.totalAmount,
                  ]
                      .join(" ")
                      .toLowerCase();
                  return hay.includes(q);
              })
            : proposals;

        // Sort approved proposals to the top so the active agreed proposal is always easiest to pick
        return [...filtered].sort((a, b) => {
            if (a.status === "approved" && b.status !== "approved") return -1;
            if (a.status !== "approved" && b.status === "approved") return 1;
            return 0;
        });
    }, [proposals, searchQuery]);

    if (!isOpen || typeof document === "undefined") return null;

    return createPortal(
        <div className={styles.modalOverlay} onClick={onClose}>
            <div
                className={styles.modalContent}
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-label="Tekliften Veri Aktar"
            >
                <div className={styles.modalHeader}>
                    <div className={styles.headerLeft}>
                        <div className={styles.headerIconWrapper}>
                            <TbFileImport />
                        </div>
                        <div className={styles.titleGroup}>
                            <h3 className={styles.modalTitle}>Tekliften Veri Aktar</h3>
                            <p className={styles.modalSubtitle}>
                                Proje seçin, yalnızca o projenin kayıtlı tekliflerinden birini tek tıkla sözleşmeye aktarın.
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        className={styles.closeButton}
                        onClick={onClose}
                        aria-label="Kapat"
                    >
                        <TbX size={18} />
                    </button>
                </div>

                <div className={styles.controlsArea}>
                    <div className={styles.controlGroup}>
                        <span className={styles.controlLabel}>1. Proje</span>
                        <CustomProjectDropdown
                            projects={projects}
                            selectedProjectId={selectedProjectId}
                            onChange={(nextId) => {
                                setSearchQuery("");
                                onSelectProject(nextId);
                            }}
                            loading={projectsLoading}
                            disabled={projectsLoading || projects.length === 0}
                        />
                    </div>

                    {selectedProjectId && proposals.length > 0 && (
                        <div className={styles.searchWrapper}>
                            <TbSearch size={16} className={styles.searchIcon} />
                            <input
                                type="text"
                                className={styles.searchInput}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Teklif adı, numara veya müşteri adıyla ara..."
                            />
                        </div>
                    )}
                </div>

                <div className={styles.listBody}>
                    {!selectedProjectId ? (
                        <div className={styles.emptyState}>
                            <span>Önce yukarıdan bir proje seçin.</span>
                        </div>
                    ) : proposalsLoading ? (
                        <div className={styles.emptyState}>
                            <span>Proje teklifleri yükleniyor...</span>
                        </div>
                    ) : proposals.length === 0 ? (
                        <div className={styles.emptyState}>
                            <span>Bu projede henüz kayıtlı fiyat teklifi bulunmuyor.</span>
                        </div>
                    ) : filteredProposals.length === 0 ? (
                        <div className={styles.emptyState}>
                            <span>Aramanızla eşleşen teklif bulunamadı.</span>
                        </div>
                    ) : (
                        filteredProposals.map((prop) => {
                            const statusMeta = getProposalStatusMeta(prop.status);
                            return (
                                <button
                                    key={prop.id}
                                    type="button"
                                    className={`${styles.proposalCard} ${
                                        prop.status === "approved"
                                            ? styles.proposalCardApproved
                                            : ""
                                    }`}
                                    onClick={() => {
                                        onImport(prop);
                                        onClose();
                                    }}
                                >
                                    <div className={styles.proposalLeft}>
                                        <div className={styles.proposalTitleRow}>
                                            <span className={styles.proposalName}>
                                                {prop.name}
                                            </span>
                                            <span
                                                className={styles.statusBadge}
                                                style={{
                                                    color: statusMeta.color,
                                                    backgroundColor: statusMeta.bg,
                                                    borderColor: statusMeta.border,
                                                }}
                                            >
                                                {statusMeta.label}
                                            </span>
                                        </div>
                                        <span className={styles.proposalMeta}>
                                            {prop.invoiceNumber ? `#${prop.invoiceNumber} • ` : ""}
                                            {prop.itemCount} kalem
                                            {prop.data?.clientName
                                                ? ` • ${prop.data.clientName}`
                                                : ""}
                                        </span>
                                    </div>

                                    <div className={styles.proposalRight}>
                                        <span className={styles.proposalAmount}>
                                            ₺{prop.totalAmount}
                                        </span>
                                        <span className={styles.importPill}>
                                            <TbFileImport size={14} />
                                            Aktar
                                        </span>
                                    </div>
                                </button>
                            );
                        })
                    )}
                </div>
            </div>
        </div>,
        document.body
    );
}
