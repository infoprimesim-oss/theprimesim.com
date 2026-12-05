// All storefront home page strings, TR + EN. Language is chosen at runtime (lib/lang.js).
// TR = owner's copy from https://primesimobile.com/tr (docs/brand-copy-primesimobile.md); EN = translation.
// Rules: no testimonials until the owner confirms them; e-mail delivery is not live, so say "in your account".

export const HOME_LANG = "en"; // server-render default; the page switches after mount

export const HOME_COPY = {
  en: {
    nav: { plans: "Plans", why: "Why PrimeSIM", business: "For business", esims: "My eSIMs", help: "Help", signIn: "Sign in" },
    hero: {
      eyebrow: "One-tap setup • 24/7 support",
      title: "One eSIM. 200+ destinations. Roaming fees, solved.",
      subtitle: "With PrimeSIM you carry your connection, not your line. Get online in under a minute with instant eSIM activation, save up to 70% on roaming fees and enjoy 24/7 multilingual support — all on one platform.",
      searchLabel: "Search destinations",
      searchPlaceholder: "Where are you going? e.g. Turkey, Europe, Dubai… or a country code like TR",
      ctaPlans: "Browse plans",
      ctaCompat: "Check device compatibility",
    },
    stats: {
      label: "PrimeSIM in numbers",
      items: [["100k+", "Successful eSIM activations"], ["200+", "Destinations worldwide"], ["99.9%", "Network availability"], ["", "Regulator-compliant infrastructure"]],
    },
    ticker: { label: "Campaigns and features", pause: "Pause campaigns ticker", play: "Play campaigns ticker" },
    preview: {
      pill: "Preview",
      text: "Test mode: payments use Stripe test cards (4242 4242 4242 4242) and eSIMs are test profiles that do not connect. Live sales open when our network partner is connected.",
    },
    plans: {
      popular: "International eSIMs",
      popularIntro: "Smart eSIM plans for popular destinations. Whether it is a one-day city break or a month-long business trip, PrimeSIM picks the best combination of data, price and local operator for you. You just decide where to go.",
      results: (q) => `Plans for “${q}”`,
      loading: "Loading plans…",
      none: (q) => `No plans found for “${q}”.`,
      days: "days",
      buy: "Buy",
      buyLabel: (name) => `Buy ${name}`,
      unlimited: "Unlimited",
    },
    how: {
      title: "Get online in 3 simple steps",
      intro: "PrimeSIM makes eSIM setup simple and fast for everyone. Just follow three steps.",
      steps: [
        ["Choose a plan", "Pick the country or region you are travelling to, then choose the data amount and duration that suit your trip. See every available plan on one screen."],
        ["Scan the QR code", "After purchase, your QR code is ready in your PrimeSIM account. Your eSIM is added to your device settings in just a few taps — on iPhone with a single tap."],
        ["Connect to 4G or 5G", "Your line is ready the moment your plane lands."],
      ],
    },
    benefits: {
      title: "Why PrimeSIM?",
      items: [
        ["globe", "Smart Phoenix Routing", "PrimeSIM connects to multiple operators in each country and dynamically balances quality and price. When you buy an eSIM with a single tap, hundreds of options are evaluated for you in the background."],
        ["shield", "No hidden fees, no surprise bills", "See all taxes and fees clearly before you pay. The amount you choose is the amount you pay."],
        ["bolt", "Instant activation", "No shipping, no physical SIM, no waiting. Scan a QR code, confirm a few steps and your eSIM is ready. Your line is waiting for you when you land."],
        ["chat", "24/7 global support", "Wherever you are and whatever the time, our support team is just a message away — in several languages, including Turkish and English."],
        ["percent", "Cashback wallet", "Earn 5–10% back on the card-paid part of every order — Silver, Gold and Platinum tiers — and spend it on your next plan."],
        ["infinity", "Unlimited plans", "Unlimited data plans with a 50 GB fair-use policy for heavy users."],
      ],
    },
    flags: { title: "Popular destinations", label: "Popular destinations", pause: "Pause destinations ticker", play: "Play destinations ticker" },
    business: {
      kicker: "PrimeSIM for Business",
      title: "Built for airlines, OTAs and global teams",
      intro: "PrimeSIM is a fully digital connectivity layer that significantly reduces roaming costs for companies and partners. Your teams, customers and guests get secure, affordable internet access worldwide from a single platform.",
      cards: [
        ["Embedded eSIM", "Embedded eSIM integration for airlines, tour operators and OTAs."],
        ["Management portal", "A central management portal with detailed usage reports for corporate lines."],
        ["API / SDK", "API / SDK integration into your own apps and loyalty programmes."],
        ["Revenue share", "Flexible commission and revenue-sharing models for scalable partnerships."],
      ],
      cta: "Talk to our partnerships team",
      ctaHref: "mailto:cakpinar@primesimobile.com?subject=PrimeSIM%20partnership",
    },
    app: {
      kicker: "PrimeSIM app",
      title: "Carry all your eSIMs in your pocket",
      body: "Manage all your eSIMs in one place, track your remaining data, top up in seconds and reach support with a single tap. Wherever you go, your connection is fully under your control.",
      soon: "iOS and Android apps — coming soon",
      web: "Until then, manage your eSIMs on the web",
    },
    trust: {
      label: "Our commitments",
      items: [
        ["shield", "Secure payment by Stripe", "Card details are processed by Stripe — never stored by PrimeSIM."],
        ["chat", "24/7 AI support", "Help in your language at any hour, with hand-off to our human team."],
        ["bolt", "Instant QR delivery", "Your eSIM is ready in your account right after payment."],
      ],
    },
  },

  tr: {
    nav: { plans: "Planlar", why: "Neden PrimeSIM", business: "İşletmeler İçin", esims: "eSIM'lerim", help: "Yardım", signIn: "Giriş yap" },
    hero: {
      eyebrow: "Tek Tıkla Kurulum • 7/24 Destek",
      title: "Bir adet eSIM. 200'den fazla destinasyon. Dolaşım ücretleri sorunu çözüldü.",
      subtitle: "PrimeSIM ile hattınızı değil, bağlantınızı taşıyorsunuz. Anında eSIM aktivasyonu ile bir dakikadan kısa sürede çevrimiçi olun, dolaşım ücretlerinde %70'e varan tasarruf sağlayın ve 7/24 çok dilli desteğin keyfini çıkarın – hepsi tek bir platformda.",
      searchLabel: "Destinasyon ara",
      searchPlaceholder: "Nereye gidiyorsunuz? ör. Türkiye, Avrupa, Dubai… veya TR gibi bir ülke kodu",
      ctaPlans: "Planları İncele",
      ctaCompat: "Cihaz Uyumluluğunu Kontrol Et",
    },
    stats: {
      label: "Rakamlarla PrimeSIM",
      items: [["100k+", "Başarılı eSIM aktivasyonu"], ["200+", "Dünya çapında destinasyon"], ["%99,9", "Ağ kullanılabilirliği"], ["", "Düzenleyiciye uygun altyapı"]],
    },
    ticker: { label: "Kampanyalar ve özellikler", pause: "Kampanya bandını durdur", play: "Kampanya bandını oynat" },
    preview: {
      pill: "Önizleme",
      text: "Test modu: ödemeler Stripe test kartıyla (4242 4242 4242 4242) yapılır, eSIM'ler bağlanmayan test profilleridir. Şebeke ortağımız bağlandığında canlı satış açılacak.",
    },
    plans: {
      popular: "Uluslararası eSIM'ler",
      popularIntro: "Popüler destinasyonlar için akıllı eSIM planları. İster 1 günlük şehir kaçamağı, ister bir aylık iş seyahati olsun, PrimeSIM sizin için en uygun veri, fiyat ve yerel operatör kombinasyonunu otomatik olarak seçer. Siz sadece nereye gideceğinize karar verirsiniz.",
      results: (q) => `“${q}” için planlar`,
      loading: "Planlar yükleniyor…",
      none: (q) => `“${q}” için plan bulunamadı.`,
      days: "gün",
      buy: "Satın al",
      buyLabel: (name) => `${name} satın al`,
      unlimited: "Sınırsız",
    },
    how: {
      title: "3 Basit Adımda İnternete Bağlanın",
      intro: "PrimeSIM, eSIM kurulumunu herkes için basit ve hızlı hale getirir. Sadece üç adımı takip edin.",
      steps: [
        ["Bir Plan Seçin", "Gideceğiniz ülke veya bölgeyi seçin, ardından seyahatinize uygun veri miktarını ve süreyi belirleyin. Tüm uygun planları tek ekranda görüntüleyin."],
        ["QR Kodu Tarayın", "Satın alma işleminden sonra QR kodunuz PrimeSIM hesabınızda hazır olur. eSIM'iniz yalnızca birkaç dokunuşla cihaz ayarlarınıza eklenir — iPhone'da tek dokunuşla."],
        ["4G veya 5G'ye Bağlanın", "Uçağınız iner inmez hattınız hazır olur."],
      ],
    },
    benefits: {
      title: "Neden PrimeSIM?",
      items: [
        ["globe", "Akıllı Phoenix Yönlendirmesi", "PrimeSIM, her ülkede birden fazla operatöre bağlanır ve kalite ile fiyatı dinamik olarak dengeler. Tek dokunuşla bir eSIM satın aldığınızda, arka planda yüzlerce seçenek sizin için değerlendirilir."],
        ["shield", "Gizli Ücret, Sürpriz Faturaya Son", "Ödemeden önce tüm vergileri ve ücretleri net bir şekilde görün. Seçtiğiniz tutar, ödediğiniz tutardır."],
        ["bolt", "Anında Aktivasyon", "Kargo yok, fiziksel SIM yok, bekleme yok. Bir QR kodu tarayın, birkaç adımı onaylayın ve eSIM'iniz hazır olsun. Uçağınız indiğinde hattınız sizi bekliyor."],
        ["chat", "7/24 Küresel Destek", "Nerede olursanız olun ya da saat kaç olursa olsun, destek ekibimiz bir mesaj uzağınızda — Türkçe ve İngilizce dahil olmak üzere birden fazla dilde."],
        ["percent", "Cashback Cüzdan", "Her siparişin kartla ödenen kısmından %5–10 geri kazanın — Silver, Gold ve Platinum kademeleri — ve sonraki planınızda harcayın."],
        ["infinity", "Sınırsız Planlar", "Yoğun kullanıcılar için 50 GB adil kullanım politikalı sınırsız veri planları."],
      ],
    },
    flags: { title: "Popüler destinasyonlar", label: "Popüler destinasyonlar", pause: "Destinasyon bandını durdur", play: "Destinasyon bandını oynat" },
    business: {
      kicker: "İşletmeler İçin",
      title: "Havayolları, OTA'lar ve küresel ekipler için tasarlandı",
      intro: "PrimeSIM, şirketler ve iş ortakları için dolaşım maliyetlerini önemli ölçüde azaltan tamamen dijital bir bağlantı katmanıdır. Ekipleriniz, müşterileriniz ve misafirleriniz dünya genelinde güvenli ve uygun fiyatlı internet erişimine tek bir platform üzerinden sahip olur.",
      cards: [
        ["Gömülü eSIM", "Havayolları, tur operatörleri ve OTA'lar için gömülü eSIM entegrasyonu."],
        ["Yönetim portalı", "Kurumsal hatlar için ayrıntılı kullanım raporları sunan merkezi yönetim portalı."],
        ["API / SDK", "Kendi uygulamalarınıza ve sadakat programlarınıza API / SDK entegrasyonu."],
        ["Gelir paylaşımı", "Ölçeklenebilir iş ortaklıkları için esnek komisyon ve gelir paylaşımı modelleri."],
      ],
      cta: "İş ortaklığı ekibimizle görüşün",
      ctaHref: "mailto:cakpinar@primesimobile.com?subject=PrimeSIM%20i%C5%9F%20ortakl%C4%B1%C4%9F%C4%B1",
    },
    app: {
      kicker: "PrimeSIM uygulaması",
      title: "Tüm eSIM'lerinizi cebinizde taşıyın",
      body: "Tüm eSIM'lerinizi tek bir yerden yönetin, kalan verinizi takip edin, saniyeler içinde yükleme yapın ve tek dokunuşla desteğe ulaşın. Nereye giderseniz gidin, bağlantınız tamamen kontrolünüz altında.",
      soon: "iOS ve Android uygulamaları — yakında",
      web: "O zamana kadar eSIM'lerinizi web'den yönetin",
    },
    trust: {
      label: "Taahhütlerimiz",
      items: [
        ["shield", "Stripe ile güvenli ödeme", "Kart bilgileri Stripe tarafından işlenir — PrimeSIM'de saklanmaz."],
        ["chat", "7/24 yapay zekâ destek", "Günün her saati kendi dilinizde yardım, gerekirse insan ekibimize devir."],
        ["bolt", "Anında QR teslimi", "eSIM'iniz ödemeden hemen sonra hesabınızda hazır."],
      ],
    },
  },
};

export const getHomeCopy = (lang = HOME_LANG) => HOME_COPY[lang] || HOME_COPY.en;
