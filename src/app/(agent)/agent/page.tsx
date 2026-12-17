"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
    AGENT_SCOPES,
    AgentScope,
    ALL_SCOPE_GROUPS,
    DASHBOARD_SCOPE_GROUPS,
    SCOPE_DISPLAY_LABELS,
    ScopeGroupMeta,
    WORKSPACE_SCOPE_GROUPS,
} from "@/lib/agent/scopes";
import CustomSelect, { SelectOption } from "@/components/ui/CustomSelect/CustomSelect";
import styles from "./page.module.css";

const TTL_OPTIONS: SelectOption[] = [
    { value: "30", label: "30 Gün" },
    { value: "90", label: "90 Gün" },
    { value: "180", label: "180 Gün" },
    { value: "365", label: "1 Yıl" },
];

interface AgentTokenRecord {
    id: string;
    label: string;
    agentName: string;
    tokenPrefix: string;
    scopes: AgentScope[];
    status: "active" | "revoked";
    createdAt: string | null;
    expiresAt: string | null;
    lastUsedAt: string | null;
    revokedAt: string | null;
    requestCount: number;
}

interface AgentAuditLog {
    id: string;
    tokenLabel: string;
    action: string;
    resource: string;
    summary: string;
    createdAt: string | null;
}

interface AgentRevision {
    id: string;
    entityType: "contract" | "proposal" | "calculation" | "project" | "finance" | "contact";
    title: string;
    summary: string;
    tokenLabel: string;
    restoredAt: string | null;
    createdAt: string | null;
}

const ENTITY_TYPE_LABELS: Record<AgentRevision["entityType"], string> = {
    contract: "Sözleşme",
    proposal: "Fiyat Teklifi",
    calculation: "Maliyet Planı",
    project: "Proje",
    finance: "Finans",
    contact: "Kişi",
};

function formatDateTime(iso: string | null): string {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleString("tr-TR", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    } catch {
        return iso;
    }
}

