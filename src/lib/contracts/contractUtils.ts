import {
  ContractInstallment,
  ContractScopeItem,
  RenovationContractData,
} from "@/types/contract";

export const DEFAULT_CONTRACT_TITLE =
  "ANAHTAR TESLİM TADİLAT VE UYGULAMA SÖZLEŞMESİ";

export const FIXED_VAT_RATE = 20;

export const toTrUpper = (value: string): string => {
  return (value || "").toLocaleUpperCase("tr-TR");
};

export const formatCurrencyTR = (amount: number): string => {
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export const formatContractDateTR = (dateStr?: string): string => {
  if (!dateStr || !dateStr.trim()) {
    const now = new Date();
    const d = String(now.getDate()).padStart(2, "0");
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const y = now.getFullYear();
    return `${d}.${m}.${y}`;
  }

  const trimmed = dateStr.trim();
  if (/^\d{2}\.\d{2}\.\d{4}$/.test(trimmed)) {
    return trimmed;
  }

  const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymdMatch) {
    const [, year, month, day] = ymdMatch;
    return `${day}.${month}.${year}`;
  }

  const dmySlash = trimmed.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (dmySlash) {
    const day = dmySlash[1].padStart(2, "0");
    const month = dmySlash[2].padStart(2, "0");
    const year = dmySlash[3];
    return `${day}.${month}.${year}`;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const d = String(parsed.getDate()).padStart(2, "0");
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const y = parsed.getFullYear();
    return `${d}.${m}.${y}`;
  }

  return trimmed;
};

export const toIsoDateForPicker = (dateStr?: string): string => {
  if (!dateStr || !dateStr.trim()) {
    return new Date().toISOString().split("T")[0];
  }
  const trimmed = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const dmyMatch = trimmed.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, "0");
    const month = dmyMatch[2].padStart(2, "0");
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }
  return new Date().toISOString().split("T")[0];
};

export const sanitizeContractFileName = (raw: string): string => {
  const cleaned = (raw || "")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "Tadilat-Sozlesmesi";
};

export const normalizeScopeItems = (
  items: ContractScopeItem[]
): ContractScopeItem[] => {
  return items.map((item, index) => ({
    ...item,
    id: item.id || `scope_${index + 1}`,
    no: String(index + 1).padStart(2, "0"),
    amount: Number.isFinite(Number(item.amount)) ? Number(item.amount) : 0,
  }));
};

export const computeScopeItemsTotal = (
  items?: ContractScopeItem[]
): number => {
  const sum = (items || []).reduce((acc, item) => {
    const val = Number(item.amount);
    return acc + (Number.isFinite(val) ? Math.max(0, val) : 0);
  }, 0);
  return Math.round(sum * 100) / 100;
};

export interface ContractFinancialSummary {
  subtotal: number; // KDV hariç matrah (or net total when unbilled)
  vatRate: number;
  vatAmount: number;
  grandTotal: number; // Nihai toplam (KDV dahil when invoiced)
  formattedSubtotal: string;
  formattedVatAmount: string;
  formattedGrandTotal: string;
  summaryAmountFormatted: string; // Displayed in summary strip
  summaryVatBadge: string; // e.g. "+ %20 KDV" | "KDV Dahil" | "Net Bedel"
  installmentTotalPercent: number;
  isInstallmentValid: boolean;
  effectiveShowBankDetails: boolean;
  installmentsWithAmounts: Array<
    ContractInstallment & {
      amount: number;
      formattedAmount: string;
    }
  >;
}

