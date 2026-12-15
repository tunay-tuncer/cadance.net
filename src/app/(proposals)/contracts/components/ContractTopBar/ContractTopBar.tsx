"use client";

import React, { useEffect, useRef, useState } from "react";
import { FaChevronDown } from "react-icons/fa";
import {
  TbFileCertificate,
  TbFileImport,
  TbPlus,
  TbCopy,
  TbTrash,
  TbCheck,
  TbEdit,
  TbDeviceFloppy,
} from "react-icons/tb";
import { SavedContractRecord } from "@/lib/fireabase/contractService";
import { ProjectItem } from "@/lib/fireabase/projectService";
import { formatCurrencyTR } from "@/lib/contracts/contractUtils";
import {
  CONTRACT_KINDS,
  CONTRACT_STATUSES,
  ContractKind,
  ContractStatus,
} from "@/constants/workflowStatus";
import StatusDropdown from "@/components/ui/StatusDropdown/StatusDropdown";
import CustomProjectDropdown from "@/app/(proposals)/proposals/calculator/components/CustomProjectDropdown";
import styles from "./ContractTopBar.module.css";

interface ContractTopBarProps {
  contracts: SavedContractRecord[];
  contractsLoading: boolean;
  selectedContractId: string | null;
  activeContractName: string;
  onChangeContractName: (name: string) => void;
  activeContractKind: ContractKind;
  activeContractStatus: ContractStatus;
  onChangeContractKind: (kind: ContractKind) => void;
  onChangeContractStatus: (status: ContractStatus) => void;
  projects: ProjectItem[];
  projectsLoading: boolean;
  selectedImportProjectId: string;
  onSelectImportProject: (projectId: string) => void;
  onOpenImportModal: () => void;
  hasUnsavedChanges: boolean;
  isSaving: boolean;
  saveSuccess: boolean;
  onSelectContract: (contract: SavedContractRecord) => void;
  onNewBlank: () => void;
  onSave: () => void;
  onSaveAsNew: () => void;
  onDeleteContract: (contractId: string, name: string) => void;
}

