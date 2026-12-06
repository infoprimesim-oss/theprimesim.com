// Campaign ticker ("yürüyen bant") items shown on the storefront home page.
// Edit freely: order = display order. Fields:
//   id       unique key — the texts live in web/locales/home/<lang>.json under campaigns.<id>.text
//            (and campaigns.<id>.badge when `badge: true`), in all 12 languages
//   icon     one of: percent, gift, tag, globe, infinity, chat, bolt, shield, coin (inline SVG in components/Marquee.js)
//   badge    true = show the short label campaigns.<id>.badge
//   href     optional internal link (the language prefix is added automatically)
//   hidden   true = never rendered (use for not-yet-live features)
//
// Feature notes (keep in sync with the database):
//   - Tiered cashback (Silver 5% / Gold 7% / Platinum 10%) and promo codes come from wallet v2
//     (migration 010, applied).
//   - Referral bonus ($3, settings.referral_bonus_usd) goes to the inviting customer on the
//     friend's first purchase.
//   - Unlimited plans carry a 50 GB fair-use policy.
export const CAMPAIGNS = [
  { id: "cashback", icon: "percent", badge: true, href: "/wallet" },
  { id: "referral", icon: "gift", href: "/account" },
  { id: "promo", icon: "tag" },
  { id: "coverage", icon: "globe", href: "#plans" },
  { id: "unlimited", icon: "infinity" },
  { id: "support", icon: "chat", href: "/support" },
  { id: "crypto", icon: "coin", badge: true, hidden: true }, // not live: do NOT show
];

// Popular destinations for the slower flag strip (ISO 3166-1 alpha-2).
export const POPULAR_DESTINATIONS = [
  "TR", "US", "GB", "DE", "FR", "IT", "ES", "AE", "SA", "JP", "TH", "RS", "XK", "BA", "MK", "AL", "GR", "EG",
];

export const visibleCampaigns = (list = CAMPAIGNS) => list.filter((c) => !c.hidden);
