import { InvoiceWorkItem } from "@/lib/fireabase/invoiceWorkItemService";
import { ProjectItem } from "@/lib/fireabase/projectService";

export type RoundUpStep = 0 | 10 | 50 | 100 | 250 | 500 | 1000 | 5000;

export const ROUND_UP_OPTIONS: Array<{ value: RoundUpStep; label: string }> = [
    { value: 0, label: "Kapalı" },
    { value: 10, label: "₺10" },
    { value: 50, label: "₺50" },
    { value: 100, label: "₺100" },
    { value: 250, label: "₺250" },
    { value: 500, label: "₺500" },
    { value: 1000, label: "₺1.000" },
    { value: 5000, label: "₺5.000" },
];

export function roundUpAmount(amount: number, step: number): number {
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    if (!step || step <= 0) return Math.round(amount);
    return Math.ceil(amount / step) * step;
}

export interface ItemProfitDetail {
    rawCost: number;
    profitShare: number;
    profitPrice: number;
    roundingDelta: number;
    profitPercent: string;
    netProfitShare: number;
    taxShare: number;
    isConsultingFee: boolean;
}

export interface CalculationTotals {
    /** Third-party work item raw costs (excludes studio consulting fee items) */
    totalRawCost: number;
    billableCost: number;
    nonBillableCost: number;
    /** Sum of architectural consulting fee items (already part of studio profit, not a cost) */
    consultingFeeTotal: number;
    profitTax: number;
    nonBillableTaxCompensation: number;
    totalTaxCompensation: number;
    /** Total margin above third-party raw costs (= consultingFeeTotal + distributableProfit) */
    effectiveProfit: number;
    /** Portion of profit & tax margin actually distributed across non-consulting work items */
    distributableProfit: number;
    roundingExtra: number;
    roundingTax: number;
    roundingNetGain: number;
    /** Total estimated 25% tax liability on billed projects (0 when unbilled) */
    totalTaxAmount: number;
    netProfitAfterRounding: number;
    totalOfferedPrice: number;
}

const computeBaseFinancials = (
    workItems: InvoiceWorkItem[],
    targetProfit: number,
    isProjectBilled: boolean,
    useGrossUp: boolean = false
) => {
    const regularItems = workItems.filter((item) => !item.isConsultingFee);
    const consultingItems = workItems.filter((item) => Boolean(item.isConsultingFee));

    const billableCost = regularItems
        .filter((item) => item.canBeBilled)
        .reduce((acc, item) => acc + (Number(item.rawCost) || 0), 0);
    const nonBillableCost = regularItems
        .filter((item) => !item.canBeBilled)
        .reduce((acc, item) => acc + (Number(item.rawCost) || 0), 0);
    const totalRawCost = billableCost + nonBillableCost;
    const consultingFeeTotal = consultingItems.reduce(
        (acc, item) => acc + (Number(item.rawCost) || 0),
        0
    );

    const incomeTaxRate = isProjectBilled ? 0.25 : 0;
    const profitTax = isProjectBilled ? Math.round(targetProfit * incomeTaxRate) : 0;
    const nonBillableTaxCompensation = isProjectBilled
        ? Math.round(nonBillableCost * incomeTaxRate)
        : 0;
    const totalTaxCompensation = profitTax + nonBillableTaxCompensation;

    // Total gross margin above third-party raw costs needed to hit `targetProfit` (and cover taxes)
    // Proof for Gross-Up (useGrossUp = true):
    //   TotalOffered = B + NB + D + C
    //   Official taxable income = TotalOffered - B = NB + D + C  (consulting fee C has no supplier invoice)
    //   Net cash = TotalOffered - (B + NB) - 0.25 * (NB + D + C) = 0.75 * (D + C) - 0.25 * NB
    //   Setting Net cash = targetProfit => (D + C) = (targetProfit + 0.25 * NB) / 0.75
    //   => D = max(0, round((targetProfit + 0.25 * NB) / 0.75) - C)
    let requiredTotalMargin = targetProfit;
    if (isProjectBilled) {
        if (targetProfit <= 0 && nonBillableCost <= 0) {
            requiredTotalMargin = 0;
        } else if (useGrossUp) {
            requiredTotalMargin = Math.round((targetProfit + nonBillableTaxCompensation) / 0.75);
        } else {
            requiredTotalMargin = targetProfit + totalTaxCompensation;
        }
    }

    // Consulting fee is already counted toward the total profit margin; only the remainder is distributed
    // across regular work items (never negative, and 0 if there are no regular items to distribute onto).
    const distributableProfit =
        regularItems.length > 0 ? Math.max(0, requiredTotalMargin - consultingFeeTotal) : 0;

    // Actual total margin above third-party raw costs before rounding
    const effectiveProfit = consultingFeeTotal + distributableProfit;

    // Base net profit before rounding
    let baseNetProfit = targetProfit;
    if (regularItems.length === 0 || consultingFeeTotal > requiredTotalMargin) {
        // Consulting fee alone exceeds target (or no regular items exist to distribute remainder)
        baseNetProfit = isProjectBilled
            ? consultingFeeTotal - Math.round((consultingFeeTotal + nonBillableCost) * 0.25)
            : consultingFeeTotal;
    }

    return {
        regularItems,
        totalRawCost,
        billableCost,
        nonBillableCost,
        consultingFeeTotal,
        profitTax,
        nonBillableTaxCompensation,
        totalTaxCompensation,
        effectiveProfit,
        distributableProfit,
        baseNetProfit,
    };
};

