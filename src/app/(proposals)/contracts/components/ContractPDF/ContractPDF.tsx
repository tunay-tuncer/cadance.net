/* eslint-disable jsx-a11y/alt-text */
import "@/lib/pdf/patchReactPdfFont";
import {
  Page,
  Image,
  Text,
  View,
  Font,
  Document,
  StyleSheet,
} from "@react-pdf/renderer";
import { CADANCE_COMPANY_INFO } from "@/constants/companyInfo";
import { RenovationContractData } from "@/types/contract";
import {
  buildContractClauses,
  ClauseBlock,
  TextRun,
} from "@/lib/contracts/buildContractClauses";
import {
  DEFAULT_CONTRACT_TITLE,
  computeContractFinancials,
  formatCurrencyTR,
  normalizeScopeItems,
  toTrUpper,
} from "@/lib/contracts/contractUtils";
import { amountToTurkishWords } from "@/lib/format/turkishCurrencyWords";

// Register Noto Sans font for full Unicode & Turkish Lira (₺, U+20BA) character support
Font.register({
  family: "Noto Sans",
  fonts: [
    {
      src: "https://fonts.gstatic.com/s/notosans/v42/o-0mIpQlx3QUlC5A4PNB6Ryti20_6n1iPHjcz6L1SoM-jCpoiyD9A99d.ttf",
      fontWeight: "normal",
    },
    {
      src: "https://fonts.gstatic.com/s/notosans/v42/o-0mIpQlx3QUlC5A4PNB6Ryti20_6n1iPHjcz6L1SoM-jCpoiyAaBN9d.ttf",
      fontWeight: "bold",
    },
  ],
});

// Disable hyphenation for clean Turkish text wrapping
Font.registerHyphenationCallback((word) => [word]);

// Design Tokens matching Cadance Proposal PDF
const COLORS = {
  headingDark: "#09090b",
  headingText: "#18181b",
  bodyText: "#27272a",
  secondaryText: "#52525b",
  mutedText: "#71717a",
  footerText: "#a1a1aa",
  accentBlue: "#2972f5",
  surfaceCard: "#fafafa",
  surfaceBand: "#f8fafc",
  tableHeaderBg: "#f4f4f5",
  borderLight: "#e4e4e7",
  borderBand: "#e2e8f0",
} as const;