export default function AgentSettingsPage() {
    const { user } = useAuth();

    const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
    const [tokens, setTokens] = useState<AgentTokenRecord[]>([]);
    const [logs, setLogs] = useState<AgentAuditLog[]>([]);
    const [revisions, setRevisions] = useState<AgentRevision[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    // Create form (default: all except finance:write so user can opt-in intentionally)
    const [label, setLabel] = useState<string>("Hermes - Ana Asistan");
    const [expiresInDays, setExpiresInDays] = useState<number>(90);
    const [selectedScopes, setSelectedScopes] = useState<Set<AgentScope>>(
        () => new Set<AgentScope>(AGENT_SCOPES.filter((s) => s !== "finance:write"))
    );
    const [isCreating, setIsCreating] = useState<boolean>(false);
    const [revokingId, setRevokingId] = useState<string | null>(null);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [restoringId, setRestoringId] = useState<string | null>(null);

    // Inline permission editor for an existing active card
    const [editingTokenId, setEditingTokenId] = useState<string | null>(null);
    const [editingScopes, setEditingScopes] = useState<Set<AgentScope>>(new Set());
    const [isSavingScopes, setIsSavingScopes] = useState<boolean>(false);

    // One-time revealed secret
    const [createdToken, setCreatedToken] = useState<string | null>(null);
    const [copiedField, setCopiedField] = useState<string | null>(null);

    const origin = useMemo(() => {
        if (typeof window !== "undefined") {
            return window.location.origin;
        }
        return "https://cadance.net";
    }, []);

    const loadAgentData = useCallback(async () => {
        if (!user) return null;

        const idToken = await user.getIdToken();
        const headers = { Authorization: `Bearer ${idToken}` };

        const [tokensRes, logsRes, revRes] = await Promise.all([
            fetch("/api/agent/tokens", { headers, cache: "no-store" }),
            fetch("/api/agent/audit-logs?limit=40", { headers, cache: "no-store" }),
            fetch("/api/agent/revisions?limit=30", { headers, cache: "no-store" }),
        ]);

        const tokensJson = await tokensRes.json().catch(() => ({}));
        const logsJson = await logsRes.json().catch(() => ({}));
        const revJson = await revRes.json().catch(() => ({}));

        return { tokensRes, tokensJson, logsJson, revJson };
    }, [user]);

    const fetchAll = useCallback(async () => {
        if (!user) return;
        setLoading(true);
        setError(null);

        try {
            const result = await loadAgentData();
            if (!result) return;
            const { tokensRes, tokensJson, logsJson, revJson } = result;

            if (!tokensRes.ok) {
                setError(tokensJson.error || "Hermes kartları yüklenemedi.");
                return;
            }

            setAdminConfigured(Boolean(tokensJson.adminConfigured));
            setTokens(Array.isArray(tokensJson.tokens) ? tokensJson.tokens : []);
            setLogs(Array.isArray(logsJson.logs) ? logsJson.logs : []);
            setRevisions(Array.isArray(revJson.revisions) ? revJson.revisions : []);
        } catch (err) {
            console.error("Failed to load agent settings:", err);
            setError("Sunucuya bağlanılırken bir hata oluştu.");
        } finally {
            setLoading(false);
        }
    }, [loadAgentData, user]);

    useEffect(() => {
        if (!user) return;
        let cancelled = false;

        loadAgentData()
            .then((result) => {
                if (cancelled || !result) return;
                const { tokensRes, tokensJson, logsJson, revJson } = result;
                if (!tokensRes.ok) {
                    setError(tokensJson.error || "Hermes kartları yüklenemedi.");
                    return;
                }
                setError(null);
                setAdminConfigured(Boolean(tokensJson.adminConfigured));
                setTokens(Array.isArray(tokensJson.tokens) ? tokensJson.tokens : []);
                setLogs(Array.isArray(logsJson.logs) ? logsJson.logs : []);
                setRevisions(Array.isArray(revJson.revisions) ? revJson.revisions : []);
            })
            .catch((err) => {
                if (cancelled) return;
                console.error("Failed to load agent settings:", err);
                setError("Sunucuya bağlanılırken bir hata oluştu.");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [loadAgentData, user]);

    const toggleInSet = (
        setter: React.Dispatch<React.SetStateAction<Set<AgentScope>>>,
        scope: AgentScope
    ) => {
        setter((prev) => {
            const next = new Set(prev);
            if (next.has(scope)) {
                next.delete(scope);
            } else {
                next.add(scope);
            }
            return next;
        });
    };

    const selectAllScopes = () => setSelectedScopes(new Set(AGENT_SCOPES));
    const selectReadOnlyScopes = () =>
        setSelectedScopes(
            new Set(AGENT_SCOPES.filter((scope) => scope.endsWith(":read")))
        );

    const handleCreateToken = async () => {
        if (!user || isCreating) return;
        if (selectedScopes.size === 0) {
            setError("Lütfen en az bir okuma veya yazma izni seçin.");
            return;
        }

        setIsCreating(true);
        setError(null);
        setNotice(null);

        try {
            const idToken = await user.getIdToken();
            const res = await fetch("/api/agent/tokens", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({
                    label: label.trim() || "Hermes - Ana Asistan",
                    scopes: Array.from(selectedScopes),
                    expiresInDays,
                }),
            });

            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(json.error || "Yeni Hermes kartı oluşturulamadı.");
                return;
            }

            setCreatedToken(json.token);
            await fetchAll();
        } catch (err) {
            console.error("Create token error:", err);
            setError("Kart oluşturulurken bir hata oluştu.");
        } finally {
            setIsCreating(false);
        }
    };

    const startEditingToken = (tok: AgentTokenRecord) => {
        setEditingTokenId(tok.id);
        setEditingScopes(new Set(tok.scopes));
        setError(null);
        setNotice(null);
    };

    const handleSaveTokenScopes = async (tokenId: string) => {
        if (!user || isSavingScopes) return;
        if (editingScopes.size === 0) {
            setError("En az bir yetki seçili kalmalıdır.");
            return;
        }

        setIsSavingScopes(true);
        setError(null);
        setNotice(null);

        try {
            const idToken = await user.getIdToken();
            const res = await fetch(`/api/agent/tokens/${encodeURIComponent(tokenId)}`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({
                    action: "update_scopes",
                    scopes: Array.from(editingScopes),
                }),
            });

            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(json.error || "İzinler güncellenemedi.");
                return;
            }

            setEditingTokenId(null);
            setNotice(
                "Kart izinleri güncellendi! Hermes'teki anahtarı değiştirmenize gerek yok; bağlantıyı yenilediğinizde yeni yetkiler anında aktif olur."
            );
            await fetchAll();
        } catch (err) {
            console.error("Update scopes error:", err);
            setError("İzinler kaydedilirken bir hata oluştu.");
        } finally {
            setIsSavingScopes(false);
        }
    };

    const handleRevoke = async (tokenId: string) => {
        if (!user || revokingId) return;
        const confirmed = window.confirm(
            "Bu Hermes erişim kartını iptal etmek istediğinize emin misiniz? İptal edilen kart bir daha kullanılamaz."
        );
        if (!confirmed) return;

        setRevokingId(tokenId);
        setError(null);
        setNotice(null);

        try {
            const idToken = await user.getIdToken();
            const res = await fetch(`/api/agent/tokens/${encodeURIComponent(tokenId)}`, {
                method: "PATCH",
                headers: { Authorization: `Bearer ${idToken}` },
            });

            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(json.error || "Kart iptal edilemedi.");
                return;
            }

            if (editingTokenId === tokenId) {
                setEditingTokenId(null);
            }
            await fetchAll();
        } catch (err) {
            console.error("Revoke token error:", err);
            setError("Kart iptal edilirken bir hata oluştu.");
        } finally {
            setRevokingId(null);
        }
    };

    const handleDeleteToken = async (tok: AgentTokenRecord) => {
        if (!user || deletingId) return;
        const confirmed = window.confirm(
            `"${tok.label}" erişim kartını kalıcı olarak silmek istediğinize emin misiniz?${
                tok.status === "active"
                    ? " Bu kart şu an aktif; silindiğinde Hermes'in bu anahtarla erişimi anında kesilir."
                    : ""
            }`
        );
        if (!confirmed) return;

        setDeletingId(tok.id);
        setError(null);
        setNotice(null);

        try {
            const idToken = await user.getIdToken();
            const res = await fetch(`/api/agent/tokens/${encodeURIComponent(tok.id)}`, {
                method: "DELETE",
                headers: { Authorization: `Bearer ${idToken}` },
            });

            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(json.error || "Kart silinemedi.");
                return;
            }

            if (editingTokenId === tok.id) {
                setEditingTokenId(null);
            }
            setNotice(`"${tok.label}" erişim kartı listeden silindi.`);
            await fetchAll();
        } catch (err) {
            console.error("Delete token error:", err);
            setError("Kart silinirken bir hata oluştu.");
        } finally {
            setDeletingId(null);
        }
    };

    const handleRestoreRevision = async (rev: AgentRevision) => {
        if (!user || restoringId) return;
        const confirmed = window.confirm(
            `"${rev.title}" kaydını Hermes'in değiştirmeden önceki haline geri döndürmek istediğinize emin misiniz?`
        );
        if (!confirmed) return;

        setRestoringId(rev.id);
        setError(null);
        setNotice(null);

        try {
            const idToken = await user.getIdToken();
            const res = await fetch(
                `/api/agent/revisions/${encodeURIComponent(rev.id)}/restore`,
                {
                    method: "POST",
                    headers: { Authorization: `Bearer ${idToken}` },
                }
            );

            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(json.error || "Yedek geri yüklenemedi.");
                return;
            }

            setNotice(`"${rev.title}" başarıyla önceki haline geri yüklendi.`);
            await fetchAll();
        } catch (err) {
            console.error("Restore revision error:", err);
            setError("Yedek geri yüklenirken bir hata oluştu.");
        } finally {
            setRestoringId(null);
        }
    };

    const copyText = async (field: string, value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopiedField(field);
            setTimeout(() => setCopiedField(null), 2000);
        } catch {
            // Clipboard unavailable
        }
    };

    const mcpConfigSnippet = useMemo(() => {
        const displayToken = createdToken || "BURAYA_HERMES_ANAHTARINI_YAPISTIR";
        return JSON.stringify(
            {
                mcpServers: {
                    "cadance-dashboard": {
                        url: `${origin}/api/agent/mcp`,
                        headers: {
                            Authorization: `Bearer ${displayToken}`,
                        },
                    },
                },
            },
            null,
            2
        );
    }, [createdToken, origin]);

    const renderScopeRows = (
        groups: ScopeGroupMeta[],
        activeSet: Set<AgentScope>,
        setter: React.Dispatch<React.SetStateAction<Set<AgentScope>>>
    ) =>
        groups.map((group) => {
            const hasRead = activeSet.has(group.readScope);
            const hasWrite = activeSet.has(group.writeScope);
            return (
                <div key={group.resource} className={styles.scopeRow}>
                    <div className={styles.scopeInfo}>
                        <span className={styles.scopeName}>
                            {group.label}
                            {group.hasAutoBackup && (
                                <span className={styles.backupTag}>Otomatik Yedekli</span>
                            )}
                        </span>
                        <span className={styles.scopeDesc}>{group.description}</span>
                    </div>
                    <div className={styles.scopeToggles}>
                        <button
                            type="button"
                            className={`${styles.toggleChip} ${
                                hasRead ? styles.toggleChipActiveRead : ""
                            }`}
                            onClick={() => toggleInSet(setter, group.readScope)}
                        >
                            {hasRead ? "✓ " : ""}Oku
                        </button>
                        <button
                            type="button"
                            className={`${styles.toggleChip} ${
                                hasWrite ? styles.toggleChipActiveWrite : ""
                            }`}
                            onClick={() => toggleInSet(setter, group.writeScope)}
                        >
                            {hasWrite ? "✓ " : ""}Yaz
                        </button>
                    </div>
                </div>
            );
        });

    return (
        <div className={styles.container}>
            <header className={styles.header}>
                <div className={styles.titleGroup}>
                    <h1 className={styles.title}>Hermes Asistan Erişimi</h1>
                    <p className={styles.subtitle}>
                        Hermes&apos;in dashboard, projeler, fiyat teklifleri, sözleşmeler ve
                        finans sayfalarındaki okuma/yazma izinlerini buradan yönetebilir,
                        otomatik yedeklerden tek tıkla geri dönebilirsiniz.
                    </p>
                </div>

                <div className={styles.safetyBadges}>
                    <span className={`${styles.badge} ${styles.badgeSafe}`}>
                        Silme Yetkisi Kapalı
                    </span>
                    <span className={`${styles.badge} ${styles.badgeSafe}`}>
                        Mail Gönderimi Kapalı
                    </span>
                    <span className={styles.badge}>Otomatik Yedekleme Aktif</span>
                </div>
            </header>

            {!loading && !adminConfigured && (
                <section className={styles.setupWarning}>
                    <h2>Son 1 Kurulum Adımı Kaldı (Sunucu Veritabanı Anahtarı)</h2>
                    <p style={{ fontSize: "0.86rem", lineHeight: 1.5 }}>
                        Hermes kartlarını güvenli şekilde saklayabilmek ve verileri sunucu
                        üzerinden okuyup yazabilmek için Firebase&apos;den bir kez{" "}
                        <strong>Service Account</strong> anahtarı eklemeniz gerekiyor:
                    </p>
                    <ol>
                        <li>
                            Firebase Console &rarr; <strong>Project Settings</strong> &rarr;{" "}
                            <strong>Service accounts</strong> sekmesinden{" "}
                            <strong>Generate new private key</strong> ile JSON dosyasını indirin.
                        </li>
                        <li>
                            <code>FIREBASE_PROJECT_ID</code>, <code>FIREBASE_CLIENT_EMAIL</code>{" "}
                            ve <code>FIREBASE_PRIVATE_KEY</code> değerlerini <code>.env.local</code>{" "}
                            dosyanıza (ve canlıda Vercel&apos;e) ekleyin.
                        </li>
                        <li>
                            Sunucuyu yeniden başlattığınızda bu ekran otomatik açılır.
                        </li>
                    </ol>
                </section>
            )}

            {error && (
                <div role="alert" className={styles.errorBox}>
                    {error}
                </div>
            )}

            {notice && (
                <div role="status" className={styles.successBanner}>
                    {notice}
                </div>
            )}

            {createdToken && (
                <section className={styles.secretModal}>
                    <div className={styles.cardHeader}>
                        <h2 className={styles.secretTitle}>
                            Yeni Hermes Kartı Oluşturuldu!
                        </h2>
                        <button
                            type="button"
                            className={styles.copyBtn}
                            onClick={() => setCreatedToken(null)}
                        >
                            Kapat
                        </button>
                    </div>
                    <p className={styles.secretWarn}>
                        Güvenlik gereği bu anahtar <strong>yalnızca şu an</strong> gösteriliyor
                        ve tekrar görüntülenemez. Kopyalayıp Hermes ayarlarına yapıştırın.
                    </p>

                    <div className={styles.tokenBox}>
                        <span className={styles.tokenValue}>{createdToken}</span>
                        <button
                            type="button"
                            className={styles.copyBtn}
                            onClick={() => copyText("token", createdToken)}
                        >
                            {copiedField === "token" ? "Kopyalandı!" : "Anahtarı Kopyala"}
                        </button>
                    </div>

                    <div className={styles.cardHeader}>
                        <span className={styles.label}>
                            Hermes MCP Bağlantı Ayarı (Hazır Kopyalanabilir)
                        </span>
                        <button
                            type="button"
                            className={styles.copyBtn}
                            onClick={() => copyText("mcp", mcpConfigSnippet)}
                        >
                            {copiedField === "mcp" ? "Kopyalandı!" : "Ayarı Kopyala"}
                        </button>
                    </div>
                    <pre className={styles.codeBlock}>{mcpConfigSnippet}</pre>
                </section>
            )}

            <div className={styles.grid}>
                {/* Sol: Kart Oluşturma */}
                <section className={styles.card}>
                    <div className={styles.cardHeader}>
                        <h2 className={styles.cardTitle}>Yeni Erişim Kartı Oluştur</h2>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.field}>
                            <label htmlFor="agent-label" className={styles.label}>
                                Kart Adı
                            </label>
                            <input
                                id="agent-label"
                                type="text"
                                className={styles.input}
                                value={label}
                                onChange={(e) => setLabel(e.target.value)}
                                placeholder="Örn: Hermes - Ana Asistan"
                                maxLength={80}
                            />
                        </div>

                        <div className={styles.field}>
                            <label htmlFor="agent-ttl" className={styles.label}>
                                Geçerlilik Süresi
                            </label>
                            <CustomSelect
                                id="agent-ttl"
                                options={TTL_OPTIONS}
                                value={String(expiresInDays)}
                                onChange={(val) => setExpiresInDays(Number(val))}
                                ariaLabel="Geçerlilik süresi"
                                menuMinWidth={160}
                            />
                        </div>
                    </div>

                    <div className={styles.scopeHeader}>
                        <span className={styles.label}>Erişim İzinleri (Silme Kapalıdır)</span>
                        <div className={styles.presetButtons}>
                            <button
                                type="button"
                                className={styles.presetBtn}
                                onClick={selectAllScopes}
                            >
                                Tümünü Seç
                            </button>
                            <button
                                type="button"
                                className={styles.presetBtn}
                                onClick={selectReadOnlyScopes}
                            >
                                Sadece Okuma
                            </button>
                        </div>
                    </div>

                    <div className={styles.scopeList}>
                        <span className={styles.sectionDivider}>Dashboard Kartları</span>
                        {renderScopeRows(
                            DASHBOARD_SCOPE_GROUPS,
                            selectedScopes,
                            setSelectedScopes
                        )}
                        <span className={styles.sectionDivider}>
                            İş Modülleri (Projeler, Teklifler, Sözleşmeler, Finans)
                        </span>
                        {renderScopeRows(
                            WORKSPACE_SCOPE_GROUPS,
                            selectedScopes,
                            setSelectedScopes
                        )}
                    </div>

                    <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={handleCreateToken}
                        disabled={!adminConfigured || isCreating || loading}
                    >
                        {isCreating
                            ? "Kart oluşturuluyor..."
                            : "Hermes Erişim Kartı Oluştur"}
                    </button>
                </section>

                {/* Sağ: Mevcut Kartlar + Canlı İzin Düzenleme */}
                <section className={styles.card}>
                    <div className={styles.cardHeader}>
                        <h2 className={styles.cardTitle}>
                            Mevcut Kartlar ({tokens.length})
                        </h2>
                        <button
                            type="button"
                            className={styles.refreshBtn}
                            onClick={fetchAll}
                            disabled={loading}
                        >
                            Yenile
                        </button>
                    </div>

                    <p className={styles.cardHint}>
                        Aktif bir kartta <strong>İzinleri Düzenle</strong> diyerek Hermes&apos;teki
                        anahtarı değiştirmeden yeni sayfalara izin açıp kapatabilirsiniz.
                    </p>

                    {loading ? (
                        <p className={styles.emptyState}>Yükleniyor...</p>
                    ) : tokens.length === 0 ? (
                        <p className={styles.emptyState}>
                            Henüz oluşturulmuş bir Hermes erişim kartı yok.
                        </p>
                    ) : (
                        <div className={styles.tokenList}>
                            {tokens.map((tok) => {
                                const isEditing = editingTokenId === tok.id;
                                return (
                                    <div key={tok.id} className={styles.tokenItem}>
                                        <div className={styles.tokenItemTop}>
                                            <div className={styles.tokenItemTitle}>
                                                <span>{tok.label}</span>
                                                <span
                                                    className={
                                                        tok.status === "active"
                                                            ? styles.statusActive
                                                            : styles.statusRevoked
                                                    }
                                                >
                                                    {tok.status === "active"
                                                        ? "Aktif"
                                                        : "İptal Edildi"}
                                                </span>
                                            </div>

                                            <div className={styles.tokenActions}>
                                                {tok.status === "active" && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            className={styles.editBtn}
                                                            onClick={() =>
                                                                isEditing
                                                                    ? setEditingTokenId(null)
                                                                    : startEditingToken(tok)
                                                            }
                                                        >
                                                            {isEditing ? "Vazgeç" : "İzinleri Düzenle"}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className={styles.revokeBtn}
                                                            onClick={() => handleRevoke(tok.id)}
                                                            disabled={revokingId === tok.id}
                                                        >
                                                            {revokingId === tok.id
                                                                ? "İptal ediliyor..."
                                                                : "İptal Et"}
                                                        </button>
                                                    </>
                                                )}
                                                <button
                                                    type="button"
                                                    className={styles.revokeBtn}
                                                    onClick={() => handleDeleteToken(tok)}
                                                    disabled={deletingId === tok.id}
                                                    title="Kartı kalıcı olarak sil"
                                                >
                                                    {deletingId === tok.id ? "Siliniyor..." : "Sil"}
                                                </button>
                                            </div>
                                        </div>

                                        <div className={styles.tokenMeta}>
                                            <span>Kart: {tok.tokenPrefix}</span>
                                            <span>İstek: {tok.requestCount}</span>
                                            <span>
                                                Son kullanım: {formatDateTime(tok.lastUsedAt)}
                                            </span>
                                            <span>Bitiş: {formatDateTime(tok.expiresAt)}</span>
                                        </div>

                                        {!isEditing ? (
                                            <div className={styles.scopePillList}>
                                                {tok.scopes.map((scope) => (
                                                    <span key={scope} className={styles.scopePill}>
                                                        {SCOPE_DISPLAY_LABELS[scope] || scope}
                                                    </span>
                                                ))}
                                            </div>
                                        ) : (
                                            <div className={styles.inlineEditor}>
                                                <div className={styles.scopeHeader}>
                                                    <span className={styles.label}>
                                                        Bu kartın izinlerini seçin:
                                                    </span>
                                                    <div className={styles.presetButtons}>
                                                        <button
                                                            type="button"
                                                            className={styles.presetBtn}
                                                            onClick={() =>
                                                                setEditingScopes(
                                                                    new Set(AGENT_SCOPES)
                                                                )
                                                            }
                                                        >
                                                            Tümünü Aç
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className={styles.presetBtn}
                                                            onClick={() =>
                                                                setEditingScopes(
                                                                    new Set(
                                                                        AGENT_SCOPES.filter(
                                                                            (s) =>
                                                                                s !==
                                                                                "finance:write"
                                                                        )
                                                                    )
                                                                )
                                                            }
                                                        >
                                                            Finans Sadece Oku
                                                        </button>
                                                    </div>
                                                </div>
                                                <div className={styles.scopeList}>
                                                    {renderScopeRows(
                                                        ALL_SCOPE_GROUPS,
                                                        editingScopes,
                                                        setEditingScopes
                                                    )}
                                                </div>
                                                <div className={styles.inlineEditorActions}>
                                                    <button
                                                        type="button"
                                                        className={styles.presetBtn}
                                                        onClick={() => setEditingTokenId(null)}
                                                    >
                                                        Vazgeç
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={styles.saveSmallBtn}
                                                        onClick={() =>
                                                            handleSaveTokenScopes(tok.id)
                                                        }
                                                        disabled={isSavingScopes}
                                                    >
                                                        {isSavingScopes
                                                            ? "Kaydediliyor..."
                                                            : "İzinleri Kaydet"}
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            </div>

            {/* Alt: Otomatik Yedekler + Hermes İşlem Günlüğü */}
            <div className={styles.bottomGrid}>
                <section className={styles.card}>
                    <div className={styles.cardHeader}>
                        <div>
                            <h2 className={styles.cardTitle}>
                                Otomatik Yedekler (Geri Al)
                            </h2>
                            <p className={styles.cardHint}>
                                Hermes bir proje, finans kaydı, sözleşme, fiyat teklifi veya
                                maliyet planını güncellemeden hemen önce alınan otomatik yedekler.
                            </p>
                        </div>
                        <button
                            type="button"
                            className={styles.refreshBtn}
                            onClick={fetchAll}
                            disabled={loading}
                        >
                            Yenile
                        </button>
                    </div>

                    {loading ? (
                        <p className={styles.emptyState}>Yedekler yükleniyor...</p>
                    ) : revisions.length === 0 ? (
                        <p className={styles.emptyState}>
                            Henüz otomatik yedek alınmış bir güncelleme yok.
                        </p>
                    ) : (
                        <div className={styles.logList}>
                            {revisions.map((rev) => (
                                <div key={rev.id} className={styles.logItem}>
                                    <div className={styles.tokenItemTop}>
                                        <div className={styles.logTop}>
                                            <span>
                                                <strong>
                                                    {ENTITY_TYPE_LABELS[rev.entityType]}
                                                </strong>{" "}
                                                &middot; {formatDateTime(rev.createdAt)}
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            className={styles.restoreBtn}
                                            onClick={() => handleRestoreRevision(rev)}
                                            disabled={restoringId === rev.id}
                                        >
                                            {restoringId === rev.id
                                                ? "Geri yükleniyor..."
                                                : "Eski Haline Geri Al"}
                                        </button>
                                    </div>
                                    <div className={styles.logSummary}>
                                        <strong>{rev.title}</strong> — {rev.summary}
                                    </div>
                                    {rev.restoredAt && (
                                        <div className={styles.logTop}>
                                            <span>
                                                Geri yüklendi: {formatDateTime(rev.restoredAt)}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                <section className={styles.card}>
                    <div className={styles.cardHeader}>
                        <div>
                            <h2 className={styles.cardTitle}>
                                Hermes İşlem Günlüğü (Kayıt Defteri)
                            </h2>
                            <p className={styles.cardHint}>
                                Hermes&apos;in tüm sayfalarda eklediği veya güncellediği
                                kayıtların tam geçmişi.
                            </p>
                        </div>
                        <button
                            type="button"
                            className={styles.refreshBtn}
                            onClick={fetchAll}
                            disabled={loading}
                        >
                            Yenile
                        </button>
                    </div>

                    {loading ? (
                        <p className={styles.emptyState}>Kayıtlar yükleniyor...</p>
                    ) : logs.length === 0 ? (
                        <p className={styles.emptyState}>
                            Hermes henüz bir yazma veya güncelleme işlemi yapmadı.
                        </p>
                    ) : (
                        <div className={styles.logList}>
                            {logs.map((log) => (
                                <div key={log.id} className={styles.logItem}>
                                    <div className={styles.logTop}>
                                        <span>
                                            <strong>{log.tokenLabel}</strong> &middot; {log.action}
                                        </span>
                                        <span>{formatDateTime(log.createdAt)}</span>
                                    </div>
                                    <div className={styles.logSummary}>{log.summary}</div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
