import {
  CADANCE_COMPANY_INFO,
  CadanceCompanyInfo,
} from "@/constants/companyInfo";
import { RenovationContractData } from "@/types/contract";
import { buildContractClauses, TextRun } from "./buildContractClauses";
import {
  DEFAULT_CONTRACT_TITLE,
  computeContractFinancials,
  formatCurrencyTR,
  normalizeScopeItems,
  toTrUpper,
} from "./contractUtils";
import { amountToTurkishWords } from "@/lib/format/turkishCurrencyWords";

const escapeHtml = (input: string): string => {
  return (input || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

const renderRunsHtml = (runs: TextRun[]): string => {
  return runs
    .map((run) => {
      const safe = escapeHtml(run.text);
      return run.bold
        ? `<strong style="font-weight:700;color:#18181b;">${safe}</strong>`
        : safe;
    })
    .join("");
};

export function buildContractHtml(
  contractData: RenovationContractData,
  companyInfo: CadanceCompanyInfo = CADANCE_COMPANY_INFO
): string {
  const content = buildContractClauses(contractData);
  const financials = computeContractFinancials(contractData);
  const items = normalizeScopeItems(contractData.items || []);
  const showItemPrices = Boolean(contractData.showItemPrices);
  const client = contractData.client;

  const clientIdentityLabel =
    client.type === "corporate" ? "VKN" : "T.C. Kimlik No";
  const clientLines: string[] = [];
  if (client.name?.trim()) {
    clientLines.push(
      `<div style="font-size:10.5pt;font-weight:700;color:#18181b;margin-bottom:3pt;">${escapeHtml(client.name.trim())}</div>`
    );
  } else {
    clientLines.push(
      `<div style="font-size:10.5pt;font-weight:700;color:#18181b;margin-bottom:3pt;">—</div>`
    );
  }
  if (client.identityOrTaxNo?.trim()) {
    const taxOfficeSuffix =
      client.type === "corporate" && client.taxOffice?.trim()
        ? `${escapeHtml(client.taxOffice.trim())} — `
        : "";
    clientLines.push(
      `<div style="font-size:8.5pt;color:#52525b;margin-top:2pt;">${taxOfficeSuffix}${clientIdentityLabel}: ${escapeHtml(client.identityOrTaxNo.trim())}</div>`
    );
  } else if (client.type === "corporate" && client.taxOffice?.trim()) {
    clientLines.push(
      `<div style="font-size:8.5pt;color:#52525b;margin-top:2pt;">Vergi Dairesi: ${escapeHtml(client.taxOffice.trim())}</div>`
    );
  }
  if (client.type === "corporate" && client.authorizedPerson?.trim()) {
    clientLines.push(
      `<div style="font-size:8.5pt;color:#52525b;margin-top:2pt;">Yetkili: ${escapeHtml(client.authorizedPerson.trim())}</div>`
    );
  }
  const contactParts: string[] = [];
  if (client.phone?.trim()) contactParts.push(`Tel: ${escapeHtml(client.phone.trim())}`);
  if (client.email?.trim()) contactParts.push(escapeHtml(client.email.trim()));
  if (contactParts.length > 0) {
    clientLines.push(
      `<div style="font-size:8.5pt;color:#52525b;margin-top:2pt;">${contactParts.join(" • ")}</div>`
    );
  }
  if (client.address?.trim()) {
    clientLines.push(
      `<div style="font-size:8.5pt;color:#52525b;margin-top:2pt;">${escapeHtml(client.address.trim())}</div>`
    );
  }

  // Scope table HTML
  const scopeHeaderCols = showItemPrices
    ? `<th style="width:7%;text-align:center;padding:6pt 6pt;background:#f4f4f5;color:#52525b;font-size:8pt;font-weight:700;border-bottom:1pt solid #e4e4e7;">${toTrUpper("No")}</th>
       <th style="width:28%;text-align:left;padding:6pt 6pt;background:#f4f4f5;color:#52525b;font-size:8pt;font-weight:700;border-bottom:1pt solid #e4e4e7;">${toTrUpper("İş Kalemi")}</th>
       <th style="width:47%;text-align:left;padding:6pt 6pt;background:#f4f4f5;color:#52525b;font-size:8pt;font-weight:700;border-bottom:1pt solid #e4e4e7;">${toTrUpper("Açıklama / Kapsam")}</th>
       <th style="width:18%;text-align:right;padding:6pt 6pt;background:#f4f4f5;color:#52525b;font-size:8pt;font-weight:700;border-bottom:1pt solid #e4e4e7;">${toTrUpper("Tutar")}</th>`
    : `<th style="width:8%;text-align:center;padding:6pt 6pt;background:#f4f4f5;color:#52525b;font-size:8pt;font-weight:700;border-bottom:1pt solid #e4e4e7;">${toTrUpper("No")}</th>
       <th style="width:32%;text-align:left;padding:6pt 6pt;background:#f4f4f5;color:#52525b;font-size:8pt;font-weight:700;border-bottom:1pt solid #e4e4e7;">${toTrUpper("İş Kalemi")}</th>
       <th style="width:60%;text-align:left;padding:6pt 6pt;background:#f4f4f5;color:#52525b;font-size:8pt;font-weight:700;border-bottom:1pt solid #e4e4e7;">${toTrUpper("Açıklama / Kapsam")}</th>`;

  const scopeRowsHtml =
    items.length > 0
      ? items
          .map((item, idx) => {
            const bg = idx % 2 === 1 ? "#fafafa" : "#ffffff";
            const priceCell = showItemPrices
              ? `<td style="padding:6pt 6pt;text-align:right;font-size:8.5pt;font-weight:700;color:#18181b;border-bottom:0.5pt solid #e4e4e7;vertical-align:top;white-space:nowrap;">₺ ${formatCurrencyTR(item.amount)}</td>`
              : "";
            return `<tr style="background:${bg};">
              <td style="padding:6pt 6pt;text-align:center;font-size:8.5pt;font-weight:700;color:#71717a;border-bottom:0.5pt solid #e4e4e7;vertical-align:top;">${escapeHtml(item.no)}</td>
              <td style="padding:6pt 6pt;text-align:left;font-size:8.5pt;font-weight:700;color:#18181b;border-bottom:0.5pt solid #e4e4e7;vertical-align:top;">${escapeHtml(item.title || "—")}</td>
              <td style="padding:6pt 6pt;text-align:left;font-size:8pt;color:#52525b;border-bottom:0.5pt solid #e4e4e7;vertical-align:top;line-height:1.4;">${escapeHtml(item.description || "—")}</td>
              ${priceCell}
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="${showItemPrices ? 4 : 3}" style="padding:10pt;text-align:center;color:#71717a;font-size:8.5pt;">İş kalemi eklenmemiş.</td></tr>`;

  const scopeFooterRowHtml = `<tr style="background:#f8fafc;">
    <td colspan="${showItemPrices ? 3 : 2}" style="padding:7pt 8pt;text-align:right;font-size:8.5pt;font-weight:700;color:#18181b;border-top:1pt solid #e2e8f0;">
      ${toTrUpper("Sözleşme Toplam Bedeli")} (${escapeHtml(financials.summaryVatBadge)})
    </td>
    <td style="padding:7pt 8pt;text-align:right;font-size:9.5pt;font-weight:700;color:#2972f5;border-top:1pt solid #e2e8f0;white-space:nowrap;">
      ₺ ${financials.summaryAmountFormatted}
    </td>
  </tr>`;

  const scopeTableHtml = `
    <table style="width:100%;border-collapse:collapse;margin:8pt 0 10pt 0;border:1pt solid #e4e4e7;">
      <thead><tr>${scopeHeaderCols}</tr></thead>
      <tbody>${scopeRowsHtml}${scopeFooterRowHtml}</tbody>
    </table>
  `;

  // Payment table HTML
  const paymentRowsHtml = financials.installmentsWithAmounts
    .map((inst, idx) => {
      const bg = idx % 2 === 1 ? "#fafafa" : "#ffffff";
      return `<tr style="background:${bg};">
        <td style="padding:6pt 7pt;font-size:8.5pt;font-weight:700;color:#18181b;border-bottom:0.5pt solid #e4e4e7;vertical-align:top;">${escapeHtml(inst.orderLabel || `${idx + 1}. ÖDEME`)}</td>
        <td style="padding:6pt 7pt;font-size:8.5pt;color:#52525b;border-bottom:0.5pt solid #e4e4e7;vertical-align:top;">${escapeHtml(inst.timing || "—")}</td>
        <td style="padding:6pt 7pt;text-align:center;font-size:8.5pt;font-weight:700;color:#2972f5;border-bottom:0.5pt solid #e4e4e7;vertical-align:top;">%${inst.percentage}</td>
        <td style="padding:6pt 7pt;text-align:right;font-size:8.5pt;font-weight:700;color:#18181b;border-bottom:0.5pt solid #e4e4e7;vertical-align:top;white-space:nowrap;">₺ ${inst.formattedAmount}</td>
      </tr>`;
    })
    .join("");

  const paymentTotalLabel = contractData.isInvoiced
    ? toTrUpper("Toplam Ödeme Tutarı (KDV Dahil)")
    : toTrUpper("Toplam Ödeme Tutarı");

  const paymentTableHtml = `
    <table style="width:100%;border-collapse:collapse;margin:8pt 0 8pt 0;border:1pt solid #e4e4e7;">
      <thead>
        <tr>
          <th style="width:18%;text-align:left;padding:6pt 7pt;background:#f4f4f5;color:#52525b;font-size:8pt;font-weight:700;border-bottom:1pt solid #e4e4e7;">${toTrUpper("Aşama")}</th>
          <th style="width:48%;text-align:left;padding:6pt 7pt;background:#f4f4f5;color:#52525b;font-size:8pt;font-weight:700;border-bottom:1pt solid #e4e4e7;">${toTrUpper("Ödeme Zamanı")}</th>
          <th style="width:12%;text-align:center;padding:6pt 7pt;background:#f4f4f5;color:#52525b;font-size:8pt;font-weight:700;border-bottom:1pt solid #e4e4e7;">${toTrUpper("Oran")}</th>
          <th style="width:22%;text-align:right;padding:6pt 7pt;background:#f4f4f5;color:#52525b;font-size:8pt;font-weight:700;border-bottom:1pt solid #e4e4e7;">${toTrUpper("Tutar (TL)")}</th>
        </tr>
      </thead>
      <tbody>
        ${paymentRowsHtml}
        <tr style="background:#f8fafc;">
          <td colspan="3" style="padding:7pt 7pt;text-align:right;font-size:8.5pt;font-weight:700;color:#18181b;border-top:1pt solid #e2e8f0;">${paymentTotalLabel}</td>
          <td style="padding:7pt 7pt;text-align:right;font-size:9.5pt;font-weight:700;color:#2972f5;border-top:1pt solid #e2e8f0;white-space:nowrap;">₺ ${financials.formattedGrandTotal}</td>
        </tr>
        ${
          financials.grandTotal > 0
            ? `<tr style="background:#ffffff;">
          <td colspan="4" style="padding:5.5pt 7pt;text-align:right;font-size:7.5pt;font-weight:700;color:#3f3f46;border-top:0.5pt solid #e4e4e7;letter-spacing:0.25pt;">YAZIYLA: ${escapeHtml(amountToTurkishWords(financials.grandTotal))}</td>
        </tr>`
            : ""
        }
      </tbody>
    </table>
  `;

  // Bank box HTML (strictly locked to CADANCE_COMPANY_INFO)
  const bankBoxHtml = `
    <table style="width:100%;border-collapse:collapse;margin:6pt 0 10pt 0;background:#f8fafc;border:1pt solid #e2e8f0;border-left:3pt solid #2972f5;">
      <tr>
        <td style="padding:8pt 10pt;">
          <div style="font-size:7.5pt;font-weight:700;color:#2972f5;letter-spacing:0.4pt;margin-bottom:4pt;">${toTrUpper("Resmi Şirket Banka ve IBAN Bilgileri")}</div>
          <div style="font-size:8.5pt;color:#27272a;line-height:1.5;">
            <strong>Hesap Sahibi:</strong> ${escapeHtml(companyInfo.accountHolder)}<br/>
            <strong>Banka:</strong> ${escapeHtml(companyInfo.bankName)}<br/>
            <strong>IBAN:</strong> <span style="font-weight:700;color:#18181b;letter-spacing:0.4pt;">${escapeHtml(companyInfo.ibanFormatted)}</span>
          </div>
        </td>
      </tr>
    </table>
  `;

  // Special notes box HTML (rendered right before the final clause)
  const specialNotesHtml = content.specialNotes
    ? `
      <table style="width:100%;border-collapse:collapse;margin:12pt 0 10pt 0;background:#f8fafc;border:1pt solid #e2e8f0;border-left:3pt solid #2972f5;">
        <tr>
          <td style="padding:9pt 11pt;">
            <div style="font-size:8.5pt;font-weight:700;color:#18181b;margin-bottom:4pt;">${toTrUpper("Özel Hükümler")}</div>
            <div style="font-size:8.5pt;color:#27272a;line-height:1.5;white-space:pre-line;">${escapeHtml(content.specialNotes)}</div>
          </td>
        </tr>
      </table>
    `
    : "";

  // Render clauses HTML
  const clausesHtml = content.clauses
    .map((clause) => {
      const beforeFinal = clause.isFinalClause ? specialNotesHtml : "";
      const blocksHtml = clause.blocks
        .map((block) => {
          if (block.type === "paragraph") {
            return `<p style="margin:0 0 6pt 0;font-size:8.5pt;color:#27272a;line-height:1.5;text-align:justify;">${renderRunsHtml(block.runs)}</p>`;
          }
          if (block.type === "bullets") {
            const lis = block.items
              .map(
                (item) =>
                  `<li style="margin:0 0 4pt 0;font-size:8.5pt;color:#27272a;line-height:1.5;">${escapeHtml(item)}</li>`
              )
              .join("");
            return `<ul style="margin:2pt 0 8pt 16pt;padding:0;">${lis}</ul>`;
          }
          if (block.type === "scope_table") return scopeTableHtml;
          if (block.type === "payment_table") return paymentTableHtml;
          if (block.type === "bank_box") return bankBoxHtml;
          return "";
        })
        .join("");

      return `${beforeFinal}
        <div style="margin-top:12pt;margin-bottom:4pt;">
          <div style="font-size:9.5pt;font-weight:700;padding-bottom:3pt;margin-bottom:6pt;border-bottom:0.5pt solid #e4e4e7;page-break-after:avoid;">
            <span style="color:#2972f5;">${escapeHtml(clause.numberLabel)}</span>
            <span style="color:#18181b;"> — ${escapeHtml(toTrUpper(clause.title))}</span>
          </div>
          ${blocksHtml}
        </div>`;
    })
    .join("");

  const contractCodeHtml = contractData.contractCode?.trim()
    ? `<div style="font-size:13pt;font-weight:700;color:#2972f5;margin-bottom:2pt;">${escapeHtml(contractData.contractCode.trim())}</div>`
    : "";

  const proposalRefHtml = contractData.proposalRef?.trim()
    ? `<div style="font-size:8pt;color:#a1a1aa;margin-top:2pt;">Ref. Teklif: ${escapeHtml(contractData.proposalRef.trim())}</div>`
    : "";

  const authorizedSignerHtml = contractData.authorizedSigner?.trim()
    ? `<div style="font-size:8.5pt;color:#52525b;margin-top:2pt;">Yetkili: ${escapeHtml(contractData.authorizedSigner.trim())}</div>`
    : "";

  const clientAuthorizedSigHtml =
    client.type === "corporate" && client.authorizedPerson?.trim()
      ? `<div style="font-size:8.5pt;color:#52525b;margin-top:2pt;">Yetkili: ${escapeHtml(client.authorizedPerson.trim())}</div>`
      : "";

  const projectSubtitle = contractData.projectName?.trim()
    ? `<div style="font-size:8.5pt;color:#52525b;margin-top:3pt;">${escapeHtml(contractData.projectName.trim())}</div>`
    : "";

  const documentHeading = toTrUpper(
    contractData.contractTitle?.trim() || DEFAULT_CONTRACT_TITLE
  );

  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(contractData.contractName || documentHeading)}</title>
</head>
<body style="font-family:'Noto Sans',Arial,sans-serif;font-size:8.5pt;color:#27272a;background:#ffffff;margin:0;padding:0;line-height:1.5;">
  <!-- 1. HEADER -->
  <table style="width:100%;border-collapse:collapse;border-bottom:1.5pt solid #e4e4e7;margin-bottom:12pt;">
    <tr>
      <td style="padding-bottom:10pt;vertical-align:middle;">
        <table style="border-collapse:collapse;">
          <tr>
            <td style="padding-right:10pt;vertical-align:middle;">
              <img src="${escapeHtml(companyInfo.logoUrl)}" width="48" height="48" alt="Cadance Mimarlık" style="width:48pt;height:48pt;object-fit:contain;display:block;" />
            </td>
            <td style="vertical-align:middle;">
              <div style="font-size:15pt;font-weight:700;color:#09090b;line-height:1.2;">CADANCE MİMARLIK</div>
              <div style="font-size:9pt;color:#71717a;margin-top:2pt;">Sanayi ve Ticaret Limited Şirketi</div>
            </td>
          </tr>
        </table>
      </td>
      <td style="padding-bottom:10pt;text-align:right;vertical-align:middle;">
        ${contractCodeHtml}
        <div style="font-size:8.5pt;color:#71717a;">Sözleşme Tarihi: ${escapeHtml(content.formattedDate)}</div>
        ${proposalRefHtml}
      </td>
    </tr>
  </table>

  <!-- 2. TITLE BAND -->
  <table style="width:100%;border-collapse:collapse;background:#f8fafc;border:1pt solid #e2e8f0;border-left:3pt solid #2972f5;margin-bottom:12pt;">
    <tr>
      <td style="padding:9pt 12pt;">
        <div style="font-size:11pt;font-weight:700;color:#18181b;">${escapeHtml(documentHeading)}</div>
        ${projectSubtitle}
      </td>
    </tr>
  </table>

  <!-- 3. PARTIES GRID (2 COLUMNS) -->
  <table style="width:100%;border-collapse:separate;border-spacing:0;margin-bottom:10pt;">
    <tr>
      <td style="width:49%;background:#fafafa;border:1pt solid #e4e4e7;padding:9pt 10pt;vertical-align:top;">
        <div style="font-size:7.5pt;font-weight:700;color:#2972f5;letter-spacing:0.5pt;margin-bottom:4pt;">${toTrUpper("İşveren")}</div>
        ${clientLines.join("")}
      </td>
      <td style="width:2%;"></td>
      <td style="width:49%;background:#fafafa;border:1pt solid #e4e4e7;padding:9pt 10pt;vertical-align:top;">
        <div style="font-size:7.5pt;font-weight:700;color:#2972f5;letter-spacing:0.5pt;margin-bottom:4pt;">${toTrUpper("Yüklenici")}</div>
        <div style="font-size:10pt;font-weight:700;color:#18181b;margin-bottom:3pt;">${escapeHtml(companyInfo.legalName)}</div>
        <div style="font-size:8.5pt;color:#52525b;margin-top:2pt;">${escapeHtml(companyInfo.address)}</div>
        <div style="font-size:8.5pt;color:#52525b;margin-top:2pt;">${escapeHtml(companyInfo.taxOffice)} — VKN: ${escapeHtml(companyInfo.taxNumber)}</div>
        <div style="font-size:8.5pt;color:#52525b;margin-top:2pt;">Mersis No: ${escapeHtml(companyInfo.mersisNo)} | Tic. Sicil No: ${escapeHtml(companyInfo.tradeRegistryNo)}</div>
        <div style="font-size:8.5pt;color:#52525b;margin-top:2pt;">Tel: ${escapeHtml(companyInfo.phone)} • ${escapeHtml(companyInfo.email)}</div>
      </td>
    </tr>
  </table>

  <!-- 4. PROJECT SUMMARY STRIP (3 COLUMNS) -->
  <table style="width:100%;border-collapse:collapse;background:#f8fafc;border:1pt solid #e4e4e7;margin-bottom:12pt;">
    <tr>
      <td style="width:46%;padding:7pt 10pt;border-right:1pt solid #e4e4e7;vertical-align:top;">
        <div style="font-size:7pt;font-weight:700;color:#71717a;letter-spacing:0.4pt;margin-bottom:2pt;">${toTrUpper("Taşınmaz Adresi")}</div>
        <div style="font-size:8.5pt;font-weight:600;color:#18181b;">${escapeHtml(contractData.propertyAddress?.trim() || "—")}</div>
      </td>
      <td style="width:22%;padding:7pt 10pt;border-right:1pt solid #e4e4e7;vertical-align:top;">
        <div style="font-size:7pt;font-weight:700;color:#71717a;letter-spacing:0.4pt;margin-bottom:2pt;">${toTrUpper("Termin Süresi")}</div>
        <div style="font-size:9pt;font-weight:700;color:#18181b;">${Math.max(1, Number(contractData.durationWorkDays) || 28)} İş Günü</div>
      </td>
      <td style="width:32%;padding:7pt 10pt;vertical-align:top;">
        <div style="font-size:7pt;font-weight:700;color:#71717a;letter-spacing:0.4pt;margin-bottom:2pt;">${toTrUpper("Toplam Bedel")}</div>
        <div style="font-size:10pt;font-weight:700;color:#2972f5;">₺ ${financials.summaryAmountFormatted} <span style="font-size:8pt;color:#52525b;font-weight:600;">${escapeHtml(financials.summaryVatBadge)}</span></div>
      </td>
    </tr>
  </table>

  <!-- 5. INTRO PARAGRAPH -->
  <p style="margin:0 0 10pt 0;font-size:8.5pt;color:#27272a;line-height:1.5;text-align:justify;">
    ${renderRunsHtml(content.introRuns)}
  </p>

  <!-- 6. CLAUSES -->
  ${clausesHtml}

  <!-- 7. SIGNATURE & STAMP BLOCK -->
  <table style="width:100%;border-collapse:separate;border-spacing:0;margin-top:18pt;page-break-inside:avoid;">
    <tr>
      <td style="width:49%;background:#fafafa;border:1pt solid #e4e4e7;padding:10pt 12pt;vertical-align:top;height:95pt;">
        <div style="font-size:8pt;font-weight:700;color:#2972f5;letter-spacing:0.5pt;margin-bottom:4pt;">${toTrUpper("İşveren")}</div>
        <div style="font-size:9pt;font-weight:700;color:#18181b;">${escapeHtml(client.name?.trim() || "—")}</div>
        ${clientAuthorizedSigHtml}
        <div style="margin-top:42pt;border-top:0.75pt solid #d4d4d8;padding-top:4pt;font-size:7.5pt;color:#71717a;">İmza / Kaşe</div>
      </td>
      <td style="width:2%;"></td>
      <td style="width:49%;background:#fafafa;border:1pt solid #e4e4e7;padding:10pt 12pt;vertical-align:top;height:95pt;">
        <div style="font-size:8pt;font-weight:700;color:#2972f5;letter-spacing:0.5pt;margin-bottom:4pt;">${toTrUpper("Yüklenici")}</div>
        <div style="font-size:9pt;font-weight:700;color:#18181b;">${escapeHtml(companyInfo.legalName)}</div>
        ${authorizedSignerHtml}
        <div style="margin-top:42pt;border-top:0.75pt solid #d4d4d8;padding-top:4pt;font-size:7.5pt;color:#71717a;">İmza / Kaşe</div>
      </td>
    </tr>
  </table>

  <!-- 8. FOOTER INFO -->
  <div style="margin-top:14pt;padding-top:6pt;border-top:0.5pt solid #e4e4e7;font-size:7.5pt;color:#a1a1aa;text-align:center;">
    Cadance Mimarlık San. ve Tic. Ltd. Şti. • Tel: ${escapeHtml(companyInfo.phone)} • ${escapeHtml(companyInfo.website)}
  </div>
</body>
</html>`;
}
