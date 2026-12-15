export interface ContractInstallment {
  id: string;
  orderLabel: string; // Örn: "1. ÖDEME"
  timing: string; // Örn: "Sözleşme imzası ile birlikte (Peşinat)"
  percentage: number; // 0 - 100 arası, toplamları tam 100 olmalı
}

export interface ContractScopeItem {
  id?: string;
  no: string; // "01", "02" ... (her zaman sıralı index + 1)
  title: string;
  description: string;
  amount: number;
}

export type ContractClientType = "individual" | "corporate";
export type ContractVatMode = "excluded" | "included";
export type ContractStampTaxBearer = "shared" | "client" | "contractor";
export type ContractKind = "main" | "addendum";
export type ContractStatus = "draft" | "pending_signature" | "signed" | "superseded";

export interface ContractClientInfo {
  type: ContractClientType;
  name: string;
  identityOrTaxNo: string; // Bireysel: TC Kimlik No, Kurumsal: VKN
  taxOffice?: string; // Sadece corporate seçiliyse
  authorizedPerson?: string; // Kurumsal ise yetkili ad soyad
  address: string; // Kanuni tebligat adresi
  phone: string;
  email?: string;
}

export interface RenovationContractData {
  id?: string;
  projectId?: string;
  proposalId?: string;
  proposalRef?: string; // Kaynak teklifin adı/kodu (opsiyonel, serbest metin)

  // Serbestçe değiştirilebilir belge adlandırma alanları
  contractTitle?: string; // Belge içindeki ana başlık bandı (Varsayılan: "ANAHTAR TESLİM TADİLAT VE UYGULAMA SÖZLEŞMESİ")
  contractName: string; // PDF & Google Docs dosya adı ve kayıt adı
  contractCode: string; // Sağ üstte görünen belge kodu / referans (serbest input, boş da bırakılabilir)
  contractDate: string; // "DD.MM.YYYY"
  projectName: string; // Proje adı (tekliften ön-doldurulur, değiştirilebilir)
  propertyAddress: string; // Tadilatın yapılacağı taşınmazın açık adresi
  authorizedSigner?: string; // Opsiyonel: Yüklenici adına imzalayacak yetkili adı (boşsa sadece şirket unvanı görünür)

  client: ContractClientInfo;

  items: ContractScopeItem[];
  subtotal: number;
  isInvoiced: boolean; // Varsayılan: true. True iken IBAN kilitli olarak resmi İş Bankası IBAN'ı kullanılır.
  vatMode: ContractVatMode; // 'excluded' -> "+ %20 KDV", 'included' -> "KDV Dahil"
  vatRate: number; // Varsayılan: 20
  showItemPrices: boolean; // Varsayılan: false (tabloda sadece iş kapsamı, en altta toplam bedel)
  showBankDetails: boolean; // Varsayılan: true (isInvoiced === true iken daima true ve resmi İş Bankası IBAN'ı kilitli)

  startWithinWorkDays: number; // Varsayılan: 7
  durationWorkDays: number; // Varsayılan: 28
  installments: ContractInstallment[]; // Varsayılan: %50 Peşinat, %30 Ara Ödeme, %20 Kesin Kabul

  extraWorkMarginPercent: number; // Varsayılan: 30
  warrantyYears: number; // Varsayılan: 1
  cancellationPenaltyPercent: number; // Varsayılan: 15
  stampTaxBearer: ContractStampTaxBearer; // Varsayılan: 'shared'
  allowPortfolioUsage: boolean; // Varsayılan: true
  specialNotes?: string; // Opsiyonel özel hükümler

  // Google Docs entegrasyon bilgisi
  googleDocId?: string;
  googleDocUrl?: string;

  // Sözleşme türü (Ana / Ek) ve onay durumu
  contractKind?: ContractKind;
  status?: ContractStatus;
}
