import type { Row, Sheet, SheetData } from "write-excel-file/browser";
import { InvoiceWorkItem } from "@/lib/fireabase/invoiceWorkItemService";
import {
    clearCachedDriveAccessToken,
    getGoogleDriveAccessToken,
    hasCachedGoogleDriveAccessToken,
} from "@/lib/google/driveAuth";
import {
    calculateCalculationTotals,
    calculateProfitPricesExplicit,
} from "./calculatorMath";

export interface CalculatorExportInput {
    projectId?: string;
    calculationId?: string | null;
    projectName: string;
    calculationName: string;
    workItems: InvoiceWorkItem[];
    targetProfit: number;
    isProjectBilled: boolean;
    useGrossUp: boolean;
    roundUpStep?: number;
    agreedPayment?: number;
}

export type SpreadsheetExportMode = "full" | "clientOnly";

export interface GoogleSheetsExportResult {
    id: string;
    name: string;
    url: string;
    popupOpened: boolean;
    wasUpdated: boolean;
}

export interface GoogleSheetsExportOptions {
    mode?: SpreadsheetExportMode;
    existingFileId?: string;
    forceCreateNew?: boolean;
}

const CURRENCY_FORMAT = '#,##0 "₺"';
const PERCENT_FORMAT = '0"%"';
const XLSX_MIME =
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const GOOGLE_SHEETS_MIME = "application/vnd.google-apps.spreadsheet";

const sanitizeFileName = (raw: string): string => {
    const cleaned = raw
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    return cleaned || "teklif-hesabi";
};

const getExportDateStrings = () => {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, "0");
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const year = now.getFullYear();
    return {
        display: `${day}.${month}.${year}`,
        iso: `${year}-${month}-${day}`,
    };
};

const buildExportRowsData = (input: CalculatorExportInput) => {
    const {
        workItems,
        targetProfit,
        isProjectBilled,
        useGrossUp,
        roundUpStep = 0,
        agreedPayment = 0,
    } = input;

    const totals = calculateCalculationTotals(
        workItems,
        targetProfit,
        isProjectBilled,
        useGrossUp,
        roundUpStep
    );
    const profitMap = calculateProfitPricesExplicit(
        workItems,
        targetProfit,
        isProjectBilled,
        useGrossUp,
        roundUpStep
    );

    const billableCost = totals.billableCost;

    const rows = workItems.map((item, index) => {
        const detail = profitMap.get(item.id || String(index));
        const isConsultingFee = Boolean(item.isConsultingFee);
        // For consulting fees, third-party raw cost is 0 (the fee itself is studio margin),
        // so Excel/Sheets SUM(Ham Maliyet) + SUM(Kâr & Vergi Payı) === SUM(Kârlı Fiyat)
        const rawCost = isConsultingFee ? 0 : Number(item.rawCost) || 0;
        const profitShare = detail?.profitShare ?? (isConsultingFee ? Number(item.rawCost) || 0 : 0);
        const profitPrice = detail?.profitPrice ?? (Number(item.rawCost) || 0);
        const profitPercentNum = isConsultingFee ? 0 : detail ? Number(detail.profitPercent) || 0 : 0;

        return {
            number: item.number || String(index + 1).padStart(2, "0"),
            name: item.name || "",
            description: item.description || "",
            rawCost,
            profitShare,
            profitPrice,
            profitPercentNum,
            isConsultingFee,
            billableLabel: isConsultingFee
                ? "Mimari Danışmanlık (Kârdan Düşülür)"
                : item.canBeBilled
                    ? "Faturalı (Şirketi Var)"
                    : isProjectBilled
                        ? "Faturasız (Şirketi Yok • +%25 Vergi)"
                        : "Faturasız (Şirketi Yok)",
        };
    });

    const summaryItems: Array<{
        label: string;
        value: number;
        highlight?: boolean;
    }> = [
        { label: "Toplam Ham Maliyet (İş Kalemleri)", value: totals.totalRawCost },
        { label: "Faturalı Maliyet", value: billableCost },
        { label: "Faturasız Maliyet", value: totals.nonBillableCost },
        { label: "Hedef Net Kâr", value: targetProfit },
    ];

    if (totals.consultingFeeTotal > 0) {
        summaryItems.push({
            label: "Mimari Danışmanlık Ücreti (Kâr Dahil)",
            value: totals.consultingFeeTotal,
        });
        summaryItems.push({
            label: "İş Kalemlerine Dağıtılan Kâr & Vergi",
            value: totals.distributableProfit,
        });
    }

    if (isProjectBilled) {
        summaryItems.push({ label: "Toplam Vergi Payı (%25)", value: totals.totalTaxAmount });
        if (totals.nonBillableCost > 0) {
            summaryItems.push({
                label: "Faturasız Vergi Telafisi (%25)",
                value: totals.nonBillableTaxCompensation,
            });
        }
        summaryItems.push({
            label: "Toplam Marj (Danışmanlık + Dağıtılan)",
            value: totals.effectiveProfit,
        });
    }

    if (totals.roundingExtra > 0 && roundUpStep > 0) {
        summaryItems.push({
            label: `Yukarı Yuvarlama Farkı (₺${roundUpStep.toLocaleString("tr-TR")})`,
            value: totals.roundingExtra,
        });
        if (isProjectBilled && totals.roundingTax > 0) {
            summaryItems.push({
                label: "Yuvarlama Vergisi (%25)",
                value: totals.roundingTax,
            });
        }
        summaryItems.push({
            label: "Yuvarlama Sonrası Net Kâr",
            value: totals.netProfitAfterRounding,
        });
    } else if (totals.consultingFeeTotal > 0) {
        summaryItems.push({
            label: "Tahmini Net Kâr",
            value: totals.netProfitAfterRounding,
        });
    }

    summaryItems.push({
        label: "Müşteriye Sunulacak Kârlı Toplam Tutar",
        value: totals.totalOfferedPrice,
        highlight: true,
    });

    if (agreedPayment > 0) {
        summaryItems.push({ label: "Anlaşılan Tutar", value: agreedPayment });
        summaryItems.push({
            label: "Tahmini Net Kalan (Anlaşılan - Ham Maliyet)",
            value: agreedPayment - totals.totalRawCost,
        });
    }

    return { rows, totals, summaryItems };
};

