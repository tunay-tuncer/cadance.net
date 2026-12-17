"use client";

import React, { useState } from "react";
import {
  TbFileCertificate,
  TbPlus,
  TbTrash,
  TbLock,
  TbCopy,
  TbAlertTriangle,
  TbCheck,
  TbChevronDown,
  TbUserCheck,
} from "react-icons/tb";
import CustomDatePicker from "@/components/ui/CustomDatePicker/CustomDatePicker";
import { CADANCE_COMPANY_INFO } from "@/constants/companyInfo";
import { ProjectItem, resolveProjectContactIds } from "@/lib/fireabase/projectService";
import {
  ContactItem,
  CONTACT_TYPE_LABELS,
  getPrimaryEmail,
  getPrimaryPhone,
} from "@/types/contact";
import {
  ContractClientInfo,
  ContractInstallment,
  ContractScopeItem,
  RenovationContractData,
} from "@/types/contract";
import CustomSelect, { SelectOption } from "@/components/ui/CustomSelect/CustomSelect";
import {
  DEFAULT_CONTRACT_TITLE,
  FIXED_VAT_RATE,
  computeContractFinancials,
  computeScopeItemsTotal,
  formatContractDateTR,
  formatCurrencyTR,
  toIsoDateForPicker,
  toTrUpper,
} from "@/lib/contracts/contractUtils";
import styles from "./ContractForm.module.css";

interface ContractFormProps {
  data: RenovationContractData;
  projects: ProjectItem[];
  contacts?: ContactItem[];
  onApplyContact?: (contact: ContactItem) => void;
  onChange: <K extends keyof RenovationContractData>(
    field: K,
    value: RenovationContractData[K]
  ) => void;
  onClientChange: <K extends keyof ContractClientInfo>(
    field: K,
    value: ContractClientInfo[K]
  ) => void;
  onAddScopeItem: () => string | void;
  onDeleteScopeItem: (index: number) => void;
  onScopeItemChange: (
    index: number,
    field: keyof ContractScopeItem,
    value: string | number
  ) => void;
  onAddInstallment: () => void;
  onDeleteInstallment: (id: string) => void;
  onInstallmentChange: (
    id: string,
    field: keyof ContractInstallment,
    value: string | number
  ) => void;
}

