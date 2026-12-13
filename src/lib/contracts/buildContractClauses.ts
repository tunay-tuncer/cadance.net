import { CADANCE_COMPANY_INFO } from "@/constants/companyInfo";
import { RenovationContractData } from "@/types/contract";
import {
  DEFAULT_CONTRACT_TITLE,
  computeContractFinancials,
  formatContractDateTR,
} from "./contractUtils";

export interface TextRun {
  text: string;
  bold?: boolean;
}

export type ClauseBlock =
  | { type: "paragraph"; runs: TextRun[] }
  | { type: "bullets"; items: string[] }
  | { type: "scope_table" }
  | { type: "payment_table" }
  | { type: "bank_box" };

export interface ContractClause {
  number: number;
  numberLabel: string; // "MADDE 01"
  title: string; // e.g. "SÖZLEŞMENİN KONUSU VE İŞİN KAPSAMI"
  blocks: ClauseBlock[];
  isFinalClause?: boolean;
}

export interface BuiltContractDocumentContent {
  introRuns: TextRun[];
  clauses: ContractClause[];
  totalClauseCount: number;
  specialNotes: string | null;
  formattedDate: string;
}

const t = (text: string, bold = false): TextRun => (bold ? { text, bold: true } : { text });

export function buildContractClauses(
  data: RenovationContractData
): BuiltContractDocumentContent {
  const financials = computeContractFinancials(data);
  const formattedDate = formatContractDateTR(data.contractDate);
  const propertyAddress =
    data.propertyAddress?.trim() || "........................................................";
  const clientName =
    data.client?.name?.trim() || "........................................";
  const durationWorkDays = Math.max(1, Number(data.durationWorkDays) || 28);
  const startWithinWorkDays = Math.max(1, Number(data.startWithinWorkDays) || 7);
  const extraWorkMarginPercent = Number.isFinite(Number(data.extraWorkMarginPercent))
    ? Number(data.extraWorkMarginPercent)
    : 30;
  const warrantyYears = Math.max(1, Number(data.warrantyYears) || 1);
  const cancellationPenaltyPercent = Number.isFinite(
    Number(data.cancellationPenaltyPercent)
  )
    ? Number(data.cancellationPenaltyPercent)
    : 15;

  const totalClauseCount = data.allowPortfolioUsage ? 14 : 13;

  const contractTitle =
    data.contractTitle?.trim() || DEFAULT_CONTRACT_TITLE;

  const introRuns: TextRun[] = [
    t(`İşbu ${contractTitle} ("Sözleşme"), `),
    t(propertyAddress, true),
    t(
      ' adresinde bulunan taşınmazın ("Taşınmaz") iç mimari tamirat, tadilat, imalat ve dekorasyon işlerinin ("İş") yürütülmesine ilişkin olarak; yukarıda bilgileri yer alan '
    ),
    t(clientName, true),
    t(' (bundan böyle '),
    t('"İŞVEREN"', true),
    t(" olarak anılacaktır) ile "),
    t(CADANCE_COMPANY_INFO.legalName, true),
    t(" (bundan böyle "),
    t('"YÜKLENİCİ"', true),
    t(
      " olarak anılacaktır) arasında, aşağıda belirtilen hüküm ve şartlar çerçevesinde tanzim, kabul ve imza edilmiştir."
    ),
  ];

  // Clause 2.1 pricing sentence
  const clause21Runs: TextRun[] = [
    t("2.1. Madde 1'de tanımlanan işlerin toplam götürü bedeli "),
  ];
  if (!data.isInvoiced) {
    clause21Runs.push(
      t(`${financials.formattedSubtotal} TL`, true),
      t("'dir.")
    );
  } else if (data.vatMode === "excluded") {
    clause21Runs.push(
      t(`${financials.formattedSubtotal} TL + %${financials.vatRate} KDV`, true),
      t(" (KDV Dahil Toplam: "),
      t(`${financials.formattedGrandTotal} TL`, true),
      t(")'dir.")
    );
  } else {
    clause21Runs.push(
      t("KDV dahil "),
      t(`${financials.formattedGrandTotal} TL`, true),
      t("'dir.")
    );
  }

  const clause22Text = financials.effectiveShowBankDetails
    ? "2.2. Sözleşme bedeli, aşağıdaki ödeme tablosuna uygun olarak İşveren tarafından Yüklenici'nin aşağıda belirtilen resmi şirket banka hesabına ödenecektir:"
    : "2.2. Sözleşme bedeli, aşağıdaki ödeme tablosuna uygun olarak İşveren tarafından Yüklenici'ye ödenecektir:";

  const clause2Blocks: ClauseBlock[] = [
    { type: "paragraph", runs: clause21Runs },
    { type: "paragraph", runs: [t(clause22Text)] },
    { type: "payment_table" },
  ];
  if (financials.effectiveShowBankDetails) {
    clause2Blocks.push({ type: "bank_box" });
  }
  clause2Blocks.push({
    type: "paragraph",
    runs: [
      t("2.3. Sözleşme bedeli, işbu Sözleşme'de belirlenen "),
      t(`${durationWorkDays} iş günlük`, true),
      t(
        " normal termin süresi boyunca sabittir. Ancak İşveren kaynaklı gecikmeler (ödeme aksaması, malzeme/renk onaylarının gecikmesi, resmi/yönetim izinlerinin alınamaması, taşınmazın geç teslimi veya sonradan talep edilen kapsam değişiklikleri) nedeniyle işin termin süresini aşması halinde, uzayan dönem içerisinde malzeme ve işçilik birim fiyatlarında meydana gelecek belgeli maliyet artışları İşveren'e yansıtılacak veya tarafların yazılı mutabakatı ile eşdeğer maliyet optimizasyonu yapılacaktır."
      ),
    ],
  });

  const stampTaxSentence =
    data.stampTaxBearer === "client"
      ? "İşveren tarafından karşılanacaktır."
      : data.stampTaxBearer === "contractor"
        ? "Yüklenici tarafından karşılanacaktır."
        : "Taraflarca yarı yarıya (%50 – %50) karşılanacaktır.";

  const clauses: ContractClause[] = [];
  let nextNum = 1;

  const pushClause = (
    title: string,
    blocks: ClauseBlock[],
    isFinalClause = false
  ) => {
    const num = nextNum++;
    clauses.push({
      number: num,
      numberLabel: `MADDE ${String(num).padStart(2, "0")}`,
      title,
      blocks,
      isFinalClause,
    });
  };

  // MADDE 01
  pushClause("SÖZLEŞMENİN KONUSU VE İŞİN KAPSAMI", [
    {
      type: "paragraph",
      runs: [
        t(
          "1.1. Yüklenici, Taşınmaz'da aşağıda detayları belirtilen imalat, tedarik ve uygulama kalemlerini onaylı tasarım/planlara, fen ve sanat kurallarına uygun olarak anahtar teslim şeklinde gerçekleştirmeyi taahhüt eder:"
        ),
      ],
    },
    { type: "scope_table" },
    {
      type: "paragraph",
      runs: [
        t(
          "1.2. Yukarıdaki tabloda açıkça belirtilmeyen hiçbir imalat, ürün tedariki, nakliye veya montaj kalemi işbu Sözleşme kapsamına dahil değildir."
        ),
      ],
    },
  ]);

  // MADDE 02
  pushClause(
    "SÖZLEŞME BEDELİ, ÖDEME PLANI VE MALİYET DEĞİŞİKLİKLERİ",
    clause2Blocks
  );

  // MADDE 03
  pushClause("İŞİN KONTROLÜ VE DENETİMİ", [
    {
      type: "paragraph",
      runs: [
        t(
          "3.1. Tadilat ve imalat süreçleri Yüklenici tarafından düzenli olarak kontrol ve koordine edilir."
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "3.2. İşveren veya yazılı olarak yetkilendireceği temsilcisi, çalışma düzenini ve iş güvenliğini aksatmamak kaydıyla işin her aşamasını yerinde inceleyebilir. Onaylanan kapsam ve teknik standartlara aykırı olduğu tespit edilen kusurlu imalat veya malzemelerin düzeltilmesi Yüklenici'den yazılı olarak talep edilebilir."
        ),
      ],
    },
  ]);

  // MADDE 04
  pushClause("EK İŞLER VE KAPSAM DEĞİŞİKLİKLERİ", [
    {
      type: "paragraph",
      runs: [
        t(
          '4.1. Madde 1 kapsamı dışında kalan veya İşveren tarafından uygulama sürecinde sonradan talep edilen revizyon, ilave imalat ve değişiklikler "Ek İş" olarak kabul edilir.'
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "4.2. Ek işlerin bedeli, Yüklenici tarafından sunulan güncel malzeme ve işçilik maliyeti üzerine "
        ),
        t(`%${extraWorkMarginPercent} Yüklenici kârı ve genel gider payı`, true),
        t(" eklenerek hesaplanır."),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "4.3. Taraflar arasında ek işin kapsamı, bedeli ve termin süresine etkisi konusunda yazılı mutabakat (ıslak imza, e-posta veya kurumsal WhatsApp hattı üzerinden yazılı onay) sağlanmadan ilgili ek imalata başlanmaz. Onaylanan her ek işin gerektirdiği uygulama süresi, Madde 6'da belirtilen termin süresine ilave edilir."
        ),
      ],
    },
  ]);

  // MADDE 05
  pushClause("ÖNGÖRÜLEMEYEN GİZLİ AYIPLAR VE MEVCUT YAPI SORUNLARI", [
    {
      type: "paragraph",
      runs: [
        t(
          "5.1. Kırım, söküm veya kazı işlemleri sonrasında mevcut yapıda önceden öngörülmesi mümkün olmayan gizli kusurların (çürümüş tesisat hatları, şap altı bozukluklar, statik/taşıyıcı engeller, gizli nem/su kaçakları, standart dışı elektrik/mekanik altyapı vb.) ortaya çıkması halinde Yüklenici durumu derhal görsellerle İşveren'e bildirir."
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "5.2. Bu tür mevcut yapı kaynaklı zorunlu müdahaleler işbu Sözleşme bedeline dahil olmayıp, Madde 4 hükümleri çerçevesinde İşveren'in yazılı onayı ile ek iş olarak fiyatlandırılır ve gerekli ek süre termine eklenir."
        ),
      ],
    },
  ]);

  // MADDE 06
  pushClause("İŞE BAŞLAMA, TERMİN SÜRESİ VE MÜCBİR SEBEPLER", [
    {
      type: "paragraph",
      runs: [
        t(
          "6.1. Yüklenici; (i) işbu Sözleşme'nin imzalanması, (ii) Madde 2'de belirtilen 1. ödemenin (peşinatın) Yüklenici hesabına eksiksiz geçmesi, (iii) gerekli resmi/site izinlerinin alınması ve (iv) Taşınmaz'ın çalışmaya hazır halde teslim edilmesi şartlarının tamamının gerçekleşmesini takiben en geç "
        ),
        t(`${startWithinWorkDays} iş günü`, true),
        t(" içinde işe başlar."),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t("6.2. Yüklenici, fiilen işe başlama tarihinden itibaren "),
        t(`${durationWorkDays} iş günü`, true),
        t(
          " içinde taahhüt ettiği işleri tamamlar. Pazar günleri, resmi ve dini bayram tatilleri ile apartman/site yönetimince çalışmanın yasaklandığı günler iş gününe dahil değildir."
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "6.3. Mücbir sebepler (doğal afet, salgın, genel grev, tedarik zinciri kesintileri vb.) veya Yüklenici'den kaynaklanmayan gecikmeler (ödeme gecikmesi, onay bekleme süresi, yönetim kısıtlamaları, ek işler vb.) halinde durum yazılı olarak kayıt altına alınır ve geçen süre termin süresine doğrudan eklenir."
        ),
      ],
    },
  ]);

  // MADDE 07
  pushClause("İŞİN TESLİMİ VE KESİN KABUL", [
    {
      type: "paragraph",
      runs: [
        t(
          "7.1. Yüklenici, Sözleşme kapsamındaki işleri tamamladığında durumu İşveren'e yazılı olarak (e-posta veya kurumsal mesajlaşma hattı ile) bildirir."
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t("7.2. İşveren, bildirim tarihinden itibaren en geç "),
        t("7 (yedi) takvim günü", true),
        t(
          ' içinde Taşınmaz\'da hazır bulunarak kesin kabul kontrolünü yapar. Eksiklik bulunmaması halinde taraflarca "İş Teslim ve Kesin Kabul Tutanağı" imzalanır; tespit edilen makul eksiklikler varsa tutanağa işlenerek Yüklenici tarafından giderilir.'
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t("7.3. "),
        t("Zımni Kabul:", true),
        t(
          " İşveren'in yazılı bildirime rağmen 7 takvim günü içinde haklı ve yazılı bir ayıp bildiriminde bulunmaksızın teslim almaktan kaçınması veya Taşınmaz'ı fiilen kullanmaya/taşınmaya başlaması halinde, iş eksiksiz olarak kesin kabul edilmiş sayılır; son hakediş ödemesi derhal muaccel hale gelir ve garanti süresi bu tarihten itibaren başlar."
        ),
      ],
    },
  ]);

  // MADDE 08
  pushClause("GARANTİ KAPSAMI VE İSTİSNALAR", [
    {
      type: "paragraph",
      runs: [
        t(
          "8.1. Yüklenici, gerçekleştirdiği işçilik ve uygulamalara kesin kabul tarihinden itibaren "
        ),
        t(`${warrantyYears} yıl`, true),
        t(" süreyle işçilik garantisi verir."),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "8.2. Projede kullanılan tüm vitrifiye, armatür, elektrik/mekanik ekipman, parke, seramik, tezgah, doğrama ve benzeri malzemelerin garantisi, ilgili üretici/tedarikçi firmaların teknik föylerinde belirttikleri süre ve koşullar kapsamındadır. Üretici kaynaklı malzeme ayıplarından ilgili üretici/tedarikçi sorumludur."
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [t("8.3. Aşağıdaki durumlar garanti kapsamı dışındadır:")],
    },
    {
      type: "bullets",
      items: [
        "Kullanıcı hatası, yanlış temizlik/kimyasal kullanımı, darbe veya olağan kullanım kaynaklı aşınma ve kirlenmeler (boya lekelenmesi, silikon/derz kararması vb.),",
        "Bina ana tesisatlarından (ana kolon, çatı, dış cephe, komşu bağımsız bölüm sızıntıları, yapısal oturma ve nem/rutubet) kaynaklanan hasarlar,",
        "Kesin kabul sonrası Yüklenici'nin yazılı onayı olmaksızın üçüncü şahıslar veya İşveren tarafından yapılan müdahale, tadilat ve eklemeler.",
      ],
    },
  ]);

  // MADDE 09
  pushClause("İŞVERENİN SORUMLULUKLARI", [
    {
      type: "paragraph",
      runs: [
        t(
          "9.1. İşveren, Madde 2'deki ödeme planına eksiksiz uymayı taahhüt eder. Herhangi bir ödemenin vadesinde yapılmaması halinde Yüklenici, ihtara gerek kalmaksızın işi durdurma hakkına sahiptir; durdurma süresince geçen günler termin süresine doğrudan eklenir."
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "9.2. Tadilat süresince Taşınmaz'da tüketilecek elektrik, su, doğalgaz gibi sarf giderleri ile apartman/site yönetimince talep edilebilecek her türlü tadilat izin belgesi, depozito veya resmi harç İşveren'e aittir."
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "9.3. İşveren, Taşınmaz'ı işe başlama tarihinde kişisel eşyalardan arındırılmış ve çalışmaya elverişli şekilde teslim eder; şantiyede bırakılan özel eşyaların hasar veya kaybından Yüklenici sorumlu tutulamaz."
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "9.4. İşveren, Yüklenici tarafından sunulan malzeme, renk ve uygulama onay taleplerine en geç 3 (üç) iş günü içinde yazılı dönüş yapacaktır."
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "9.5. İşe başlanmasının ardından İşveren, Madde 1 kapsamındaki sipariş edilmiş, üretime alınmış veya uygulamasına başlanmış iş kalemlerinden tek taraflı olarak vazgeçerek toplam sözleşme bedelinden indirim talep edemez. Henüz başlanmamış ve tedarik/üretim siparişi verilmemiş kalemlerin kapsamdan çıkarılması ancak her iki tarafın yazılı mutabakatı ile mümkündür."
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "9.6. İşveren'in Sözleşme kapsamı dışında dışarıdan temin ettiği veya yönlendirdiği üçüncü taraf usta ve tedarikçilerin (klima, beyaz eşya, perde, alarm vb.) sebep olacağı gecikmelerden ve mevcut imalatlara verecekleri zararlardan Yüklenici sorumlu değildir."
        ),
      ],
    },
  ]);

  // MADDE 10
  pushClause("YÜKLENİCİNİN SORUMLULUKLARI, İSG VE ORTAK ALANLAR", [
    {
      type: "paragraph",
      runs: [
        t(
          "10.1. Yüklenici, kendi personeli ve alt yüklenicileri için yürürlükteki İş Sağlığı ve Güvenliği (İSG) mevzuatına uygun önlemleri almayı taahhüt eder."
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "10.2. Yüklenici, uygulama süresince apartman/site ortak alanlarının (asansör, merdiven, giriş holü) korunmasına azami özen gösterir; kırım ve malzeme taşıma sonrası ortak alan temizliğini düzenli olarak sağlar ve gürültü/çalışma saatleri kurallarına riayet eder."
        ),
      ],
    },
  ]);

  // MADDE 11
  pushClause("SÖZLEŞMENİN FESHİ VE İPTAL KOŞULLARI", [
    {
      type: "paragraph",
      runs: [
        t(
          "11.1. İşveren'in haklı bir sebep olmaksızın Sözleşme'yi tek taraflı olarak feshetmesi halinde; İşveren, (i) fesih tarihine kadar tamamlanmış tüm imalatların tam bedelini, (ii) proje için tedarik edilmiş veya özel üretime (mobilya, doğrama, taş vb.) verilmiş tüm malzeme ve siparişlerin tam bedelini ve (iii) henüz gerçekleştirilmemiş kalan iş tutarının "
        ),
        t(`%${cancellationPenaltyPercent}`, true),
        t(
          "'i oranında kâr mahrumiyeti/tazminat bedelini Yüklenici'ye ödemeyi kabul ve taahhüt eder."
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          "11.2. Taraflardan birinin Sözleşme'den doğan asli yükümlülüklerini yazılı ihtara rağmen 7 (yedi) iş günü içinde yerine getirmemesi halinde diğer taraf Sözleşme'yi haklı sebeple feshedebilir."
        ),
      ],
    },
  ]);

  // MADDE 12 (Optional Portfolio Clause)
  if (data.allowPortfolioUsage) {
    pushClause("PORTFOLYO VE GÖRSEL KULLANIM İZNİ", [
      {
        type: "paragraph",
        runs: [
          t(
            `12.1. İşveren; tamamlanan mekana ait fotoğraf ve video çekimlerinin, İşveren'in adı, iletişim bilgileri ve açık adres bilgileri kesinlikle gizli tutulmak kaydıyla, Yüklenici'nin kurumsal web sitesi (${CADANCE_COMPANY_INFO.website}), portfolyo sunumları ve sosyal medya kanallarında (@cadancestudio) referans çalışması olarak yayınlanmasına muvafakat eder.`
          ),
        ],
      },
    ]);
  }

  // MADDE 13 (or 12)
  const taxClauseNum = nextNum;
  pushClause("VERGİLER, HARÇLAR VE TEBLİGAT", [
    {
      type: "paragraph",
      runs: [
        t(
          `${taxClauseNum}.1. İşbu Sözleşme'den doğabilecek damga vergisi: ${stampTaxSentence}`
        ),
      ],
    },
    {
      type: "paragraph",
      runs: [
        t(
          `${taxClauseNum}.2. Tarafların işbu Sözleşme'nin başlangıç bölümünde yer alan adresleri kanuni tebligat adresleridir. Adres değişikliği diğer tarafa yazılı olarak bildirilmediği sürece bu adreslere yapılacak tebligatlar geçerli sayılır. İş akışı, onay, ek iş ve teslim bildirimlerinde tarafların belirtilen e-posta adresleri ve kurumsal WhatsApp yazışmaları da yazılı bildirim niteliğinde delil kabul edilir.`
        ),
      ],
    },
  ]);

  // MADDE 14 (or 13)
  const finalClauseNum = nextNum;
  pushClause(
    "UYUŞMAZLIKLARIN ÇÖZÜMÜ VE YÜRÜRLÜK",
    [
      {
        type: "paragraph",
        runs: [
          t(
            `${finalClauseNum}.1. İşbu Sözleşme'nin yorumlanmasında ve uygulanmasından doğabilecek ihtilaflarda öncelikle karşılıklı iyi niyet ve uzlaşma esastır. Uzlaşma sağlanamaması halinde Türk Hukuku uygulanacak olup; yetki sözleşmesinin geçerli olduğu hallerde `
          ),
          t("İzmir Mahkemeleri ve İcra Daireleri", true),
          t(" yetkilidir."),
        ],
      },
      {
        type: "paragraph",
        runs: [
          t(`${finalClauseNum}.2. İşbu Sözleşme, `),
          t(`${totalClauseCount} madde`, true),
          t(" ve 2 (iki) asıl nüsha olarak düzenlenmiş, taraflarca okunarak "),
          t(formattedDate, true),
          t(" tarihinde imza altına alınmıştır."),
        ],
      },
    ],
    true
  );

  const specialNotes = data.specialNotes?.trim() ? data.specialNotes.trim() : null;

  return {
    introRuns,
    clauses,
    totalClauseCount,
    specialNotes,
    formattedDate,
  };
}