const buildWorkbookSheets = (
    input: CalculatorExportInput,
    mode: SpreadsheetExportMode = "full"
): { sheets: Sheet<Blob>[]; baseName: string; stableSheetName: string } => {
    const { display: dateDisplay, iso: dateIso } = getExportDateStrings();
    const { rows, summaryItems } = buildExportRowsData(input);

    const calcTitle = input.calculationName.trim() || "Maliyet Hesabı";
    const roundUpText =
        input.roundUpStep && input.roundUpStep > 0
            ? `   |   Yukarı Yuvarlama: ₺${input.roundUpStep.toLocaleString("tr-TR")}`
            : "";
    const billingSummary = input.isProjectBilled
        ? `Faturalı Proje (+%25 Vergi)${input.useGrossUp ? " • Tam Net Koruma (Brütleştir) Aktif" : ""}${roundUpText}`
        : `Faturasız Proje (%0 Vergi)${roundUpText}`;

    const headerStyle = {
        fontWeight: "bold" as const,
        textColor: "#FFFFFF",
        backgroundColor: "#0F172A",
        borderColor: "#1E293B",
        borderStyle: "thin" as const,
        alignVertical: "center" as const,
        height: 26,
    };

    const firstDataRow = 6; // 1-indexed spreadsheet row where work items begin
    const lastDataRow = firstDataRow + rows.length - 1;
    const hasRows = rows.length > 0;

    // =========================================================================
    // SHEET 1: INTERNAL COST & MARGIN CALCULATION
    // =========================================================================
    const internalSheetData: SheetData = [
        [
            {
                value: "CADANCE — TEKLİF MALİYET HESABI",
                type: String,
                columnSpan: 8,
                fontWeight: "bold",
                fontSize: 13,
                textColor: "#FFFFFF",
                backgroundColor: "#1D4ED8",
                align: "left",
                alignVertical: "center",
                height: 30,
            },
            null,
            null,
            null,
            null,
            null,
            null,
            null,
        ],
        [
            {
                value: `Proje: ${input.projectName || "—"}   |   Hesap: ${calcTitle}   |   Tarih: ${dateDisplay}`,
                type: String,
                columnSpan: 8,
                fontWeight: "bold",
                fontSize: 10,
                textColor: "#1E293B",
                backgroundColor: "#F1F5F9",
                alignVertical: "center",
                height: 22,
            },
            null,
            null,
            null,
            null,
            null,
            null,
            null,
        ],
        [
            {
                value: `Durum: ${billingSummary}   |   Kalem Sayısı: ${rows.length}`,
                type: String,
                columnSpan: 8,
                fontSize: 9,
                textColor: "#475569",
                backgroundColor: "#F8FAFC",
                alignVertical: "center",
                height: 20,
            },
            null,
            null,
            null,
            null,
            null,
            null,
            null,
        ],
        [],
        [
            { value: "No", type: String, ...headerStyle, align: "center" },
            { value: "İş / Kalem Adı", type: String, ...headerStyle, align: "left" },
            { value: "Açıklama & Notlar", type: String, ...headerStyle, align: "left" },
            { value: "Ham Maliyet (₺)", type: String, ...headerStyle, align: "right" },
            { value: "Kâr & Vergi Payı (₺)", type: String, ...headerStyle, align: "right" },
            { value: "Kârlı Fiyat (₺)", type: String, ...headerStyle, align: "right" },
            { value: "Kâr Oranı (%)", type: String, ...headerStyle, align: "right" },
            { value: "Faturalandırma Durumu", type: String, ...headerStyle, align: "center" },
        ],
    ];

    rows.forEach((row, idx) => {
        const bg = idx % 2 === 1 ? "#F8FAFC" : "#FFFFFF";
        const cellBase = {
            backgroundColor: bg,
            borderColor: "#E2E8F0",
            borderStyle: "thin" as const,
            alignVertical: "center" as const,
        };

        const excelRow: Row = [
            {
                value: row.number,
                type: String,
                ...cellBase,
                align: "center",
                fontWeight: "bold",
                textColor: "#475569",
            },
            {
                value: row.name,
                type: String,
                ...cellBase,
                fontWeight: "bold",
                textColor: "#0F172A",
                wrap: true,
            },
            {
                value: row.description || "—",
                type: String,
                ...cellBase,
                textColor: "#475569",
                wrap: true,
            },
            {
                value: row.rawCost,
                type: Number,
                format: CURRENCY_FORMAT,
                ...cellBase,
                align: "right",
                textColor: "#1D4ED8",
                fontWeight: "bold",
            },
            {
                value: row.profitShare,
                type: Number,
                format: CURRENCY_FORMAT,
                ...cellBase,
                align: "right",
                textColor: "#047857",
            },
            {
                value: row.profitPrice,
                type: Number,
                format: CURRENCY_FORMAT,
                ...cellBase,
                align: "right",
                textColor: "#047857",
                fontWeight: "bold",
            },
            {
                value: row.profitPercentNum,
                type: Number,
                format: PERCENT_FORMAT,
                ...cellBase,
                align: "right",
                textColor: "#334155",
            },
            {
                value: row.billableLabel,
                type: String,
                ...cellBase,
                align: "center",
                textColor: row.isConsultingFee
                    ? "#4338CA"
                    : row.billableLabel.startsWith("Faturalı")
                        ? "#15803D"
                        : "#B45309",
            },
        ];

        internalSheetData.push(excelRow);
    });

    const totalRowStyle = {
        fontWeight: "bold" as const,
        backgroundColor: "#EFF6FF",
        borderColor: "#BFDBFE",
        borderStyle: "thin" as const,
        alignVertical: "center" as const,
        height: 24,
    };

    internalSheetData.push([
        {
            value: "KALEMLER TOPLAMI",
            type: String,
            columnSpan: 3,
            ...totalRowStyle,
            align: "right",
            textColor: "#1E3A8A",
        },
        null,
        null,
        hasRows
            ? {
                  value: `SUM(D${firstDataRow}:D${lastDataRow})`,
                  type: "Formula",
                  format: CURRENCY_FORMAT,
                  ...totalRowStyle,
                  align: "right",
                  textColor: "#1D4ED8",
              }
            : {
                  value: 0,
                  type: Number,
                  format: CURRENCY_FORMAT,
                  ...totalRowStyle,
                  align: "right",
                  textColor: "#1D4ED8",
              },
        hasRows
            ? {
                  value: `SUM(E${firstDataRow}:E${lastDataRow})`,
                  type: "Formula",
                  format: CURRENCY_FORMAT,
                  ...totalRowStyle,
                  align: "right",
                  textColor: "#047857",
              }
            : {
                  value: 0,
                  type: Number,
                  format: CURRENCY_FORMAT,
                  ...totalRowStyle,
                  align: "right",
                  textColor: "#047857",
              },
        hasRows
            ? {
                  value: `SUM(F${firstDataRow}:F${lastDataRow})`,
                  type: "Formula",
                  format: CURRENCY_FORMAT,
                  ...totalRowStyle,
                  align: "right",
                  textColor: "#047857",
              }
            : {
                  value: 0,
                  type: Number,
                  format: CURRENCY_FORMAT,
                  ...totalRowStyle,
                  align: "right",
                  textColor: "#047857",
              },
        { value: "", type: String, ...totalRowStyle },
        { value: "", type: String, ...totalRowStyle },
    ]);

    internalSheetData.push([]);

    internalSheetData.push([
        {
            value: "FİNANSAL ÖZET",
            type: String,
            columnSpan: 4,
            fontWeight: "bold",
            textColor: "#FFFFFF",
            backgroundColor: "#0F172A",
            alignVertical: "center",
            height: 24,
        },
        null,
        null,
        null,
    ]);

    summaryItems.forEach((item) => {
        const isHighlight = Boolean(item.highlight);
        internalSheetData.push([
            {
                value: item.label,
                type: String,
                columnSpan: 3,
                fontWeight: isHighlight ? "bold" : undefined,
                textColor: isHighlight ? "#065F46" : "#334155",
                backgroundColor: isHighlight ? "#ECFDF5" : "#FFFFFF",
                borderColor: isHighlight ? "#6EE7B7" : "#E2E8F0",
                borderStyle: "thin",
                alignVertical: "center",
                height: isHighlight ? 24 : 20,
            },
            null,
            null,
            {
                value: item.value,
                type: Number,
                format: CURRENCY_FORMAT,
                fontWeight: "bold",
                textColor: isHighlight ? "#047857" : "#0F172A",
                backgroundColor: isHighlight ? "#ECFDF5" : "#FFFFFF",
                borderColor: isHighlight ? "#6EE7B7" : "#E2E8F0",
                borderStyle: "thin",
                align: "right",
                alignVertical: "center",
                height: isHighlight ? 24 : 20,
            },
        ]);
    });

    // =========================================================================
    // SHEET 2: CLIENT-FACING PROPOSAL (No raw cost, profit share, or tax breakdown)
    // =========================================================================
    const clientBillingNote = input.isProjectBilled
        ? "Belirtilen fiyatlara KDV dahil değildir (+ KDV eklenecektir)."
        : "Belirtilen tutarlar net teklif tutarlarıdır.";

    const clientSheetData: SheetData = [
        [
            {
                value: "CADANCE MİMARLIK — FİYAT TEKLİFİ",
                type: String,
                columnSpan: 4,
                fontWeight: "bold",
                fontSize: 13,
                textColor: "#FFFFFF",
                backgroundColor: "#1D4ED8",
                align: "left",
                alignVertical: "center",
                height: 30,
            },
            null,
            null,
            null,
        ],
        [
            {
                value: `Proje: ${input.projectName || "—"}   |   Teklif: ${calcTitle}   |   Tarih: ${dateDisplay}`,
                type: String,
                columnSpan: 4,
                fontWeight: "bold",
                fontSize: 10,
                textColor: "#1E293B",
                backgroundColor: "#F1F5F9",
                alignVertical: "center",
                height: 22,
            },
            null,
            null,
            null,
        ],
        [
            {
                value: clientBillingNote,
                type: String,
                columnSpan: 4,
                fontSize: 9,
                textColor: "#475569",
                backgroundColor: "#F8FAFC",
                alignVertical: "center",
                height: 20,
            },
            null,
            null,
            null,
        ],
        [],
        [
            { value: "No", type: String, ...headerStyle, align: "center" },
            { value: "Hizmet / Kalem", type: String, ...headerStyle, align: "left" },
            { value: "Açıklama", type: String, ...headerStyle, align: "left" },
            { value: "Tutar (₺)", type: String, ...headerStyle, align: "right" },
        ],
    ];

    rows.forEach((row, idx) => {
        const bg = idx % 2 === 1 ? "#F8FAFC" : "#FFFFFF";
        const cellBase = {
            backgroundColor: bg,
            borderColor: "#E2E8F0",
            borderStyle: "thin" as const,
            alignVertical: "center" as const,
        };

        clientSheetData.push([
            {
                value: row.number,
                type: String,
                ...cellBase,
                align: "center",
                fontWeight: "bold",
                textColor: "#475569",
            },
            {
                value: row.name,
                type: String,
                ...cellBase,
                fontWeight: "bold",
                textColor: "#0F172A",
                wrap: true,
            },
            {
                value: row.description || "—",
                type: String,
                ...cellBase,
                textColor: "#475569",
                wrap: true,
            },
            {
                value: row.profitPrice,
                type: Number,
                format: CURRENCY_FORMAT,
                ...cellBase,
                align: "right",
                textColor: "#0F172A",
                fontWeight: "bold",
            },
        ]);
    });

    const clientTotalStyle = {
        fontWeight: "bold" as const,
        backgroundColor: "#ECFDF5",
        borderColor: "#6EE7B7",
        borderStyle: "thin" as const,
        alignVertical: "center" as const,
        height: 26,
    };

    clientSheetData.push([
        {
            value: input.isProjectBilled ? "GENEL TOPLAM (+ KDV)" : "GENEL TOPLAM",
            type: String,
            columnSpan: 3,
            ...clientTotalStyle,
            align: "right",
            textColor: "#065F46",
        },
        null,
        null,
        hasRows
            ? {
                  value: `SUM(D${firstDataRow}:D${lastDataRow})`,
                  type: "Formula",
                  format: CURRENCY_FORMAT,
                  ...clientTotalStyle,
                  fontSize: 11,
                  align: "right",
                  textColor: "#047857",
              }
            : {
                  value: 0,
                  type: Number,
                  format: CURRENCY_FORMAT,
                  ...clientTotalStyle,
                  fontSize: 11,
                  align: "right",
                  textColor: "#047857",
              },
    ]);

    const internalSheet: Sheet<Blob> = {
        sheet: "İç Maliyet Hesabı",
        data: internalSheetData,
        stickyRowsCount: 5,
        columns: [
            { width: 8 },
            { width: 28 },
            { width: 42 },
            { width: 18 },
            { width: 20 },
            { width: 20 },
            { width: 15 },
            { width: 32 },
        ],
    };

    const clientSheet: Sheet<Blob> = {
        sheet: "Müşteri Teklifi",
        data: clientSheetData,
        stickyRowsCount: 5,
        columns: [
            { width: 8 },
            { width: 32 },
            { width: 52 },
            { width: 22 },
        ],
    };

    const suffix = mode === "clientOnly" ? "Müşteri Teklifi" : calcTitle;
    const stableSheetName = sanitizeFileName(
        mode === "clientOnly"
            ? `${input.projectName || "Proje"} - ${calcTitle} (Müşteri Teklifi)`
            : `${input.projectName || "Proje"} - ${calcTitle}`
    );
    const baseName = sanitizeFileName(
        `${input.projectName || "Proje"} - ${suffix} (${dateIso})`
    );

    const sheets = mode === "clientOnly" ? [clientSheet] : [internalSheet, clientSheet];
    return { sheets, baseName, stableSheetName };
};

