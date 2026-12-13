"use client";

import { useEffect, useRef, useState } from "react";
import { pdf } from "@react-pdf/renderer";
import {
  TbFileTypePdf,
  TbDeviceFloppy,
  TbDownload,
  TbFileText,
  TbExternalLink,
  TbCheck,
  TbAlertTriangle,
} from "react-icons/tb";
import { RenovationContractData } from "@/types/contract";
import { ContractPDFDocument } from "./ContractPDF";
import styles from "./ContractViewer.module.css";

interface ContractViewerProps {
  data: RenovationContractData;
  isPendingUpdate?: boolean;
  canExport: boolean;
  installmentTotalPercent: number;
  isSaving: boolean;
  saveSuccess: boolean;
  isDownloadingPdf: boolean;
  isExportingDocs: boolean;
  googleDocUrl?: string;
  onSave: () => void;
  onDownloadPdf: () => void;
  onExportGoogleDocs: () => void;
}

export default function ContractViewer({
  data,
  isPendingUpdate = false,
  canExport,
  installmentTotalPercent,
  isSaving,
  saveSuccess,
  isDownloadingPdf,
  isExportingDocs,
  googleDocUrl,
  onSave,
  onDownloadPdf,
  onExportGoogleDocs,
}: ContractViewerProps) {
  // Double-buffered blob URLs identical to InvoiceViewer for zero-flicker live updates
  const [slotUrls, setSlotUrls] = useState<[string | null, string | null]>([
    null,
    null,
  ]);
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

  useEffect(() => {
    let cancelled = false;
    const version = ++renderVersionRef.current;

    const generatePdf = async () => {
      setIsGenerating(true);
      setErrorMessage(null);

      try {
        const blob = await pdf(<ContractPDFDocument data={data} />).toBlob();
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

        const previousSlotUrl = slotUrlsRef.current[targetSlot];
        if (previousSlotUrl) {
          URL.revokeObjectURL(previousSlotUrl);
        }

        const nextSlots: [string | null, string | null] = [
          ...slotUrlsRef.current,
        ] as [string | null, string | null];
        nextSlots[targetSlot] = nextUrl;
        slotUrlsRef.current = nextSlots;
        pendingSwapRef.current = { slot: targetSlot, version };
        setSlotUrls(nextSlots);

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
        console.error("Sözleşme PDF oluşturma hatası:", err);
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
    if (
      !pending ||
      pending.slot !== slot ||
      pending.version !== renderVersionRef.current
    ) {
      return;
    }

    if (swapTimerRef.current) {
      clearTimeout(swapTimerRef.current);
    }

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
      {/* TOP ACTION BAR: SAVE, PDF DOWNLOAD, GOOGLE DOCS */}
      <div className={styles.headerArea}>
        <div className={styles.titleWrapper}>
          <TbFileTypePdf className={styles.headerIcon} />
          <h2 className={styles.sectionTitle}>Canlı PDF Önizleme</h2>
          {showUpdatingBadge && hasLoadedOnce && (
            <span
              className={styles.updatingBadge}
              role="status"
              aria-live="polite"
            >
              <span className={styles.updatingDot} aria-hidden="true" />
              Güncelleniyor...
            </span>
          )}
        </div>

        <div className={styles.headerRight}>
          {/* 1. Kaydet */}
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving}
            className={`${styles.actionBtn} ${
              saveSuccess ? styles.btnSaveSuccess : styles.btnSave
            }`}
            title="Sözleşmeyi Firestore'a kaydet"
          >
            {saveSuccess ? (
              <>
                <TbCheck size={15} />
                <span>Kaydedildi</span>
              </>
            ) : (
              <>
                <TbDeviceFloppy size={15} />
                <span>{isSaving ? "Kaydediliyor..." : "Kaydet"}</span>
              </>
            )}
          </button>

          {/* 2. PDF İndir */}
          <button
            type="button"
            onClick={onDownloadPdf}
            disabled={!canExport || isDownloadingPdf}
            className={`${styles.actionBtn} ${styles.btnPdf}`}
            title={
              canExport
                ? `${data.contractName || "Sözleşme"}.pdf olarak indir`
                : "Ödeme dilimleri toplamı %100 olmalıdır"
            }
          >
            {isDownloadingPdf ? (
              <span className={styles.miniSpinner} />
            ) : (
              <TbDownload size={15} />
            )}
            <span>PDF İndir</span>
          </button>

          {/* 3. Google Docs Oluştur / Güncelle */}
          <button
            type="button"
            onClick={onExportGoogleDocs}
            disabled={!canExport || isExportingDocs}
            className={`${styles.actionBtn} ${styles.btnGoogleDocs}`}
            title={
              !canExport
                ? "Ödeme dilimleri toplamı %100 olmalıdır"
                : googleDocUrl
                  ? "Bağlı Google Dokümanını güncelle"
                  : "Google Drive üzerinde Google Dokümanı olarak oluştur"
            }
          >
            {isExportingDocs ? (
              <span className={styles.miniSpinner} />
            ) : (
              <TbFileText size={15} />
            )}
            <span>
              {isExportingDocs
                ? "Oluşturuluyor..."
                : googleDocUrl
                  ? "Google Docs Güncelle"
                  : "Google Docs Oluştur"}
            </span>
          </button>

          {/* Open existing Google Doc button */}
          {googleDocUrl && (
            <a
              href={googleDocUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`${styles.actionBtn} ${styles.btnOpenDoc}`}
              title="Oluşturulan sözleşmeyi Google Docs'ta aç"
            >
              <TbExternalLink size={15} />
              <span>Google Docs&apos;ta Aç</span>
            </a>
          )}
        </div>
      </div>

      {!canExport && (
        <div className={styles.invalidBanner} role="alert">
          <TbAlertTriangle size={16} />
          <span>
            Ödeme dilimleri toplamı şu an %{installmentTotalPercent}. PDF İndir
            ve Google Docs dışa aktarımı için toplam tam %100 olmalıdır.
          </span>
        </div>
      )}

      <div className={styles.viewerBody}>
        {slotUrls[0] && (
          <iframe
            src={slotUrls[0]}
            title="Sözleşme PDF Önizleme"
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
            title="Sözleşme PDF Önizleme"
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
            <p className={styles.loadingText}>
              Sözleşme PDF önizlemesi hazırlanıyor...
            </p>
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