export default function ContractTopBar({
  contracts,
  contractsLoading,
  selectedContractId,
  activeContractName,
  onChangeContractName,
  activeContractKind,
  activeContractStatus,
  onChangeContractKind,
  onChangeContractStatus,
  projects,
  projectsLoading,
  selectedImportProjectId,
  onSelectImportProject,
  onOpenImportModal,
  hasUnsavedChanges,
  isSaving,
  saveSuccess,
  onSelectContract,
  onNewBlank,
  onSave,
  onSaveAsNew,
  onDeleteContract,
}: ContractTopBarProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [isOpen]);

  const selectedContract = contracts.find((c) => c.id === selectedContractId);
  const displayLabel = selectedContract
    ? selectedContract.contractName
    : activeContractName || "Yeni Sözleşme Taslağı";

  const handleDeleteClick = (
    id: string,
    name: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    const ok = window.confirm(
      `"${name}" sözleşmesini silmek istediğinize emin misiniz? Bu işlem geri alınamaz.`
    );
    if (ok) {
      onDeleteContract(id, name);
    }
  };

  return (
    <div className={styles.topBarWrapper}>
      {/* ROW 1: PROJECT, SAVED CONTRACTS & CONTRACT NAME */}
      <div className={styles.topRow}>
        <div className={styles.leftControls}>
          {/* 1. PROJECT DROPDOWN */}
          <div className={styles.selectorItem}>
            <CustomProjectDropdown
              projects={projects}
              selectedProjectId={selectedImportProjectId}
              onChange={onSelectImportProject}
              loading={projectsLoading}
              disabled={projectsLoading || projects.length === 0}
            />
          </div>

          {/* 2. SAVED CONTRACTS DROPDOWN */}
          <div className={styles.selectorItem}>
            <div className={styles.selectorWrapper} ref={dropdownRef}>
              <button
                type="button"
                className={`${styles.dropdownTrigger} ${
                  isOpen ? styles.dropdownTriggerActive : ""
                }`}
                onClick={() => setIsOpen((prev) => !prev)}
                disabled={contractsLoading}
                aria-expanded={isOpen}
                aria-haspopup="listbox"
              >
                <div className={styles.triggerLeft}>
                  <TbFileCertificate className={styles.triggerIcon} />
                  <div className={styles.triggerTextGroup}>
                    <span className={styles.triggerSubtext}>
                      KAYITLI SÖZLEŞME:
                    </span>
                    <span className={styles.triggerMainText}>
                      {contractsLoading ? "Yükleniyor..." : displayLabel}
                    </span>
                  </div>
                  {contracts.length > 0 && (
                    <span className={styles.countBadge}>
                      {contracts.length} Kayıt
                    </span>
                  )}
                </div>
                <FaChevronDown
                  className={`${styles.chevronIcon} ${
                    isOpen ? styles.chevronOpen : ""
                  }`}
                />
              </button>

              {isOpen && (
                <div className={styles.menu} role="listbox">
                  <div className={styles.menuHeader}>
                    <div className={styles.menuHeaderLeft}>
                      <span className={styles.menuHeaderTitle}>SÖZLEŞMELER</span>
                      <span className={styles.menuHeaderCount}>
                        {contracts.length} Kayıtlı
                      </span>
                    </div>
                    <button
                      type="button"
                      className={styles.menuNewBtn}
                      onClick={() => {
                        setIsOpen(false);
                        onNewBlank();
                      }}
                    >
                      <TbPlus size={13} />
                      <span>Yeni Boş</span>
                    </button>
                  </div>

                  <div className={styles.list}>
                    {contracts.length === 0 ? (
                      <div className={styles.emptyNotice}>
                        <TbFileCertificate size={24} color="#52525b" />
                        <p className={styles.emptyTitle}>
                          Henüz Kayıtlı Sözleşme Yok
                        </p>
                        <p className={styles.emptyDesc}>
                          Formu doldurup &quot;Kaydet&quot; butonuna basarak ilk
                          sözleşmenizi kaydedebilirsiniz.
                        </p>
                      </div>
                    ) : (
                      contracts.map((item) => {
                        const isSelected = item.id === selectedContractId;
                        return (
                          <div
                            key={item.id}
                            className={`${styles.cardItem} ${
                              isSelected ? styles.cardItemSelected : ""
                            }`}
                            onClick={() => {
                              setIsOpen(false);
                              onSelectContract(item);
                            }}
                          >
                            <div className={styles.cardMain}>
                              <div className={styles.cardTitleRow}>
                                <span className={styles.cardTitle}>
                                  {item.contractName}
                                </span>
                                {isSelected && (
                                  <span className={styles.activeTag}>
                                    <TbCheck size={12} />
                                    Aktif
                                  </span>
                                )}
                              </div>
                              <div className={styles.cardMeta}>
                                <span>{item.clientName || "İşveren yok"}</span>
                                <span>•</span>
                                <span>{item.contractDate || "Tarih yok"}</span>
                                {item.contractCode ? (
                                  <>
                                    <span>•</span>
                                    <span>{item.contractCode}</span>
                                  </>
                                ) : null}
                              </div>
                              <div className={styles.cardFooter}>
                                <span className={styles.cardAmount}>
                                  ₺ {formatCurrencyTR(item.subtotal)}
                                </span>
                                {item.googleDocUrl ? (
                                  <span className={styles.docBadge}>
                                    Google Docs
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) =>
                                handleDeleteClick(item.id, item.contractName, e)
                              }
                              className={styles.deleteBtn}
                              title="Sözleşmeyi sil"
                              aria-label={`${item.contractName} sözleşmesini sil`}
                            >
                              <TbTrash size={15} />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. CONTRACT NAME INPUT */}
          <div
            className={styles.contractNameInputWrapper}
            title="Sözleşme dosya/kayıt adı"
          >
            <TbEdit className={styles.nameInputIcon} />
            <input
              type="text"
              value={activeContractName}
              onChange={(e) => onChangeContractName(e.target.value)}
              placeholder="Örn: Karşıyaka Daire Tadilat Sözleşmesi"
              className={styles.contractNameInput}
              aria-label="Sözleşme Adı"
            />
          </div>
        </div>
      </div>

      {/* ROW 2: KIND, STATUS, SYNC CHIP & TOOLS (LEFT) + PRIMARY SAVE (RIGHT) */}
      <div className={styles.bottomRow}>
        <div className={styles.bottomLeftStatus}>
          <StatusDropdown
            options={CONTRACT_KINDS}
            value={activeContractKind}
            onChange={onChangeContractKind}
            variant="pill-md"
            ariaLabel="Sözleşme türü"
          />

          <StatusDropdown
            options={CONTRACT_STATUSES}
            value={activeContractStatus}
            onChange={onChangeContractStatus}
            variant="pill-md"
            useShortLabel
            prefix="Durum:"
            ariaLabel="Sözleşme durumu"
          />

          {saveSuccess ? (
            <span className={`${styles.statusChip} ${styles.statusSaved}`}>
              <TbCheck size={13} />
              Kaydedildi
            </span>
          ) : hasUnsavedChanges ? (
            <span className={`${styles.statusChip} ${styles.statusUnsaved}`}>
              ● Kaydedilmemiş
            </span>
          ) : selectedContractId ? (
            <span className={`${styles.statusChip} ${styles.statusSaved}`}>
              ● Güncel
            </span>
          ) : (
            <span className={`${styles.statusChip} ${styles.statusNew}`}>
              ● Yeni Taslak
            </span>
          )}

          <button
            type="button"
            onClick={onOpenImportModal}
            disabled={projectsLoading || projects.length === 0}
            className={styles.importActionBtn}
            title="Bir projedeki kayıtlı fiyat teklifinden verileri sözleşmeye aktar"
          >
            <TbFileImport size={15} />
            <span>Tekliften Aktar</span>
          </button>

          <button
            type="button"
            onClick={onNewBlank}
            className={`${styles.btnBase} ${styles.btnSecondary}`}
            title="Yeni boş sözleşme başlat"
          >
            <TbPlus size={15} />
            <span>Yeni Sözleşme</span>
          </button>

          {selectedContractId && (
            <button
              type="button"
              onClick={onSaveAsNew}
              disabled={isSaving}
              className={`${styles.btnBase} ${styles.btnSecondary}`}
              title="Mevcut sözleşmeyi bozmadan kopya oluştur"
            >
              <TbCopy size={15} />
              <span>Farklı Kaydet</span>
            </button>
          )}
        </div>

        <div className={styles.rightActions}>
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving}
            className={`${styles.btnBase} ${
              saveSuccess ? styles.btnSuccess : styles.btnPrimary
            }`}
            title={
              selectedContractId
                ? "Değişiklikleri mevcut sözleşmeye kaydet"
                : "Sözleşmeyi kaydet"
            }
          >
            {saveSuccess ? (
              <>
                <TbCheck size={16} />
                <span>Kaydedildi</span>
              </>
            ) : (
              <>
                <TbDeviceFloppy size={16} />
                <span>{selectedContractId ? "Güncelle" : "Kaydet"}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
