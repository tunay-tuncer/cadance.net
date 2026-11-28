"use client";

import { useEffect, useRef, useState } from "react";
import { pdf } from "@react-pdf/renderer";
import { TbFileTypePdf } from "react-icons/tb";
import { MyDocument } from "./invoicePDF";
import { InvoiceData } from "../../types/invoice";
import styles from "./InvoiceViewer.module.css";

interface InvoiceViewerProps {
    data: InvoiceData;
    isPendingUpdate?: boolean;
}

export default function InvoiceViewer({ data, isPendingUpdate = false }: InvoiceViewerProps) {
    // Double-buffered blob URLs so the active iframe stays untouched while the next PDF renders off-screen
    const [slotUrls, setSlotUrls] = useState<[string | null, string | null]>([null, null]);
    const [activeSlot, setActiveSlot] = useState<0 | 1>(0);
    const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(false);
    const [isGenerating, setIsGenerating] = useState<boolean>(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const activeSlotRef = useRef<0 | 1>(0);
    const slotUrlsRef = useRef<[string | null, string | null]>([null, null]);
    const renderVersionRef = useRef<number>(0);
    const pendingSwapRef = useRef<{ slot: 0 | 1; version: number } | null>(null);
    const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const hasLoadedOnceRef = useRef<boolean>(false);

    useEffect(() => {
        activeSlotRef.current = activeSlot;
    }, [activeSlot]);

    useEffect(() => {
        hasLoadedOnceRef.current = hasLoadedOnce;
    }, [hasLoadedOnce]);

    // Clean up blob URLs and timers on unmount
    useEffect(() => {
        return () => {
            if (swapTimerRef.current) {
                clearTimeout(swapTimerRef.current);
            }
            slotUrlsRef.current.forEach((url) => {
                if (url) URL.revokeObjectURL(url);
            });
        };
    }, []);

    // Generate PDF blob whenever debounced data updates, and load into the standby iframe
    useEffect(() => {
        let cancelled = false;
        const version = ++renderVersionRef.current;

        const generatePdf = async () => {
            setIsGenerating(true);
            setErrorMessage(null);

            try {
                const blob = await pdf(<MyDocument data={data} />).toBlob();
                if (cancelled || version !== renderVersionRef.current) {
                    return;
                }

                const nextUrl = URL.createObjectURL(blob);
                const targetSlot: 0 | 1 = hasLoadedOnceRef.current
                    ? activeSlotRef.current === 0
                        ? 1
                        : 0
                    : 0;

                if (swapTimerRef.current) {
                    clearTimeout(swapTimerRef.current);
                    swapTimerRef.current = null;
                }

                // Revoke any previous blob URL occupying the target standby slot
                const previousSlotUrl = slotUrlsRef.current[targetSlot];
                if (previousSlotUrl) {
                    URL.revokeObjectURL(previousSlotUrl);
                }

                const nextSlots: [string | null, string | null] = [...slotUrlsRef.current] as [
                    string | null,
                    string | null,
                ];
                nextSlots[targetSlot] = nextUrl;
                slotUrlsRef.current = nextSlots;
                pendingSwapRef.current = { slot: targetSlot, version };
                setSlotUrls(nextSlots);

                // Fallback timer in case a browser/plugin suppresses iframe onLoad for blob PDFs
                swapTimerRef.current = setTimeout(() => {
                    if (
                        !pendingSwapRef.current ||
                        pendingSwapRef.current.slot !== targetSlot ||
                        pendingSwapRef.current.version !== renderVersionRef.current
                    ) {
                        return;
                    }
                    pendingSwapRef.current = null;
                    activeSlotRef.current = targetSlot;
                    setActiveSlot(targetSlot);
                    if (!hasLoadedOnceRef.current) {
                        hasLoadedOnceRef.current = true;
                        setHasLoadedOnce(true);
                    }
                    setIsGenerating(false);
                }, 1200);
            } catch (err) {
                if (cancelled || version !== renderVersionRef.current) return;
                console.error("PDF oluşturma hatası:", err);
                setErrorMessage("PDF önizleme oluşturulurken bir hata oluştu.");
                setIsGenerating(false);
            }
        };

        generatePdf();

        return () => {
            cancelled = true;
        };
    }, [data]);

    const handleIframeLoad = (slot: 0 | 1) => {
        const pending = pendingSwapRef.current;
        if (!pending || pending.slot !== slot || pending.version !== renderVersionRef.current) {
            return;
        }

        if (swapTimerRef.current) {
            clearTimeout(swapTimerRef.current);
        }

        // Brief settle delay so the browser's PDF plugin paints the page before revealing the standby iframe
        swapTimerRef.current = setTimeout(() => {
            if (
                !pendingSwapRef.current ||
                pendingSwapRef.current.slot !== slot ||
                pendingSwapRef.current.version !== renderVersionRef.current
            ) {
                return;
            }

            pendingSwapRef.current = null;
            activeSlotRef.current = slot;
            setActiveSlot(slot);
            if (!hasLoadedOnceRef.current) {
                hasLoadedOnceRef.current = true;
                setHasLoadedOnce(true);
            }
            setIsGenerating(false);
        }, 180);
    };

    const showUpdatingBadge = isPendingUpdate || isGenerating;

    return (
        <div className={styles.viewerCard}>
            <div className={styles.headerArea}>
                <div className={styles.titleWrapper}>
                    <TbFileTypePdf className={styles.headerIcon} />
                    <h2 className={styles.sectionTitle}>PDF Önizleme</h2>
                </div>
                <div className={styles.headerBadges}>
                    {showUpdatingBadge && hasLoadedOnce && (
                        <span className={styles.updatingBadge} role="status" aria-live="polite">
                            <span className={styles.updatingDot} aria-hidden="true" />
                            Güncelleniyor...
                        </span>
                    )}
                    <span className={styles.badge}>A4 Formatı</span>
                </div>
            </div>

            <div className={styles.viewerBody}>
                {slotUrls[0] && (
                    <iframe
                        src={slotUrls[0]}
                        title="PDF Önizleme"
                        onLoad={() => handleIframeLoad(0)}
                        className={`${styles.pdfIframe} ${
                            hasLoadedOnce && activeSlot === 0
                                ? styles.pdfIframeActive
                                : styles.pdfIframeStandby
                        }`}
                    />
                )}
                {slotUrls[1] && (
                    <iframe
                        src={slotUrls[1]}
                        title="PDF Önizleme"
                        onLoad={() => handleIframeLoad(1)}
                        className={`${styles.pdfIframe} ${
                            hasLoadedOnce && activeSlot === 1
                                ? styles.pdfIframeActive
                                : styles.pdfIframeStandby
                        }`}
                    />
                )}

                {!hasLoadedOnce && !errorMessage && (
                    <div className={styles.initialLoadingOverlay}>
                        <div className={styles.spinner} />
                        <p className={styles.loadingText}>PDF önizleme hazırlanıyor...</p>
                    </div>
                )}

                {errorMessage && (
                    <div className={styles.initialLoadingOverlay}>
                        <p className={styles.errorText}>{errorMessage}</p>
                    </div>
                )}
            </div>
        </div>
    );
}
