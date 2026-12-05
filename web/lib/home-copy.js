// All storefront home page strings. Switch HOME_LANG to "tr" to show the Turkish version.
// Source & review notes: docs/brand-copy-primesimobile.md
// Rule: only claims we can back with live features (no "cheapest", no ratings, no press logos).

export const HOME_LANG = "en";

export const HOME_COPY = {
  en: {
    nav: { esims: "My eSIMs", help: "Help", business: "For business", signIn: "Sign in" },
    hero: {
      tagline: "The future of connection",
      title: "Stay connected in 190+ destinations. No roaming, no contracts.",
      subtitle: "Instant eSIM data plans for travellers — and a connectivity platform that airlines, banks and travel brands can sell under their own name.",
      searchLabel: "Search destinations",
      searchPlaceholder: "Where are you going? e.g. Turkey, Europe, Dubai… or a country code like TR",
      points: ["Instant QR delivery", "Secure payment by Stripe", "24/7 AI support"],
    },
    ticker: { label: "Campaigns and features", pause: "Pause campaigns ticker", play: "Play campaigns ticker" },
    preview: {
      pill: "Preview",
      text: "Test mode: payments use Stripe test cards (4242 4242 4242 4242) and eSIMs are test profiles that do not connect. Live sales open when our network partner is connected.",
    },
    plans: {
      popular: "Popular plans",
      popularIntro: "Hand-picked data plans for the most visited destinations.",
      results: (q) => `Plans for “${q}”`,
      loading: "Loading plans…",
      none: (q) => `No plans found for “${q}”.`,
      days: "days",
      buy: "Buy",
      buyLabel: (name) => `Buy ${name}`,
      unlimited: "Unlimited",
    },
    how: {
      title: "How it works",
      intro: "From search to connected in a few minutes — no physical SIM, no store visit.",
      steps: [
        ["Choose your destination", "Search a country or region and pick the data plan that fits your trip."],
        ["Pay securely", "Checkout is handled by Stripe. Use your card, your PrimeSIM wallet balance or a promo code."],
        ["Install your eSIM", "Your QR code arrives instantly. On iPhone you can install with a single tap."],
        ["Connect on arrival", "Turn on the PrimeSIM line, enable data roaming for it and you are online."],
      ],
    },
    benefits: {
      title: "Why PrimeSIM",
      items: [
        ["globe", "190+ destinations", "Country, regional and global plans — Europe, Balkans, Middle East, Asia, the Americas and more."],
        ["bolt", "Instant delivery", "QR code and iOS install link as soon as payment is confirmed. Manual activation details included."],
        ["percent", "Cashback wallet", "Earn 5–10% back on the card-paid part of every order and spend it on your next plan."],
        ["infinity", "Unlimited plans", "Unlimited data plans with a 50 GB fair-use policy for heavy users."],
        ["chat", "24/7 AI support", "Answers in your language with your order context, and a human team for anything it cannot solve."],
        ["shield", "No roaming surprises", "Prepaid plans: you know the price upfront. No contracts, no roaming bills."],
      ],
    },
    flags: { title: "Popular destinations", label: "Popular destinations", pause: "Pause destinations ticker", play: "Play destinations ticker", pick: (name) => `Show plans for ${name}` },
    business: {
      kicker: "PrimeSIM for Business",
      title: "Connectivity for airlines, banks and travel brands",
      intro: "One connectivity platform, four ways to sell it — with partner revenue share and monthly settlement reports.",
      cards: [
        ["Referral links", "Earn on every traveller you send. Live in a day."],
        ["Embedded widget", "Add eSIM to your checkout or booking confirmation."],
        ["White-label store", "Your brand, your domain, our network and AI support."],
        ["API & SDK", "Provision eSIMs straight from your app or platform."],
      ],
      cta: "Talk to our partnerships team",
      ctaHref: "mailto:cakpinar@primesimobile.com?subject=PrimeSIM%20partnership",
    },
    trust: {
      label: "Our commitments",
      items: [
        ["shield", "Secure payment by Stripe", "Card details are processed by Stripe — never stored by PrimeSIM."],
        ["chat", "24/7 AI support", "Help in your language at any hour, with human hand-off."],
        ["bolt", "Instant QR delivery", "Your eSIM is ready in your account right after payment."],
      ],
    },
  },

  tr: {
    nav: { esims: "eSIM'lerim", help: "Yardım", business: "Kurumsal", signIn: "Giriş yap" },
    hero: {
      tagline: "Bağlantının geleceği",
      title: "190+ destinasyonda bağlantıda kalın. Roaming yok, taahhüt yok.",
      subtitle: "Gezginler için anında eSIM veri paketleri — ve havayollarının, bankaların ve seyahat markalarının kendi adlarıyla satabileceği bir bağlantı platformu.",
      searchLabel: "Destinasyon ara",
      searchPlaceholder: "Nereye gidiyorsunuz? ör. Türkiye, Avrupa, Dubai… veya TR gibi bir ülke kodu",
      points: ["Anında QR teslimi", "Stripe ile güvenli ödeme", "7/24 yapay zekâ destek"],
    },
    ticker: { label: "Kampanyalar ve özellikler", pause: "Kampanya bandını durdur", play: "Kampanya bandını oynat" },
    preview: {
      pill: "Önizleme",
      text: "Test modu: ödemeler Stripe test kartıyla (4242 4242 4242 4242) yapılır, eSIM'ler bağlanmayan test profilleridir. Şebeke ortağımız bağlandığında canlı satış açılacak.",
    },
    plans: {
      popular: "Popüler paketler",
      popularIntro: "En çok gidilen destinasyonlar için seçilmiş veri paketleri.",
      results: (q) => `“${q}” için paketler`,
      loading: "Paketler yükleniyor…",
      none: (q) => `“${q}” için paket bulunamadı.`,
      days: "gün",
      buy: "Satın al",
      buyLabel: (name) => `${name} satın al`,
      unlimited: "Sınırsız",
    },
    how: {
      title: "Nasıl çalışır",
      intro: "Aramadan bağlantıya birkaç dakikada — fiziksel SIM yok, mağaza ziyareti yok.",
      steps: [
        ["Destinasyonunu seç", "Ülke veya bölge ara, seyahatine uygun veri paketini seç."],
        ["Güvenle öde", "Ödeme Stripe ile alınır. Kartını, PrimeSIM cüzdan bakiyeni veya promosyon kodunu kullan."],
        ["eSIM'ini yükle", "QR kodun anında gelir. iPhone'da tek dokunuşla yükleyebilirsin."],
        ["Varınca bağlan", "PrimeSIM hattını aç, bu hat için veri roaming'i etkinleştir ve internete bağlan."],
      ],
    },
    benefits: {
      title: "Neden PrimeSIM",
      items: [
        ["globe", "190+ destinasyon", "Ülke, bölge ve global paketler — Avrupa, Balkanlar, Orta Doğu, Asya, Amerika ve dahası."],
        ["bolt", "Anında teslim", "Ödeme onaylanır onaylanmaz QR kod ve iOS yükleme bağlantısı. Manuel kurulum bilgileri de dahil."],
        ["percent", "Cashback cüzdan", "Her siparişin kartla ödenen kısmından %5–10 geri kazan, sonraki paketinde harca."],
        ["infinity", "Sınırsız paketler", "Yoğun kullanıcılar için 50 GB adil kullanım politikalı sınırsız veri paketleri."],
        ["chat", "7/24 yapay zekâ destek", "Sipariş bilgilerinle, kendi dilinde yanıt; çözemediği konularda insan ekibe devir."],
        ["shield", "Roaming sürprizi yok", "Ön ödemeli paketler: fiyatı baştan bilirsin. Taahhüt yok, roaming faturası yok."],
      ],
    },
    flags: { title: "Popüler destinasyonlar", label: "Popüler destinasyonlar", pause: "Destinasyon bandını durdur", play: "Destinasyon bandını oynat", pick: (name) => `${name} paketlerini göster` },
    business: {
      kicker: "Kurumsal PrimeSIM",
      title: "Havayolları, bankalar ve seyahat markaları için bağlantı",
      intro: "Tek bağlantı platformu, dört satış yöntemi — partner gelir paylaşımı ve aylık hak ediş raporlarıyla.",
      cards: [
        ["Yönlendirme bağlantıları", "Gönderdiğin her gezginden kazan. Bir günde yayında."],
        ["Gömülü widget", "eSIM'i ödeme veya rezervasyon onay sayfana ekle."],
        ["Beyaz etiket mağaza", "Senin markan, senin alan adın; bizim şebekemiz ve AI desteğimiz."],
        ["API ve SDK", "eSIM'i doğrudan uygulamandan veya platformundan oluştur."],
      ],
      cta: "İş ortaklığı ekibimizle görüşün",
      ctaHref: "mailto:cakpinar@primesimobile.com?subject=PrimeSIM%20i%C5%9F%20ortakl%C4%B1%C4%9F%C4%B1",
    },
    trust: {
      label: "Taahhütlerimiz",
      items: [
        ["shield", "Stripe ile güvenli ödeme", "Kart bilgileri Stripe tarafından işlenir — PrimeSIM'de saklanmaz."],
        ["chat", "7/24 yapay zekâ destek", "Günün her saati kendi dilinde yardım, gerekirse insan ekibe devir."],
        ["bolt", "Anında QR teslimi", "eSIM'in ödemeden hemen sonra hesabında hazır."],
      ],
    },
  },
};

export const getHomeCopy = (lang = HOME_LANG) => HOME_COPY[lang] || HOME_COPY.en;
