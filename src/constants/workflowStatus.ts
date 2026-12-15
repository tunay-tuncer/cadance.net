export type ProjectStage =
    | "discovery"
    | "proposal"
    | "contract"
    | "in_progress"
    | "completed"
    | "on_hold"
    | "cancelled";

export type ProposalStatus =
    | "draft"
    | "sent"
    | "revised"
    | "approved"
    | "rejected";

export type ContractKind = "main" | "addendum";

export type ContractStatus =
    | "draft"
    | "pending_signature"
    | "signed"
    | "superseded";

export interface StatusOptionMeta<T extends string> {
    value: T;
    label: string;
    shortLabel: string;
    color: string;
    bg: string;
    border: string;
}

export const PROJECT_STAGES: StatusOptionMeta<ProjectStage>[] = [
    {
        value: "discovery",
        label: "Görüşme / Keşif",
        shortLabel: "Keşif",
        color: "#38bdf8",
        bg: "rgba(56, 189, 248, 0.14)",
        border: "rgba(56, 189, 248, 0.35)",
    },
    {
        value: "proposal",
        label: "Teklif Aşaması",
        shortLabel: "Teklif",
        color: "#c084fc",
        bg: "rgba(192, 132, 252, 0.14)",
        border: "rgba(192, 132, 252, 0.35)",
    },
    {
        value: "contract",
        label: "Sözleşme Aşaması",
        shortLabel: "Sözleşme",
        color: "#fbbf24",
        bg: "rgba(251, 191, 36, 0.14)",
        border: "rgba(251, 191, 36, 0.35)",
    },
    {
        value: "in_progress",
        label: "Devam Ediyor",
        shortLabel: "Devam Ediyor",
        color: "#60a5fa",
        bg: "rgba(96, 165, 250, 0.14)",
        border: "rgba(96, 165, 250, 0.35)",
    },
    {
        value: "completed",
        label: "Tamamlandı",
        shortLabel: "Tamamlandı",
        color: "#34d399",
        bg: "rgba(52, 211, 153, 0.14)",
        border: "rgba(52, 211, 153, 0.35)",
    },
    {
        value: "on_hold",
        label: "Beklemede",
        shortLabel: "Beklemede",
        color: "#fb923c",
        bg: "rgba(251, 146, 60, 0.14)",
        border: "rgba(251, 146, 60, 0.35)",
    },
    {
        value: "cancelled",
        label: "İptal / Olumsuz",
        shortLabel: "İptal",
        color: "#f87171",
        bg: "rgba(248, 113, 113, 0.14)",
        border: "rgba(248, 113, 113, 0.35)",
    },
];

export const PROPOSAL_STATUSES: StatusOptionMeta<ProposalStatus>[] = [
    {
        value: "draft",
        label: "Taslak",
        shortLabel: "Taslak",
        color: "#a1a1aa",
        bg: "rgba(161, 161, 170, 0.14)",
        border: "rgba(161, 161, 170, 0.32)",
    },
    {
        value: "sent",
        label: "Gönderildi",
        shortLabel: "Gönderildi",
        color: "#60a5fa",
        bg: "rgba(96, 165, 250, 0.14)",
        border: "rgba(96, 165, 250, 0.35)",
    },
    {
        value: "revised",
        label: "Revize Edildi",
        shortLabel: "Revize",
        color: "#fbbf24",
        bg: "rgba(251, 191, 36, 0.14)",
        border: "rgba(251, 191, 36, 0.35)",
    },
    {
        value: "approved",
        label: "Onaylandı",
        shortLabel: "Onaylandı",
        color: "#34d399",
        bg: "rgba(52, 211, 153, 0.15)",
        border: "rgba(52, 211, 153, 0.4)",
    },
    {
        value: "rejected",
        label: "Reddedildi",
        shortLabel: "Reddedildi",
        color: "#f87171",
        bg: "rgba(248, 113, 113, 0.14)",
        border: "rgba(248, 113, 113, 0.35)",
    },
];