const styles = StyleSheet.create({
  page: {
    paddingTop: 36,
    paddingHorizontal: 36,
    paddingBottom: 52,
    fontSize: 8.5,
    fontFamily: "Noto Sans",
    color: COLORS.bodyText,
    backgroundColor: "#ffffff",
    lineHeight: 1.5,
  },
  // 1. Header (Page 1 only)
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 14,
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.borderLight,
  },
  logoWrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  logo: {
    width: 48,
    height: 48,
    objectFit: "contain",
  },
  logoTextWrapper: {
    flexDirection: "column",
    justifyContent: "center",
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: COLORS.headingDark,
    letterSpacing: 0.2,
    lineHeight: 1.2,
  },
  brandSub: {
    fontSize: 9,
    color: COLORS.mutedText,
    marginTop: 2,
    lineHeight: 1.2,
  },
  metaBlock: {
    alignItems: "flex-end",
  },
  contractCode: {
    fontSize: 13,
    fontWeight: "bold",
    color: COLORS.accentBlue,
    lineHeight: 1.2,
  },
  metaDate: {
    fontSize: 8.5,
    color: COLORS.mutedText,
    marginTop: 2,
    lineHeight: 1.3,
  },
  metaProposalRef: {
    fontSize: 8,
    color: COLORS.footerText,
    marginTop: 2,
    lineHeight: 1.3,
  },

  // 2. Title Band
  titleBand: {
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: COLORS.surfaceBand,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: COLORS.borderBand,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.accentBlue,
  },
  titleMain: {
    fontSize: 11,
    fontWeight: "bold",
    color: COLORS.headingText,
    lineHeight: 1.3,
  },
  titleProject: {
    fontSize: 8.5,
    color: COLORS.secondaryText,
    marginTop: 2,
    lineHeight: 1.3,
  },

  // 3. Parties Grid
  partiesGrid: {
    flexDirection: "row",
    gap: 12,
    marginTop: 12,
  },
  partyCard: {
    flex: 1,
    backgroundColor: COLORS.surfaceCard,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  partyRoleLabel: {
    fontSize: 7.5,
    fontWeight: "bold",
    color: COLORS.accentBlue,
    letterSpacing: 0.5,
    marginBottom: 4,
    lineHeight: 1.2,
  },
  partyPrimary: {
    fontSize: 9.5,
    fontWeight: "bold",
    color: COLORS.headingText,
    marginBottom: 2,
    lineHeight: 1.35,
  },
  partyDetail: {
    fontSize: 8,
    color: COLORS.secondaryText,
    marginTop: 1.5,
    lineHeight: 1.35,
  },

  // 4. Project Summary Strip
  summaryStrip: {
    flexDirection: "row",
    backgroundColor: COLORS.surfaceBand,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 4,
    marginTop: 10,
    overflow: "hidden",
  },
  summaryColAddress: {
    width: "46%",
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRightWidth: 1,
    borderRightColor: COLORS.borderLight,
  },
  summaryColDuration: {
    width: "22%",
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRightWidth: 1,
    borderRightColor: COLORS.borderLight,
  },
  summaryColTotal: {
    width: "32%",
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  summaryLabel: {
    fontSize: 7,
    fontWeight: "bold",
    color: COLORS.mutedText,
    letterSpacing: 0.4,
    marginBottom: 2,
    lineHeight: 1.2,
  },
  summaryValueDark: {
    fontSize: 8.5,
    fontWeight: "bold",
    color: COLORS.headingText,
    lineHeight: 1.35,
  },
  summaryValueBlue: {
    fontSize: 9.5,
    fontWeight: "bold",
    color: COLORS.accentBlue,
    lineHeight: 1.3,
  },
  summaryVatSub: {
    fontSize: 7.5,
    color: COLORS.secondaryText,
    marginTop: 1,
    lineHeight: 1.2,
  },

  // 5. Intro & Clauses
  introText: {
    marginTop: 12,
    fontSize: 8.5,
    color: COLORS.bodyText,
    lineHeight: 1.5,
    textAlign: "justify",
  },
  clauseContainer: {
    marginTop: 11,
  },
  clauseHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 3,
    marginBottom: 5,
    borderBottomWidth: 0.5,
    borderBottomColor: COLORS.borderLight,
  },
  clauseNumberText: {
    fontSize: 9.5,
    fontWeight: "bold",
    color: COLORS.accentBlue,
  },
  clauseTitleText: {
    fontSize: 9.5,
    fontWeight: "bold",
    color: COLORS.headingText,
  },
  paragraph: {
    fontSize: 8.5,
    color: COLORS.bodyText,
    lineHeight: 1.5,
    marginBottom: 4.5,
    textAlign: "justify",
  },
  boldSpan: {
    fontWeight: "bold",
    color: COLORS.headingText,
  },
  bulletList: {
    marginTop: 1,
    marginBottom: 5,
    paddingLeft: 10,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 3,
  },
  bulletDot: {
    width: 10,
    fontSize: 8.5,
    fontWeight: "bold",
    color: COLORS.accentBlue,
    lineHeight: 1.5,
  },
  bulletText: {
    flex: 1,
    fontSize: 8.5,
    color: COLORS.bodyText,
    lineHeight: 1.5,
    textAlign: "justify",
  },
  writtenAmountRow: {
    paddingVertical: 5.5,
    paddingHorizontal: 8,
    backgroundColor: "#ffffff",
    borderTopWidth: 0.75,
    borderTopColor: "#e4e4e7",
  },
  writtenAmountText: {
    fontSize: 7.4,
    fontWeight: "bold",
    color: "#3f3f46",
    textAlign: "right",
    letterSpacing: 0.25,
  },

  // 6. Tables (Scope & Payment)
  table: {
    marginTop: 4,
    marginBottom: 7,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 4,
    overflow: "hidden",
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: COLORS.tableHeaderBg,
    paddingVertical: 6,
    paddingHorizontal: 7,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    alignItems: "center",
  },
  thText: {
    fontSize: 7.5,
    fontWeight: "bold",
    color: COLORS.secondaryText,
    lineHeight: 1.2,
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 6,
    paddingHorizontal: 7,
    borderBottomWidth: 0.5,
    borderBottomColor: COLORS.borderLight,
    alignItems: "flex-start",
  },
  tableRowAlt: {
    backgroundColor: COLORS.surfaceCard,
  },
  tableFooterRow: {
    flexDirection: "row",
    backgroundColor: COLORS.surfaceBand,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderBand,
    alignItems: "center",
    justifyContent: "space-between",
  },
  // Scope columns
  sColNo: { width: "8%", textAlign: "center" },
  sColTitle: { width: "28%", paddingRight: 6 },
  sColDesc: { width: "46%", paddingRight: 6 },
  sColPrice: { width: "18%", textAlign: "right" },
  sColTitleWide: { width: "32%", paddingRight: 8 },
  sColDescWide: { width: "60%" },
  // Payment columns
  pColOrder: { width: "18%", paddingRight: 6 },
  pColTiming: { width: "48%", paddingRight: 6 },
  pColPercent: { width: "12%", textAlign: "center" },
  pColAmount: { width: "22%", textAlign: "right" },

  tdNo: {
    fontSize: 8,
    fontWeight: "bold",
    color: COLORS.mutedText,
  },
  tdTitle: {
    fontSize: 8,
    fontWeight: "bold",
    color: COLORS.headingText,
    lineHeight: 1.35,
  },
  tdDesc: {
    fontSize: 7.8,
    color: COLORS.secondaryText,
    lineHeight: 1.35,
  },
  tdAmount: {
    fontSize: 8,
    fontWeight: "bold",
    color: COLORS.headingText,
  },
  tdPercent: {
    fontSize: 8,
    fontWeight: "bold",
    color: COLORS.accentBlue,
  },
  tableFooterLabel: {
    fontSize: 8,
    fontWeight: "bold",
    color: COLORS.headingText,
  },
  tableFooterValue: {
    fontSize: 9.5,
    fontWeight: "bold",
    color: COLORS.accentBlue,
  },

  // Bank Box
  bankBox: {
    marginTop: 2,
    marginBottom: 7,
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: COLORS.surfaceBand,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: COLORS.borderBand,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.accentBlue,
  },
  bankBoxTitle: {
    fontSize: 7.5,
    fontWeight: "bold",
    color: COLORS.accentBlue,
    letterSpacing: 0.4,
    marginBottom: 3,
    lineHeight: 1.2,
  },
  bankLine: {
    fontSize: 8,
    color: COLORS.bodyText,
    lineHeight: 1.45,
  },
  bankIbanValue: {
    fontWeight: "bold",
    color: COLORS.headingText,
    letterSpacing: 0.4,
  },

  // Special Notes Box
  specialNotesBox: {
    marginTop: 11,
    paddingVertical: 8,
    paddingHorizontal: 11,
    backgroundColor: COLORS.surfaceBand,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: COLORS.borderBand,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.accentBlue,
  },
  specialNotesTitle: {
    fontSize: 8.5,
    fontWeight: "bold",
    color: COLORS.headingText,
    marginBottom: 4,
  },
  specialNotesBody: {
    fontSize: 8.2,
    color: COLORS.bodyText,
    lineHeight: 1.48,
  },

  // 7. Signature & Stamp Block (Unbreakable)
  signatureGrid: {
    flexDirection: "row",
    gap: 14,
    marginTop: 16,
  },
  signatureCard: {
    flex: 1,
    minHeight: 96,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 4,
    paddingVertical: 9,
    paddingHorizontal: 11,
    justifyContent: "space-between",
  },
  signatureRole: {
    fontSize: 7.5,
    fontWeight: "bold",
    color: COLORS.accentBlue,
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  signatureName: {
    fontSize: 8.8,
    fontWeight: "bold",
    color: COLORS.headingText,
    lineHeight: 1.3,
  },
  signatureSub: {
    fontSize: 8,
    color: COLORS.secondaryText,
    marginTop: 2,
    lineHeight: 1.3,
  },
  signatureLineWrapper: {
    marginTop: 28,
    borderTopWidth: 0.75,
    borderTopColor: "#d4d4d8",
    paddingTop: 4,
  },
  signatureLineText: {
    fontSize: 7.5,
    color: COLORS.mutedText,
  },

  // 8. Fixed Running Footer (Every Page)
  runningFooter: {
    position: "absolute",
    bottom: 20,
    left: 36,
    right: 36,
    paddingTop: 6,
    borderTopWidth: 0.75,
    borderTopColor: COLORS.borderLight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  footerLeft: {
    fontSize: 7,
    color: COLORS.footerText,
    width: "48%",
  },
  footerCenter: {
    fontSize: 7.5,
    color: COLORS.mutedText,
    textAlign: "center",
    width: "16%",
  },
  footerRight: {
    fontSize: 7,
    color: COLORS.mutedText,
    textAlign: "right",
    width: "36%",
  },
});

const renderRuns = (runs: TextRun[]) =>
  runs.map((run, idx) =>
    run.bold ? (
      <Text key={idx} style={styles.boldSpan}>
        {run.text}
      </Text>
    ) : (
      <Text key={idx}>{run.text}</Text>
    )
  );

interface ContractPDFProps {
  data: RenovationContractData;
}

export const ContractPDFDocument = ({ data }: ContractPDFProps) => {
  const content = buildContractClauses(data);
  const financials = computeContractFinancials(data);
  const items = normalizeScopeItems(data.items || []);
  const showItemPrices = Boolean(data.showItemPrices);
  const client = data.client;

  const clientIdentityLabel =
    client.type === "corporate" ? "VKN" : "T.C. Kimlik No";
  const clientContactLine = [
    client.phone?.trim() ? `Tel: ${client.phone.trim()}` : "",
    client.email?.trim() || "",
  ]
    .filter(Boolean)
    .join(" • ");

  const renderScopeTable = () => (
    <View style={styles.table}>
      <View style={styles.tableHeader} fixed>
        <View style={styles.sColNo}>
          <Text style={styles.thText}>{toTrUpper("No")}</Text>
        </View>
        <View style={showItemPrices ? styles.sColTitle : styles.sColTitleWide}>
          <Text style={styles.thText}>{toTrUpper("İş Kalemi")}</Text>
        </View>
        <View style={showItemPrices ? styles.sColDesc : styles.sColDescWide}>
          <Text style={styles.thText}>{toTrUpper("Açıklama / Kapsam")}</Text>
        </View>
        {showItemPrices && (
          <View style={styles.sColPrice}>
            <Text style={styles.thText}>{toTrUpper("Tutar")}</Text>
          </View>
        )}
      </View>

      {items.length > 0 ? (
        items.map((item, idx) => (
          <View
            key={item.id || idx}
            style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
            wrap={false}
          >
            <View style={styles.sColNo}>
              <Text style={styles.tdNo}>{item.no}</Text>
            </View>
            <View
              style={showItemPrices ? styles.sColTitle : styles.sColTitleWide}
            >
              <Text style={styles.tdTitle}>{item.title || "—"}</Text>
            </View>
            <View
              style={showItemPrices ? styles.sColDesc : styles.sColDescWide}
            >
              <Text style={styles.tdDesc}>{item.description || "—"}</Text>
            </View>
            {showItemPrices && (
              <View style={styles.sColPrice}>
                <Text style={styles.tdAmount}>
                  ₺ {formatCurrencyTR(item.amount)}
                </Text>
              </View>
            )}
          </View>
        ))
      ) : (
        <View style={styles.tableRow}>
          <Text style={styles.tdDesc}>İş kalemi belirtilmemiştir.</Text>
        </View>
      )}

      <View style={styles.tableFooterRow} wrap={false}>
        <Text style={styles.tableFooterLabel}>
          {toTrUpper("Sözleşme Toplam Bedeli")} ({financials.summaryVatBadge})
        </Text>
        <Text style={styles.tableFooterValue}>
          ₺ {financials.summaryAmountFormatted}
        </Text>
      </View>
    </View>
  );

  const renderPaymentTable = () => (
    <View style={styles.table} wrap={false}>
      <View style={styles.tableHeader}>
        <View style={styles.pColOrder}>
          <Text style={styles.thText}>{toTrUpper("Aşama")}</Text>
        </View>
        <View style={styles.pColTiming}>
          <Text style={styles.thText}>{toTrUpper("Ödeme Zamanı")}</Text>
        </View>
        <View style={styles.pColPercent}>
          <Text style={styles.thText}>{toTrUpper("Oran")}</Text>
        </View>
        <View style={styles.pColAmount}>
          <Text style={styles.thText}>{toTrUpper("Tutar (TL)")}</Text>
        </View>
      </View>

      {financials.installmentsWithAmounts.map((inst, idx) => (
        <View
          key={inst.id || idx}
          style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
        >
          <View style={styles.pColOrder}>
            <Text style={styles.tdTitle}>
              {inst.orderLabel || `${idx + 1}. ÖDEME`}
            </Text>
          </View>
          <View style={styles.pColTiming}>
            <Text style={styles.tdDesc}>{inst.timing || "—"}</Text>
          </View>
          <View style={styles.pColPercent}>
            <Text style={styles.tdPercent}>%{inst.percentage}</Text>
          </View>
          <View style={styles.pColAmount}>
            <Text style={styles.tdAmount}>₺ {inst.formattedAmount}</Text>
          </View>
        </View>
      ))}

      <View style={styles.tableFooterRow}>
        <Text style={styles.tableFooterLabel}>
          {data.isInvoiced
            ? toTrUpper("Toplam Ödeme Tutarı (KDV Dahil)")
            : toTrUpper("Toplam Ödeme Tutarı")}
        </Text>
        <Text style={styles.tableFooterValue}>
          ₺ {financials.formattedGrandTotal}
        </Text>
      </View>

      {financials.grandTotal > 0 && (
        <View style={styles.writtenAmountRow}>
          <Text style={styles.writtenAmountText}>
            YAZIYLA: {amountToTurkishWords(financials.grandTotal)}
          </Text>
        </View>
      )}
    </View>
  );

  const renderBankBox = () => (
    <View style={styles.bankBox} wrap={false}>
      <Text style={styles.bankBoxTitle}>
        {toTrUpper("Resmi Şirket Banka ve IBAN Bilgileri")}
      </Text>
      <Text style={styles.bankLine}>
        <Text style={styles.boldSpan}>Hesap Sahibi: </Text>
        {CADANCE_COMPANY_INFO.accountHolder}
      </Text>
      <Text style={styles.bankLine}>
        <Text style={styles.boldSpan}>Banka: </Text>
        {CADANCE_COMPANY_INFO.bankName}
      </Text>
      <Text style={styles.bankLine}>
        <Text style={styles.boldSpan}>IBAN: </Text>
        <Text style={styles.bankIbanValue}>
          {CADANCE_COMPANY_INFO.ibanFormatted}
        </Text>
      </Text>
    </View>
  );

  const renderBlock = (block: ClauseBlock, idx: number) => {
    switch (block.type) {
      case "paragraph":
        return (
          <Text key={idx} style={styles.paragraph}>
            {renderRuns(block.runs)}
          </Text>
        );
      case "bullets":
        return (
          <View key={idx} style={styles.bulletList}>
            {block.items.map((bullet, bIdx) => (
              <View key={bIdx} style={styles.bulletRow} wrap={false}>
                <Text style={styles.bulletDot}>•</Text>
                <Text style={styles.bulletText}>{bullet}</Text>
              </View>
            ))}
          </View>
        );
      case "scope_table":
        return <View key={idx}>{renderScopeTable()}</View>;
      case "payment_table":
        return <View key={idx}>{renderPaymentTable()}</View>;
      case "bank_box":
        return <View key={idx}>{renderBankBox()}</View>;
      default:
        return null;
    }
  };

  return (
    <Document
      title={data.contractName || "Anahtar Teslim Tadilat Sözleşmesi"}
      author={CADANCE_COMPANY_INFO.legalName}
    >
      <Page size="A4" style={styles.page}>
        {/* 1. HEADER (Page 1 only) */}
        <View style={styles.header}>
          <View style={styles.logoWrapper}>
            <Image src={CADANCE_COMPANY_INFO.logoUrl} style={styles.logo} />
            <View style={styles.logoTextWrapper}>
              <Text style={styles.brandTitle}>CADANCE MİMARLIK</Text>
              <Text style={styles.brandSub}>
                Sanayi ve Ticaret Limited Şirketi
              </Text>
            </View>
          </View>
          <View style={styles.metaBlock}>
            {data.contractCode?.trim() ? (
              <Text style={styles.contractCode}>
                {data.contractCode.trim()}
              </Text>
            ) : null}
            <Text style={styles.metaDate}>
              Sözleşme Tarihi: {content.formattedDate}
            </Text>
            {data.proposalRef?.trim() ? (
              <Text style={styles.metaProposalRef}>
                Ref. Teklif: {data.proposalRef.trim()}
              </Text>
            ) : null}
          </View>
        </View>

        {/* 2. TITLE BAND */}
        <View style={styles.titleBand}>
          <Text style={styles.titleMain}>
            {toTrUpper(data.contractTitle?.trim() || DEFAULT_CONTRACT_TITLE)}
          </Text>
          {data.projectName?.trim() ? (
            <Text style={styles.titleProject}>{data.projectName.trim()}</Text>
          ) : null}
        </View>

        {/* 3. PARTIES GRID */}
        <View style={styles.partiesGrid} wrap={false}>
          {/* Left Card: İŞVEREN */}
          <View style={styles.partyCard}>
            <Text style={styles.partyRoleLabel}>{toTrUpper("İşveren")}</Text>
            <Text style={styles.partyPrimary}>
              {client.name?.trim() || "İşveren Adı / Unvanı Belirtilmedi"}
            </Text>
            {client.identityOrTaxNo?.trim() ? (
              <Text style={styles.partyDetail}>
                {client.type === "corporate" && client.taxOffice?.trim()
                  ? `${client.taxOffice.trim()} — `
                  : ""}
                {clientIdentityLabel}: {client.identityOrTaxNo.trim()}
              </Text>
            ) : client.type === "corporate" && client.taxOffice?.trim() ? (
              <Text style={styles.partyDetail}>
                Vergi Dairesi: {client.taxOffice.trim()}
              </Text>
            ) : null}
            {client.type === "corporate" && client.authorizedPerson?.trim() ? (
              <Text style={styles.partyDetail}>
                Yetkili: {client.authorizedPerson.trim()}
              </Text>
            ) : null}
            {clientContactLine ? (
              <Text style={styles.partyDetail}>{clientContactLine}</Text>
            ) : null}
            {client.address?.trim() ? (
              <Text style={styles.partyDetail}>{client.address.trim()}</Text>
            ) : null}
          </View>

          {/* Right Card: YÜKLENİCİ (Fixed Company Info) */}
          <View style={styles.partyCard}>
            <Text style={styles.partyRoleLabel}>{toTrUpper("Yüklenici")}</Text>
            <Text style={styles.partyPrimary}>
              {CADANCE_COMPANY_INFO.legalName}
            </Text>
            <Text style={styles.partyDetail}>
              {CADANCE_COMPANY_INFO.address}
            </Text>
            <Text style={styles.partyDetail}>
              {CADANCE_COMPANY_INFO.taxOffice} — VKN:{" "}
              {CADANCE_COMPANY_INFO.taxNumber}
            </Text>
            <Text style={styles.partyDetail}>
              Mersis No: {CADANCE_COMPANY_INFO.mersisNo} | Tic. Sicil No:{" "}
              {CADANCE_COMPANY_INFO.tradeRegistryNo}
            </Text>
            <Text style={styles.partyDetail}>
              Tel: {CADANCE_COMPANY_INFO.phone} • {CADANCE_COMPANY_INFO.email}
            </Text>
          </View>
        </View>

        {/* 4. PROJECT SUMMARY STRIP */}
        <View style={styles.summaryStrip} wrap={false}>
          <View style={styles.summaryColAddress}>
            <Text style={styles.summaryLabel}>
              {toTrUpper("Taşınmaz Adresi")}
            </Text>
            <Text style={styles.summaryValueDark}>
              {data.propertyAddress?.trim() || "—"}
            </Text>
          </View>
          <View style={styles.summaryColDuration}>
            <Text style={styles.summaryLabel}>
              {toTrUpper("Termin Süresi")}
            </Text>
            <Text style={styles.summaryValueDark}>
              {Math.max(1, Number(data.durationWorkDays) || 28)} İş Günü
            </Text>
          </View>
          <View style={styles.summaryColTotal}>
            <Text style={styles.summaryLabel}>
              {toTrUpper("Toplam Bedel")}
            </Text>
            <Text style={styles.summaryValueBlue}>
              ₺ {financials.summaryAmountFormatted}
            </Text>
            <Text style={styles.summaryVatSub}>
              {financials.summaryVatBadge}
            </Text>
          </View>
        </View>

        {/* 5. INTRO PARAGRAPH */}
        <Text style={styles.introText}>{renderRuns(content.introRuns)}</Text>

        {/* 6. CLAUSES (14 or 13 dynamic clauses) */}
        {content.clauses.map((clause) => {
          const [firstBlock, ...restBlocks] = clause.blocks;

          return (
            <View key={clause.number} style={styles.clauseContainer}>
              {/* Special notes box rendered right before final clause */}
              {clause.isFinalClause && content.specialNotes ? (
                <View style={styles.specialNotesBox} wrap={false}>
                  <Text style={styles.specialNotesTitle}>
                    {toTrUpper("Özel Hükümler")}
                  </Text>
                  <Text style={styles.specialNotesBody}>
                    {content.specialNotes}
                  </Text>
                </View>
              ) : null}

              {/* Keep clause header paired with its first paragraph so headings are never orphaned */}
              <View
                wrap={false}
                style={clause.isFinalClause && content.specialNotes ? { marginTop: 11 } : undefined}
              >
                <View style={styles.clauseHeader}>
                  <Text style={styles.clauseNumberText}>
                    {clause.numberLabel}
                  </Text>
                  <Text style={styles.clauseTitleText}>
                    {" "}
                    — {toTrUpper(clause.title)}
                  </Text>
                </View>
                {firstBlock ? renderBlock(firstBlock, 0) : null}
              </View>

              {restBlocks.map((block, idx) => renderBlock(block, idx + 1))}
            </View>
          );
        })}

        {/* 7. SIGNATURE & STAMP BLOCK (Unbreakable) */}
        <View style={styles.signatureGrid} wrap={false}>
          <View style={styles.signatureCard}>
            <View>
              <Text style={styles.signatureRole}>{toTrUpper("İşveren")}</Text>
              <Text style={styles.signatureName}>
                {client.name?.trim() || "—"}
              </Text>
              {client.type === "corporate" &&
              client.authorizedPerson?.trim() ? (
                <Text style={styles.signatureSub}>
                  Yetkili: {client.authorizedPerson.trim()}
                </Text>
              ) : null}
            </View>
            <View style={styles.signatureLineWrapper}>
              <Text style={styles.signatureLineText}>İmza / Kaşe</Text>
            </View>
          </View>

          <View style={styles.signatureCard}>
            <View>
              <Text style={styles.signatureRole}>{toTrUpper("Yüklenici")}</Text>
              <Text style={styles.signatureName}>
                {CADANCE_COMPANY_INFO.legalName}
              </Text>
              {data.authorizedSigner?.trim() ? (
                <Text style={styles.signatureSub}>
                  Yetkili: {data.authorizedSigner.trim()}
                </Text>
              ) : null}
            </View>
            <View style={styles.signatureLineWrapper}>
              <Text style={styles.signatureLineText}>İmza / Kaşe</Text>
            </View>
          </View>
        </View>

        {/* 8. FIXED RUNNING FOOTER ON EVERY PAGE */}
        <View style={styles.runningFooter} fixed>
          <Text style={styles.footerLeft}>
            Cadance Mimarlık San. ve Tic. Ltd. Şti. • Tel:{" "}
            {CADANCE_COMPANY_INFO.phone} • {CADANCE_COMPANY_INFO.website}
          </Text>
          <Text
            style={styles.footerCenter}
            render={({ pageNumber, totalPages }) =>
              `Sayfa ${pageNumber} / ${totalPages}`
            }
          />
          <Text style={styles.footerRight}>
            İşveren Paraf: _____   Yüklenici Paraf: _____
          </Text>
        </View>
      </Page>
    </Document>
  );
};