/**
 * Generates and downloads a formatted 2-sheet Excel (.xlsx) workbook with live SUM formulas
 */
export async function exportCalculatorToExcel(
    input: CalculatorExportInput
): Promise<void> {
    const { default: writeXlsxFile } = await import("write-excel-file/browser");
    const { sheets, baseName } = buildWorkbookSheets(input, "full");
    await writeXlsxFile(sheets).toFile(`${baseName}.xlsx`);
}

const buildDriveAppProperties = (
    input: CalculatorExportInput,
    mode: SpreadsheetExportMode
): Record<string, string> => {
    const props: Record<string, string> = {
        cadanceExportMode: mode,
    };
    if (input.projectId) props.cadanceProjectId = input.projectId;
    if (input.calculationId) props.cadanceCalculationId = input.calculationId;
    return props;
};

const escapeDriveQueryValue = (val: string): string => {
    return val.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
};

/**
 * Searches Google Drive (scoped to files created by this app via `drive.file`)
 * for an existing non-trashed Google Sheet belonging to this calculation/mode
 * so we update it in-place instead of creating duplicates.
 */
const findExistingGoogleSheetId = async (
    accessToken: string,
    input: CalculatorExportInput,
    mode: SpreadsheetExportMode,
    stableSheetName: string
): Promise<string | undefined> => {
    const baseFilters = [
        `mimeType = '${GOOGLE_SHEETS_MIME}'`,
        "trashed = false",
    ];

    // 1. Most reliable match: exact calculationId + exportMode via appProperties
    if (input.calculationId) {
        const q = [
            ...baseFilters,
            `appProperties has { key='cadanceCalculationId' and value='${escapeDriveQueryValue(input.calculationId)}' }`,
            `appProperties has { key='cadanceExportMode' and value='${escapeDriveQueryValue(mode)}' }`,
        ].join(" and ");

        const res = await fetch(
            `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&orderBy=modifiedTime%20desc&pageSize=1&fields=files(id,name)`,
            {
                headers: { Authorization: `Bearer ${accessToken}` },
            }
        );

        if (res.ok) {
            const json = (await res.json()) as { files?: Array<{ id?: string }> };
            if (json.files?.[0]?.id) {
                return json.files[0].id;
            }
        }
    }

    // 2. Fallback match: exact stable file name (or legacy dated name starting with the same prefix)
    const escapedName = escapeDriveQueryValue(stableSheetName);
    const nameQ = [
        ...baseFilters,
        `(name = '${escapedName}' or name contains '${escapedName} (')`,
    ].join(" and ");

    const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(nameQ)}&orderBy=modifiedTime%20desc&pageSize=5&fields=files(id,name,appProperties)`,
        {
            headers: { Authorization: `Bearer ${accessToken}` },
        }
    );

    if (res.ok) {
        const json = (await res.json()) as {
            files?: Array<{
                id?: string;
                name?: string;
                appProperties?: Record<string, string>;
            }>;
        };
        const match = (json.files || []).find((file) => {
            if (!file.id) return false;
            const fileMode = file.appProperties?.cadanceExportMode;
            if (fileMode && fileMode !== mode) return false;
            return true;
        });
        if (match?.id) {
            return match.id;
        }
    }

    return undefined;
};

const uploadXlsxAsGoogleSheet = async (
    accessToken: string,
    title: string,
    xlsxBlob: Blob,
    appProperties: Record<string, string>,
    existingFileId?: string
): Promise<Response> => {
    const boundary = `cadance_xlsx_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const isUpdate = Boolean(existingFileId);

    // Include mimeType: GOOGLE_SHEETS_MIME on both POST and PATCH so Drive converts the .xlsx
    // stream into the native Google Sheet format in-place while preserving file ID & sharing permissions.
    const metadata = {
        name: title,
        mimeType: GOOGLE_SHEETS_MIME,
        appProperties,
    };

    const body = new Blob(
        [
            `--${boundary}\r\n`,
            "Content-Type: application/json; charset=UTF-8\r\n\r\n",
            JSON.stringify(metadata),
            `\r\n--${boundary}\r\n`,
            `Content-Type: ${XLSX_MIME}\r\n\r\n`,
            xlsxBlob,
            `\r\n--${boundary}--`,
        ],
        { type: `multipart/related; boundary=${boundary}` }
    );

    const endpoint = isUpdate
        ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId!)}?uploadType=multipart&fields=id,name,webViewLink`
        : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink";

    return fetch(endpoint, {
        method: isUpdate ? "PATCH" : "POST",
        headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body,
    });
};

const openGoogleSheetsLoadingTab = (): Window | null => {
    if (typeof window === "undefined") return null;
    try {
        const tab = window.open("", "_blank");
        if (!tab) return null;
        tab.document.open();
        tab.document.write(`<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<title>Google Sheets Hazırlanıyor...</title>