export const CONTRACT_KINDS: StatusOptionMeta<ContractKind>[] = [
    {
        value: "main",
        label: "Ana Sözleşme",
        shortLabel: "Ana Sözleşme",
        color: "#93c5fd",
        bg: "rgba(59, 130, 246, 0.14)",
        border: "rgba(59, 130, 246, 0.35)",
    },
    {
        value: "addendum",
        label: "Ek Sözleşme",
        shortLabel: "Ek Sözleşme",
        color: "#d8b4fe",
        bg: "rgba(168, 85, 247, 0.15)",
        border: "rgba(168, 85, 247, 0.38)",
    },
];

export const CONTRACT_STATUSES: StatusOptionMeta<ContractStatus>[] = [
    {
        value: "draft",
        label: "Taslak",
        shortLabel: "Taslak",
        color: "#a1a1aa",
        bg: "rgba(161, 161, 170, 0.14)",
        border: "rgba(161, 161, 170, 0.32)",
    },
    {
        value: "pending_signature",
        label: "İmza Bekliyor",
        shortLabel: "İmza Bekliyor",
        color: "#fbbf24",
        bg: "rgba(251, 191, 36, 0.14)",
        border: "rgba(251, 191, 36, 0.38)",
    },
    {
        value: "signed",
        label: "İmzalandı (Geçerli)",
        shortLabel: "İmzalandı",
        color: "#34d399",
        bg: "rgba(52, 211, 153, 0.16)",
        border: "rgba(52, 211, 153, 0.42)",
    },
    {
        value: "superseded",
        label: "İptal / Revize",
        shortLabel: "İptal / Revize",
        color: "#f87171",
        bg: "rgba(248, 113, 113, 0.14)",
        border: "rgba(248, 113, 113, 0.35)",
    },
];

const PROJECT_STAGE_SET = new Set<string>(PROJECT_STAGES.map((s) => s.value));
const PROPOSAL_STATUS_SET = new Set<string>(PROPOSAL_STATUSES.map((s) => s.value));
const CONTRACT_KIND_SET = new Set<string>(CONTRACT_KINDS.map((s) => s.value));
const CONTRACT_STATUS_SET = new Set<string>(CONTRACT_STATUSES.map((s) => s.value));

export function resolveProjectStage(
    rawStage: unknown,
    isComplete?: boolean
): ProjectStage {
    if (typeof rawStage === "string" && PROJECT_STAGE_SET.has(rawStage)) {
        return rawStage as ProjectStage;
    }
    return isComplete ? "completed" : "in_progress";
}

export function resolveProposalStatus(rawStatus: unknown): ProposalStatus {
    if (typeof rawStatus === "string" && PROPOSAL_STATUS_SET.has(rawStatus)) {
        return rawStatus as ProposalStatus;
    }
    return "draft";
}

export function resolveContractKind(rawKind: unknown): ContractKind {
    if (typeof rawKind === "string" && CONTRACT_KIND_SET.has(rawKind)) {
        return rawKind as ContractKind;
    }
    return "main";
}

export function resolveContractStatus(rawStatus: unknown): ContractStatus {
    if (typeof rawStatus === "string" && CONTRACT_STATUS_SET.has(rawStatus)) {
        return rawStatus as ContractStatus;
    }
    return "draft";
}

export function getProjectStageMeta(stage: ProjectStage): StatusOptionMeta<ProjectStage> {
    return PROJECT_STAGES.find((s) => s.value === stage) || PROJECT_STAGES[3];
}

export function getProposalStatusMeta(status: ProposalStatus): StatusOptionMeta<ProposalStatus> {
    return PROPOSAL_STATUSES.find((s) => s.value === status) || PROPOSAL_STATUSES[0];
}

export function getContractKindMeta(kind: ContractKind): StatusOptionMeta<ContractKind> {
    return CONTRACT_KINDS.find((k) => k.value === kind) || CONTRACT_KINDS[0];
}

export function getContractStatusMeta(status: ContractStatus): StatusOptionMeta<ContractStatus> {
    return CONTRACT_STATUSES.find((s) => s.value === status) || CONTRACT_STATUSES[0];
}
