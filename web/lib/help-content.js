// PrimeSIM Help Center content (TR + EN).
//
// Plain data only — the help pages render these blocks as React elements, never as raw HTML.
// Block types:
//   { type: "p",     text }                       paragraph
//   { type: "h",     text }                       sub-heading
//   { type: "steps", items: [text, ...] }         numbered steps
//   { type: "list",  items: [text, ...] }         bullet list
//   { type: "tip",   text }                       highlighted tip
//   { type: "warn",  text }                       highlighted caution
//   { type: "links", items: [{ href, label }] }   internal / mailto links
//
// Keep facts in sync with the database settings (cashback tiers, referral bonus, FUP) and with
// /refund, /terms. Original text written for PrimeSIM — do not paste competitors' copy.

export const HELP_LANGS = ["tr", "en"];

export const HELP_UI = {
  tr: {
    title: "Yardım Merkezi",
    metaTitle: "Yardım Merkezi — PrimeSIM",
    metaDesc: "eSIM nedir, nasıl satın alınır, iPhone ve Android'e nasıl kurulur, cüzdan ve cashback nasıl çalışır? PrimeSIM yardım makaleleri.",
    intro: "eSIM satın alma, kurulum ve kullanım hakkında aradığınız her şey.",
    search: "Yardım makalelerinde ara",
    searchPlaceholder: "Ör. iPhone kurulum, cashback, internet yok",
    results: (n) => `${n} sonuç`,
    noResults: "Sonuç bulunamadı. Farklı bir kelime deneyin ya da destek ekibimize yazın.",
    articles: (n) => `${n} makale`,
    stillNeed: "Hâlâ yardıma mı ihtiyacınız var?",
    stillNeedText: "7/24 yapay zekâ destek asistanımız siparişlerinizi görerek yanıt verir; gerektiğinde konuşmayı ekibimizden bir kişiye devreder.",
    contact: "Destek ile konuşun",
    emailUs: "E-posta gönderin",
    back: "Yardım Merkezi",
    related: "İlgili makaleler",
    language: "Dil",
    tip: "İpucu",
    warn: "Dikkat",
    home: "Ana sayfa",
    stepsLabel: "Adımlar",
  },
  en: {
    title: "Help Center",
    metaTitle: "Help Center — PrimeSIM",
    metaDesc: "What is an eSIM, how to buy one, how to install it on iPhone and Android, and how the wallet and cashback work. PrimeSIM help articles.",
    intro: "Everything you need to buy, install and use your eSIM.",
    search: "Search help articles",
    searchPlaceholder: "e.g. iPhone install, cashback, no internet",
    results: (n) => `${n} result${n === 1 ? "" : "s"}`,
    noResults: "No results. Try another word or write to our support team.",
    articles: (n) => `${n} article${n === 1 ? "" : "s"}`,
    stillNeed: "Still need help?",
    stillNeedText: "Our 24/7 AI support assistant can see your orders and answer right away, and hands the conversation to a person on our team whenever needed.",
    contact: "Talk to support",
    emailUs: "Email us",
    back: "Help Center",
    related: "Related articles",
    language: "Language",
    tip: "Tip",
    warn: "Caution",
    home: "Home",
    stepsLabel: "Steps",
  },
};

export const HELP_CATEGORIES = [
  { id: "basics", icon: "sim", title: { tr: "eSIM temelleri", en: "eSIM basics" }, desc: { tr: "eSIM nedir, telefonum uyumlu mu?", en: "What an eSIM is and which phones support it" } },
  { id: "buying", icon: "cart", title: { tr: "Satın alma ve iade", en: "Buying & refunds" }, desc: { tr: "Paket seçimi, ödeme, promosyon, iade", en: "Choosing a plan, payment, promo codes, refunds" } },
  { id: "setup", icon: "phone", title: { tr: "Kurulum ve etkinleştirme", en: "Installation & activation" }, desc: { tr: "iPhone ve Android'e adım adım kurulum", en: "Step-by-step setup on iPhone and Android" } },
  { id: "usage", icon: "signal", title: { tr: "Kullanım ve sorun giderme", en: "Using your eSIM & troubleshooting" }, desc: { tr: "Veri dolaşımı, APN, paket süresi", en: "Data roaming, APN, plan validity" } },
  { id: "wallet", icon: "wallet", title: { tr: "Cüzdan ve ödüller", en: "Wallet & rewards" }, desc: { tr: "Cashback, kademeler, davet bonusu", en: "Cashback, tiers, referral bonus" } },
  { id: "account", icon: "user", title: { tr: "Hesap ve destek", en: "Account & support" }, desc: { tr: "Giriş seçenekleri, bize ulaşın", en: "Sign-in options and how to reach us" } },
];

