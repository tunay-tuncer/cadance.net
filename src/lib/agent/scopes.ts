export const DASHBOARD_SCOPES = [
    "dashboard.todos:read",
    "dashboard.todos:write",
    "dashboard.notes:read",
    "dashboard.notes:write",
    "dashboard.events:read",
    "dashboard.events:write",
    "dashboard.goals:read",
    "dashboard.goals:write",
    "dashboard.purchase:read",
    "dashboard.purchase:write",
] as const;

export const WORKSPACE_SCOPES = [
    "projects:read",
    "projects:write",
    "contacts:read",
    "contacts:write",
    "proposals:read",
    "proposals:write",
    "contracts:read",
    "contracts:write",
    "finance:read",
    "finance:write",
] as const;

export const AGENT_SCOPES = [...DASHBOARD_SCOPES, ...WORKSPACE_SCOPES] as const;

export type AgentScope = (typeof AGENT_SCOPES)[number];

export type DashboardResource = "todos" | "notes" | "events" | "goals" | "purchase";

export const DASHBOARD_RESOURCES: readonly DashboardResource[] = [
    "todos",
    "notes",
    "events",
    "goals",
    "purchase",
] as const;

export interface ScopeGroupMeta {
    resource: string;
    section: "dashboard" | "workspace";
    label: string;
    description: string;
    readScope: AgentScope;
    writeScope: AgentScope;
    hasAutoBackup?: boolean;
}

export const DASHBOARD_SCOPE_GROUPS: ScopeGroupMeta[] = [
    {
        resource: "todos",
        section: "dashboard",
        label: "Yapılacaklar (To-Do)",
        description: "Günlük görevleri görme, yeni görev ekleme ve tamamlandı işaretleme",
        readScope: "dashboard.todos:read",
        writeScope: "dashboard.todos:write",
    },
    {
        resource: "notes",
        section: "dashboard",
        label: "Notlar",
        description: "Dashboard notlarını okuma, yeni not ekleme ve mevcut notları düzenleme",
        readScope: "dashboard.notes:read",
        writeScope: "dashboard.notes:write",
    },
    {
        resource: "events",
        section: "dashboard",
        label: "Takvim Etkinlikleri",
        description: "Takvim kayıtlarını okuma, yeni etkinlik ekleme ve tarih/başlık güncelleme",
        readScope: "dashboard.events:read",
        writeScope: "dashboard.events:write",
    },
    {
        resource: "goals",
        section: "dashboard",
        label: "Hedefler",
        description: "Hedef listesini görme, yeni hedef ekleme ve durum güncelleme",
        readScope: "dashboard.goals:read",
        writeScope: "dashboard.goals:write",
    },
    {
        resource: "purchase",
        section: "dashboard",
        label: "Alışveriş Listesi",
        description: "Alışveriş maddelerini görme, yeni madde ekleme ve alındı işaretleme",
        readScope: "dashboard.purchase:read",
        writeScope: "dashboard.purchase:write",
    },
];

export const WORKSPACE_SCOPE_GROUPS: ScopeGroupMeta[] = [
    {
        resource: "projects",
        section: "workspace",
        label: "Projeler",
        description:
            "Proje bilgileri, proje notları ve proje görevleri (güncelleme öncesi otomatik yedekli)",
        readScope: "projects:read",
        writeScope: "projects:write",
        hasAutoBackup: true,
    },
    {
        resource: "contacts",
        section: "workspace",
        label: "Kişiler & Kurumlar",
        description:
            "Müşteri, kurum ve iş ortağı rehberi; telefon, çoklu e-posta ve sözleşme bilgileri (otomatik yedekli)",
        readScope: "contacts:read",
        writeScope: "contacts:write",
        hasAutoBackup: true,
    },
    {
        resource: "proposals",
        section: "workspace",
        label: "Fiyat Teklifleri & Hesaplayıcı",
        description:
            "Teklifler, maliyet planları ve iş kalemleri (otomatik yedekli ve sunucu hesaplamalı)",
        readScope: "proposals:read",
        writeScope: "proposals:write",
        hasAutoBackup: true,
    },
    {
        resource: "contracts",
        section: "workspace",
        label: "Sözleşmeler",
        description:
            "Anahtar teslim tadilat sözleşmeleri (otomatik yedekli, tutar/taksit doğrulamalı)",
        readScope: "contracts:read",
        writeScope: "contracts:write",
        hasAutoBackup: true,
    },
    {
        resource: "finance",
        section: "workspace",
        label: "Finans (Gelir / Gider)",
        description:
            "Gelir ve gider kayıtları (otomatik yedekli ve proje toplamları senkronize)",
        readScope: "finance:read",
        writeScope: "finance:write",
        hasAutoBackup: true,
    },
];

export const ALL_SCOPE_GROUPS: ScopeGroupMeta[] = [
    ...DASHBOARD_SCOPE_GROUPS,
    ...WORKSPACE_SCOPE_GROUPS,
];

export const SCOPE_DISPLAY_LABELS: Record<AgentScope, string> = {
    "dashboard.todos:read": "Görevler · Oku",
    "dashboard.todos:write": "Görevler · Yaz",
    "dashboard.notes:read": "Notlar · Oku",
    "dashboard.notes:write": "Notlar · Yaz",
    "dashboard.events:read": "Takvim · Oku",
    "dashboard.events:write": "Takvim · Yaz",
    "dashboard.goals:read": "Hedefler · Oku",
    "dashboard.goals:write": "Hedefler · Yaz",
    "dashboard.purchase:read": "Alışveriş · Oku",
    "dashboard.purchase:write": "Alışveriş · Yaz",
    "projects:read": "Projeler · Oku",
    "projects:write": "Projeler · Yaz",
    "contacts:read": "Kişiler · Oku",
    "contacts:write": "Kişiler · Yaz",
    "proposals:read": "Teklifler · Oku",
    "proposals:write": "Teklifler · Yaz",
    "contracts:read": "Sözleşmeler · Oku",
    "contracts:write": "Sözleşmeler · Yaz",
    "finance:read": "Finans · Oku",
    "finance:write": "Finans · Yaz",
};

const VALID_SCOPE_SET = new Set<string>(AGENT_SCOPES);

export function isValidAgentScope(value: string): value is AgentScope {
    return VALID_SCOPE_SET.has(value);
}

export function sanitizeAgentScopes(input: unknown): AgentScope[] {
    if (!Array.isArray(input)) return [];
    const unique = new Set<AgentScope>();
    for (const item of input) {
        if (typeof item === "string" && isValidAgentScope(item)) {
            unique.add(item);
        }
    }
    return Array.from(unique);
}

export function getRequiredScope(
    resource: DashboardResource,
    mode: "read" | "write"
): AgentScope {
    return `dashboard.${resource}:${mode}` as AgentScope;
}

export function isWriteScope(scope: AgentScope): boolean {
    return scope.endsWith(":write");
}