/**
 * Calculates profit-added (and optionally rounded-up) prices for project work items with explicit parameters.
 * Consulting fee items (`isConsultingFee: true`) are kept at their exact entered fee with 0 added markup,
 * and their total is deducted from the profit distributed across regular work items.
 */
export function calculateProfitPricesExplicit(
    workItems: InvoiceWorkItem[],
    targetProfit: number,
    isProjectBilled: boolean,
    useGrossUp: boolean = false,
    roundUpStep: number = 0
): Map<string, ItemProfitDetail> {
    const base = computeBaseFinancials(workItems, targetProfit, isProjectBilled, useGrossUp);
    const resultMap = new Map<string, ItemProfitDetail>();
    const regularCount = base.regularItems.length;

    workItems.forEach((item, index) => {
        const key = item.id || String(index);
        const itemAmount = Number(item.rawCost) || 0;

        if (item.isConsultingFee) {
            const netShare = isProjectBilled
                ? itemAmount - Math.round(itemAmount * 0.25)
                : itemAmount;
            resultMap.set(key, {
                rawCost: 0,
                profitShare: itemAmount,
                profitPrice: itemAmount,
                roundingDelta: 0,
                profitPercent: "0",
                netProfitShare: netShare,
                taxShare: itemAmount - netShare,
                isConsultingFee: true,
            });
            return;
        }

        let baseShare = 0;
        if (base.distributableProfit > 0) {
            if (base.totalRawCost > 0) {
                baseShare = Math.round(base.distributableProfit * (itemAmount / base.totalRawCost));
            } else if (regularCount > 0) {
                baseShare = Math.round(base.distributableProfit / regularCount);
            }
        }

        const baseProfitPrice = itemAmount + baseShare;
        const profitPrice =
            roundUpStep > 0 ? roundUpAmount(baseProfitPrice, roundUpStep) : baseProfitPrice;
        const roundingDelta = profitPrice - baseProfitPrice;
        const profitShare = profitPrice - itemAmount;
        const profitPercent =
            itemAmount > 0 ? ((profitShare / itemAmount) * 100).toFixed(0) : "0";

        const netShare =
            isProjectBilled && base.effectiveProfit > 0
                ? Math.round(baseShare * (base.baseNetProfit / (base.effectiveProfit || 1))) +
                  roundingDelta
                : profitShare;
        const taxShare = profitShare - netShare;

        resultMap.set(key, {
            rawCost: itemAmount,
            profitShare,
            profitPrice,
            roundingDelta,
            profitPercent,
            netProfitShare: netShare,
            taxShare,
            isConsultingFee: false,
        });
    });

    return resultMap;
}

