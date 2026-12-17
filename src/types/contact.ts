import type { ContractClientInfo } from "@/types/contract";

export type ContactType = "individual" | "corporate";
export type ContactRole = "client" | "supplier" | "partner" | "other";

export interface ContactEmail {
    id: string;
    address: string;
    label?: string; // Örn: "Ana", "Muhasebe", "Yetkili"
    isPrimary: boolean;
    receiveAutoMails?: boolean; // İlerideki otomatik mail akışları için hazır alan
}

export interface ContactPhone {
    id: string;
    number: string;
    label?: string; // Örn: "Cep", "İş", "WhatsApp"
    isPrimary: boolean;
}

export interface ContactItem {
    id: string;
    type: ContactType;
    role: ContactRole;
    name: string; // Ad Soyad veya Firma Unvanı (tek zorunlu alan)
    phone: string; // Birincil telefon (geriye dönük uyumluluk için senkron tutulur)
    phones: ContactPhone[];
    emails: ContactEmail[];
    address: string; // Kanuni tebligat / fatura adresi
    // Opsiyonel sözleşme alanları (sonradan doldurulabilir)
    identityOrTaxNo?: string; // Bireysel: T.C. Kimlik No, Kurumsal: VKN
    taxOffice?: string; // Kurumsal ise Vergi Dairesi
    authorizedPerson?: string; // Kurumsal ise Şirket Yetkilisi
    notes?: string;
    createdAt?: unknown;
    updatedAt?: unknown;
}

export type ContactInput = Omit<ContactItem, "id" | "createdAt" | "updatedAt">;

export interface ContactRoleMeta {
    value: ContactRole;
    label: string;
    shortLabel: string;
    color: string;
    bg: string;
    border: string;
}

export const CONTACT_ROLES: ContactRoleMeta[] = [
    {
        value: "client",
        label: "Müşteri",
        shortLabel: "Müşteri",
        color: "#60a5fa",
        bg: "rgba(59, 130, 246, 0.14)",
        border: "rgba(59, 130, 246, 0.32)",
    },
    {
        value: "supplier",
        label: "Tedarikçi / Usta",
        shortLabel: "Tedarikçi",
        color: "#fbbf24",
        bg: "rgba(245, 158, 11, 0.14)",
        border: "rgba(245, 158, 11, 0.32)",
    },
    {
        value: "partner",
        label: "İş Ortağı",
        shortLabel: "İş Ortağı",
        color: "#c084fc",
        bg: "rgba(168, 85, 247, 0.14)",
        border: "rgba(168, 85, 247, 0.32)",
    },
    {
        value: "other",
        label: "Diğer",
        shortLabel: "Diğer",
        color: "#a1a1aa",
        bg: "rgba(161, 161, 170, 0.14)",
        border: "rgba(161, 161, 170, 0.3)",
    },
];

export const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
    individual: "Bireysel",
    corporate: "Kurumsal",
};

export const getContactRoleMeta = (role?: string): ContactRoleMeta => {
    return CONTACT_ROLES.find((r) => r.value === role) || CONTACT_ROLES[0];
};

export const resolveContactRole = (raw?: unknown): ContactRole => {
    if (raw === "client" || raw === "supplier" || raw === "partner" || raw === "other") {
        return raw;
    }
    return "client";
};

export const resolveContactType = (raw?: unknown): ContactType => {
    return raw === "corporate" ? "corporate" : "individual";
};

export const normalizeContactEmails = (emails?: ContactEmail[]): ContactEmail[] => {
    const cleaned = (emails || [])
        .map((item, idx) => ({
            id: item.id || `email_${idx + 1}`,
            address: (item.address || "").trim(),
            label: (item.label || "").trim(),
            isPrimary: Boolean(item.isPrimary),
            receiveAutoMails: item.receiveAutoMails ?? true,
        }))
        .filter((item) => item.address.length > 0);

    if (cleaned.length === 0) return [];

    // Ensure exactly one email is marked primary
    const primaryIndex = cleaned.findIndex((item) => item.isPrimary);
    const effectivePrimaryIndex = primaryIndex >= 0 ? primaryIndex : 0;

    return cleaned.map((item, idx) => ({
        ...item,
        isPrimary: idx === effectivePrimaryIndex,
    }));
};

export const normalizeContactPhones = (phones?: ContactPhone[]): ContactPhone[] => {
    const cleaned = (phones || [])
        .map((item, idx) => ({
            id: item.id || `phone_${idx + 1}`,
            number: (item.number || "").trim(),
            label: (item.label || "").trim(),
            isPrimary: Boolean(item.isPrimary),
        }))
        .filter((item) => item.number.length > 0);

    if (cleaned.length === 0) return [];

    const primaryIndex = cleaned.findIndex((item) => item.isPrimary);
    const effectivePrimaryIndex = primaryIndex >= 0 ? primaryIndex : 0;

    return cleaned.map((item, idx) => ({
        ...item,
        isPrimary: idx === effectivePrimaryIndex,
    }));
};

export const getPrimaryPhone = (contact?: ContactItem | null): string => {
    if (!contact) return "";
    if (Array.isArray(contact.phones) && contact.phones.length > 0) {
        const primary = contact.phones.find((p) => p.isPrimary && p.number.trim());
        if (primary) return primary.number.trim();
        const first = contact.phones.find((p) => p.number.trim());
        if (first) return first.number.trim();
    }
    return (contact.phone || "").trim();
};

export const getPrimaryEmail = (contact?: ContactItem | null): string => {
    if (!contact || !Array.isArray(contact.emails) || contact.emails.length === 0) {
        return "";
    }
    const primary = contact.emails.find((e) => e.isPrimary && e.address.trim());
    if (primary) return primary.address.trim();
    const first = contact.emails.find((e) => e.address.trim());
    return first ? first.address.trim() : "";
};

export const contactToContractClient = (contact: ContactItem): ContractClientInfo => ({
    type: contact.type,
    name: contact.name || "",
    identityOrTaxNo: contact.identityOrTaxNo || "",
    taxOffice: contact.type === "corporate" ? contact.taxOffice || "" : "",
    authorizedPerson: contact.type === "corporate" ? contact.authorizedPerson || "" : "",
    address: contact.address || "",
    phone: getPrimaryPhone(contact),
    email: getPrimaryEmail(contact),
});

export const contactToProposalClient = (contact: ContactItem) => ({
    clientName: contact.name || "",
    clientEmail: getPrimaryEmail(contact),
    clientAddress: contact.address || "",
});