<style>
  body {
    margin: 0;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    background: #0d0d10;
    color: #f4f4f5;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  .spinner {
    width: 34px;
    height: 34px;
    border: 3px solid rgba(255,255,255,0.12);
    border-top-color: #10b981;
    border-radius: 50%;
    animation: spin 0.85s linear infinite;
  }
  .title { font-size: 15px; font-weight: 600; }
  .sub { font-size: 12px; color: #a1a1aa; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
</head>
<body>
  <div class="spinner"></div>
  <div class="title">Google Sheets dosyası hazırlanıyor...</div>
  <div class="sub">Yükleme tamamlandığında tablonuz otomatik olarak açılacaktır.</div>
</body>
</html>`);
        tab.document.close();
        return tab;
    } catch {
        return null;
    }
};

/**
 * Creates or updates a native Google Sheet in the user's Google Drive by uploading the
 * formatted .xlsx workbook (preserving sheets, styles, currency formats, and formulas).
 * When `existingFileId` is provided (and `forceCreateNew` is false), updates the exact
 * same Google Sheet in-place so the URL and sharing permissions stay unchanged.
 */
export async function exportCalculatorToGoogleSheets(
    input: CalculatorExportInput,
    options: GoogleSheetsExportOptions = {}
): Promise<GoogleSheetsExportResult> {
    const {
        mode = "full",
        existingFileId,
        forceCreateNew = false,
    } = options;

    // Pre-open a styled loading tab synchronously inside the click gesture when a cached
    // Drive token exists, so browsers never block the automatic redirect after the async upload.
    let pendingTab: Window | null = hasCachedGoogleDriveAccessToken()
        ? openGoogleSheetsLoadingTab()
        : null;

    const closePendingTab = () => {
        if (pendingTab && !pendingTab.closed) {
            try {
                pendingTab.close();
            } catch {
                // Ignore close failures
            }
        }
        pendingTab = null;
    };

    try {
        const { default: writeXlsxFile } = await import("write-excel-file/browser");
        const { sheets, stableSheetName } = buildWorkbookSheets(input, mode);
        const appProperties = buildDriveAppProperties(input, mode);

        // 1. Acquire Google Drive access token (uses cached token if still valid)
        let accessToken = await getGoogleDriveAccessToken(false);

        // 2. Build formatted .xlsx blob in memory
        const xlsxBlob = await writeXlsxFile(sheets).toBlob();

        // 3. Resolve existing Google Sheet ID (Firestore link first, then Drive lookup)
        let targetFileId = !forceCreateNew && existingFileId ? existingFileId : undefined;
        if (!forceCreateNew && !targetFileId) {
            try {
                targetFileId = await findExistingGoogleSheetId(
                    accessToken,
                    input,
                    mode,
                    stableSheetName
                );
            } catch {
                // Non-fatal; fall back to creating a new file if lookup fails
            }
        }
        let wasUpdated = Boolean(targetFileId);

        let response = await uploadXlsxAsGoogleSheet(
            accessToken,
            stableSheetName,
            xlsxBlob,
            appProperties,
            targetFileId
        );

        // Retry once with a fresh OAuth token if cached token expired (401)
        if (response.status === 401) {
            closePendingTab();
            clearCachedDriveAccessToken();
            accessToken = await getGoogleDriveAccessToken(true);
            if (!forceCreateNew && !targetFileId) {
                try {
                    targetFileId = await findExistingGoogleSheetId(
                        accessToken,
                        input,
                        mode,
                        stableSheetName
                    );
                    wasUpdated = Boolean(targetFileId);
                } catch {
                    // Ignore
                }
            }
            response = await uploadXlsxAsGoogleSheet(
                accessToken,
                stableSheetName,
                xlsxBlob,
                appProperties,
                targetFileId
            );
        }

        // If the previously linked Google Sheet was deleted from Drive (404), create a new one cleanly
        if (response.status === 404 && targetFileId) {
            targetFileId = undefined;
            wasUpdated = false;
            response = await uploadXlsxAsGoogleSheet(
                accessToken,
                stableSheetName,
                xlsxBlob,
                appProperties,
                undefined
            );
        }

        if (!response.ok) {
            let detail = "";
            try {
                const errJson = await response.json();
                detail = errJson?.error?.message || "";
            } catch {
                // Ignore JSON parse failures
            }

            if (response.status === 403) {
                throw new Error(
                    detail
                        ? `Google Drive erişim hatası (403): ${detail}`
                        : "Google Drive erişim izni reddedildi. Google Cloud Console'da Google Drive API ve drive.file yetkisinin etkin olduğunu kontrol edin."
                );
            }

            throw new Error(
                detail || `Google Sheets yüklemesi başarısız oldu (HTTP ${response.status}).`
            );
        }

        const data = (await response.json()) as {
            id?: string;
            name?: string;
            webViewLink?: string;
        };

        if (!data.id) {
            throw new Error("Google Sheets oluşturuldu ancak dosya kimliği alınamadı.");
        }

        const url =
            data.webViewLink || `https://docs.google.com/spreadsheets/d/${data.id}/edit`;

        let popupOpened = false;
        if (pendingTab && !pendingTab.closed) {
            try {
                pendingTab.opener = null;
                pendingTab.location.replace(url);
                popupOpened = true;
            } catch {
                closePendingTab();
            }
        }

        if (!popupOpened) {
            const win = window.open(url, "_blank", "noopener,noreferrer");
            popupOpened = Boolean(win);
        }

        return {
            id: data.id,
            name: data.name || stableSheetName,
            url,
            popupOpened,
            wasUpdated,
        };
    } catch (error) {
        closePendingTab();
        throw error;
    }
}

