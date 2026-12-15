const ONES = ["", "BİR", "İKİ", "ÜÇ", "DÖRT", "BEŞ", "ALTI", "YEDİ", "SEKİZ", "DOKUZ"];
const TENS = ["", "ON", "YİRMİ", "OTUZ", "KIRK", "ELLİ", "ALTMIŞ", "YETMİŞ", "SEKSEN", "DOKSAN"];
const GROUPS = ["", "BİN", "MİLYON", "MİLYAR", "TRİLYON"];

function threeDigitsToTurkish(num: number): string {
    const hundreds = Math.floor(num / 100);
    const tens = Math.floor((num % 100) / 10);
    const ones = num % 10;

    const parts: string[] = [];

    if (hundreds === 1) {
        parts.push("YÜZ");
    } else if (hundreds > 1) {
        parts.push(`${ONES[hundreds]} YÜZ`);
    }

    if (tens > 0) {
        parts.push(TENS[tens]);
    }

    if (ones > 0) {
        parts.push(ONES[ones]);
    }

    return parts.join(" ");
}

function integerToTurkishWords(value: number): string {
    if (!Number.isFinite(value) || value <= 0) {
        return "SIFIR";
    }

    let remaining = Math.floor(value);
    const groupParts: string[] = [];
    let groupIndex = 0;

    while (remaining > 0 && groupIndex < GROUPS.length) {
        const chunk = remaining % 1000;
        if (chunk > 0) {
            const groupName = GROUPS[groupIndex];
            if (groupIndex === 1 && chunk === 1) {
                // Turkish grammar rule: 1.000 is "BİN", never "BİR BİN"
                groupParts.unshift("BİN");
            } else {
                const words = threeDigitsToTurkish(chunk);
                groupParts.unshift(groupName ? `${words} ${groupName}` : words);
            }
        }
        remaining = Math.floor(remaining / 1000);
        groupIndex += 1;
    }

    return groupParts.join(" ");
}

/**
 * Converts a TRY amount into formal Turkish uppercase words.
 * Example: 1460250.75 -> "YALNIZ BİR MİLYON DÖRT YÜZ ALTMIŞ BİN İKİ YÜZ ELLİ TÜRK LİRASI YETMİŞ BEŞ KURUŞ"
 */
export function amountToTurkishWords(
    amount: number,
    options?: { prefixYalniz?: boolean; suffix?: string }
): string {
    const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
    const totalKurus = Math.round(safe * 100);
    const lira = Math.floor(totalKurus / 100);
    const kurus = totalKurus % 100;

    const parts: string[] = [];

    if (lira > 0 || kurus === 0) {
        parts.push(`${integerToTurkishWords(lira)} TÜRK LİRASI`);
    }

    if (kurus > 0) {
        parts.push(`${threeDigitsToTurkish(kurus)} KURUŞ`);
    }

    const prefix = options?.prefixYalniz === false ? "" : "YALNIZ ";
    const suffix = options?.suffix ? ` ${options.suffix}` : "";
    return `${prefix}${parts.join(" ")}${suffix}`.trim();
}
