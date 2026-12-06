// PrimeSIM Help Center — structure only. The texts live in web/locales/help/<lang>.json
// (12 languages): ui.*, categories.<id>.{title,desc}, articles.<slug>.{title,summary,body}.
//
// Body block types (plain data — rendered as React elements, never as raw HTML):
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
// A new article = one entry below + articles.<slug> in every locales/help/<lang>.json
// (missing languages fall back to English).

export const HELP_CATEGORIES = [
  { id: "basics", icon: "sim" },
  { id: "buying", icon: "cart" },
  { id: "setup", icon: "phone" },
  { id: "usage", icon: "signal" },
  { id: "wallet", icon: "wallet" },
  { id: "account", icon: "user" },
];

export const HELP_ARTICLES = [
  { slug: "what-is-esim", category: "basics" },
  { slug: "device-compatibility", category: "basics" },
  { slug: "multiple-esims-dual-sim", category: "basics" },
  { slug: "how-to-buy", category: "buying" },
  { slug: "promo-codes", category: "buying" },
  { slug: "refund-policy", category: "buying" },
  { slug: "install-iphone", category: "setup" },
  { slug: "install-android", category: "setup" },
  { slug: "when-to-install", category: "setup" },
  { slug: "deleted-esim", category: "setup" },
  { slug: "no-internet-troubleshooting", category: "usage" },
  { slug: "plan-validity-fup", category: "usage" },
  { slug: "wallet-cashback-tiers", category: "wallet" },
  { slug: "refer-a-friend", category: "wallet" },
  { slug: "account-sign-in", category: "account" },
  { slug: "contact-support", category: "account" },
];

export function getArticle(slug) {
  return HELP_ARTICLES.find((a) => a.slug === slug) || null;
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