export default function ContractForm({
  data,
  projects,
  contacts = [],
  onApplyContact,
  onChange,
  onClientChange,
  onAddScopeItem,
  onDeleteScopeItem,
  onScopeItemChange,
  onAddInstallment,
  onDeleteInstallment,
  onInstallmentChange,
}: ContractFormProps) {
  const financials = computeContractFinancials(data);
  const itemsTotal = computeScopeItemsTotal(data.items);

  const [isItemsExpanded, setIsItemsExpanded] = useState<boolean>(() => {
    return (
      data.items.length === 1 &&
      !data.items[0].title.trim() &&
      !data.items[0].description.trim()
    );
  });
  const [selectedContactId, setSelectedContactId] = useState<string>("");

  const linkedProject = projects.find((p) => p.id === data.projectId) || null;
  const projectLinkedContacts = linkedProject
    ? resolveProjectContactIds(linkedProject)
        .map((id) => contacts.find((c) => c.id === id))
        .filter((c): c is ContactItem => Boolean(c))
    : [];

  const contactOptions: SelectOption[] = [
    { value: "", label: "Kayıtlı kişiden doldur..." },
    ...contacts.map((c) => {
      const pPhone = getPrimaryPhone(c);
      const pEmail = getPrimaryEmail(c);
      return {
        value: c.id,
        label: c.name,
        subtext: `${CONTACT_TYPE_LABELS[c.type]}${pPhone ? ` • ${pPhone}` : pEmail ? ` • ${pEmail}` : ""}`,
      };
    }),
  ];

  const matchedContactForChips =
    contacts.find((c) => c.id === selectedContactId) ||
    projectLinkedContacts.find((c) => c.name === data.client.name) ||
    null;

  const handlePickContact = (contactId: string) => {
    setSelectedContactId(contactId);
    const found = contacts.find((c) => c.id === contactId);
    if (found && onApplyContact) {
      onApplyContact(found);
    }
  };

  const handleAddItemClick = () => {
    onAddScopeItem();
    setIsItemsExpanded(true);
  };

  const projectLinkOptions: SelectOption[] = [
    { value: "", label: "Projeye bağlı değil" },
    ...projects.map((p) => ({ value: p.id, label: p.name })),
  ];

  const handleCopyNotificationAddress = () => {
    onChange("propertyAddress", data.client.address || "");
  };

  const handleIsInvoicedChange = (invoiced: boolean) => {
    onChange("isInvoiced", invoiced);
    if (invoiced) {
      // IBAN rule: Invoiced contracts always show locked official İş Bankası IBAN
      onChange("showBankDetails", true);
    }
  };

  return (
    <div className={styles.formCard}>
      <div className={styles.headerArea}>
        <div className={styles.titleWrapper}>
          <TbFileCertificate className={styles.headerIcon} />
          <h2 className={styles.sectionTitle}>Sözleşme Düzenleyici</h2>
        </div>
        <span className={styles.badge}>Canlı PDF + Google Docs</span>
      </div>

      <div className={styles.formBody}>
        {/* 1. BELGE BİLGİLERİ */}
        <div className={styles.sectionGroup}>
          <span className={styles.groupLabel}>
            {toTrUpper("Belge Bilgileri")}
          </span>

          <div className={styles.field}>
            <label className={styles.fieldLabel}>
              Sözleşme Başlığı (Belge İçi Ana Başlık)
            </label>
            <input
              type="text"
              value={data.contractTitle ?? DEFAULT_CONTRACT_TITLE}
              onChange={(e) => onChange("contractTitle", e.target.value)}
              placeholder={DEFAULT_CONTRACT_TITLE}
              className={styles.input}
            />
          </div>

          <div className={styles.field}>
            <label className={styles.fieldLabel}>
              Sözleşme Dosya Adı (PDF &amp; Google Docs)
            </label>
            <input
              type="text"
              value={data.contractName}
              onChange={(e) => onChange("contractName", e.target.value)}
              placeholder="Örn: Karşıyaka Daire Tadilat Sözleşmesi"
              className={styles.input}
            />
          </div>

          <div className={styles.field}>
            <label className={styles.fieldLabel}>
              Bağlı Proje{" "}
              <span className={styles.fieldHint}>
                (İmzalandı seçiliyse projenin Anlaşılan Ödeme tutarı otomatik güncellenir)
              </span>
            </label>
            <CustomSelect
              options={projectLinkOptions}
              value={data.projectId || ""}
              onChange={(nextId) => {
                onChange("projectId", nextId);
                const matched = projects.find((p) => p.id === nextId);
                if (matched && !data.projectName) {
                  onChange("projectName", matched.name);
                }
                const firstContactId = matched
                  ? resolveProjectContactIds(matched)[0]
                  : "";
                if (
                  firstContactId &&
                  !data.client.name.trim() &&
                  onApplyContact
                ) {
                  const matchedContact = contacts.find(
                    (c) => c.id === firstContactId
                  );
                  if (matchedContact) {
                    setSelectedContactId(matchedContact.id);
                    onApplyContact(matchedContact);
                  }
                }
              }}
              placeholder="Projeye bağlı değil"
              ariaLabel="Bağlı proje seç"
            />
          </div>

          <div className={styles.rowGrid}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>
                Belge Kodu / Referans{" "}
                <span className={styles.fieldHint}>(Opsiyonel)</span>
              </label>
              <input
                type="text"
                value={data.contractCode}
                onChange={(e) => onChange("contractCode", e.target.value)}
                placeholder="Örn: SZL-2026-001 (serbest)"
                className={styles.input}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>Sözleşme Tarihi</label>
              <CustomDatePicker
                value={toIsoDateForPicker(data.contractDate)}
                onChange={(isoDate) =>
                  onChange("contractDate", formatContractDateTR(isoDate))
                }
              />
            </div>
          </div>

          <div className={styles.rowGrid}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Proje Adı</label>
              <input
                type="text"
                value={data.projectName}
                onChange={(e) => onChange("projectName", e.target.value)}
                placeholder="Örn: Urla Villa İç Mimari Tadilat"
                className={styles.input}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>
                Referans Teklif{" "}
                <span className={styles.fieldHint}>(Opsiyonel)</span>
              </label>
              <input
                type="text"
                value={data.proposalRef || ""}
                onChange={(e) => onChange("proposalRef", e.target.value)}
                placeholder="Örn: TEK-2026-003"
                className={styles.input}
              />
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.fieldLabel}>
              Şirket İmza Yetkilisi{" "}
              <span className={styles.fieldHint}>
                (Opsiyonel — boşsa sadece şirket unvanı görünür)
              </span>
            </label>
            <input
              type="text"
              value={data.authorizedSigner || ""}
              onChange={(e) => onChange("authorizedSigner", e.target.value)}
              placeholder="Örn: Mimar Ad Soyad"
              className={styles.input}
            />
          </div>
        </div>

        {/* 2. İŞVEREN & TAŞINMAZ BİLGİLERİ */}
        <div className={styles.sectionGroup}>
          <span className={styles.groupLabel}>
            {toTrUpper("İşveren & Taşınmaz Bilgileri")}
          </span>

          {projectLinkedContacts.length > 0 && onApplyContact && (
            <div className={styles.emailChipsRow}>
              {projectLinkedContacts.map((pc) => (
                <button
                  key={pc.id}
                  type="button"
                  onClick={() => {
                    setSelectedContactId(pc.id);
                    onApplyContact(pc);
                  }}
                  className={styles.sameAddressBtn}
                  title={`Projenin bağlı kişisini forma aktar: ${pc.name}`}
                >
                  <TbUserCheck size={13} />
                  <span>{pc.name}</span>
                </button>
              ))}
            </div>
          )}

          {contacts.length > 0 && onApplyContact && (
            <div className={styles.field}>
              <CustomSelect
                options={contactOptions}
                value={selectedContactId}
                onChange={handlePickContact}
                placeholder="Kayıtlı kişiden doldur..."
                ariaLabel="Kayıtlı kişiden işveren bilgilerini doldur"
              />
            </div>
          )}

          <div className={styles.radioGroup}>
            <label
              className={`${styles.radioCard} ${
                data.client.type === "individual" ? styles.radioCardActive : ""
              }`}
            >
              <input
                type="radio"
                name="clientType"
                checked={data.client.type === "individual"}
                onChange={() => onClientChange("type", "individual")}
                className={styles.radioInput}
              />
              <div className={styles.radioTextWrapper}>
                <span className={styles.radioTitle}>Bireysel (Gerçek Kişi)</span>
                <span className={styles.radioSubtitle}>T.C. Kimlik No ile</span>
              </div>
            </label>

            <label
              className={`${styles.radioCard} ${
                data.client.type === "corporate" ? styles.radioCardActive : ""
              }`}
            >
              <input
                type="radio"
                name="clientType"
                checked={data.client.type === "corporate"}
                onChange={() => onClientChange("type", "corporate")}
                className={styles.radioInput}
              />
              <div className={styles.radioTextWrapper}>
                <span className={styles.radioTitle}>Kurumsal (Şirket)</span>
                <span className={styles.radioSubtitle}>
                  VKN, Vergi Dairesi ve Yetkili
                </span>
              </div>
            </label>
          </div>

          <div className={styles.rowGrid}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>
                {data.client.type === "corporate"
                  ? "Firma Unvanı"
                  : "İşveren Ad Soyad"}
              </label>
              <input
                type="text"
                value={data.client.name}
                onChange={(e) => onClientChange("name", e.target.value)}
                placeholder={
                  data.client.type === "corporate"
                    ? "Örn: ABC İnşaat Ltd. Şti."
                    : "Örn: Ahmet Yılmaz"
                }
                className={styles.input}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>
                {data.client.type === "corporate"
                  ? "Vergi Kimlik No (VKN)"
                  : "T.C. Kimlik No"}
              </label>
              <input
                type="text"
                value={data.client.identityOrTaxNo}
                onChange={(e) =>
                  onClientChange("identityOrTaxNo", e.target.value)
                }
                placeholder={
                  data.client.type === "corporate"
                    ? "10 haneli VKN"
                    : "11 haneli T.C. Kimlik No"
                }
                className={styles.input}
              />
            </div>
          </div>

          {data.client.type === "corporate" && (
            <div className={styles.rowGrid}>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>Vergi Dairesi</label>
                <input
                  type="text"
                  value={data.client.taxOffice || ""}
                  onChange={(e) => onClientChange("taxOffice", e.target.value)}
                  placeholder="Örn: Konak V.D."
                  className={styles.input}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel}>Şirket Yetkilisi</label>
                <input
                  type="text"
                  value={data.client.authorizedPerson || ""}
                  onChange={(e) =>
                    onClientChange("authorizedPerson", e.target.value)
                  }
                  placeholder="Yetkili Ad Soyad"
                  className={styles.input}
                />
              </div>
            </div>
          )}

          <div className={styles.rowGrid}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Telefon</label>
              <input
                type="text"
                value={data.client.phone}
                onChange={(e) => onClientChange("phone", e.target.value)}
                placeholder="05XX XXX XX XX"
                className={styles.input}
              />
              {matchedContactForChips && matchedContactForChips.phones.length > 1 && (
                <div className={styles.emailChipsRow}>
                  {matchedContactForChips.phones.map((ph) => (
                    <button
                      key={ph.id}
                      type="button"
                      onClick={() => onClientChange("phone", ph.number)}
                      className={`${styles.emailChipBtn} ${
                        data.client.phone === ph.number
                          ? styles.emailChipBtnActive
                          : ""
                      }`}
                      title={ph.label ? `${ph.label}: ${ph.number}` : ph.number}
                    >
                      {ph.label ? `${ph.label}: ` : ""}
                      {ph.number}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>
                E-posta <span className={styles.fieldHint}>(Opsiyonel)</span>
              </label>
              <input
                type="email"
                value={data.client.email || ""}
                onChange={(e) => onClientChange("email", e.target.value)}
                placeholder="ornek@mail.com"
                className={styles.input}
              />
              {matchedContactForChips && matchedContactForChips.emails.length > 1 && (
                <div className={styles.emailChipsRow}>
                  {matchedContactForChips.emails.map((em) => (
                    <button
                      key={em.id}
                      type="button"
                      onClick={() => onClientChange("email", em.address)}
                      className={`${styles.emailChipBtn} ${
                        data.client.email === em.address
                          ? styles.emailChipBtnActive
                          : ""
                      }`}
                      title={em.label ? `${em.label}: ${em.address}` : em.address}
                    >
                      {em.label ? `${em.label}: ` : ""}
                      {em.address}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.fieldLabel}>Kanuni Tebligat Adresi</label>
            <textarea
              value={data.client.address}
              onChange={(e) => onClientChange("address", e.target.value)}
              placeholder="Mahalle, Cadde/Sokak, No, Daire, İlçe / İl"
              className={styles.textarea}
              style={{ minHeight: "58px" }}
            />
          </div>

          <div className={styles.field}>
            <div className={styles.fieldHeaderRow}>
              <label className={styles.fieldLabel}>
                Taşınmaz (Şantiye) Adresi
              </label>
              <button
                type="button"
                onClick={handleCopyNotificationAddress}
                className={styles.sameAddressBtn}
                title="Kanuni tebligat adresini taşınmaz adresine kopyala"
              >
                <TbCopy size={13} />
                <span>Tebligat adresi ile aynı</span>
              </button>
            </div>
            <textarea
              value={data.propertyAddress}
              onChange={(e) => onChange("propertyAddress", e.target.value)}
              placeholder="Tadilatın yapılacağı taşınmazın açık adresi..."
              className={styles.textarea}
              style={{ minHeight: "58px" }}
            />
          </div>
        </div>

        {/* 3. İŞ KAPSAMI KALEMLERİ */}
        <div className={styles.sectionGroup}>
          <span className={styles.groupLabel}>
            {toTrUpper("İş Kapsamı Kalemleri")}
          </span>

          <label className={styles.toggleRow}>
            <div className={styles.toggleInfo}>
              <span className={styles.toggleTitle}>
                Tabloda Kalem Tutarlarını Göster
              </span>
              <span className={styles.toggleDesc}>
                Açıkken sözleşme matrahı kalemlerin toplamından otomatik
                hesaplanır; kapalıyken manuel düzenlenebilir
              </span>
            </div>
            <input
              type="checkbox"
              checked={Boolean(data.showItemPrices)}
              onChange={(e) => onChange("showItemPrices", e.target.checked)}
              className={styles.switchInput}
            />
          </label>

          <div
            className={`${styles.itemsCollapsibleBox} ${
              isItemsExpanded ? styles.itemsCollapsibleBoxOpen : ""
            }`}
          >
            <button
              type="button"
              onClick={() => setIsItemsExpanded((prev) => !prev)}
              className={styles.itemsCollapsibleHeader}
              aria-expanded={isItemsExpanded}
            >
              <div className={styles.itemsCollapsibleLeft}>
                <TbChevronDown
                  size={16}
                  className={`${styles.itemChevron} ${
                    isItemsExpanded ? styles.itemChevronOpen : ""
                  }`}
                />
                <span className={styles.itemsCollapsibleTitle}>
                  İş Kalemleri Listesi
                </span>
                <span className={styles.itemsCountPill}>
                  {data.items.length} Kalem
                </span>
              </div>

              <div className={styles.itemsCollapsibleRight}>
                <span
                  className={`${styles.itemHeaderAmount} ${
                    !data.showItemPrices ? styles.itemHeaderAmountMuted : ""
                  }`}
                >
                  ₺ {formatCurrencyTR(itemsTotal)}
                </span>
                <span className={styles.itemsCollapsibleAction}>
                  {isItemsExpanded ? "Gizle" : "Göster"}
                </span>
              </div>
            </button>

            {isItemsExpanded && (
              <div className={styles.itemsCollapsibleBody}>
                <div className={styles.itemsList}>
                  {data.items.map((item, idx) => (
                    <div key={item.id || idx} className={styles.itemCard}>
                      <div className={styles.itemCardHeader}>
                        <span className={styles.itemNumberBadge}>
                          Kalem #{String(idx + 1).padStart(2, "0")}
                        </span>
                        {data.items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteScopeItem(idx)}
                            className={styles.deleteItemBtn}
                          >
                            <TbTrash size={14} />
                            <span>Sil</span>
                          </button>
                        )}
                      </div>

                      <div className={styles.itemTopGrid}>
                        <div className={styles.field}>
                          <label className={styles.fieldLabel}>
                            İş Kalemi Başlığı
                          </label>
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              onScopeItemChange(idx, "title", e.target.value)
                            }
                            placeholder="Örn: Mutfak Dolabı ve Tezgah İmalatı"
                            className={styles.input}
                          />
                        </div>
                        <div className={styles.field}>
                          <label className={styles.fieldLabel}>
                            Tutar (₺)
                            {!data.showItemPrices && (
                              <span className={styles.fieldHint}> · gizli</span>
                            )}
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={item.amount || ""}
                            onChange={(e) =>
                              onScopeItemChange(
                                idx,
                                "amount",
                                e.target.value === ""
                                  ? 0
                                  : Number(e.target.value)
                              )
                            }
                            placeholder="0"
                            className={styles.input}
                          />
                        </div>
                      </div>

                      <div className={styles.field}>
                        <label className={styles.fieldLabel}>
                          Açıklama / Kapsam
                        </label>
                        <textarea
                          value={item.description}
                          onChange={(e) =>
                            onScopeItemChange(
                              idx,
                              "description",
                              e.target.value
                            )
                          }
                          placeholder="İmalat, malzeme ve uygulama detayları..."
                          className={styles.textarea}
                          style={{ minHeight: "54px" }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleAddItemClick}
                  className={styles.addItemBtn}
                >
                  <TbPlus size={16} />
                  <span>Yeni İş Kalemi Ekle</span>
                </button>
              </div>
            )}
          </div>

          <div className={styles.rowGrid}>
            <div className={styles.field}>
              <div className={styles.fieldHeaderRow}>
                <label className={styles.fieldLabel}>
                  Sözleşme Matrahı / Toplam Bedel (₺)
                </label>
                {data.showItemPrices && (
                  <span className={styles.autoCalcBadge}>
                    <TbLock size={11} />
                    Kalem Toplamı
                  </span>
                )}
              </div>
              {data.showItemPrices ? (
                <div
                  className={styles.readonlyAmountBox}
                  title="Tabloda kalem tutarları açıkken sözleşme matrahı kalemlerin toplamından otomatik hesaplanır"
                >
                  <span className={styles.readonlyAmountValue}>
                    ₺ {formatCurrencyTR(itemsTotal)}
                  </span>
                  <span className={styles.readonlyAmountHint}>Otomatik</span>
                </div>
              ) : (
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={data.subtotal || ""}
                  onChange={(e) =>
                    onChange(
                      "subtotal",
                      e.target.value === "" ? 0 : Number(e.target.value)
                    )
                  }
                  placeholder="0"
                  className={styles.input}
                />
              )}
            </div>

            <div className={styles.totalSummaryBar}>
              <div className={styles.totalSummaryLeft}>
                <span className={styles.totalSummaryLabel}>
                  KDV Dahil / Nihai Toplam
                </span>
                <span className={styles.totalSummarySub}>
                  {financials.summaryVatBadge}
                </span>
              </div>
              <span className={styles.totalSummaryValue}>
                ₺ {financials.formattedGrandTotal}
              </span>
            </div>
          </div>
        </div>

        {/* 4. FİNANSAL & ÖDEME PLANI */}
        <div className={styles.sectionGroup}>
          <span className={styles.groupLabel}>
            {toTrUpper("Finansal & Ödeme Planı")}
          </span>

          <div className={styles.radioGroup}>
            <label
              className={`${styles.radioCard} ${
                data.isInvoiced ? styles.radioCardActive : ""
              }`}
            >
              <input
                type="radio"
                name="isInvoiced"
                checked={data.isInvoiced}
                onChange={() => handleIsInvoicedChange(true)}
                className={styles.radioInput}
              />
              <div className={styles.radioTextWrapper}>
                <span className={styles.radioTitle}>Faturalı Sözleşme</span>
                <span className={styles.radioSubtitle}>
                  KDV uygulanır • Resmi İş Bankası IBAN kilitli
                </span>
              </div>
            </label>

            <label
              className={`${styles.radioCard} ${
                !data.isInvoiced ? styles.radioCardActive : ""
              }`}
            >
              <input
                type="radio"
                name="isInvoiced"
                checked={!data.isInvoiced}
                onChange={() => handleIsInvoicedChange(false)}
                className={styles.radioInput}
              />
              <div className={styles.radioTextWrapper}>
                <span className={styles.radioTitle}>Faturasız</span>
                <span className={styles.radioSubtitle}>
                  KDV uygulanmaz, net tutar gösterilir
                </span>
              </div>
            </label>
          </div>

          {data.isInvoiced && (
            <div className={styles.field}>
              <div className={styles.fieldHeaderRow}>
                <label className={styles.fieldLabel}>KDV Gösterim Modu</label>
                <span className={styles.autoCalcBadge}>
                  <TbLock size={11} />
                  Sabit %{FIXED_VAT_RATE} KDV
                </span>
              </div>
              <CustomSelect
                options={[
                  {
                    value: "excluded",
                    label: `+ %${FIXED_VAT_RATE} KDV (KDV Hariç)`,
                  },
                  {
                    value: "included",
                    label: `KDV Dahil (%${FIXED_VAT_RATE})`,
                  },
                ]}
                value={data.vatMode}
                onChange={(val) =>
                  onChange("vatMode", val as RenovationContractData["vatMode"])
                }
                ariaLabel="KDV gösterim modu"
              />
            </div>
          )}

          {!data.isInvoiced && (
            <label className={styles.toggleRow}>
              <div className={styles.toggleInfo}>
                <span className={styles.toggleTitle}>
                  Banka &amp; IBAN Kutusunu Göster
                </span>
                <span className={styles.toggleDesc}>
                  Sözleşmede resmi şirket banka bilgilerinin yer alması
                </span>
              </div>
              <input
                type="checkbox"
                checked={Boolean(data.showBankDetails)}
                onChange={(e) => onChange("showBankDetails", e.target.checked)}
                className={styles.switchInput}
              />
            </label>
          )}

          {/* LOCKED READ-ONLY OFFICIAL BANK & IBAN CARD */}
          {financials.effectiveShowBankDetails && (
            <div className={styles.bankLockedCard}>
              <div className={styles.bankLockedHeader}>
                <span className={styles.bankLockedTitle}>
                  <TbLock size={15} />
                  Resmi Şirket Banka &amp; IBAN Bilgileri
                </span>
                <span className={styles.bankLockedPill}>
                  <TbLock size={11} />
                  {data.isInvoiced
                    ? "Faturalı Sözleşmede Kilitli"
                    : "Salt Okunur"}
                </span>
              </div>
              <div className={styles.bankDetailGrid}>
                <span>
                  <strong>Hesap Sahibi:</strong>{" "}
                  {CADANCE_COMPANY_INFO.accountHolder}
                </span>
                <span>
                  <strong>Banka:</strong> {CADANCE_COMPANY_INFO.bankName}
                </span>
                <span>
                  <strong>IBAN:</strong>{" "}
                  <span className={styles.bankIbanMono}>
                    {CADANCE_COMPANY_INFO.ibanFormatted}
                  </span>
                </span>
              </div>
            </div>
          )}

          {/* DYNAMIC INSTALLMENTS */}
          <div className={styles.installmentList}>
            {financials.installmentsWithAmounts.map((inst) => (
              <div key={inst.id} className={styles.installmentRowCard}>
                <div className={styles.installmentTop}>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel}>Aşama</label>
                    <input
                      type="text"
                      value={inst.orderLabel}
                      onChange={(e) =>
                        onInstallmentChange(
                          inst.id,
                          "orderLabel",
                          e.target.value
                        )
                      }
                      placeholder="1. ÖDEME"
                      className={styles.input}
                    />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel}>Ödeme Zamanı</label>
                    <input
                      type="text"
                      value={inst.timing}
                      onChange={(e) =>
                        onInstallmentChange(inst.id, "timing", e.target.value)
                      }
                      placeholder="Sözleşme imzası ile birlikte (Peşinat)"
                      className={styles.input}
                    />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel}>Oran (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={inst.percentage}
                      onChange={(e) =>
                        onInstallmentChange(
                          inst.id,
                          "percentage",
                          e.target.value === "" ? 0 : Number(e.target.value)
                        )
                      }
                      className={styles.input}
                    />
                  </div>
                </div>

                <div className={styles.installmentBottom}>
                  <span className={styles.installmentAmountPreview}>
                    Hesaplanan Tutar: ₺ {inst.formattedAmount}
                  </span>
                  {data.installments.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteInstallment(inst.id)}
                      className={styles.deleteItemBtn}
                    >
                      <TbTrash size={14} />
                      <span>Kaldır</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onAddInstallment}
            className={styles.addItemBtn}
          >
            <TbPlus size={16} />
            <span>Ödeme Dilimi Ekle</span>
          </button>

          {financials.isInstallmentValid ? (
            <div className={styles.percentSummaryValid}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <TbCheck size={15} />
                Ödeme Planı Oran Toplamı Geçerli
              </span>
              <span>
                %{financials.installmentTotalPercent} = ₺{" "}
                {financials.formattedGrandTotal}
              </span>
            </div>
          ) : (
            <div className={styles.percentSummaryInvalid} role="alert">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <TbAlertTriangle size={15} />
                Ödeme oranlarının toplamı tam %100 olmalıdır (Şu an: %
                {financials.installmentTotalPercent})
              </span>
            </div>
          )}
        </div>

        {/* 5. SÜRE VE HUKUKİ PARAMETRELER */}
        <div className={styles.sectionGroup}>
          <span className={styles.groupLabel}>
            {toTrUpper("Süre ve Hukuki Parametreler")}
          </span>

          <div className={styles.rowGrid3}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>İşe Başlama (İş Günü)</label>
              <input
                type="number"
                min={1}
                value={data.startWithinWorkDays}
                onChange={(e) =>
                  onChange(
                    "startWithinWorkDays",
                    Math.max(1, Number(e.target.value) || 1)
                  )
                }
                className={styles.input}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>Termin (İş Günü)</label>
              <input
                type="number"
                min={1}
                value={data.durationWorkDays}
                onChange={(e) =>
                  onChange(
                    "durationWorkDays",
                    Math.max(1, Number(e.target.value) || 1)
                  )
                }
                className={styles.input}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>Garanti Süresi (Yıl)</label>
              <input
                type="number"
                min={1}
                value={data.warrantyYears}
                onChange={(e) =>
                  onChange(
                    "warrantyYears",
                    Math.max(1, Number(e.target.value) || 1)
                  )
                }
                className={styles.input}
              />
            </div>
          </div>

          <div className={styles.rowGrid}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Ek İş Kâr Oranı (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={data.extraWorkMarginPercent}
                onChange={(e) =>
                  onChange(
                    "extraWorkMarginPercent",
                    Math.max(0, Number(e.target.value) || 0)
                  )
                }
                className={styles.input}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>
                Fesih Tazminatı Oranı (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={data.cancellationPenaltyPercent}
                onChange={(e) =>
                  onChange(
                    "cancellationPenaltyPercent",
                    Math.max(0, Number(e.target.value) || 0)
                  )
                }
                className={styles.input}
              />
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.fieldLabel}>Damga Vergisi Sorumlusu</label>
            <div className={styles.radioGroup3}>
              <label
                className={`${styles.radioCard} ${
                  data.stampTaxBearer === "shared" ? styles.radioCardActive : ""
                }`}
              >
                <input
                  type="radio"
                  name="stampTaxBearer"
                  checked={data.stampTaxBearer === "shared"}
                  onChange={() => onChange("stampTaxBearer", "shared")}
                  className={styles.radioInput}
                />
                <div className={styles.radioTextWrapper}>
                  <span className={styles.radioTitle}>Eşit (%50-%50)</span>
                </div>
              </label>

              <label
                className={`${styles.radioCard} ${
                  data.stampTaxBearer === "client" ? styles.radioCardActive : ""
                }`}
              >
                <input
                  type="radio"
                  name="stampTaxBearer"
                  checked={data.stampTaxBearer === "client"}
                  onChange={() => onChange("stampTaxBearer", "client")}
                  className={styles.radioInput}
                />
                <div className={styles.radioTextWrapper}>
                  <span className={styles.radioTitle}>İşveren</span>
                </div>
              </label>

              <label
                className={`${styles.radioCard} ${
                  data.stampTaxBearer === "contractor"
                    ? styles.radioCardActive
                    : ""
                }`}
              >
                <input
                  type="radio"
                  name="stampTaxBearer"
                  checked={data.stampTaxBearer === "contractor"}
                  onChange={() => onChange("stampTaxBearer", "contractor")}
                  className={styles.radioInput}
                />
                <div className={styles.radioTextWrapper}>
                  <span className={styles.radioTitle}>Yüklenici</span>
                </div>
              </label>
            </div>
          </div>

          <label className={styles.toggleRow}>
            <div className={styles.toggleInfo}>
              <span className={styles.toggleTitle}>
                Portfolyo &amp; Görsel Kullanım İzni (Madde 12)
              </span>
              <span className={styles.toggleDesc}>
                Kapatıldığında Madde 12 kaldırılır ve sonraki maddeler 12 ve 13
                olarak otomatik numaralanır
              </span>
            </div>
            <input
              type="checkbox"
              checked={Boolean(data.allowPortfolioUsage)}
              onChange={(e) =>
                onChange("allowPortfolioUsage", e.target.checked)
              }
              className={styles.switchInput}
            />
          </label>

          <div className={styles.field}>
            <label className={styles.fieldLabel}>
              Özel Hükümler{" "}
              <span className={styles.fieldHint}>
                (Opsiyonel — son maddeden önce kutu olarak eklenir)
              </span>
            </label>
            <textarea
              value={data.specialNotes || ""}
              onChange={(e) => onChange("specialNotes", e.target.value)}
              placeholder="Taraflar arasında mutabık kalınan ek özel koşullar varsa buraya yazabilirsiniz..."
              className={styles.textarea}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
