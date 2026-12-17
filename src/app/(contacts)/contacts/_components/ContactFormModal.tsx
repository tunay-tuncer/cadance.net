"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
    TbX,
    TbUser,
    TbBuilding,
    TbPlus,
    TbTrash,
    TbStar,
    TbStarFilled,
    TbCheck,
    TbChevronDown,
} from "react-icons/tb";
import {
    CONTACT_ROLES,
    ContactEmail,
    ContactInput,
    ContactItem,
    ContactPhone,
    ContactRole,
    ContactType,
    normalizeContactEmails,
    normalizeContactPhones,
} from "@/types/contact";
import StatusDropdown from "@/components/ui/StatusDropdown/StatusDropdown";
import styles from "./ContactFormModal.module.css";

interface ContactFormModalProps {
    isOpen: boolean;
    initialContact?: ContactItem | null;
    onClose: () => void;
    onSave: (input: ContactInput) => Promise<void>;
}

const createEmptyEmailRow = (isPrimary = false): ContactEmail => ({
    id: `email_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    address: "",
    label: "",
    isPrimary,
    receiveAutoMails: true,
});

const createEmptyPhoneRow = (isPrimary = false): ContactPhone => ({
    id: `phone_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    number: "",
    label: "",
    isPrimary,
});

export default function ContactFormModal({
    isOpen,
    initialContact,
    onClose,
    onSave,
}: ContactFormModalProps) {
    const [type, setType] = useState<ContactType>(initialContact?.type || "individual");
    const [role, setRole] = useState<ContactRole>(initialContact?.role || "client");
    const [name, setName] = useState<string>(initialContact?.name || "");
    const [phones, setPhones] = useState<ContactPhone[]>(() => {
        if (initialContact?.phones && initialContact.phones.length > 0) {
            return initialContact.phones.map((p) => ({ ...p }));
        }
        if (initialContact?.phone?.trim()) {
            return [{ id: "phone_1", number: initialContact.phone.trim(), label: "", isPrimary: true }];
        }
        return [createEmptyPhoneRow(true)];
    });
    const [emails, setEmails] = useState<ContactEmail[]>(() => {
        if (initialContact?.emails && initialContact.emails.length > 0) {
            return initialContact.emails.map((e) => ({ ...e }));
        }
        return [createEmptyEmailRow(true)];
    });
    const [address, setAddress] = useState<string>(initialContact?.address || "");
    const [identityOrTaxNo, setIdentityOrTaxNo] = useState<string>(
        initialContact?.identityOrTaxNo || ""
    );
    const [taxOffice, setTaxOffice] = useState<string>(initialContact?.taxOffice || "");
    const [authorizedPerson, setAuthorizedPerson] = useState<string>(
        initialContact?.authorizedPerson || ""
    );
    const [notes, setNotes] = useState<string>(initialContact?.notes || "");
    const [showContractFields, setShowContractFields] = useState<boolean>(() =>
        Boolean(
            initialContact?.identityOrTaxNo ||
                initialContact?.taxOffice ||
                initialContact?.authorizedPerson
        )
    );
    const [submitting, setSubmitting] = useState<boolean>(false);
    const [errorMsg, setErrorMsg] = useState<string>("");

    useEffect(() => {
        if (!isOpen) return;
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        document.addEventListener("keydown", handleKey);
        return () => document.removeEventListener("keydown", handleKey);
    }, [isOpen, onClose]);

    if (!isOpen || typeof document === "undefined") return null;

    const handlePhoneChange = (
        id: string,
        field: "number" | "label",
        value: string
    ) => {
        setPhones((prev) =>
            prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
        );
    };

    const handleSetPrimaryPhone = (id: string) => {
        setPhones((prev) =>
            prev.map((row) => ({ ...row, isPrimary: row.id === id }))
        );
    };

    const handleAddPhoneRow = () => {
        setPhones((prev) => [...prev, createEmptyPhoneRow(prev.length === 0)]);
    };

    const handleRemovePhoneRow = (id: string) => {
        setPhones((prev) => {
            const next = prev.filter((row) => row.id !== id);
            if (next.length === 0) return [createEmptyPhoneRow(true)];
            if (!next.some((row) => row.isPrimary)) {
                next[0] = { ...next[0], isPrimary: true };
            }
            return next;
        });
    };

    const handleEmailChange = (
        id: string,
        field: "address" | "label",
        value: string
    ) => {
        setEmails((prev) =>
            prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
        );
    };

    const handleSetPrimaryEmail = (id: string) => {
        setEmails((prev) =>
            prev.map((row) => ({ ...row, isPrimary: row.id === id }))
        );
    };

    const handleAddEmailRow = () => {
        setEmails((prev) => [...prev, createEmptyEmailRow(prev.length === 0)]);
    };

    const handleRemoveEmailRow = (id: string) => {
        setEmails((prev) => {
            const next = prev.filter((row) => row.id !== id);
            if (next.length === 0) return [createEmptyEmailRow(true)];
            if (!next.some((row) => row.isPrimary)) {
                next[0] = { ...next[0], isPrimary: true };
            }
            return next;
        });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) {
            setErrorMsg(
                type === "corporate"
                    ? "Lütfen firma / kurum unvanını girin."
                    : "Lütfen kişi adını ve soyadını girin."
            );
            return;
        }

        // Validate non-empty email formats lightly
        const filledEmails = emails.filter((row) => row.address.trim().length > 0);
        const invalidEmail = filledEmails.find(
            (row) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.address.trim())
        );
        if (invalidEmail) {
            setErrorMsg(`Geçersiz e-posta adresi: "${invalidEmail.address.trim()}"`);
            return;
        }

        const normalizedPhones = normalizeContactPhones(phones);
        const primaryPhone =
            normalizedPhones.find((p) => p.isPrimary)?.number ||
            normalizedPhones[0]?.number ||
            "";

        setErrorMsg("");
        setSubmitting(true);
        try {
            await onSave({
                type,
                role,
                name: name.trim(),
                phone: primaryPhone,
                phones: normalizedPhones,
                emails: normalizeContactEmails(filledEmails),
                address: address.trim(),
                identityOrTaxNo: identityOrTaxNo.trim(),
                taxOffice: type === "corporate" ? taxOffice.trim() : "",
                authorizedPerson: type === "corporate" ? authorizedPerson.trim() : "",
                notes: notes.trim(),
            });
            onClose();
        } catch (err) {
            console.error("Contact save error:", err);
            setErrorMsg("Kişi kaydedilirken bir hata oluştu. Lütfen tekrar deneyin.");
        } finally {
            setSubmitting(false);
        }
    };

    const isEditing = Boolean(initialContact);

    return createPortal(
        <div
            className={styles.overlay}
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div className={styles.modal} role="dialog" aria-modal="true">
                <div className={styles.header}>
                    <div className={styles.headerLeft}>
                        <div className={styles.headerIconBox}>
                            {type === "corporate" ? (
                                <TbBuilding size={18} />
                            ) : (
                                <TbUser size={18} />
                            )}
                        </div>
                        <div>
                            <h2 className={styles.title}>
                                {isEditing ? "Kişiyi Düzenle" : "Yeni Kişi Ekle"}
                            </h2>
                            <p className={styles.subtitle}>
                                Yalnızca isim zorunludur; diğer bilgileri dilediğiniz zaman ekleyebilirsiniz.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className={styles.closeBtn}
                        aria-label="Kapat"
                    >
                        <TbX size={18} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className={styles.form}>
                    <div className={styles.body}>
                        {errorMsg && <div className={styles.errorBanner}>{errorMsg}</div>}

                        {/* Tür & Rol */}
                        <div className={styles.typeAndRoleRow}>
                            <div className={styles.field}>
                                <label className={styles.label}>Kayıt Türü</label>
                                <div className={styles.typeToggleGrid}>
                                    <button
                                        type="button"
                                        onClick={() => setType("individual")}
                                        className={`${styles.typeOptionBtn} ${
                                            type === "individual" ? styles.typeOptionActive : ""
                                        }`}
                                    >
                                        <TbUser size={15} />
                                        <span>Bireysel</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setType("corporate")}
                                        className={`${styles.typeOptionBtn} ${
                                            type === "corporate" ? styles.typeOptionActive : ""
                                        }`}
                                    >
                                        <TbBuilding size={15} />
                                        <span>Kurumsal</span>
                                    </button>
                                </div>
                            </div>

                            <div className={styles.field}>
                                <label className={styles.label}>Kategori / Rol</label>
                                <StatusDropdown
                                    options={CONTACT_ROLES}
                                    value={role}
                                    onChange={setRole}
                                    variant="field"
                                    ariaLabel="Kişi kategorisi"
                                />
                            </div>
                        </div>

                        {/* Ad Soyad / Firma Unvanı */}
                        <div className={styles.field}>
                            <label className={styles.label}>
                                {type === "corporate"
                                    ? "Firma / Kurum Unvanı *"
                                    : "Ad Soyad *"}
                            </label>
                            <input
                                type="text"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder={
                                    type === "corporate"
                                        ? "Örn: Dokuz Eylül Mimarlık Ltd. Şti."
                                        : "Örn: Ahmet Yılmaz"
                                }
                                className={styles.input}
                                autoFocus
                            />
                        </div>

                        {/* Telefon Numaraları (Çoklu) */}
                        <div className={styles.field}>
                            <div className={styles.fieldHeaderRow}>
                                <label className={styles.label}>
                                    Telefon Numaraları{" "}
                                    <span className={styles.hint}>
                                        (Yıldızlı olan birincil numara olarak kullanılır)
                                    </span>
                                </label>
                                <button
                                    type="button"
                                    onClick={handleAddPhoneRow}
                                    className={styles.addRowBtn}
                                >
                                    <TbPlus size={13} />
                                    <span>Numara Ekle</span>
                                </button>
                            </div>

                            <div className={styles.emailList}>
                                {phones.map((row, idx) => (
                                    <div key={row.id} className={styles.emailRow}>
                                        <button
                                            type="button"
                                            onClick={() => handleSetPrimaryPhone(row.id)}
                                            className={`${styles.primaryStarBtn} ${
                                                row.isPrimary ? styles.primaryStarActive : ""
                                            }`}
                                            title={
                                                row.isPrimary
                                                    ? "Birincil telefon"
                                                    : "Birincil telefon yap"
                                            }
                                        >
                                            {row.isPrimary ? (
                                                <TbStarFilled size={14} />
                                            ) : (
                                                <TbStar size={14} />
                                            )}
                                        </button>

                                        <input
                                            type="text"
                                            value={row.number}
                                            onChange={(e) =>
                                                handlePhoneChange(row.id, "number", e.target.value)
                                            }
                                            placeholder={
                                                idx === 0
                                                    ? "05XX XXX XX XX"
                                                    : "0232 XXX XX XX"
                                            }
                                            className={`${styles.input} ${styles.emailAddressInput}`}
                                        />

                                        <input
                                            type="text"
                                            value={row.label || ""}
                                            onChange={(e) =>
                                                handlePhoneChange(row.id, "label", e.target.value)
                                            }
                                            placeholder="Etiket (Cep, İş...)"
                                            className={`${styles.input} ${styles.emailLabelInput}`}
                                        />

                                        {phones.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() => handleRemovePhoneRow(row.id)}
                                                className={styles.removeRowBtn}
                                                title="Bu numarayı kaldır"
                                            >
                                                <TbTrash size={14} />
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* E-posta Adresleri (Çoklu) */}
                        <div className={styles.field}>
                            <div className={styles.fieldHeaderRow}>
                                <label className={styles.label}>
                                    E-posta Adresleri{" "}
                                    <span className={styles.hint}>
                                        (Yıldızlı olan teklif ve sözleşmeye otomatik dolar)
                                    </span>
                                </label>
                                <button
                                    type="button"
                                    onClick={handleAddEmailRow}
                                    className={styles.addRowBtn}
                                >
                                    <TbPlus size={13} />
                                    <span>E-posta Ekle</span>
                                </button>
                            </div>

                            <div className={styles.emailList}>
                                {emails.map((row, idx) => (
                                    <div key={row.id} className={styles.emailRow}>
                                        <button
                                            type="button"
                                            onClick={() => handleSetPrimaryEmail(row.id)}
                                            className={`${styles.primaryStarBtn} ${
                                                row.isPrimary ? styles.primaryStarActive : ""
                                            }`}
                                            title={
                                                row.isPrimary
                                                    ? "Birincil e-posta"
                                                    : "Birincil e-posta yap"
                                            }
                                        >
                                            {row.isPrimary ? (
                                                <TbStarFilled size={14} />
                                            ) : (
                                                <TbStar size={14} />
                                            )}
                                        </button>

                                        <input
                                            type="email"
                                            value={row.address}
                                            onChange={(e) =>
                                                handleEmailChange(row.id, "address", e.target.value)
                                            }
                                            placeholder={
                                                idx === 0
                                                    ? "ornek@mail.com"
                                                    : "muhasebe@firma.com"
                                            }
                                            className={`${styles.input} ${styles.emailAddressInput}`}
                                        />

                                        <input
                                            type="text"
                                            value={row.label || ""}
                                            onChange={(e) =>
                                                handleEmailChange(row.id, "label", e.target.value)
                                            }
                                            placeholder="Etiket (ops.)"
                                            className={`${styles.input} ${styles.emailLabelInput}`}
                                        />

                                        {emails.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveEmailRow(row.id)}
                                                className={styles.removeRowBtn}
                                                title="Bu e-postayı kaldır"
                                            >
                                                <TbTrash size={14} />
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Adres */}
                        <div className={styles.field}>
                            <label className={styles.label}>
                                Adres{" "}
                                <span className={styles.hint}>
                                    (Kanuni Tebligat / Fatura Adresi)
                                </span>
                            </label>
                            <textarea
                                value={address}
                                onChange={(e) => setAddress(e.target.value)}
                                placeholder="Mahalle, Cadde/Sokak, No, Daire, İlçe / İl"
                                className={styles.textarea}
                            />
                        </div>

                        {/* Sözleşme Bilgileri (Opsiyonel, Collapsible) */}
                        <div className={styles.collapsibleSection}>
                            <button
                                type="button"
                                onClick={() => setShowContractFields((prev) => !prev)}
                                className={styles.collapsibleHeader}
                                aria-expanded={showContractFields}
                            >
                                <div className={styles.collapsibleLeft}>
                                    <TbChevronDown
                                        size={15}
                                        className={`${styles.chevron} ${
                                            showContractFields ? styles.chevronOpen : ""
                                        }`}
                                    />
                                    <span className={styles.collapsibleTitle}>
                                        Sözleşme &amp; Fatura Bilgileri
                                    </span>
                                    <span className={styles.optionalPill}>Opsiyonel</span>
                                </div>
                                <span className={styles.collapsibleHint}>
                                    {showContractFields ? "Gizle" : "Sonradan da eklenebilir"}
                                </span>
                            </button>

                            {showContractFields && (
                                <div className={styles.collapsibleBody}>
                                    <div className={styles.field}>
                                        <label className={styles.label}>
                                            {type === "corporate"
                                                ? "Vergi Kimlik No (VKN)"
                                                : "T.C. Kimlik No"}
                                        </label>
                                        <input
                                            type="text"
                                            value={identityOrTaxNo}
                                            onChange={(e) => setIdentityOrTaxNo(e.target.value)}
                                            placeholder={
                                                type === "corporate"
                                                    ? "10 haneli VKN"
                                                    : "11 haneli T.C. Kimlik No"
                                            }
                                            className={styles.input}
                                        />
                                    </div>

                                    {type === "corporate" && (
                                        <div className={styles.rowGrid}>
                                            <div className={styles.field}>
                                                <label className={styles.label}>Vergi Dairesi</label>
                                                <input
                                                    type="text"
                                                    value={taxOffice}
                                                    onChange={(e) => setTaxOffice(e.target.value)}
                                                    placeholder="Örn: Konak V.D."
                                                    className={styles.input}
                                                />
                                            </div>
                                            <div className={styles.field}>
                                                <label className={styles.label}>
                                                    Şirket Yetkilisi
                                                </label>
                                                <input
                                                    type="text"
                                                    value={authorizedPerson}
                                                    onChange={(e) =>
                                                        setAuthorizedPerson(e.target.value)
                                                    }
                                                    placeholder="Yetkili Ad Soyad"
                                                    className={styles.input}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Notlar */}
                        <div className={styles.field}>
                            <label className={styles.label}>
                                Notlar <span className={styles.hint}>(Opsiyonel)</span>
                            </label>
                            <textarea
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Örn: Faturaları muhasebe mailine de ilet, WhatsApp'tan ulaş..."
                                className={styles.textarea}
                                style={{ minHeight: "56px" }}
                            />
                        </div>
                    </div>

                    <div className={styles.footer}>
                        <button
                            type="button"
                            onClick={onClose}
                            className={styles.cancelBtn}
                            disabled={submitting}
                        >
                            Vazgeç
                        </button>
                        <button
                            type="submit"
                            className={styles.submitBtn}
                            disabled={submitting || !name.trim()}
                        >
                            <TbCheck size={16} />
                            <span>
                                {submitting
                                    ? "Kaydediliyor..."
                                    : isEditing
                                      ? "Değişiklikleri Kaydet"
                                      : "Kişiyi Kaydet"}
                            </span>
                        </button>
                    </div>
                </form>
            </div>
        </div>,
        document.body
    );
}
