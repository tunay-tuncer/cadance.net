"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
    TbUsers,
    TbUser,
    TbBuilding,
    TbPlus,
    TbSearch,
    TbPhone,
    TbMail,
    TbMapPin,
    TbEdit,
    TbTrash,
    TbCopy,
    TbCheck,
    TbX,
    TbFolder,
    TbStarFilled,
    TbFileCertificate,
    TbNotes,
    TbArrowUpRight,
} from "react-icons/tb";
import { useAuth } from "@/context/AuthContext";
import {
    CONTACT_ROLES,
    CONTACT_TYPE_LABELS,
    ContactInput,
    ContactItem,
    ContactRole,
    ContactType,
    getContactRoleMeta,
    getPrimaryEmail,
    getPrimaryPhone,
} from "@/types/contact";
import {
    addUserContact,
    deleteUserContact,
    subscribeToUserContacts,
    updateUserContact,
} from "@/lib/fireabase/contactService";
import {
    ProjectItem,
    subscribeToUserProjects,
} from "@/lib/fireabase/projectService";
import { getProjectStageMeta } from "@/constants/workflowStatus";
import ContactFormModal from "./_components/ContactFormModal";
import styles from "./page.module.css";

const formatTry = (val: number) =>
    new Intl.NumberFormat("tr-TR", {
        style: "currency",
        currency: "TRY",
        maximumFractionDigits: 0,
    }).format(val || 0);

