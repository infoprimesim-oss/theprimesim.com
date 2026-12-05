// Campaign ticker ("yürüyen bant") items shown on the storefront home page.
// Edit freely: order = display order. Fields:
//   id       unique key
//   icon     one of: percent, gift, tag, globe, infinity, chat, bolt, shield, coin (inline SVG in components/Marquee.js)
//   badge    optional short label (e.g. "New")
//   text     { en, tr } — keep claims backed by live features
//   href     optional link
//   hidden   true = never rendered (use for not-yet-live features)
//
// Feature notes (keep in sync with the database):
//   - Tiered cashback (Silver 5% / Gold 7% / Platinum 10%) and promo codes come from wallet v2
//     (migration 010). Until 010 is applied in production, only the flat 5% cashback is live.
//   - Referral bonus ($3, settings.referral_bonus_usd) goes to the inviting customer on the
//     friend's first purchase.
//   - Unlimited plans carry a 50 GB fair-use policy.
export const CAMPAIGNS = [
  {
    id: "cashback",
    icon: "percent",
    badge: { en: "Cashback", tr: "Cashback" },
    text: {
      en: "5–10% cashback on every card purchase — Silver, Gold and Platinum tiers",
      tr: "Her kartlı alışverişte %5–10 cashback — Silver, Gold ve Platinum kademeleri",
    },
    href: "/wallet",
  },
  {
    id: "referral",
    icon: "gift",
    text: {
      en: "Invite a friend — get a $3 wallet bonus on their first purchase",
      tr: "Arkadaşını davet et — ilk alışverişinde cüzdanına $3 bonus",
    },
    href: "/account",
  },
  {
    id: "promo",
    icon: "tag",
    text: { en: "Promo codes accepted at checkout", tr: "Ödeme adımında promosyon kodu geçerli" },
  },
  {
    id: "coverage",
    icon: "globe",
    text: { en: "190+ destinations · instant QR delivery", tr: "190+ destinasyon · anında QR teslimi" },
    href: "#plans",
  },
  {
    id: "unlimited",
    icon: "infinity",
    text: { en: "Unlimited plans with 50 GB fair use", tr: "50 GB adil kullanımlı sınırsız paketler" },
  },
  {
    id: "support",
    icon: "chat",
    text: { en: "24/7 AI support in your language", tr: "Kendi dilinde 7/24 yapay zekâ destek" },
    href: "/support",
  },
  {
    id: "crypto",
    icon: "coin",
    badge: { en: "Soon", tr: "Yakında" },
    text: { en: "Crypto payments — coming soon", tr: "Kripto ile ödeme — yakında" },
    hidden: true, // not live: do NOT show
  },
];

// Popular destinations for the slower flag strip (ISO 3166-1 alpha-2).
export const POPULAR_DESTINATIONS = [
  "TR", "US", "GB", "DE", "FR", "IT", "ES", "AE", "SA", "JP", "TH", "RS", "XK", "BA", "MK", "AL", "GR", "EG",
];

export const visibleCampaigns = (list = CAMPAIGNS) => list.filter((c) => !c.hidden);