export const HELP_ARTICLES = [
  // ───────────────────────────── basics ─────────────────────────────
  {
    slug: "what-is-esim",
    category: "basics",
    title: { tr: "eSIM nedir?", en: "What is an eSIM?" },
    summary: {
      tr: "eSIM, telefonunuzun içine gömülü dijital bir SIM'dir. Plastik kart takmadan, QR kodu okutarak dakikalar içinde yurt dışında mobil veriye bağlanmanızı sağlar.",
      en: "An eSIM is a digital SIM built into your phone. You get mobile data abroad in minutes by scanning a QR code — no plastic card to insert.",
    },
    body: {
      tr: [
        { type: "p", text: "eSIM (embedded SIM, yani gömülü SIM), telefonunuzun anakartında bulunan küçük bir çiptir. Klasik SIM kartın yaptığı işi yapar ama fiziksel bir kart takmanız gerekmez: operatör profili internet üzerinden telefonunuza indirilir." },
        { type: "h", text: "Seyahatte neden işe yarar?" },
        { type: "list", items: [
          "Anında: Satın aldıktan hemen sonra QR kodunuz hazırdır; mağaza aramak, kuyrukta beklemek yok.",
          "Yüksek dolaşım ücreti yok: Kendi hattınızın dolaşım ücretleri yerine önceden ödenmiş, sabit fiyatlı bir veri paketi kullanırsınız.",
          "Kendi numaranız kalır: Asıl SIM'iniz telefonda kalır; isterseniz arama ve SMS için açık tutabilirsiniz.",
          "Tek telefonda birden çok hat: Farklı ülkeler için birden fazla eSIM saklayabilirsiniz.",
        ] },
        { type: "h", text: "PrimeSIM eSIM'i nasıl çalışır?" },
        { type: "steps", items: [
          "Gideceğiniz ülkeyi veya bölgeyi ve size uygun veri paketini seçersiniz.",
          "Kartla (ve isterseniz cüzdan bakiyenizle) ödeme yaparsınız.",
          "eSIM'iniz anında hazırlanır: QR kodu, iPhone için tek dokunuşla kurulum bağlantısı ve elle kurulum bilgileri sipariş sayfanızda ve \"eSIM'lerim\" bölümünde görünür.",
          "Kurulumu tercihen seyahatten önce Wi-Fi'da yaparsınız; vardığınızda hattı açıp internete bağlanırsınız.",
        ] },
        { type: "tip", text: "PrimeSIM paketleri veri paketleridir; klasik telefon numarası içermez. Aramalar için WhatsApp, FaceTime gibi internet tabanlı uygulamaları kullanabilir ya da asıl hattınızı arama/SMS için açık bırakabilirsiniz." },
        { type: "links", items: [{ href: "/help/device-compatibility", label: "Telefonum eSIM destekliyor mu?" }, { href: "/help/how-to-buy", label: "PrimeSIM'den nasıl eSIM satın alırım?" }] },
      ],
      en: [
        { type: "p", text: "An eSIM (embedded SIM) is a small chip soldered onto your phone's main board. It does the same job as a classic SIM card, but there is nothing to insert: the mobile plan is downloaded to your phone over the internet." },
        { type: "h", text: "Why it is great for travel" },
        { type: "list", items: [
          "Instant: your QR code is ready right after purchase — no shop to find, no queue.",
          "No roaming bill shock: you use a prepaid, fixed-price data plan instead of your home carrier's roaming rates.",
          "Keep your number: your regular SIM stays in the phone, and you can keep it on for calls and SMS if you like.",
          "Several plans on one phone: you can store more than one eSIM for different trips.",
        ] },
        { type: "h", text: "How a PrimeSIM eSIM works" },
        { type: "steps", items: [
          "Choose your destination country or region and a data plan that fits your trip.",
          "Pay by card (and use your wallet balance if you have one).",
          "Your eSIM is issued instantly: the QR code, a one-tap \"Install on iPhone\" link and manual install details appear on your order page and under My eSIMs.",
          "Install it before you travel, ideally on Wi-Fi, then switch the line on when you land.",
        ] },
        { type: "tip", text: "PrimeSIM plans are data plans and do not include a regular phone number. Use internet-based apps such as WhatsApp or FaceTime for calls, or keep your home line on for calls and SMS." },
        { type: "links", items: [{ href: "/help/device-compatibility", label: "Does my phone support eSIM?" }, { href: "/help/how-to-buy", label: "How do I buy an eSIM from PrimeSIM?" }] },
      ],
    },
  },
  {
    slug: "device-compatibility",
    category: "basics",
    title: { tr: "Telefonum eSIM destekliyor mu?", en: "Does my phone support eSIM?" },
    summary: {
      tr: "iPhone XS/XR ve sonrası, Google Pixel 3 ve sonrası ile Samsung Galaxy S20 ve sonrası çoğunlukla eSIM destekler. En kesin kontrol: *#06# tuşlayın; EID numarası görünüyorsa telefonunuz eSIM uyumludur. Telefon operatöre kilitli olmamalıdır.",
      en: "Most iPhone XS/XR and newer, Google Pixel 3 and newer, and Samsung Galaxy S20 and newer models support eSIM. The surest check: dial *#06# — if an EID number appears, your phone is eSIM-capable. The phone must also be carrier-unlocked.",
    },
    body: {
      tr: [
        { type: "p", text: "eSIM kullanmak için iki şart vardır: telefonunuz eSIM donanımına sahip olmalı ve bir operatöre kilitli olmamalıdır." },
        { type: "h", text: "Genellikle uyumlu modeller" },
        { type: "list", items: [
          "Apple: iPhone XS, XS Max, XR ve sonraki tüm modeller (iPhone SE 2. ve 3. nesil dahil). Hücresel bağlantılı iPad'lerin çoğu da destekler.",
          "Google: Pixel 3 ve sonrası (Pixel 3a dahil). Bazı ülke/operatör sürümlerinde eSIM kapalı gelebilir.",
          "Samsung: Galaxy S20 serisi ve sonrası, Galaxy Z Fold ve Z Flip serisi, bazı yeni Galaxy A modelleri. Uyum, telefonun satıldığı ülkeye göre değişebilir.",
          "Diğer markalar: Birçok yeni Motorola, Xiaomi, OPPO ve diğer modeller destekler; model ve bölgeye göre değişir.",
        ] },
        { type: "warn", text: "Çin anakarasında satılan iPhone'larda genellikle eSIM bulunmaz. Bazı bölgesel Android sürümlerinde de eSIM devre dışı olabilir. Bu yüzden aşağıdaki kontrolü mutlaka yapın." },
        { type: "h", text: "En kesin kontrol: EID numarası" },
        { type: "steps", items: [
          "Telefonun arama ekranını açın ve *#06# tuşlayın.",
          "Ekranda IMEI'nin yanında \"EID\" adlı 32 haneli bir numara görünüyorsa telefonunuz eSIM destekler.",
          "Alternatif: iPhone'da Ayarlar → Genel → Hakkında bölümünde EID satırına; Android'de Ayarlar → Telefon hakkında → SIM durumu / EID bölümüne bakın.",
        ] },
        { type: "h", text: "Operatör kilidi" },
        { type: "p", text: "Bazı telefonlar (özellikle taahhütle operatörden alınanlar) yalnızca o operatörün hatlarıyla çalışacak şekilde kilitlidir. Kilitli bir telefona eSIM kurulsa bile bağlantı kurulamaz." },
        { type: "list", items: [
          "iPhone: Ayarlar → Genel → Hakkında → \"Operatör Kilidi\" satırında \"SIM kısıtlaması yok\" yazmalı.",
          "Android: Başka bir operatörün SIM'ini taktığınızda çalışıyorsa genellikle kilitsizdir; emin değilseniz operatörünüze sorun.",
        ] },
        { type: "tip", text: "Uyumsuz veya operatöre kilitli cihazlar iade kapsamında değildir; satın almadan önce kontrol etmek bir dakikanızı alır." },
      ],
      en: [
        { type: "p", text: "To use an eSIM you need two things: a phone with eSIM hardware, and a phone that is not locked to a single carrier." },
        { type: "h", text: "Models that usually support eSIM" },
        { type: "list", items: [
          "Apple: iPhone XS, XS Max, XR and every later model (including iPhone SE 2nd and 3rd generation). Most cellular iPads support it too.",
          "Google: Pixel 3 and newer (including Pixel 3a). Some country or carrier versions ship with eSIM disabled.",
          "Samsung: Galaxy S20 series and newer, Galaxy Z Fold and Z Flip series, and some recent Galaxy A models. Support can vary by the country where the phone was sold.",
          "Other brands: many recent Motorola, Xiaomi, OPPO and other models support eSIM; it depends on the model and region.",
        ] },
        { type: "warn", text: "iPhones sold in mainland China generally have no eSIM, and some regional Android versions have it disabled. That is why the check below is worth doing." },
        { type: "h", text: "The surest check: your EID" },
        { type: "steps", items: [
          "Open your phone's dialer and type *#06#.",
          "If a 32-digit number labelled \"EID\" appears next to the IMEI, your phone supports eSIM.",
          "Alternatively: on iPhone look for the EID line in Settings → General → About; on Android go to Settings → About phone → SIM status / EID.",
        ] },
        { type: "h", text: "Carrier lock" },
        { type: "p", text: "Some phones — especially those bought on contract from a carrier — are locked to that carrier's network. An eSIM can sometimes be installed on a locked phone, but it will not connect." },
        { type: "list", items: [
          "iPhone: Settings → General → About → \"Carrier Lock\" should say \"No SIM restrictions\".",
          "Android: if a SIM from another carrier works in the phone, it is usually unlocked; if unsure, ask your carrier.",
        ] },
        { type: "tip", text: "Incompatible or carrier-locked devices are not covered by our refund policy, so the one-minute check before buying is worth it." },
      ],
    },
  },
  {
    slug: "multiple-esims-dual-sim",
    category: "basics",
    title: { tr: "Birden fazla eSIM ve çift SIM kullanımı", en: "Using multiple eSIMs and dual SIM" },
    summary: {
      tr: "Çoğu telefon birden fazla eSIM saklayabilir ve aynı anda iki hattı kullanabilir. Asıl hattınızı arama/SMS için açık bırakıp mobil veriyi PrimeSIM hattından alabilirsiniz.",
      en: "Most phones can store several eSIMs and use two lines at once. Keep your home line on for calls and SMS, and take mobile data from your PrimeSIM line.",
    },
    body: {
      tr: [
        { type: "p", text: "eSIM uyumlu telefonların çoğu çift SIM özelliklidir: aynı anda iki hat (iki eSIM veya bir fiziksel SIM + bir eSIM) etkin olabilir. Telefona kayıtlı eSIM sayısı ise genellikle daha fazladır; kullanmadıklarınızı silmeden kapalı tutabilirsiniz." },
        { type: "h", text: "Önerilen ayar (seyahatte)" },
        { type: "list", items: [
          "Asıl hattınız: açık — arama ve SMS için (bankacılık SMS'leri gelmeye devam eder). Bu hatta veri dolaşımını kapatın ki operatörünüz size dolaşım ücreti yansıtmasın.",
          "PrimeSIM hattı: açık — mobil veri için seçili, veri dolaşımı açık.",
        ] },
        { type: "h", text: "iPhone'da" },
        { type: "steps", items: [
          "Ayarlar → Hücresel (bazı bölgelerde Mobil Veri) bölümünü açın.",
          "\"Hücresel Veri\" satırında PrimeSIM hattını seçin.",
          "\"Hücresel Veri Geçişine İzin Ver\" seçeneğini kapatın; böylece telefon asıl hattınızın verisine kendiliğinden geçmez.",
          "\"Varsayılan Ses Hattı\" olarak asıl hattınızı bırakın.",
        ] },
        { type: "h", text: "Android'de (Samsung / Pixel)" },
        { type: "steps", items: [
          "Samsung: Ayarlar → Bağlantılar → SIM yöneticisi → \"Mobil veri\" için PrimeSIM hattını seçin. Pixel: Ayarlar → Ağ ve internet → SIM'ler → PrimeSIM hattı → \"Mobil veri\"yi açın.",
          "Arama ve SMS için tercih edilen SIM olarak asıl hattınızı bırakın.",
          "Asıl hattın ayarlarında \"Dolaşım\" seçeneğini kapatın.",
        ] },
        { type: "tip", text: "Birden fazla PrimeSIM eSIM'iniz varsa (ör. farklı ülkeler için), o an bulunduğunuz ülkeyi kapsayan hattı açın, diğerini kapatın. Hat adlarını \"PrimeSIM Japonya\" gibi etiketlemek karışıklığı önler." },
      ],
      en: [
        { type: "p", text: "Most eSIM phones are dual SIM: two lines can be active at the same time (two eSIMs, or one physical SIM plus one eSIM). Phones can usually store more eSIMs than that — you can keep the ones you are not using switched off instead of deleting them." },
        { type: "h", text: "Recommended setup while travelling" },
        { type: "list", items: [
          "Your home line: on — for calls and SMS (bank text messages keep arriving). Turn data roaming off on this line so your home carrier does not charge you roaming fees.",
          "Your PrimeSIM line: on — selected for mobile data, with data roaming on.",
        ] },
        { type: "h", text: "On iPhone" },
        { type: "steps", items: [
          "Open Settings → Cellular (Mobile Data in some regions).",
          "Under \"Cellular Data\", choose the PrimeSIM line.",
          "Turn off \"Allow Cellular Data Switching\" so the phone does not silently fall back to your home line's data.",
          "Keep your home line as the \"Default Voice Line\".",
        ] },
        { type: "h", text: "On Android (Samsung / Pixel)" },
        { type: "steps", items: [
          "Samsung: Settings → Connections → SIM manager → set \"Mobile data\" to the PrimeSIM line. Pixel: Settings → Network & internet → SIMs → PrimeSIM line → turn on \"Mobile data\".",
          "Keep your home line as the preferred SIM for calls and SMS.",
          "Turn \"Roaming\" off in your home line's settings.",
        ] },
        { type: "tip", text: "If you have several PrimeSIM eSIMs (for example for different countries), turn on the one that covers the country you are in and switch the other off. Labelling lines like \"PrimeSIM Japan\" avoids confusion." },
      ],
    },
  },

  // ───────────────────────────── buying ─────────────────────────────
  {
    slug: "how-to-buy",
    category: "buying",
    title: { tr: "PrimeSIM'den nasıl eSIM satın alırım?", en: "How do I buy an eSIM from PrimeSIM?" },
    summary: {
      tr: "Gideceğiniz yeri arayın, paketi seçin, giriş yapın; varsa cüzdan bakiyenizi ve promosyon kodunuzu kullanıp kalan tutarı Stripe güvenli ödeme sayfasında kartla ödeyin. eSIM'iniz QR koduyla anında hazır olur.",
      en: "Search your destination, pick a plan and sign in. Use your wallet balance and a promo code if you have them, then pay the rest by card on Stripe's secure checkout. Your eSIM and QR code are ready instantly.",
    },
    body: {
      tr: [
        { type: "steps", items: [
          "Ana sayfada gideceğiniz ülkeyi veya bölgeyi arayın. Birden fazla ülke gezecekseniz bölge paketleri (ör. Avrupa, Balkanlar, Global) daha avantajlı olabilir.",
          "Paketleri veri miktarı, gün sayısı ve fiyata göre karşılaştırın ve size uygun olanı seçin.",
          "Giriş yapın: e-posta bağlantısı ya da Google, Apple, LinkedIn veya Facebook hesabınızla. Hesabınız yoksa ilk girişte otomatik oluşturulur.",
          "Ödeme sayfasında cüzdan bakiyenizi kullanmak isteyip istemediğinizi seçin ve varsa promosyon kodunuzu girip \"Uygula\"ya basın.",
          "Kalan tutarı Stripe'ın güvenli ödeme sayfasında kartınızla ödeyin. Kart bilgileriniz PrimeSIM'e ulaşmaz; Stripe tarafından işlenir.",
          "Ödeme onaylanınca eSIM'iniz anında hazırlanır: QR kodu, \"iPhone'a kur\" bağlantısı ve elle kurulum bilgileri sipariş sayfasında ve \"eSIM'lerim\" bölümünde görünür.",
        ] },
        { type: "p", text: "Kartla ödediğiniz kısım üzerinden kademenize göre cashback kazanırsınız; tutar ödeme tamamlanınca cüzdanınıza eklenir. Cüzdan bakiyeniz paketin tamamını karşılıyorsa kart gerekmez." },
        { type: "tip", text: "Satın almadan önce telefonunuzun eSIM destekleyip desteklemediğini ve operatöre kilitli olmadığını kontrol edin (*#06# ile EID)." },
        { type: "links", items: [{ href: "/", label: "Paketleri incele" }, { href: "/help/device-compatibility", label: "Telefonum eSIM destekliyor mu?" }, { href: "/help/install-iphone", label: "iPhone'a kurulum" }, { href: "/help/install-android", label: "Android'e kurulum" }] },
      ],
      en: [
        { type: "steps", items: [
          "On the home page, search for your destination country or region. If you are visiting several countries, a regional plan (for example Europe, Balkans or Global) is often better value.",
          "Compare plans by data allowance, number of days and price, and choose one.",
          "Sign in with an e-mail link or with your Google, Apple, LinkedIn or Facebook account. If you are new, your account is created on first sign-in.",
          "On the checkout page, choose whether to use your wallet balance, and enter a promo code (if you have one) and tap \"Apply\".",
          "Pay the remaining amount by card on Stripe's secure checkout page. Your card details never reach PrimeSIM; they are processed by Stripe.",
          "As soon as payment is confirmed, your eSIM is issued: the QR code, the \"Install on iPhone\" link and the manual install details appear on your order page and under My eSIMs.",
        ] },
        { type: "p", text: "You earn cashback according to your tier on the part paid by card; it is added to your wallet when the payment completes. If your wallet balance covers the whole plan, no card is needed." },
        { type: "tip", text: "Before buying, check that your phone supports eSIM and is not carrier-locked (dial *#06# and look for an EID)." },
        { type: "links", items: [{ href: "/", label: "Browse plans" }, { href: "/help/device-compatibility", label: "Does my phone support eSIM?" }, { href: "/help/install-iphone", label: "Install on iPhone" }, { href: "/help/install-android", label: "Install on Android" }] },
      ],
    },
  },
  {
    slug: "promo-codes",
    category: "buying",
    title: { tr: "Promosyon kodu nasıl kullanılır?", en: "How do I use a promo code?" },
    summary: {
      tr: "Ödeme sayfasındaki \"Promosyon kodu\" alanına kodu yazıp \"Uygula\"ya basın. Kod indirim ya da ek cashback sağlayabilir; her siparişte tek kod kullanılır.",
      en: "Type the code into the \"Promo code\" field on the checkout page and tap \"Apply\". A code can give a discount or extra cashback; one code per order.",
    },
    body: {
      tr: [
        { type: "steps", items: [
          "Paketi seçip ödeme sayfasına geçin.",
          "\"Promosyon kodu\" alanına kodu yazın. Büyük/küçük harf fark etmez.",
          "\"Uygula\"ya basın. Kod geçerliyse indirim tutarı ya da ek cashback oranı hemen gösterilir ve toplam güncellenir.",
          "Ödemeyi tamamlayın.",
        ] },
        { type: "h", text: "Bilmeniz gerekenler" },
        { type: "list", items: [
          "Kod türleri: yüzde indirim, sabit tutar (USD) indirim veya ek cashback.",
          "İndirim, cüzdan bakiyesi ve kart tutarı hesaplanmadan önce paket fiyatından düşülür.",
          "Her siparişte yalnızca bir kod kullanılabilir. Bazı kodlar kişi başı bir kez, belirli tarihler arasında veya asgari sipariş tutarıyla geçerlidir.",
          "Ödemesi tamamlanmamış bir sipariş, kodu kısa bir süre (30 dakika) sizin için ayırır.",
        ] },
        { type: "h", text: "Kod kabul edilmiyorsa" },
        { type: "p", text: "Ekrandaki mesaj nedenini söyler: kod yok, süresi dolmuş, henüz başlamamış, kullanım hakkı bitmiş, daha önce kullanmışsınız veya paket asgari tutara ulaşmıyor. Kodun doğru yazıldığından eminseniz destek ekibimize yazın." },
        { type: "tip", text: "Promosyon kodu ile davet kodu farklıdır. Arkadaşınızdan aldığınız davet kodu Hesap sayfasındaki \"Davet kodunuz var mı?\" alanına girilir." },
      ],
      en: [
        { type: "steps", items: [
          "Choose a plan and go to the checkout page.",
          "Type the code into the \"Promo code\" field. Upper or lower case does not matter.",
          "Tap \"Apply\". If the code is valid, the discount or extra cashback is shown right away and the total updates.",
          "Complete your payment.",
        ] },
        { type: "h", text: "Good to know" },
        { type: "list", items: [
          "Code types: percentage discount, fixed amount (USD) discount, or extra cashback.",
          "The discount comes off the plan price before your wallet balance and card amount are worked out.",
          "One code per order. Some codes are once per customer, valid only between certain dates, or need a minimum order amount.",
          "An unpaid order holds the code for you for a short time (30 minutes).",
        ] },
        { type: "h", text: "If the code is not accepted" },
        { type: "p", text: "The message on screen tells you why: the code does not exist, has expired, has not started yet, has been fully used, you have already used it, or the plan is below the minimum amount. If you are sure the code is typed correctly, contact our support team." },
        { type: "tip", text: "A promo code is not the same as a referral code. A referral code from a friend goes into \"Have a referral code?\" on your Account page." },
      ],
    },
  },
  {
    slug: "refund-policy",
    category: "buying",
    title: { tr: "İade politikası", en: "Refund policy" },
    summary: {
      tr: "eSIM profilini hiç yüklemediğiniz ve kullanmadığınız her paket için iade talep edebilirsiniz; talebi ekibimiz inceler ve onaylar. Hizmeti bizden kaynaklı bir nedenle kullanamadıysanız veya mükerrer ödeme olduysa da iade alırsınız: cüzdanınıza kredi ya da karta iade.",
      en: "Any plan whose eSIM profile you never installed or used can be refunded on request; our team reviews and approves each request. You also get a remedy if you could not use the service for a reason on our side or were charged twice: wallet credit or a card refund.",
    },
    body: {
      tr: [
        { type: "p", text: "Bağlayıcı kurallar İade Politikası sayfamızdadır; bu makale onu sade bir dille özetler." },
        { type: "h", text: "Ne zaman iade alırsınız?" },
        { type: "list", items: [
          "Kullanılmamış eSIM: profil hiçbir cihaza yüklenmediyse ve veri kullanılmadıysa, ekibimizin onayıyla cüzdanınıza veya kartınıza tam iade.",
          "Uyumlu ve kilitsiz bir cihaza eSIM kurulamıyorsa veya kapsanan bir ülkede şebeke hizmeti yoksa ve destek ekibimiz sorunu çözemezse: etkilenen paket için cüzdanınıza kredi ya da yeni bir eSIM.",
          "Mükerrer veya hatalı ödeme: kartınıza iade.",
          "Koşullarımızda belirtilen haklı nedenle fesih: kullanamadığınız kısım oranında iade.",
        ] },
        { type: "h", text: "Kapsam dışı" },
        { type: "list", items: [
          "eSIM uyumlu olmayan veya operatöre kilitli cihazlar.",
          "Kurulan bir eSIM'in silinmesi.",
          "Sınırsız paketlerde adil kullanım sınırı (50 GB) sonrası hız düşüşü.",
        ] },
        { type: "h", text: "Nasıl talep edilir?" },
        { type: "steps", items: [
          "Paketin geçerlilik süresi bitmeden Destek sayfasında bir konuşma başlatın veya support@primesimobile.com adresine yazın.",
          "Sipariş numaranızı, cihaz modelinizi ve yaşadığınız sorunu belirtin. eSIM'i henüz kurmadıysanız bunu da yazın.",
          "İade talepleri her zaman ekibimizden bir kişiye devredilir; 2 iş günü içinde yanıt veririz.",
        ] },
        { type: "p", text: "Cüzdana iade anında yapılır. Karta iade Stripe üzerinden yapılır; bankanıza bağlı olarak hesabınıza yansıması birkaç iş günü sürebilir. İade edilen siparişten kazanılan cashback, iade tutarından düşülür." },
        { type: "links", items: [{ href: "/refund", label: "İade Politikası (tam metin)" }, { href: "/terms", label: "Kullanım Koşulları" }, { href: "/support", label: "Destek ile konuşun" }] },
      ],
      en: [
        { type: "p", text: "The binding rules are on our Refund Policy page; this article sums them up in plain words." },
        { type: "h", text: "When you get a remedy" },
        { type: "list", items: [
          "Unused eSIM: the profile was never installed on a device and no data was used — full refund to your wallet or card after our team approves it.",
          "The eSIM cannot be installed on a compatible, unlocked device, or there is no network service in a covered destination, and our support team cannot fix it: wallet credit for the affected plan, or a replacement eSIM.",
          "Duplicate or erroneous charge: refund to your card.",
          "Contract terminated by you for cause under our Terms: refund for the part of the service you could not use.",
        ] },
        { type: "h", text: "Not covered" },
        { type: "list", items: [
          "Devices that are not eSIM-compatible or are carrier-locked.",
          "Deleting an installed eSIM.",
          "Reduced speed after the fair-use limit (50 GB) on unlimited plans.",
        ] },
        { type: "h", text: "How to ask" },
        { type: "steps", items: [
          "Before the plan's validity ends, start a conversation on our Support page or write to support@primesimobile.com.",
          "Include your order number, your device model and what went wrong. If you have not installed the eSIM yet, say so.",
          "Refund requests are always handed to a person on our team; we answer within 2 business days.",
        ] },
        { type: "p", text: "Wallet refunds are instant. Card refunds go through Stripe and can take a few business days to appear, depending on your bank. Cashback earned on a refunded order is deducted from the amount refunded." },
        { type: "links", items: [{ href: "/refund", label: "Refund Policy (full text)" }, { href: "/terms", label: "Terms & Conditions" }, { href: "/support", label: "Talk to support" }] },
      ],
    },
  },

  // ───────────────────────────── setup ─────────────────────────────
  {
    slug: "install-iphone",
    category: "setup",
    title: { tr: "iPhone'a eSIM kurulumu", en: "Installing your eSIM on iPhone" },
    summary: {
      tr: "Üç yol var: \"iPhone'a kur\" bağlantısına tek dokunuş (iOS 17.4 ve sonrası), başka bir ekrandaki QR kodunu okutmak ya da SM-DP+ adresi ve etkinleştirme kodunu elle girmek. Hepsi Ayarlar → Hücresel → eSIM Ekle akışına çıkar.",
      en: "Three ways: tap the \"Install on iPhone\" link (iOS 17.4 or later), scan the QR code shown on another screen, or enter the SM-DP+ address and activation code manually. All lead to Settings → Cellular → Add eSIM.",
    },
    body: {
      tr: [
        { type: "p", text: "Kurulum için iPhone'unuzun internete (tercihen Wi-Fi'a) bağlı olması gerekir. eSIM bilgileriniz sipariş sayfanızda ve \"eSIM'lerim\" bölümündedir." },
        { type: "h", text: "Yol 1 — Tek dokunuşla kurulum (en kolayı)" },
        { type: "steps", items: [
          "iPhone'unuzda theprimesim.com'a giriş yapın ve \"eSIM'lerim\"i açın.",
          "\"Install on iPhone (one tap)\" düğmesine dokunun.",
          "Açılan eSIM kurulum ekranında \"Devam\"a dokunun ve adımları izleyin.",
        ] },
        { type: "p", text: "Bu yöntem iOS 17.4 ve sonrasında çalışır. Daha eski bir sürümdeyseniz QR kodunu kullanın." },
        { type: "h", text: "Yol 2 — QR kodu ile" },
        { type: "steps", items: [
          "QR kodunu başka bir ekranda açın (bilgisayar, tablet veya başka bir telefon) ya da yazdırın. Aynı telefonun ekranındaki QR'ı o telefonla okutamazsınız.",
          "iPhone'da Ayarlar → Hücresel (bazı bölgelerde Mobil Veri) → \"eSIM Ekle\"ye dokunun.",
          "\"QR Kodu Kullan\"ı seçin ve kodu kameraya gösterin.",
          "\"Devam\"a dokunun; etkinleştirme birkaç dakika sürebilir.",
        ] },
        { type: "h", text: "Yol 3 — Elle kurulum" },
        { type: "steps", items: [
          "\"eSIM'lerim\"de \"Show manual install details\"e dokunup SM-DP+ adresini ve etkinleştirme kodunu görün.",
          "Ayarlar → Hücresel → eSIM Ekle → QR Kodu Kullan → \"Bilgileri Elle Gir\"e dokunun.",
          "SM-DP+ adresini ve etkinleştirme kodunu aynen girin (boşluk eklemeden). Onay kodu istenirse boş bırakın — PrimeSIM eSIM'leri onay kodu kullanmaz, aksi sipariş sayfanızda yazıyorsa onu girin.",
        ] },
        { type: "h", text: "Kurulumdan sonra" },
        { type: "list", items: [
          "Hatta anlaşılır bir ad verin (ör. \"PrimeSIM Seyahat\").",
          "Varsayılan ses hattı: asıl hattınız. Hücresel veri: PrimeSIM hattı.",
          "Ayarlar → Hücresel → PrimeSIM hattı → \"Veri Dolaşımı\"nı açın (seyahatte gereklidir).",
          "Seyahate kadar hattı kapalı tutabilirsiniz: Ayarlar → Hücresel → PrimeSIM hattı → \"Bu Hattı Aç\" anahtarı.",
        ] },
        { type: "warn", text: "Kurulumu yarıda kesmeyin ve kurulduktan sonra eSIM'i silmeyin; çoğu eSIM yalnızca bir kez indirilebilir." },
        { type: "links", items: [{ href: "/esims", label: "eSIM'lerim" }, { href: "/help/when-to-install", label: "Ne zaman kurmalıyım?" }] },
      ],
      en: [
        { type: "p", text: "Your iPhone needs an internet connection (Wi-Fi is best) during installation. Your eSIM details are on your order page and under My eSIMs." },
        { type: "h", text: "Option 1 — One-tap install (easiest)" },
        { type: "steps", items: [
          "On your iPhone, sign in at theprimesim.com and open My eSIMs.",
          "Tap \"Install on iPhone (one tap)\".",
          "On the eSIM setup screen that opens, tap \"Continue\" and follow the steps.",
        ] },
        { type: "p", text: "This works on iOS 17.4 and later. On an older version, use the QR code instead." },
        { type: "h", text: "Option 2 — QR code" },
        { type: "steps", items: [
          "Open the QR code on another screen (computer, tablet or another phone), or print it. A phone cannot scan a QR code shown on its own screen.",
          "On the iPhone go to Settings → Cellular (Mobile Data in some regions) → \"Add eSIM\".",
          "Choose \"Use QR Code\" and point the camera at the code.",
          "Tap \"Continue\"; activation can take a few minutes.",
        ] },
        { type: "h", text: "Option 3 — Manual entry" },
        { type: "steps", items: [
          "In My eSIMs tap \"Show manual install details\" to see the SM-DP+ address and the activation code.",
          "Go to Settings → Cellular → Add eSIM → Use QR Code → \"Enter Details Manually\".",
          "Enter the SM-DP+ address and the activation code exactly as shown (no spaces). If a confirmation code is requested, leave it empty — PrimeSIM eSIMs do not use one unless your order page says otherwise.",
        ] },
        { type: "h", text: "After installing" },
        { type: "list", items: [
          "Give the line a clear label (for example \"PrimeSIM Travel\").",
          "Default voice line: your home line. Cellular data: the PrimeSIM line.",
          "Settings → Cellular → PrimeSIM line → turn on \"Data Roaming\" (needed abroad).",
          "You can keep the line off until you travel: Settings → Cellular → PrimeSIM line → \"Turn On This Line\" switch.",
        ] },
        { type: "warn", text: "Do not interrupt the installation, and do not delete the eSIM once installed — most eSIMs can only be downloaded once." },
        { type: "links", items: [{ href: "/esims", label: "My eSIMs" }, { href: "/help/when-to-install", label: "When should I install?" }] },
      ],
    },
  },
  {
    slug: "install-android",
    category: "setup",
    title: { tr: "Android'e eSIM kurulumu (Samsung ve Pixel)", en: "Installing your eSIM on Android (Samsung & Pixel)" },
    summary: {
      tr: "Samsung'da Ayarlar → Bağlantılar → SIM yöneticisi → eSIM ekle; Pixel'de Ayarlar → Ağ ve internet → SIM'ler → SIM ekle yolunu izleyip QR kodunu okutun veya etkinleştirme kodunu elle girin.",
      en: "On Samsung go to Settings → Connections → SIM manager → Add eSIM; on Pixel go to Settings → Network & internet → SIMs → Add SIM, then scan the QR code or enter the activation code manually.",
    },
    body: {
      tr: [
        { type: "p", text: "Telefonunuz kurulum sırasında internete (tercihen Wi-Fi'a) bağlı olmalı. QR kodunu başka bir ekranda açın veya yazdırın. Menü adları Android sürümüne ve üreticiye göre biraz farklı olabilir." },
        { type: "h", text: "Samsung Galaxy" },
        { type: "steps", items: [
          "Ayarlar → Bağlantılar → SIM yöneticisi (bazı sürümlerde \"SIM kart yöneticisi\") bölümünü açın.",
          "\"eSIM ekle\"ye dokunun.",
          "\"Servis sağlayıcıdan QR kodu tara\"yı seçin ve QR kodunu okutun.",
          "Onaylayın ve kurulumun bitmesini bekleyin. Ardından hatta \"PrimeSIM\" gibi bir ad verin.",
        ] },
        { type: "h", text: "Google Pixel" },
        { type: "steps", items: [
          "Ayarlar → Ağ ve internet → SIM'ler bölümünü açın.",
          "\"SIM ekle\"ye (veya + simgesine) dokunun; \"Bunun yerine SIM indirilsin mi?\" sorusunda \"İleri\"yi seçin.",
          "QR kodunu okutun ve \"İndir\" / \"Etkinleştir\"e dokunun.",
          "Kurulum bitince PrimeSIM hattını mobil veri için seçin.",
        ] },
        { type: "h", text: "QR okutamıyorsanız: elle giriş" },
        { type: "p", text: "QR tarama ekranında \"Yardım mı gerekiyor?\" veya \"Etkinleştirme kodunu gir\" seçeneğine dokunun. Android çoğunlukla kodun tamamını tek satırda ister:" },
        { type: "p", text: "LPA:1$<SM-DP+ adresi>$<etkinleştirme kodu>" },
        { type: "p", text: "Örneğin SM-DP+ adresi rsp.ornek.com ve etkinleştirme kodu ABC123 ise LPA:1$rsp.ornek.com$ABC123 yazarsınız. İki bilgiyi de \"eSIM'lerim\"deki \"Show manual install details\" bölümünde bulursunuz." },
        { type: "h", text: "Kurulumdan sonra" },
        { type: "list", items: [
          "Mobil veri için PrimeSIM hattını seçin; arama ve SMS için asıl hattınızı bırakın.",
          "PrimeSIM hattının ayarlarında \"Dolaşım\"ı açın (seyahatte gereklidir).",
          "Seyahate kadar hattı kapalı tutabilirsiniz (SIM yöneticisi / SIM'ler ekranındaki anahtar).",
        ] },
        { type: "warn", text: "Kurulu eSIM'i silmeyin ve telefonu sıfırlarken \"eSIM'leri sil\" seçeneğini işaretlemeyin; eSIM genellikle yeniden indirilemez." },
        { type: "links", items: [{ href: "/esims", label: "eSIM'lerim" }, { href: "/help/when-to-install", label: "Ne zaman kurmalıyım?" }] },
      ],
      en: [
        { type: "p", text: "Your phone needs an internet connection (Wi-Fi is best) during installation. Open the QR code on another screen or print it. Menu names vary a little by Android version and manufacturer." },
        { type: "h", text: "Samsung Galaxy" },
        { type: "steps", items: [
          "Open Settings → Connections → SIM manager (\"SIM card manager\" on some versions).",
          "Tap \"Add eSIM\".",
          "Choose \"Scan QR code from service provider\" and scan the code.",
          "Confirm and wait for the installation to finish. Then give the line a name such as \"PrimeSIM\".",
        ] },
        { type: "h", text: "Google Pixel" },
        { type: "steps", items: [
          "Open Settings → Network & internet → SIMs.",
          "Tap \"Add SIM\" (or the + icon); when asked \"Download a SIM instead?\", tap \"Next\".",
          "Scan the QR code and tap \"Download\" / \"Activate\".",
          "When it is done, select the PrimeSIM line for mobile data.",
        ] },
        { type: "h", text: "Can't scan? Enter it manually" },
        { type: "p", text: "On the QR scanning screen, tap \"Need help?\" or \"Enter activation code\". Android usually expects the whole code on one line:" },
        { type: "p", text: "LPA:1$<SM-DP+ address>$<activation code>" },
        { type: "p", text: "For example, if the SM-DP+ address is rsp.example.com and the activation code is ABC123, type LPA:1$rsp.example.com$ABC123. You will find both under \"Show manual install details\" in My eSIMs." },
        { type: "h", text: "After installing" },
        { type: "list", items: [
          "Select the PrimeSIM line for mobile data; keep your home line for calls and SMS.",
          "Turn on \"Roaming\" in the PrimeSIM line's settings (needed abroad).",
          "You can keep the line off until you travel (switch on the SIM manager / SIMs screen).",
        ] },
        { type: "warn", text: "Do not delete the installed eSIM, and when resetting the phone do not tick \"Erase eSIMs\" — an eSIM usually cannot be downloaded again." },
        { type: "links", items: [{ href: "/esims", label: "My eSIMs" }, { href: "/help/when-to-install", label: "When should I install?" }] },
      ],
    },
  },
  {
    slug: "when-to-install",
    category: "setup",
    title: { tr: "eSIM'i ne zaman kurmalıyım ve nasıl etkinleştiririm?", en: "When should I install my eSIM, and how do I activate it?" },
    summary: {
      tr: "eSIM'i seyahatten önce evde, Wi-Fi'dayken kurun ve hattı kapalı tutun. Vardığınızda PrimeSIM hattını açın, mobil veri için seçin ve bu hatta veri dolaşımını açın. Asıl hattınız arama ve SMS için açık kalabilir.",
      en: "Install the eSIM at home on Wi-Fi before you travel and keep the line off. When you land, turn the PrimeSIM line on, select it for mobile data and turn on data roaming for it. Your home line can stay on for calls and SMS.",
    },
    body: {
      tr: [
        { type: "h", text: "Seyahatten önce (evde)" },
        { type: "steps", items: [
          "eSIM'i Wi-Fi'a bağlıyken kurun. Havalimanında internet aramak zorunda kalmazsınız.",
          "Kurulumdan sonra PrimeSIM hattını kapalı tutun; böylece paket gereksiz yere bağlanmaz.",
          "Asıl hattınızda veri dolaşımını kapatın ki operatörünüz dolaşım ücreti yansıtmasın.",
        ] },
        { type: "h", text: "Vardığınızda" },
        { type: "steps", items: [
          "PrimeSIM hattını açın.",
          "Mobil veri için PrimeSIM hattını seçin.",
          "PrimeSIM hattında veri dolaşımını (iPhone: \"Veri Dolaşımı\", Android: \"Dolaşım\") açın. PrimeSIM eSIM'leri yurt dışında yerel şebekelere dolaşımla bağlanır; bu ayar kapalıyken internet çalışmaz. Bu dolaşım için ek ücret ödemezsiniz; paketiniz önceden ödenmiştir.",
          "Telefon birkaç dakika içinde bir şebekeye bağlanır. Bağlanmazsa uçak modunu 10 saniye açıp kapatın.",
        ] },
        { type: "h", text: "Asıl hattınız" },
        { type: "p", text: "Asıl hattınızı arama ve SMS için açık bırakabilirsiniz (ör. banka doğrulama mesajları için). Gelen aramalar ve SMS'ler için kendi operatörünüzün yurt dışı tarifesi geçerli olabilir; emin değilseniz operatörünüze sorun." },
        { type: "tip", text: "Kurduğunuz ülke paketinizin kapsamındaysa (ör. Türkiye'yi kapsayan bir bölge paketi), hattı açtığınız anda bağlanıp paket süresini başlatabilir. Bu yüzden seyahate kadar hattı kapalı tutun." },
        { type: "links", items: [{ href: "/help/plan-validity-fup", label: "Paket süresi ne zaman başlar?" }, { href: "/help/no-internet-troubleshooting", label: "İnternet çalışmıyor" }] },
      ],
      en: [
        { type: "h", text: "Before you travel (at home)" },
        { type: "steps", items: [
          "Install the eSIM while connected to Wi-Fi, so you are not hunting for internet at the airport.",
          "After installing, keep the PrimeSIM line switched off so the plan does not connect early.",
          "Turn data roaming off on your home line so your home carrier does not charge roaming fees.",
        ] },
        { type: "h", text: "When you arrive" },
        { type: "steps", items: [
          "Turn the PrimeSIM line on.",
          "Select the PrimeSIM line for mobile data.",
          "Turn on data roaming for the PrimeSIM line (iPhone: \"Data Roaming\", Android: \"Roaming\"). PrimeSIM eSIMs connect to local networks abroad by roaming, so the internet will not work while this is off. You pay nothing extra for it — your plan is prepaid.",
          "The phone connects to a network within a few minutes. If not, switch airplane mode on for 10 seconds and off again.",
        ] },
        { type: "h", text: "Your home line" },
        { type: "p", text: "You can leave your home line on for calls and SMS (for example bank verification texts). Your home carrier's international rates may apply to calls and texts on that line; ask your carrier if unsure." },
        { type: "tip", text: "If your plan covers the country where you install it (for example a regional plan that includes Türkiye), the eSIM may connect — and start the plan — as soon as the line is on. Keep it off until you travel." },
        { type: "links", items: [{ href: "/help/plan-validity-fup", label: "When does my plan start?" }, { href: "/help/no-internet-troubleshooting", label: "No internet" }] },
      ],
    },
  },
  {
    slug: "deleted-esim",
    category: "setup",
    title: { tr: "eSIM'i silersem ne olur?", en: "What happens if I delete my eSIM?" },
    summary: {
      tr: "Silinen bir eSIM genellikle aynı QR koduyla yeniden kurulamaz. Kullanmadığınız eSIM'i silmek yerine kapatın. Yanlışlıkla sildiyseniz sipariş numaranızla hemen destek ekibimize yazın.",
      en: "A deleted eSIM usually cannot be reinstalled with the same QR code. Switch an eSIM off instead of deleting it. If you deleted it by mistake, contact support right away with your order number.",
    },
    body: {
      tr: [
        { type: "p", text: "Bir eSIM profili telefona indirildiğinde, güvenlik nedeniyle o kod çoğunlukla \"kullanılmış\" olarak işaretlenir. Profili silerseniz aynı QR kodu veya etkinleştirme koduyla yeniden indirmek genellikle mümkün olmaz." },
        { type: "h", text: "Silmek yerine kapatın" },
        { type: "list", items: [
          "iPhone: Ayarlar → Hücresel → PrimeSIM hattı → \"Bu Hattı Aç\" anahtarını kapatın.",
          "Android: SIM yöneticisi / SIM'ler ekranında PrimeSIM hattını kapatın.",
          "Telefonu sıfırlarken veya ağ ayarlarını sıfırlarken eSIM'leri silmeyi teklif eden seçeneklere dikkat edin.",
        ] },
        { type: "h", text: "Yanlışlıkla sildiyseniz" },
        { type: "steps", items: [
          "Aynı QR kodunu tekrar denemeyin; çoğu durumda hata verir.",
          "Destek sayfasından ya da support@primesimobile.com adresinden sipariş numaranızla bize yazın.",
          "Ekibimiz tedarikçimizle birlikte eSIM'in yeniden indirilip indirilemeyeceğini kontrol eder.",
        ] },
        { type: "warn", text: "Kurulu bir eSIM'in silinmesi iade kapsamında değildir. Yeni telefona geçiyorsanız eSIM'i silmeden önce bize danışın." },
      ],
      en: [
        { type: "p", text: "Once an eSIM profile has been downloaded to a phone, the code is normally marked as used for security reasons. If you delete the profile, downloading it again with the same QR code or activation code is usually not possible." },
        { type: "h", text: "Switch it off instead" },
        { type: "list", items: [
          "iPhone: Settings → Cellular → PrimeSIM line → turn off \"Turn On This Line\".",
          "Android: turn the PrimeSIM line off on the SIM manager / SIMs screen.",
          "When resetting the phone or its network settings, watch out for options that offer to erase eSIMs.",
        ] },
        { type: "h", text: "If you deleted it by mistake" },
        { type: "steps", items: [
          "Do not keep retrying the same QR code; in most cases it will fail.",
          "Write to us from the Support page or at support@primesimobile.com with your order number.",
          "Our team checks with our supplier whether the eSIM can be issued again.",
        ] },
        { type: "warn", text: "Deleting an installed eSIM is not covered by our refund policy. If you are moving to a new phone, ask us before deleting the eSIM." },
      ],
    },
  },

  // ───────────────────────────── usage ─────────────────────────────
  {
    slug: "no-internet-troubleshooting",
    category: "usage",
    title: { tr: "Veri dolaşımı ve APN ayarları: internet çalışmıyorsa", en: "Data roaming and APN settings: if the internet is not working" },
    summary: {
      tr: "PrimeSIM hattının açık ve mobil veri için seçili olduğunu, bu hatta veri dolaşımının açık olduğunu kontrol edin; telefonu yeniden başlatın, gerekirse şebekeyi elle seçin ve sipariş bilgilerinizde APN verilmişse girin.",
      en: "Check that the PrimeSIM line is on and selected for mobile data and that data roaming is on for it; restart the phone, select a network manually if needed, and enter the APN if one is given in your order details.",
    },
    body: {
      tr: [
        { type: "p", text: "Sorunların çoğu birkaç ayarla çözülür. Adımları sırayla deneyin:" },
        { type: "steps", items: [
          "Kapsamı kontrol edin: Bulunduğunuz ülke paketinizin kapsamında mı ve paketin süresi/verisi bitmedi mi? (\"eSIM'lerim\" sayfası)",
          "PrimeSIM hattı açık ve mobil veri için seçili olmalı.",
          "PrimeSIM hattında veri dolaşımı açık olmalı (iPhone: Ayarlar → Hücresel → PrimeSIM hattı → Veri Dolaşımı; Android: SIM ayarları → Dolaşım).",
          "Uçak modunu 10 saniye açıp kapatın; olmazsa telefonu yeniden başlatın.",
          "Şebekeyi elle seçin: iPhone'da Ayarlar → Hücresel → PrimeSIM hattı → Şebeke Seçimi → \"Otomatik\"i kapatın; Android'de SIM ayarları → Şebeke operatörleri → \"Otomatik seç\"i kapatın. Listenin yüklenmesini bekleyip başka bir yerel şebekeyi deneyin.",
          "APN: PrimeSIM eSIM'lerinde APN çoğunlukla kendiliğinden ayarlanır. Sipariş sayfanızda veya e-postanızda bir APN yazıyorsa onu girin (aşağıya bakın).",
          "VPN veya özel DNS kullanıyorsanız geçici olarak kapatıp deneyin.",
        ] },
        { type: "h", text: "APN nasıl girilir?" },
        { type: "list", items: [
          "iPhone: Ayarlar → Hücresel → PrimeSIM hattı → Hücresel Veri Şebekesi → \"APN\" alanı.",
          "Samsung: Ayarlar → Bağlantılar → Mobil ağlar → Erişim Noktası Adları → Ekle.",
          "Pixel: Ayarlar → Ağ ve internet → SIM'ler → PrimeSIM hattı → Erişim Noktası Adları → +.",
        ] },
        { type: "p", text: "Yalnızca size verilen APN değerini girin; diğer alanları boş bırakın ve kaydettikten sonra yeni APN'i seçili hâle getirin." },
        { type: "h", text: "Hâlâ çalışmıyorsa" },
        { type: "p", text: "Destek ekibimize yazın ve şunları ekleyin: sipariş numarası, telefon modeli ve yazılım sürümü, bulunduğunuz şehir/ülke, ekranın üstünde görünen şebeke adı ve sinyal, mümkünse hücresel ayarlar ekranının görüntüsü." },
        { type: "tip", text: "Sorun yaşarken eSIM'i silip yeniden kurmayı denemeyin; eSIM'ler genellikle yalnızca bir kez indirilebilir." },
        { type: "links", items: [{ href: "/support", label: "Destek ile konuşun" }, { href: "/esims", label: "eSIM'lerim" }] },
      ],
      en: [
        { type: "p", text: "Most problems are fixed with a few settings. Try these in order:" },
        { type: "steps", items: [
          "Check coverage: is the country you are in covered by your plan, and does the plan still have days and data left? (My eSIMs page)",
          "The PrimeSIM line must be on and selected for mobile data.",
          "Data roaming must be on for the PrimeSIM line (iPhone: Settings → Cellular → PrimeSIM line → Data Roaming; Android: SIM settings → Roaming).",
          "Switch airplane mode on for 10 seconds and off again; if that does not help, restart the phone.",
          "Select a network manually: on iPhone, Settings → Cellular → PrimeSIM line → Network Selection → turn off \"Automatic\"; on Android, SIM settings → Network operators → turn off \"Select automatically\". Wait for the list to load and try another local network.",
          "APN: on PrimeSIM eSIMs the APN is usually set automatically. If your order page or e-mail lists an APN, enter it (see below).",
          "If you use a VPN or private DNS, turn it off temporarily and try again.",
        ] },
        { type: "h", text: "How to enter an APN" },
        { type: "list", items: [
          "iPhone: Settings → Cellular → PrimeSIM line → Cellular Data Network → \"APN\" field.",
          "Samsung: Settings → Connections → Mobile networks → Access Point Names → Add.",
          "Pixel: Settings → Network & internet → SIMs → PrimeSIM line → Access Point Names → +.",
        ] },
        { type: "p", text: "Enter only the APN value you were given, leave the other fields empty, save, and make sure the new APN is selected." },
        { type: "h", text: "Still not working?" },
        { type: "p", text: "Write to our support team and include: your order number, phone model and software version, the city/country you are in, the network name and signal shown at the top of the screen, and if possible a screenshot of the cellular settings screen." },
        { type: "tip", text: "Do not delete and reinstall the eSIM while troubleshooting — eSIMs can usually be downloaded only once." },
        { type: "links", items: [{ href: "/support", label: "Talk to support" }, { href: "/esims", label: "My eSIMs" }] },
      ],
    },
  },
  {
    slug: "plan-validity-fup",
    category: "usage",
    title: { tr: "Paket süresi ne zaman başlar? Sınırsız paketler nasıl çalışır?", en: "When does my plan start? How do unlimited plans work?" },
    summary: {
      tr: "Paket süresi, eSIM kapsanan bir ülkede şebekeye ilk bağlandığında başlar (paket sayfasında aksi yazmıyorsa). Sınırsız paketlerde ilk 50 GB tam hızdadır (adil kullanım); sonrasında süre bitene kadar düşük hızla bağlantı devam eder.",
      en: "The plan's validity starts when the eSIM first connects to a network in a covered country (unless the plan page says otherwise). Unlimited plans give full speed for the first 50 GB (fair use), then continue at reduced speed until the plan ends.",
    },
    body: {
      tr: [
        { type: "h", text: "Süre ne zaman başlar?" },
        { type: "p", text: "Satın alma ve kurulum süreyi başlatmaz. Süre, eSIM paketinizin kapsadığı bir ülkede bir şebekeye ilk kez bağlandığında başlar; örneğin 7 günlük bir paket o andan itibaren 7 gün geçerlidir. Bazı paketlerin kendine özgü kuralları olabilir; paket sayfasında ve siparişinizde yazanlar geçerlidir." },
        { type: "list", items: [
          "Gün hesabı saat bazında işler: 7 günlük paket ilk bağlantıdan 7 × 24 saat sonra sona erer.",
          "Veri bittiğinde veya süre dolduğunda bağlantı kesilir; yeni bir paket satın alabilirsiniz.",
          "Kurulmayan veya süresi içinde etkinleştirilmeyen paketler iade kapsamında değildir; satın aldıktan sonra seyahatinizi çok uzun süre ertelemeyin.",
        ] },
        { type: "h", text: "Sınırsız paketler ve adil kullanım (FUP)" },
        { type: "p", text: "Sınırsız paketlerde ilk 50 GB tam hızda kullanılır. 50 GB'ı aştıktan sonra bağlantınız kesilmez; paket süresi bitene kadar düşük hızla devam eder. Mesajlaşma, harita ve e-posta için genellikle yeterlidir, yüksek çözünürlüklü video için yavaş kalabilir." },
        { type: "p", text: "Adil kullanım sınırı, şebekenin tüm kullanıcılar için hızlı kalmasını sağlar. Sınır sonrası hız düşüşü iade nedeni değildir." },
        { type: "tip", text: "Kalan veri ve süreyi \"eSIM'lerim\" sayfasında görebilirsiniz. Telefonunuzun Ayarlar → Hücresel ekranı da hat bazında kullanım gösterir (bu sayaç yaklaşık bir değerdir)." },
      ],
      en: [
        { type: "h", text: "When does the validity start?" },
        { type: "p", text: "Buying and installing do not start the clock. The validity starts the first time the eSIM connects to a network in a country covered by your plan — a 7-day plan, for example, is valid for 7 days from that moment. Some plans have their own rules; what the plan page and your order say applies." },
        { type: "list", items: [
          "Days are counted in hours: a 7-day plan ends 7 × 24 hours after the first connection.",
          "When the data runs out or the validity ends, the connection stops; you can buy a new plan.",
          "Plans not installed or activated within their validity are not refundable, so do not postpone your trip for too long after buying.",
        ] },
        { type: "h", text: "Unlimited plans and fair use (FUP)" },
        { type: "p", text: "Unlimited plans give you full speed for the first 50 GB. After 50 GB you are not cut off: the connection continues at reduced speed until the plan ends. That is usually fine for messaging, maps and e-mail, but can be slow for high-definition video." },
        { type: "p", text: "The fair-use limit keeps the network fast for everyone. Reduced speed after the limit is not a reason for a refund." },
        { type: "tip", text: "You can see remaining data and days on the My eSIMs page. Your phone's Settings → Cellular screen also shows usage per line (that counter is approximate)." },
      ],
    },
  },

  // ───────────────────────────── wallet ─────────────────────────────
  {
    slug: "wallet-cashback-tiers",
    category: "wallet",
    title: { tr: "Cüzdan, cashback ve kademeler", en: "Wallet, cashback and tiers" },
    summary: {
      tr: "Kartla ödediğiniz kısım üzerinden cashback kazanırsınız: Silver %5, Gold %7 (son 12 ayda 100 USD harcama), Platinum %10 (300 USD). Cashback 365 gün sonra sona erer; cüzdana yüklediğiniz para hiç sona ermez.",
      en: "You earn cashback on the part you pay by card: Silver 5%, Gold 7% (100 USD spent in the last 12 months), Platinum 10% (300 USD). Cashback expires after 365 days; money you top up never expires.",
    },
    body: {
      tr: [
        { type: "p", text: "PrimeSIM cüzdanı, hesabınızdaki USD bakiyesidir. Bakiyenizi ödeme sırasında paket fiyatının bir kısmı veya tamamı için kullanabilirsiniz." },
        { type: "h", text: "Cüzdana nasıl para gelir?" },
        { type: "list", items: [
          "Cashback: her kartlı ödemenin bir yüzdesi.",
          "Davet bonusu: davet ettiğiniz arkadaşınızın ilk siparişi tamamlandığında.",
          "Yükleme: Cüzdan sayfasından bakiye yükleyebilirsiniz.",
          "İadeler: cüzdana yapılan iadeler.",
        ] },
        { type: "h", text: "Kademeler" },
        { type: "list", items: [
          "Silver — %5 cashback (herkes buradan başlar).",
          "Gold — %7 cashback: son 12 ayda toplam 100 USD harcama.",
          "Platinum — %10 cashback: son 12 ayda toplam 300 USD harcama.",
        ] },
        { type: "p", text: "Harcama, son 12 ayda tamamlanan siparişlerinizde ödediğiniz tutardan iadeler düşülerek hesaplanır. Bir sonraki kademeye ne kadar kaldığını Hesap ve Cüzdan sayfalarında görürsünüz. Cashback, siparişten önceki kademenize göre hesaplanır." },
        { type: "h", text: "Cashback nasıl hesaplanır?" },
        { type: "p", text: "Cashback yalnızca kartla ödenen kısım üzerinden verilir; cüzdan bakiyesiyle ödenen kısım için cashback kazanılmaz. Örnek: 20 USD'lik paketin 5 USD'sini cüzdandan, 15 USD'sini kartla öderseniz, Silver kademede 15 × %5 = 0,75 USD cashback kazanırsınız. Ek cashback sağlayan bir promosyon kodu bu oranı artırır." },
        { type: "h", text: "Son kullanma" },
        { type: "list", items: [
          "Cashback ve davet bonusu, kazanıldıktan 365 gün sonra sona erer.",
          "Yüklediğiniz para ve iadeler hiçbir zaman sona ermez.",
          "Harcarken önce süresi en yakın kredi kullanılır. Süresi yaklaşan tutar Cüzdan sayfasında uyarı olarak gösterilir.",
        ] },
        { type: "p", text: "Bir sipariş iade edilirse o siparişten kazanılan cashback orantılı olarak geri alınır." },
        { type: "links", items: [{ href: "/wallet", label: "Cüzdanım" }, { href: "/account", label: "Hesabım" }] },
      ],
      en: [
        { type: "p", text: "Your PrimeSIM wallet is a USD balance on your account. At checkout you can use it to pay part or all of a plan." },
        { type: "h", text: "How money gets into your wallet" },
        { type: "list", items: [
          "Cashback: a percentage of every card payment.",
          "Referral bonus: when a friend you invited completes their first order.",
          "Top-ups: you can add balance on the Wallet page.",
          "Refunds made to your wallet.",
        ] },
        { type: "h", text: "Tiers" },
        { type: "list", items: [
          "Silver — 5% cashback (everyone starts here).",
          "Gold — 7% cashback: 100 USD spent in the last 12 months.",
          "Platinum — 10% cashback: 300 USD spent in the last 12 months.",
        ] },
        { type: "p", text: "Spend is what you paid for completed orders in the last 12 months, minus refunds. Your Account and Wallet pages show how much is left to the next tier. Cashback uses the tier you had before the order." },
        { type: "h", text: "How cashback is calculated" },
        { type: "p", text: "Cashback is earned only on the part paid by card, not on the part paid from your wallet. Example: for a 20 USD plan paid 5 USD from your wallet and 15 USD by card, at Silver you earn 15 × 5% = 0.75 USD. A promo code with extra cashback raises the rate." },
        { type: "h", text: "Expiry" },
        { type: "list", items: [
          "Cashback and referral bonuses expire 365 days after they are earned.",
          "Money you top up, and refunds, never expire.",
          "When you spend, the credit closest to expiry is used first. Amounts about to expire are flagged on the Wallet page.",
        ] },
        { type: "p", text: "If an order is refunded, the cashback earned on it is taken back proportionally." },
        { type: "links", items: [{ href: "/wallet", label: "My wallet" }, { href: "/account", label: "My account" }] },
      ],
    },
  },
  {
    slug: "refer-a-friend",
    category: "wallet",
    title: { tr: "Arkadaşını davet et", en: "Refer a friend" },
    summary: {
      tr: "Hesap sayfanızdaki davet bağlantısını paylaşın. Arkadaşınız bu bağlantıyla kaydolup ilk siparişini tamamladığında cüzdanınıza 3 USD eklenir.",
      en: "Share the invite link from your Account page. When your friend signs up with it and completes their first order, 3 USD is added to your wallet.",
    },
    body: {
      tr: [
        { type: "steps", items: [
          "Hesap sayfanızı açın; \"Invite friends\" kartında kişisel davet bağlantınızı görürsünüz.",
          "\"Copy link\" ile bağlantıyı kopyalayıp arkadaşınızla paylaşın.",
          "Arkadaşınız bağlantıyla PrimeSIM'e kaydolur. Bağlantıyı kullanmadıysa, ilk satın alımından önce Hesap sayfasındaki \"Have a referral code?\" alanına davet kodunuzu girebilir.",
          "Arkadaşınızın ilk siparişi tamamlandığında 3 USD davet bonusu cüzdanınıza eklenir.",
        ] },
        { type: "list", items: [
          "Davet bonusu, cashback gibi kazanıldıktan 365 gün sonra sona erer.",
          "Davet kodu yalnızca ilk satın alımdan önce uygulanabilir ve kişi kendi kodunu kullanamaz.",
          "Davet bonusunu bir sonraki eSIM alımınızda cüzdan bakiyesi olarak kullanabilirsiniz.",
        ] },
        { type: "links", items: [{ href: "/account", label: "Davet bağlantım" }, { href: "/help/wallet-cashback-tiers", label: "Cüzdan ve cashback" }] },
      ],
      en: [
        { type: "steps", items: [
          "Open your Account page; your personal invite link is on the \"Invite friends\" card.",
          "Tap \"Copy link\" and share it with your friend.",
          "Your friend signs up for PrimeSIM through the link. If they did not use the link, they can enter your referral code under \"Have a referral code?\" on their Account page before their first purchase.",
          "When your friend's first order completes, a 3 USD referral bonus is added to your wallet.",
        ] },
        { type: "list", items: [
          "Like cashback, the referral bonus expires 365 days after it is earned.",
          "A referral code can only be applied before the first purchase, and you cannot use your own code.",
          "Spend your bonus as wallet balance on your next eSIM.",
        ] },
        { type: "links", items: [{ href: "/account", label: "My invite link" }, { href: "/help/wallet-cashback-tiers", label: "Wallet and cashback" }] },
      ],
    },
  },

  // ───────────────────────────── account ─────────────────────────────
  {
    slug: "account-sign-in",
    category: "account",
    title: { tr: "Hesap ve giriş seçenekleri", en: "Your account and sign-in options" },
    summary: {
      tr: "Şifre gerekmez: e-postanıza gelen giriş bağlantısıyla ya da Google, Apple, LinkedIn veya Facebook hesabınızla giriş yapabilirsiniz. Aynı e-postayla hangi yoldan girerseniz girin aynı hesabı, cüzdanı ve eSIM'leri görürsünüz.",
      en: "No password needed: sign in with a link sent to your e-mail, or with your Google, Apple, LinkedIn or Facebook account. Whichever way you use with the same e-mail, you see the same account, wallet and eSIMs.",
    },
    body: {
      tr: [
        { type: "h", text: "E-posta bağlantısı" },
        { type: "steps", items: [
          "Hesap sayfasında e-posta adresinizi yazın ve bağlantı isteyin.",
          "Gelen kutunuzdaki PrimeSIM e-postasını açıp bağlantıya dokunun. Göremiyorsanız gereksiz/spam klasörüne bakın.",
          "Bağlantı tek kullanımlıktır ve kısa süre geçerlidir; süresi dolduysa yenisini isteyin.",
        ] },
        { type: "h", text: "Sosyal giriş" },
        { type: "p", text: "Google, Apple, LinkedIn veya Facebook ile devam et düğmelerinden birine dokunun ve o hizmetin ekranında onay verin. İlk girişte PrimeSIM hesabınız otomatik oluşturulur. Bir seçenek henüz etkinleştirilmediyse ekranda bunu belirten bir mesaj görürsünüz; o durumda e-posta bağlantısını kullanın." },
        { type: "list", items: [
          "Hesabınız e-posta adresinize bağlıdır. Aynı e-postayla Google'dan veya e-posta bağlantısıyla girerseniz aynı cüzdanı ve eSIM'leri görürsünüz.",
          "Apple ile girişte \"E-postamı Gizle\" seçerseniz Apple size özel bir yönlendirme adresi verir; bu farklı bir e-posta olduğundan ayrı bir hesap oluşur.",
          "PrimeSIM, sosyal hesaplarınızın şifresini hiçbir zaman görmez.",
        ] },
        { type: "tip", text: "Satın alma sırasında giriş yaptıysanız, giriş sonrası seçtiğiniz pakete geri dönersiniz." },
        { type: "links", items: [{ href: "/account", label: "Giriş yap / Hesabım" }, { href: "/privacy", label: "Gizlilik Politikası" }] },
      ],
      en: [
        { type: "h", text: "E-mail link" },
        { type: "steps", items: [
          "On the Account page, enter your e-mail address and request a link.",
          "Open the PrimeSIM e-mail in your inbox and tap the link. If you cannot see it, check your junk/spam folder.",
          "The link works once and for a short time; if it has expired, request a new one.",
        ] },
        { type: "h", text: "Social sign-in" },
        { type: "p", text: "Tap Continue with Google, Apple, LinkedIn or Facebook and approve on that service's screen. Your PrimeSIM account is created automatically the first time. If an option has not been activated yet, you will see a message saying so — use the e-mail link instead." },
        { type: "list", items: [
          "Your account is tied to your e-mail address. If you sign in with Google and with an e-mail link using the same address, you see the same wallet and eSIMs.",
          "If you choose \"Hide My Email\" with Apple, Apple gives you a private relay address; because that is a different e-mail, a separate account is created.",
          "PrimeSIM never sees the passwords of your social accounts.",
        ] },
        { type: "tip", text: "If you sign in during checkout, you come back to the plan you picked." },
        { type: "links", items: [{ href: "/account", label: "Sign in / My account" }, { href: "/privacy", label: "Privacy Policy" }] },
      ],
    },
  },
  {
    slug: "contact-support",
    category: "account",
    title: { tr: "Destek ile iletişim", en: "Contacting support" },
    summary: {
      tr: "Destek sayfasındaki yapay zekâ asistanımız 7/24, birçok dilde yanıt verir ve gerektiğinde konuşmayı ekibimizden bir kişiye devreder. E-posta: support@primesimobile.com.",
      en: "Our AI assistant on the Support page answers 24/7 in many languages and hands the conversation to a person on our team when needed. E-mail: support@primesimobile.com.",
    },
    body: {
      tr: [
        { type: "h", text: "7/24 destek asistanı" },
        { type: "p", text: "Destek sayfasında bir konuşma başlatın. Giriş yaptıysanız asistan siparişlerinizi ve eSIM'lerinizi görerek size özel yanıt verir. Türkçe, İngilizce ve diğer birçok dilde yazabilirsiniz." },
        { type: "h", text: "Ekibimizden bir kişiye ulaşmak" },
        { type: "list", items: [
          "Asistan çözemediği konuları veya sizin talep ettiğiniz durumları ekibimize devreder.",
          "İade talepleri her zaman bir kişi tarafından incelenir.",
          "Konuşma geçmişiniz Destek sayfasında kalır; yanıt geldiğinde aynı konuşmadan devam edersiniz.",
        ] },
        { type: "h", text: "E-posta" },
        { type: "p", text: "support@primesimobile.com adresine yazabilirsiniz. Daha hızlı yardım için sipariş numaranızı, telefon modelinizi ve bulunduğunuz ülkeyi ekleyin." },
        { type: "warn", text: "Kart numaranızı, şifrelerinizi veya doğrulama kodlarınızı hiçbir zaman sohbete ya da e-postaya yazmayın. PrimeSIM bunları asla istemez." },
        { type: "links", items: [{ href: "/support", label: "Destek sayfası" }, { href: "mailto:support@primesimobile.com", label: "support@primesimobile.com" }] },
      ],
      en: [
        { type: "h", text: "24/7 support assistant" },
        { type: "p", text: "Start a conversation on the Support page. If you are signed in, the assistant can see your orders and eSIMs and answer for your situation. You can write in English, Turkish and many other languages." },
        { type: "h", text: "Reaching a person on our team" },
        { type: "list", items: [
          "The assistant hands the conversation to our team when it cannot solve something, or when you ask for it.",
          "Refund requests are always reviewed by a person.",
          "Your conversation history stays on the Support page; when a reply arrives you continue in the same conversation.",
        ] },
        { type: "h", text: "E-mail" },
        { type: "p", text: "Write to support@primesimobile.com. For faster help, include your order number, phone model and the country you are in." },
        { type: "warn", text: "Never write your card number, passwords or verification codes in a chat or e-mail. PrimeSIM will never ask for them." },
        { type: "links", items: [{ href: "/support", label: "Support page" }, { href: "mailto:support@primesimobile.com", label: "support@primesimobile.com" }] },
      ],
    },
  },
];

export function getArticle(slug) {
  return HELP_ARTICLES.find((a) => a.slug === slug) || null;
}

export function normLang(v) {
  return v === "tr" || v === "en" ? v : null;
}

// Accent- and case-insensitive text for search (Turkish ı/İ handled).
export function foldText(s) {
  return String(s || "")
    .replace(/İ/g, "i").replace(/I/g, "i").replace(/ı/g, "i")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export function blockText(blocks) {
  return (blocks || []).map((b) => {
    if (b.text) return b.text;
    if (b.items) return b.items.map((i) => (typeof i === "string" ? i : i.label)).join(" ");
    return "";
  }).join(" ");
}