/**
 * Calculates financial totals, tax compensations, consulting fee deduction, and round-up net profit
 */
export function calculateCalculationTotals(
    workItems: InvoiceWorkItem[],
    targetProfit: number,
    isProjectBilled: boolean,
    useGrossUp: boolean = false,
    roundUpStep: number = 0
): CalculationTotals {
    const base = computeBaseFinancials(workItems, targetProfit, isProjectBilled, useGrossUp);
    const baseTotalOffered = base.totalRawCost + base.effectiveProfit;

    let totalOfferedPrice = baseTotalOffered;
    let roundingExtra = 0;

    if (roundUpStep > 0 && base.regularItems.length > 0) {
        let regularRoundedSum = 0;
        base.regularItems.forEach((item) => {
            const itemCost = Number(item.rawCost) || 0;
            let baseShare = 0;
            if (base.distributableProfit > 0) {
                if (base.totalRawCost > 0) {
                    baseShare = Math.round(
                        base.distributableProfit * (itemCost / base.totalRawCost)
                    );
                } else {
                    baseShare = Math.round(base.distributableProfit / base.regularItems.length);
                }
            }
            regularRoundedSum += roundUpAmount(itemCost + baseShare, roundUpStep);
        });
        totalOfferedPrice = regularRoundedSum + base.consultingFeeTotal;
        roundingExtra = totalOfferedPrice - baseTotalOffered;
    }

    const roundingTax = isProjectBilled ? Math.round(roundingExtra * 0.25) : 0;
    const roundingNetGain = roundingExtra - roundingTax;

    // Exact tax calculation for billed projects:
    // - Under Gross-Up (or when consulting fee alone exceeds required margin), exact 25% of official taxable profit (TotalOffered - billableCost)
    // - Under standard mode, 25% of targetProfit + 25% of nonBillableCost + 25% of roundingExtra
    let totalTaxAmount = 0;
    if (isProjectBilled) {
        if (useGrossUp || (base.distributableProfit === 0 && base.consultingFeeTotal > 0)) {
            totalTaxAmount = Math.max(0, Math.round((totalOfferedPrice - base.billableCost) * 0.25));
        } else {
            totalTaxAmount = base.totalTaxCompensation + roundingTax;
        }
    }

    // Net profit after rounding (under Gross-Up, verify exact net cash = totalOfferedPrice - totalRawCost - totalTaxAmount)
    const netProfitAfterRounding =
        isProjectBilled && useGrossUp
            ? totalOfferedPrice - base.totalRawCost - totalTaxAmount
            : base.baseNetProfit + roundingNetGain;

    return {
        totalRawCost: base.totalRawCost,
        billableCost: base.billableCost,
        nonBillableCost: base.nonBillableCost,
        consultingFeeTotal: base.consultingFeeTotal,
        profitTax: base.profitTax,
        nonBillableTaxCompensation: base.nonBillableTaxCompensation,
        totalTaxCompensation: base.totalTaxCompensation,
        effectiveProfit: base.effectiveProfit,
        distributableProfit: base.distributableProfit,
        roundingExtra,
        roundingTax,
        roundingNetGain,
        totalTaxAmount,
        netProfitAfterRounding,
        totalOfferedPrice,
    };
}

/**
 * Calculates profit-added prices for project work items given a ProjectItem
 */
export function calculateProfitAddedPrices(
    workItems: InvoiceWorkItem[],
    project: ProjectItem | null | undefined,
    useGrossUp: boolean = false,
    roundUpStep: number = 0
): Map<string, ItemProfitDetail> {
    const targetProfit = Number(project?.targetProfit) || 0;
    const isProjectBilled = Boolean(project?.isBilled);
    return calculateProfitPricesExplicit(
        workItems,
        targetProfit,
        isProjectBilled,
        useGrossUp,
        roundUpStep
    );
}