const escapeCsvCell = (val: string | number): string => {
    const str = String(val ?? "");
    if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
};

const buildPlainMatrix = (input: CalculatorExportInput): Array<Array<string | number>> => {
    const { display: dateDisplay } = getExportDateStrings();
    const { rows, totals, summaryItems } = buildExportRowsData(input);
    const calcTitle = input.calculationName.trim() || "Maliyet Hesabı";
    const billingLabel = input.isProjectBilled
        ? `Faturalı (+%25 Vergi)${input.useGrossUp ? " / Brütleştir Aktif" : ""}`
        : "Faturasız (%0 Vergi)";

    const matrix: Array<Array<string | number>> = [
        ["Proje", input.projectName || "—", "Hesap Adı", calcTitle, "Tarih", dateDisplay],
        ["Faturalandırma Durumu", billingLabel, "Kalem Sayısı", rows.length],
        [],
        [
            "No",
            "İş / Kalem Adı",
            "Açıklama & Notlar",
            "Ham Maliyet (₺)",
            "Kâr & Vergi Payı (₺)",
            "Kârlı Fiyat (₺)",
            "Kâr Oranı (%)",
            "Faturalandırma Durumu",
        ],
    ];

    rows.forEach((row) => {
        matrix.push([
            row.number,
            row.name,
            row.description || "—",
            row.rawCost,
            row.profitShare,
            row.profitPrice,
            `${row.profitPercentNum}%`,
            row.billableLabel,
        ]);
    });

    matrix.push([
        "",
        "",
        "KALEMLER TOPLAMI",
        totals.totalRawCost,
        totals.effectiveProfit + totals.roundingExtra,
        totals.totalOfferedPrice,
        "",
        "",
    ]);

    matrix.push([]);
    matrix.push(["FİNANSAL ÖZET", "Tutar (₺)"]);
    summaryItems.forEach((item) => {
        matrix.push([item.label, item.value]);
    });

    return matrix;
};

/**
 * Downloads a UTF-8 (with BOM) CSV file compatible with spreadsheet tools
 */
export function exportCalculatorToCsv(input: CalculatorExportInput): void {
    const { iso: dateIso } = getExportDateStrings();
    const matrix = buildPlainMatrix(input);
    const csvContent =
        "\uFEFF" +
        matrix.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");

    const calcTitle = input.calculationName.trim() || "Maliyet Hesabı";
    const baseName = sanitizeFileName(
        `${input.projectName || "Proje"} - ${calcTitle} (${dateIso})`
    );

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${baseName}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
