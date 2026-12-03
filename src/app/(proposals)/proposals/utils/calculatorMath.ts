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
}

export interface CalculationTotals {
    totalRawCost: number;
    nonBillableCost: number;
    profitTax: number;
    nonBillableTaxCompensation: number;
    totalTaxCompensation: number;
    effectiveProfit: number;
    roundingExtra: number;
    roundingTax: number;
    roundingNetGain: number;
    netProfitAfterRounding: number;
    totalOfferedPrice: number;
}

const computeBaseFinancials = (
    workItems: InvoiceWorkItem[],
    targetProfit: number,
    isProjectBilled: boolean,
    useGrossUp: boolean = false
) => {
    const totalRawCost = workItems.reduce((acc, item) => acc + (Number(item.rawCost) || 0), 0);
    const nonBillableCost = workItems
        .filter((item) => !item.canBeBilled)
        .reduce((acc, item) => acc + (Number(item.rawCost) || 0), 0);

    const incomeTaxRate = isProjectBilled ? 0.25 : 0;
    const profitTax = isProjectBilled ? Math.round(targetProfit * incomeTaxRate) : 0;
    const nonBillableTaxCompensation = isProjectBilled ? Math.round(nonBillableCost * incomeTaxRate) : 0;
    const totalTaxCompensation = profitTax + nonBillableTaxCompensation;

    let effectiveProfit = targetProfit;
    if (isProjectBilled) {
        if (targetProfit <= 0 && nonBillableCost <= 0) {
            effectiveProfit = 0;
        } else if (useGrossUp) {
            effectiveProfit = Math.round((targetProfit + nonBillableTaxCompensation) / 0.75);
        } else {
            effectiveProfit = targetProfit + totalTaxCompensation;
        }
    } else {
        effectiveProfit = targetProfit;
    }

    return {
        totalRawCost,
        nonBillableCost,
        profitTax,
        nonBillableTaxCompensation,
        totalTaxCompensation,
        effectiveProfit,
    };
};

/**
 * Calculates financial totals and tax compensations for a given set of work items, profit, and optional round-up step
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

    if (!roundUpStep || roundUpStep <= 0 || workItems.length === 0) {
        return {
            ...base,
            roundingExtra: 0,
            roundingTax: 0,
            roundingNetGain: 0,
            netProfitAfterRounding: targetProfit,
            totalOfferedPrice: baseTotalOffered,
        };
    }

    let roundedSum = 0;
    workItems.forEach((item) => {
        const itemCost = Number(item.rawCost) || 0;
        let baseShare = 0;
        if (base.effectiveProfit > 0) {
            if (base.totalRawCost > 0) {
                baseShare = Math.round(base.effectiveProfit * (itemCost / base.totalRawCost));
            } else {
                baseShare = Math.round(base.effectiveProfit / workItems.length);
            }
        }
        roundedSum += roundUpAmount(itemCost + baseShare, roundUpStep);
    });

    const roundingExtra = roundedSum - baseTotalOffered;
    const roundingTax = isProjectBilled ? Math.round(roundingExtra * 0.25) : 0;
    const roundingNetGain = roundingExtra - roundingTax;
    const netProfitAfterRounding = targetProfit + roundingNetGain;

    return {
        ...base,
        roundingExtra,
        roundingTax,
        roundingNetGain,
        netProfitAfterRounding,
        totalOfferedPrice: roundedSum,
    };
}

/**
 * Calculates profit-added (and optionally rounded-up) prices for project work items with explicit parameters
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

    workItems.forEach((item, index) => {
        const itemCost = Number(item.rawCost) || 0;
        let baseShare = 0;

        if (base.effectiveProfit > 0) {
            if (base.totalRawCost > 0) {
                baseShare = Math.round(base.effectiveProfit * (itemCost / base.totalRawCost));
            } else if (workItems.length > 0) {
                baseShare = Math.round(base.effectiveProfit / workItems.length);
            }
        }

        const baseProfitPrice = itemCost + baseShare;
        const profitPrice =
            roundUpStep > 0 ? roundUpAmount(baseProfitPrice, roundUpStep) : baseProfitPrice;
        const roundingDelta = profitPrice - baseProfitPrice;
        const profitShare = profitPrice - itemCost;
        const profitPercent = itemCost > 0 ? ((profitShare / itemCost) * 100).toFixed(0) : "0";

        const netShare =
            isProjectBilled && base.effectiveProfit > 0
                ? Math.round(baseShare * (targetProfit / (base.effectiveProfit || 1))) + roundingDelta
                : profitShare;
        const taxShare = profitShare - netShare;

        const key = item.id || String(index);
        resultMap.set(key, {
            rawCost: itemCost,
            profitShare,
            profitPrice,
            roundingDelta,
            profitPercent,
            netProfitShare: netShare,
            taxShare,
        });
    });

    return resultMap;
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
    return calculateProfitPricesExplicit(workItems, targetProfit, isProjectBilled, useGrossUp, roundUpStep);
}