export default function ContactsPage() {
    const { user } = useAuth();
    const userUid = user?.uid || "";

    const [contacts, setContacts] = useState<ContactItem[]>([]);
    const [contactsLoadedUid, setContactsLoadedUid] = useState<string>("");
    const [projects, setProjects] = useState<ProjectItem[]>([]);

    // Filters
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [typeFilter, setTypeFilter] = useState<"all" | ContactType>("all");
    const [roleFilter, setRoleFilter] = useState<"all" | ContactRole>("all");

    // Modals
    const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
    const [editingContact, setEditingContact] = useState<ContactItem | null>(null);
    const [detailContactId, setDetailContactId] = useState<string | null>(null);
    const [copiedKey, setCopiedKey] = useState<string>("");

    useEffect(() => {
        if (!userUid) return;
        const unsubContacts = subscribeToUserContacts(userUid, (fetched) => {
            setContacts(fetched);
            setContactsLoadedUid(userUid);
        });
        const unsubProjects = subscribeToUserProjects(userUid, (fetchedProjects) => {
            setProjects(fetchedProjects);
        });
        return () => {
            unsubContacts();
            unsubProjects();
        };
    }, [userUid]);

    const activeContacts = useMemo(
        () => (userUid ? contacts : []),
        [userUid, contacts]
    );
    const activeProjects = useMemo(
        () => (userUid ? projects : []),
        [userUid, projects]
    );
    const isLoading = Boolean(userUid && contactsLoadedUid !== userUid);

    // Map contactId -> linked projects (supports multiple contacts per project)
    const projectsByContactId = useMemo(() => {
        const map = new Map<string, ProjectItem[]>();
        for (const p of activeProjects) {
            const ids =
                p.contactIds && p.contactIds.length > 0
                    ? p.contactIds
                    : p.contactId
                      ? [p.contactId]
                      : [];
            for (const cid of ids) {
                const list = map.get(cid) || [];
                list.push(p);
                map.set(cid, list);
            }
        }
        return map;
    }, [activeProjects]);

    const stats = useMemo(() => {
        let individual = 0;
        let corporate = 0;
        for (const c of activeContacts) {
            if (c.type === "corporate") corporate += 1;
            else individual += 1;
        }
        return { total: activeContacts.length, individual, corporate };
    }, [activeContacts]);

    const filteredContacts = useMemo(() => {
        const q = searchQuery.trim().toLocaleLowerCase("tr-TR");
        return activeContacts.filter((c) => {
            if (typeFilter !== "all" && c.type !== typeFilter) return false;
            if (roleFilter !== "all" && c.role !== roleFilter) return false;
            if (!q) return true;

            const haystack = [
                c.name,
                c.phone,
                ...(c.phones || []).map((p) => `${p.number} ${p.label || ""}`),
                c.address,
                c.identityOrTaxNo || "",
                c.taxOffice || "",
                c.authorizedPerson || "",
                c.notes || "",
                ...(c.emails || []).map((e) => `${e.address} ${e.label || ""}`),
            ]
                .join(" ")
                .toLocaleLowerCase("tr-TR");
            return haystack.includes(q);
        });
    }, [activeContacts, searchQuery, typeFilter, roleFilter]);

    const activeDetailContact = useMemo(
        () => activeContacts.find((c) => c.id === detailContactId) || null,
        [activeContacts, detailContactId]
    );

    useEffect(() => {
        if (!activeDetailContact) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setDetailContactId(null);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [activeDetailContact]);

    const handleCopy = async (text: string, key: string) => {
        if (!text.trim()) return;
        try {
            await navigator.clipboard.writeText(text.trim());
            setCopiedKey(key);
            setTimeout(() => {
                setCopiedKey((prev) => (prev === key ? "" : prev));
            }, 1600);
        } catch (err) {
            console.error("Clipboard copy error:", err);
        }
    };

    const handleOpenCreate = () => {
        setEditingContact(null);
        setIsFormOpen(true);
    };

    const handleOpenEdit = (contact: ContactItem) => {
        setDetailContactId(null);
        setEditingContact(contact);
        setIsFormOpen(true);
    };

    const handleSaveContact = async (input: ContactInput) => {
        if (!userUid) return;
        if (editingContact) {
            await updateUserContact(userUid, editingContact.id, input);
        } else {
            await addUserContact(userUid, input);
        }
    };

    const handleDeleteContact = async (contact: ContactItem) => {
        if (!userUid) return;
        const linkedCount = (projectsByContactId.get(contact.id) || []).length;
        const confirmMsg =
            linkedCount > 0
                ? `"${contact.name}" kaydını silmek istediğinize emin misiniz?\n\nBu kişiye bağlı ${linkedCount} proje var. Projeler silinmeyecek, yalnızca kişi bağlantısı kaldırılacaktır.`
                : `"${contact.name}" kaydını silmek istediğinize emin misiniz?`;

        if (!window.confirm(confirmMsg)) return;

        try {
            await deleteUserContact(userUid, contact.id);
            if (detailContactId === contact.id) {
                setDetailContactId(null);
            }
        } catch (err) {
            console.error("Error deleting contact:", err);
        }
    };

    return (
        <div className={styles.pageContainer}>
            {/* HEADER */}
            <div className={styles.pageHeader}>
                <div className={styles.headerLeft}>
                    <div className={styles.titleRow}>
                        <div className={styles.titleIconBox}>
                            <TbUsers size={22} />
                        </div>
                        <div>
                            <h1 className={styles.pageTitle}>Kişiler</h1>
                            <p className={styles.pageSubtitle}>
                                Müşteri, kurum ve iş ortaklarınızı kaydedin; projelere, tekliflere ve sözleşmelere tek tıkla aktarın.
                            </p>
                        </div>
                    </div>
                </div>

                <div className={styles.headerRight}>
                    <div className={styles.statChips}>
                        <span className={styles.statChip}>
                            <strong>{stats.total}</strong> Toplam
                        </span>
                        <span className={styles.statChip}>
                            <TbUser size={13} />
                            <strong>{stats.individual}</strong> Bireysel
                        </span>
                        <span className={styles.statChip}>
                            <TbBuilding size={13} />
                            <strong>{stats.corporate}</strong> Kurumsal
                        </span>
                    </div>

                    <button
                        type="button"
                        onClick={handleOpenCreate}
                        className={styles.primaryAddBtn}
                    >
                        <TbPlus size={17} />
                        <span>Yeni Kişi Ekle</span>
                    </button>
                </div>
            </div>

            {/* SEARCH & FILTER BAR */}
            <div className={styles.filterBar}>
                <div className={styles.searchBox}>
                    <TbSearch size={16} className={styles.searchIcon} />
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="İsim, firma, telefon, e-posta, adres veya VKN ara..."
                        className={styles.searchInput}
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            className={styles.clearSearchBtn}
                            aria-label="Aramayı temizle"
                        >
                            <TbX size={14} />
                        </button>
                    )}
                </div>

                <div className={styles.filterGroups}>
                    <div className={styles.pillGroup} role="group" aria-label="Tür filtresi">
                        {(["all", "individual", "corporate"] as const).map((t) => (
                            <button
                                key={t}
                                type="button"
                                onClick={() => setTypeFilter(t)}
                                className={`${styles.filterPill} ${
                                    typeFilter === t ? styles.filterPillActive : ""
                                }`}
                            >
                                {t === "all"
                                    ? "Tümü"
                                    : t === "individual"
                                      ? "Bireysel"
                                      : "Kurumsal"}
                            </button>
                        ))}
                    </div>

                    <div className={styles.pillGroup} role="group" aria-label="Kategori filtresi">
                        <button
                            type="button"
                            onClick={() => setRoleFilter("all")}
                            className={`${styles.filterPill} ${
                                roleFilter === "all" ? styles.filterPillActive : ""
                            }`}
                        >
                            Tüm Roller
                        </button>
                        {CONTACT_ROLES.map((r) => (
                            <button
                                key={r.value}
                                type="button"
                                onClick={() => setRoleFilter(r.value)}
                                className={`${styles.filterPill} ${
                                    roleFilter === r.value ? styles.filterPillActive : ""
                                }`}
                            >
                                {r.label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* CONTENT */}
            {isLoading ? (
                <div className={styles.emptyState}>
                    <p className={styles.emptyText}>Kişiler yükleniyor...</p>
                </div>
            ) : filteredContacts.length === 0 ? (
                <div className={styles.emptyState}>
                    <div className={styles.emptyIconBox}>
                        <TbUsers size={28} />
                    </div>
                    <h3 className={styles.emptyTitle}>
                        {activeContacts.length === 0
                            ? "Henüz kayıtlı kişi yok"
                            : "Filtreyle eşleşen kişi bulunamadı"}
                    </h3>
                    <p className={styles.emptyText}>
                        {activeContacts.length === 0
                            ? "İlk müşterinizi veya kurumunuzu ekleyerek projelerle ve belgelerle bağlamaya başlayın."
                            : "Arama terimini veya seçili filtreleri temizleyerek tekrar deneyin."}
                    </p>
                    {activeContacts.length === 0 && (
                        <button
                            type="button"
                            onClick={handleOpenCreate}
                            className={styles.primaryAddBtn}
                        >
                            <TbPlus size={16} />
                            <span>İlk Kişiyi Ekle</span>
                        </button>
                    )}
                </div>
            ) : (
                <div className={styles.cardsGrid}>
                    {filteredContacts.map((contact) => {
                        const roleMeta = getContactRoleMeta(contact.role);
                        const primaryPhone = getPrimaryPhone(contact);
                        const extraPhoneCount = Math.max(0, (contact.phones?.length || 0) - 1);
                        const primaryEmail = getPrimaryEmail(contact);
                        const extraEmailCount = Math.max(0, (contact.emails?.length || 0) - 1);
                        const linkedProjects = projectsByContactId.get(contact.id) || [];

                        return (
                            <div
                                key={contact.id}
                                className={styles.contactCard}
                                onClick={() => setDetailContactId(contact.id)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        setDetailContactId(contact.id);
                                    }
                                }}
                            >
                                {/* Row 1: Avatar + Name + Actions */}
                                <div className={styles.cardTopRow}>
                                    <div className={styles.cardIdentity}>
                                        <div
                                            className={`${styles.avatarBox} ${
                                                contact.type === "corporate"
                                                    ? styles.avatarCorporate
                                                    : styles.avatarIndividual
                                            }`}
                                        >
                                            {contact.type === "corporate" ? (
                                                <TbBuilding size={17} />
                                            ) : (
                                                <TbUser size={17} />
                                            )}
                                        </div>
                                        <div className={styles.nameWrapper}>
                                            <h3 className={styles.contactName} title={contact.name}>
                                                {contact.name}
                                            </h3>
                                            {contact.type === "corporate" &&
                                                contact.authorizedPerson && (
                                                    <span className={styles.authorizedSub}>
                                                        Yetkili: {contact.authorizedPerson}
                                                    </span>
                                                )}
                                        </div>
                                    </div>

                                    <div
                                        className={styles.cardActions}
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => handleOpenEdit(contact)}
                                            className={styles.iconActionBtn}
                                            title="Düzenle"
                                            aria-label={`${contact.name} düzenle`}
                                        >
                                            <TbEdit size={15} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteContact(contact)}
                                            className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                                            title="Sil"
                                            aria-label={`${contact.name} sil`}
                                        >
                                            <TbTrash size={15} />
                                        </button>
                                    </div>
                                </div>

                                {/* Row 2: Fixed Badges */}
                                <div className={styles.badgesRow}>
                                    <span
                                        className={`${styles.typeBadge} ${
                                            contact.type === "corporate"
                                                ? styles.typeBadgeCorporate
                                                : styles.typeBadgeIndividual
                                        }`}
                                    >
                                        {CONTACT_TYPE_LABELS[contact.type]}
                                    </span>
                                    <span
                                        className={styles.roleBadge}
                                        style={{
                                            color: roleMeta.color,
                                            background: roleMeta.bg,
                                            borderColor: roleMeta.border,
                                        }}
                                    >
                                        {roleMeta.label}
                                    </span>
                                    {linkedProjects.length > 0 && (
                                        <span className={styles.projectsCountBadge}>
                                            <TbFolder size={12} />
                                            {linkedProjects.length} Proje
                                        </span>
                                    )}
                                </div>

                                {/* Row 3: Contact Details */}
                                <div className={styles.infoList}>
                                    <div className={styles.infoRow}>
                                        <TbPhone size={14} className={styles.infoIcon} />
                                        <span
                                            className={`${styles.infoText} ${
                                                !primaryPhone ? styles.infoMuted : ""
                                            }`}
                                        >
                                            {primaryPhone || "Telefon eklenmedi"}
                                        </span>
                                        {extraPhoneCount > 0 && (
                                            <span className={styles.extraMailBadge}>
                                                +{extraPhoneCount}
                                            </span>
                                        )}
                                        {primaryPhone && (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    void handleCopy(
                                                        primaryPhone,
                                                        `phone_${contact.id}`
                                                    );
                                                }}
                                                className={styles.miniCopyBtn}
                                                title="Birincil telefonu kopyala"
                                            >
                                                {copiedKey === `phone_${contact.id}` ? (
                                                    <TbCheck size={13} color="#34d399" />
                                                ) : (
                                                    <TbCopy size={13} />
                                                )}
                                            </button>
                                        )}
                                    </div>

                                    <div className={styles.infoRow}>
                                        <TbMail size={14} className={styles.infoIcon} />
                                        <span
                                            className={`${styles.infoText} ${
                                                !primaryEmail ? styles.infoMuted : ""
                                            }`}
                                            title={primaryEmail}
                                        >
                                            {primaryEmail || "E-posta eklenmedi"}
                                        </span>
                                        {extraEmailCount > 0 && (
                                            <span className={styles.extraMailBadge}>
                                                +{extraEmailCount}
                                            </span>
                                        )}
                                        {primaryEmail && (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    void handleCopy(
                                                        primaryEmail,
                                                        `mail_${contact.id}`
                                                    );
                                                }}
                                                className={styles.miniCopyBtn}
                                                title="Birincil e-postayı kopyala"
                                            >
                                                {copiedKey === `mail_${contact.id}` ? (
                                                    <TbCheck size={13} color="#34d399" />
                                                ) : (
                                                    <TbCopy size={13} />
                                                )}
                                            </button>
                                        )}
                                    </div>

                                    <div className={styles.infoRow}>
                                        <TbMapPin size={14} className={styles.infoIcon} />
                                        <span
                                            className={`${styles.infoText} ${
                                                !contact.address ? styles.infoMuted : ""
                                            }`}
                                            title={contact.address}
                                        >
                                            {contact.address || "Adres eklenmedi"}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* ADD / EDIT CONTACT MODAL */}
            {isFormOpen && (
                <ContactFormModal
                    key={editingContact?.id || "new_contact"}
                    isOpen={isFormOpen}
                    initialContact={editingContact}
                    onClose={() => {
                        setIsFormOpen(false);
                        setEditingContact(null);
                    }}
                    onSave={handleSaveContact}
                />
            )}

            {/* CONTACT DETAIL MODAL */}
            {activeDetailContact &&
                typeof document !== "undefined" &&
                createPortal(
                    <div
                        className={styles.detailOverlay}
                        onClick={(e) => {
                            if (e.target === e.currentTarget) setDetailContactId(null);
                        }}
                    >
                        <div className={styles.detailModal} role="dialog" aria-modal="true">
                            <div className={styles.detailHeader}>
                                <div className={styles.detailHeaderLeft}>
                                    <div
                                        className={`${styles.avatarBox} ${
                                            activeDetailContact.type === "corporate"
                                                ? styles.avatarCorporate
                                                : styles.avatarIndividual
                                        }`}
                                    >
                                        {activeDetailContact.type === "corporate" ? (
                                            <TbBuilding size={19} />
                                        ) : (
                                            <TbUser size={19} />
                                        )}
                                    </div>
                                    <div>
                                        <h2 className={styles.detailTitle}>
                                            {activeDetailContact.name}
                                        </h2>
                                        <div className={styles.detailBadges}>
                                            <span
                                                className={`${styles.typeBadge} ${
                                                    activeDetailContact.type === "corporate"
                                                        ? styles.typeBadgeCorporate
                                                        : styles.typeBadgeIndividual
                                                }`}
                                            >
                                                {CONTACT_TYPE_LABELS[activeDetailContact.type]}
                                            </span>
                                            {(() => {
                                                const rm = getContactRoleMeta(
                                                    activeDetailContact.role
                                                );
                                                return (
                                                    <span
                                                        className={styles.roleBadge}
                                                        style={{
                                                            color: rm.color,
                                                            background: rm.bg,
                                                            borderColor: rm.border,
                                                        }}
                                                    >
                                                        {rm.label}
                                                    </span>
                                                );
                                            })()}
                                        </div>
                                    </div>
                                </div>

                                <div className={styles.detailHeaderActions}>
                                    <button
                                        type="button"
                                        onClick={() => handleOpenEdit(activeDetailContact)}
                                        className={styles.detailEditBtn}
                                    >
                                        <TbEdit size={15} />
                                        <span>Düzenle</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDetailContactId(null)}
                                        className={styles.detailCloseBtn}
                                        aria-label="Kapat"
                                    >
                                        <TbX size={18} />
                                    </button>
                                </div>
                            </div>

                            <div className={styles.detailBody}>
                                {/* İletişim Bilgileri */}
                                <div className={styles.detailSection}>
                                    <span className={styles.detailSectionLabel}>
                                        İLETİŞİM BİLGİLERİ
                                    </span>

                                    <div className={styles.detailRowCard}>
                                        <div className={styles.detailRowLeft} style={{ flex: 1 }}>
                                            <TbPhone size={15} className={styles.infoIcon} />
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <span className={styles.detailFieldName}>
                                                    Telefon Numaraları (
                                                    {activeDetailContact.phones.length})
                                                </span>
                                                {activeDetailContact.phones.length === 0 ? (
                                                    <span className={styles.detailFieldValue}>
                                                        —
                                                    </span>
                                                ) : (
                                                    <div className={styles.detailEmailsList}>
                                                        {activeDetailContact.phones.map((ph) => (
                                                            <div
                                                                key={ph.id}
                                                                className={styles.detailEmailItem}
                                                            >
                                                                <div className={styles.detailEmailLeft}>
                                                                    {ph.isPrimary && (
                                                                        <TbStarFilled
                                                                            size={12}
                                                                            color="#fbbf24"
                                                                            title="Birincil telefon"
                                                                        />
                                                                    )}
                                                                    <span
                                                                        className={
                                                                            styles.detailEmailAddress
                                                                        }
                                                                    >
                                                                        {ph.number}
                                                                    </span>
                                                                    {ph.label && (
                                                                        <span
                                                                            className={
                                                                                styles.emailLabelTag
                                                                            }
                                                                        >
                                                                            {ph.label}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        void handleCopy(
                                                                            ph.number,
                                                                            `detail_phone_${ph.id}`
                                                                        )
                                                                    }
                                                                    className={styles.miniCopyBtn}
                                                                    title="Kopyala"
                                                                >
                                                                    {copiedKey ===
                                                                    `detail_phone_${ph.id}` ? (
                                                                        <TbCheck
                                                                            size={13}
                                                                            color="#34d399"
                                                                        />
                                                                    ) : (
                                                                        <TbCopy size={13} />
                                                                    )}
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <div className={styles.detailRowCard}>
                                        <div className={styles.detailRowLeft} style={{ flex: 1 }}>
                                            <TbMail size={15} className={styles.infoIcon} />
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <span className={styles.detailFieldName}>
                                                    E-posta Adresleri (
                                                    {activeDetailContact.emails.length})
                                                </span>
                                                {activeDetailContact.emails.length === 0 ? (
                                                    <span className={styles.detailFieldValue}>
                                                        —
                                                    </span>
                                                ) : (
                                                    <div className={styles.detailEmailsList}>
                                                        {activeDetailContact.emails.map((em) => (
                                                            <div
                                                                key={em.id}
                                                                className={styles.detailEmailItem}
                                                            >
                                                                <div className={styles.detailEmailLeft}>
                                                                    {em.isPrimary && (
                                                                        <TbStarFilled
                                                                            size={12}
                                                                            color="#fbbf24"
                                                                            title="Birincil e-posta"
                                                                        />
                                                                    )}
                                                                    <span
                                                                        className={
                                                                            styles.detailEmailAddress
                                                                        }
                                                                    >
                                                                        {em.address}
                                                                    </span>
                                                                    {em.label && (
                                                                        <span
                                                                            className={
                                                                                styles.emailLabelTag
                                                                            }
                                                                        >
                                                                            {em.label}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        void handleCopy(
                                                                            em.address,
                                                                            `detail_mail_${em.id}`
                                                                        )
                                                                    }
                                                                    className={styles.miniCopyBtn}
                                                                    title="Kopyala"
                                                                >
                                                                    {copiedKey ===
                                                                    `detail_mail_${em.id}` ? (
                                                                        <TbCheck
                                                                            size={13}
                                                                            color="#34d399"
                                                                        />
                                                                    ) : (
                                                                        <TbCopy size={13} />
                                                                    )}
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <div className={styles.detailRowCard}>
                                        <div className={styles.detailRowLeft}>
                                            <TbMapPin size={15} className={styles.infoIcon} />
                                            <div>
                                                <span className={styles.detailFieldName}>
                                                    Adres (Tebligat / Fatura)
                                                </span>
                                                <span className={styles.detailFieldValue}>
                                                    {activeDetailContact.address || "—"}
                                                </span>
                                            </div>
                                        </div>
                                        {activeDetailContact.address && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void handleCopy(
                                                        activeDetailContact.address,
                                                        "detail_address"
                                                    )
                                                }
                                                className={styles.copyTextBtn}
                                            >
                                                {copiedKey === "detail_address" ? (
                                                    <>
                                                        <TbCheck size={13} />
                                                        <span>Kopyalandı</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <TbCopy size={13} />
                                                        <span>Kopyala</span>
                                                    </>
                                                )}
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Sözleşme & Fatura Bilgileri */}
                                <div className={styles.detailSection}>
                                    <span className={styles.detailSectionLabel}>
                                        <TbFileCertificate size={13} /> SÖZLEŞME &amp; FATURA BİLGİLERİ
                                    </span>
                                    {activeDetailContact.identityOrTaxNo ||
                                    activeDetailContact.taxOffice ||
                                    activeDetailContact.authorizedPerson ? (
                                        <div className={styles.contractInfoGrid}>
                                            <div className={styles.contractInfoCell}>
                                                <span className={styles.detailFieldName}>
                                                    {activeDetailContact.type === "corporate"
                                                        ? "Vergi Kimlik No (VKN)"
                                                        : "T.C. Kimlik No"}
                                                </span>
                                                <span className={styles.detailFieldValue}>
                                                    {activeDetailContact.identityOrTaxNo || "—"}
                                                </span>
                                            </div>
                                            {activeDetailContact.type === "corporate" && (
                                                <>
                                                    <div className={styles.contractInfoCell}>
                                                        <span className={styles.detailFieldName}>
                                                            Vergi Dairesi
                                                        </span>
                                                        <span className={styles.detailFieldValue}>
                                                            {activeDetailContact.taxOffice || "—"}
                                                        </span>
                                                    </div>
                                                    <div className={styles.contractInfoCell}>
                                                        <span className={styles.detailFieldName}>
                                                            Şirket Yetkilisi
                                                        </span>
                                                        <span className={styles.detailFieldValue}>
                                                            {activeDetailContact.authorizedPerson ||
                                                                "—"}
                                                        </span>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    ) : (
                                        <div className={styles.emptyMiniHint}>
                                            Henüz eklenmedi — ihtiyaç olduğunda Düzenle ile
                                            ekleyebilirsiniz.
                                        </div>
                                    )}
                                </div>

                                {/* Notlar */}
                                {activeDetailContact.notes && (
                                    <div className={styles.detailSection}>
                                        <span className={styles.detailSectionLabel}>
                                            <TbNotes size={13} /> NOTLAR
                                        </span>
                                        <div className={styles.notesBox}>
                                            {activeDetailContact.notes}
                                        </div>
                                    </div>
                                )}

                                {/* Bağlı Projeler */}
                                <div className={styles.detailSection}>
                                    <span className={styles.detailSectionLabel}>
                                        <TbFolder size={13} /> BAĞLI PROJELER (
                                        {(projectsByContactId.get(activeDetailContact.id) || [])
                                            .length}
                                        )
                                    </span>

                                    {(projectsByContactId.get(activeDetailContact.id) || [])
                                        .length === 0 ? (
                                        <div className={styles.emptyMiniHint}>
                                            Bu kişiye bağlı proje bulunmuyor. Projeler sayfasından
                                            bağlayabilirsiniz.
                                        </div>
                                    ) : (
                                        <div className={styles.linkedProjectsList}>
                                            {(
                                                projectsByContactId.get(activeDetailContact.id) ||
                                                []
                                            ).map((proj) => {
                                                const stageMeta = getProjectStageMeta(proj.stage);
                                                return (
                                                    <Link
                                                        key={proj.id}
                                                        href={`/projects/${proj.id}`}
                                                        className={styles.linkedProjectRow}
                                                        onClick={() => setDetailContactId(null)}
                                                    >
                                                        <div className={styles.linkedProjectLeft}>
                                                            <span
                                                                className={styles.linkedProjectName}
                                                            >
                                                                {proj.name}
                                                            </span>
                                                            <span
                                                                className={styles.stageMiniBadge}
                                                                style={{
                                                                    color: stageMeta.color,
                                                                    background: stageMeta.bg,
                                                                    borderColor: stageMeta.border,
                                                                }}
                                                            >
                                                                {stageMeta.label}
                                                            </span>
                                                        </div>
                                                        <div className={styles.linkedProjectRight}>
                                                            <span
                                                                className={
                                                                    styles.linkedProjectAmount
                                                                }
                                                            >
                                                                {formatTry(proj.agreedPayment)}
                                                            </span>
                                                            <TbArrowUpRight
                                                                size={15}
                                                                color="#60a5fa"
                                                            />
                                                        </div>
                                                    </Link>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
}