export const computeContractFinancials = (
  data: RenovationContractData
): ContractFinancialSummary => {
  const itemsTotal = computeScopeItemsTotal(data.items);
  const rawSubtotal = data.showItemPrices
    ? itemsTotal
    : Number.isFinite(Number(data.subtotal))
      ? Math.max(0, Number(data.subtotal))
      : 0;
  const vatRate = FIXED_VAT_RATE;

  let netSubtotal = rawSubtotal;
  let vatAmount = 0;
  let grandTotal = rawSubtotal;
  let summaryAmountFormatted = formatCurrencyTR(rawSubtotal);
  let summaryVatBadge = "Net Bedel";

  if (data.isInvoiced) {
    if (data.vatMode === "excluded") {
      netSubtotal = rawSubtotal;
      vatAmount = (rawSubtotal * vatRate) / 100;
      grandTotal = netSubtotal + vatAmount;
      summaryAmountFormatted = formatCurrencyTR(netSubtotal);
      summaryVatBadge = `+ %${vatRate} KDV`;
    } else {
      grandTotal = rawSubtotal;
      netSubtotal = vatRate > 0 ? rawSubtotal / (1 + vatRate / 100) : rawSubtotal;
      vatAmount = grandTotal - netSubtotal;
      summaryAmountFormatted = formatCurrencyTR(grandTotal);
      summaryVatBadge = `KDV Dahil (%${vatRate})`;
    }
  }

  const installmentTotalPercent = (data.installments || []).reduce(
    (sum, inst) => sum + (Number(inst.percentage) || 0),
    0
  );
  const roundedTotalPercent = Math.round(installmentTotalPercent * 100) / 100;
  const isInstallmentValid =
    (data.installments || []).length > 0 &&
    Math.abs(roundedTotalPercent - 100) < 0.01;

  // Base for installment amounts: grandTotal (includes KDV when invoiced)
  const paymentBase = grandTotal;
  const installmentsWithAmounts = (data.installments || []).map((inst) => {
    const pct = Number(inst.percentage) || 0;
    const amount = (paymentBase * pct) / 100;
    return {
      ...inst,
      percentage: pct,
      amount,
      formattedAmount: formatCurrencyTR(amount),
    };
  });

  // IBAN Rule: When isInvoiced is true, bank details are always visible and locked to official İş Bankası IBAN
  const effectiveShowBankDetails = data.isInvoiced ? true : Boolean(data.showBankDetails);

  return {
    subtotal: netSubtotal,
    vatRate,
    vatAmount,
    grandTotal,
    formattedSubtotal: formatCurrencyTR(netSubtotal),
    formattedVatAmount: formatCurrencyTR(vatAmount),
    formattedGrandTotal: formatCurrencyTR(grandTotal),
    summaryAmountFormatted,
    summaryVatBadge,
    installmentTotalPercent: roundedTotalPercent,
    isInstallmentValid,
    effectiveShowBankDetails,
    installmentsWithAmounts,
  };
};

export const createDefaultInstallments = (): ContractInstallment[] => [
  {
    id: "inst_1",
    orderLabel: "1. ÖDEME",
    timing: "Sözleşme imzası ile birlikte (Peşinat)",
    percentage: 50,
  },
  {
    id: "inst_2",
    orderLabel: "2. ÖDEME",
    timing: "Uygulama ortası / kaba imalatların tamamlanmasında (Ara Ödeme)",
    percentage: 30,
  },
  {
    id: "inst_3",
    orderLabel: "3. ÖDEME",
    timing: "İşin tamamlanması ve kesin kabul tutanağı ile birlikte (Bakiye)",
    percentage: 20,
  },
];

export const createDefaultContractData = (
  overrides?: Partial<RenovationContractData>
): RenovationContractData => {
  const todayTR = formatContractDateTR(new Date().toISOString());

  const base: RenovationContractData = {
    contractTitle: DEFAULT_CONTRACT_TITLE,
    contractName: "Anahtar Teslim Tadilat ve Uygulama Sözleşmesi",
    contractCode: "",
    contractDate: todayTR,
    projectName: "",
    propertyAddress: "",
    authorizedSigner: "",
    proposalId: "",
    proposalRef: "",
    projectId: "",
    client: {
      type: "individual",
      name: "",
      identityOrTaxNo: "",
      taxOffice: "",
      authorizedPerson: "",
      address: "",
      phone: "",
      email: "",
    },
    items: [
      {
        id: "scope_1",
        no: "01",
        title: "",
        description: "",
        amount: 0,
      },
    ],
    subtotal: 0,
    isInvoiced: true,
    vatMode: "excluded",
    vatRate: FIXED_VAT_RATE,
    showItemPrices: false,
    showBankDetails: true,
    startWithinWorkDays: 7,
    durationWorkDays: 28,
    installments: createDefaultInstallments(),
    extraWorkMarginPercent: 30,
    warrantyYears: 1,
    cancellationPenaltyPercent: 15,
    stampTaxBearer: "shared",
    allowPortfolioUsage: true,
    specialNotes: "",
    googleDocId: "",
    googleDocUrl: "",
  };

  if (!overrides) return base;

  return {
    ...base,
    ...overrides,
    client: {
      ...base.client,
      ...(overrides.client || {}),
    },
    items: overrides.items ? normalizeScopeItems(overrides.items) : base.items,
    installments: overrides.installments || base.installments,
  };
};
