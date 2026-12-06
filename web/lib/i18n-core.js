// PrimeSIM i18n — pure core (no React, no Next imports). Safe in the proxy, Server Components and
// Client Components. Import through lib/i18n.js unless you are in proxy.js.

/** Supported locales. `code` is the URL prefix (none for en), `name` the native name. */
export const LOCALES = [
  { code: "en", name: "English", dir: "ltr", flag: "gb", intl: "en-US", hreflang: "en", og: "en_US" },
  { code: "tr", name: "Türkçe", dir: "ltr", flag: "tr", intl: "tr-TR", hreflang: "tr", og: "tr_TR" },
  { code: "ar", name: "العربية", dir: "rtl", flag: "sa", intl: "ar-AE", hreflang: "ar", og: "ar_AR" },
  { code: "es", name: "Español", dir: "ltr", flag: "es", intl: "es-ES", hreflang: "es", og: "es_ES" },
  { code: "it", name: "Italiano", dir: "ltr", flag: "it", intl: "it-IT", hreflang: "it", og: "it_IT" },
  { code: "de", name: "Deutsch", dir: "ltr", flag: "de", intl: "de-DE", hreflang: "de", og: "de_DE" },
  { code: "fr", name: "Français", dir: "ltr", flag: "fr", intl: "fr-FR", hreflang: "fr", og: "fr_FR" },
  { code: "ru", name: "Русский", dir: "ltr", flag: "ru", intl: "ru-RU", hreflang: "ru", og: "ru_RU" },
  { code: "ja", name: "日本語", dir: "ltr", flag: "jp", intl: "ja-JP", hreflang: "ja", og: "ja_JP" },
  { code: "zh", name: "简体中文", dir: "ltr", flag: "cn", intl: "zh-CN", hreflang: "zh-Hans", og: "zh_CN" },
  { code: "sr", name: "Srpski", dir: "ltr", flag: "rs", intl: "sr-Latn-RS", hreflang: "sr-Latn", og: "sr_RS" },
  { code: "sq", name: "Shqip", dir: "ltr", flag: "al", intl: "sq-AL", hreflang: "sq", og: "sq_AL" },
];
export const DEFAULT_LOCALE = "en";
export const LOCALE_CODES = LOCALES.map((l) => l.code);
export const LANG_COOKIE = "ps_lang";       // 1 year, also mirrored in localStorage under the same key
export const LANG_HEADER = "x-ps-lang";     // set by proxy.js on every page request
export const PATH_HEADER = "x-ps-path";     // un-prefixed pathname, set by proxy.js
export const SITE_URL = "https://theprimesim.com";

const BY_CODE = Object.fromEntries(LOCALES.map((l) => [l.code, l]));
export const isLocale = (c) => typeof c === "string" && Object.prototype.hasOwnProperty.call(BY_CODE, c);
export const normLocale = (c) => (isLocale(c) ? c : DEFAULT_LOCALE);
export const localeInfo = (c) => BY_CODE[c] || BY_CODE[DEFAULT_LOCALE];
export const dirOf = (c) => localeInfo(c).dir;

/** Locale of a (browser) pathname: "/tr/plans" → "tr", "/plans" → "en". */
export function getLocaleFromPath(pathname) {
  const seg = String(pathname || "/").split("/")[1] || "";
  return isLocale(seg) && seg !== DEFAULT_LOCALE ? seg : DEFAULT_LOCALE;
}

/** "/tr/plans" → "/plans"; "/tr" → "/"; also strips a redundant "/en". */
export function stripLocale(pathname) {
  const p = String(pathname || "/");
  const seg = p.split("/")[1] || "";
  if (!isLocale(seg)) return p || "/";
  const rest = p.slice(seg.length + 1);
  return rest.startsWith("/") ? rest : "/" + rest;
}

/**
 * Localised href for an internal path: localePath("/buy?p=1", "tr") → "/tr/buy?p=1"; English stays
 * un-prefixed. External URLs, mailto:, tel: and "#hash" links are returned unchanged.
 */
export function localePath(href, lang) {
  const h = String(href ?? "");
  if (!h.startsWith("/") || h.startsWith("//")) return h;
  const m = h.match(/^([^?#]*)(.*)$/);
  const path = stripLocale(m[1] || "/");
  const l = normLocale(lang);
  if (l === DEFAULT_LOCALE) return path + m[2];
  return `/${l}${path === "/" ? "" : path}${m[2]}`;
}

/** Best supported locale for an Accept-Language header, or null. */
export function matchAcceptLanguage(header) {
  const list = String(header || "").split(",").map((part) => {
    const [tag, ...params] = part.trim().split(";");
    const q = params.map((x) => x.trim()).find((x) => x.startsWith("q="));
    return { tag: tag.toLowerCase(), q: q ? Number(q.slice(2)) : 1 };
  }).filter((x) => x.tag && x.tag !== "*" && x.q > 0).sort((a, b) => b.q - a.q);
  for (const { tag } of list) {
    const base = tag.split("-")[0];
    if (base === "zh" && /hant|tw|hk|mo/.test(tag)) continue;        // we only ship Simplified Chinese
    if (base === "sr" && /cyrl/.test(tag)) return "sr";              // Latin is what we have
    if (["hr", "bs", "sh"].includes(base)) return "sr";              // mutually intelligible, better than English
    if (isLocale(base)) return base;
  }
  return null;
}

// ───────── formatting (Intl with the locale) ─────────
const UNITS = {
  en: ["GB", "MB", "Unlimited"], tr: ["GB", "MB", "Sınırsız"], ar: ["جيجابايت", "ميجابايت", "غير محدود"],
  es: ["GB", "MB", "Ilimitado"], it: ["GB", "MB", "Illimitato"], de: ["GB", "MB", "Unbegrenzt"],
  fr: ["Go", "Mo", "Illimité"], ru: ["ГБ", "МБ", "Безлимит"], ja: ["GB", "MB", "無制限"],
  zh: ["GB", "MB", "无限流量"], sr: ["GB", "MB", "Neograničeno"], sq: ["GB", "MB", "Pa limit"],
};
// CLDR plural forms of "day" (count is formatted separately).
const DAYS = {
  en: { one: "day", other: "days" }, tr: { other: "gün" }, es: { one: "día", other: "días" },
  ar: { zero: "يوم", one: "يوم", two: "يومان", few: "أيام", many: "يومًا", other: "يوم" },
  it: { one: "giorno", other: "giorni" }, de: { one: "Tag", other: "Tage" }, fr: { one: "jour", other: "jours" },
  ru: { one: "день", few: "дня", many: "дней", other: "дня" }, ja: { other: "日間" }, zh: { other: "天" },
  sr: { one: "dan", few: "dana", other: "dana" }, sq: { one: "ditë", other: "ditë" },
};
const NO_SPACE = new Set(["ja", "zh"]);
const cache = new Map();
const memo = (key, make) => { let v = cache.get(key); if (!v) { v = make(); cache.set(key, v); } return v; };

const numberFmt = (lang, opts) => memo(`n:${lang}:${JSON.stringify(opts)}`, () => {
  try { return new Intl.NumberFormat(localeInfo(lang).intl, { numberingSystem: "latn", ...opts }); }
  catch { return new Intl.NumberFormat("en-US", opts); }
});
export const pluralCategory = (lang, n) => {
  try { return memo(`p:${lang}`, () => new Intl.PluralRules(localeInfo(lang).intl)).select(Number(n)); }
  catch { return Number(n) === 1 ? "one" : "other"; }
};

/** formatMoney(4.5, "tr") → "$4,50". null/undefined → "—". */
export function formatMoney(amount, lang = DEFAULT_LOCALE, currency = "USD") {
  if (amount == null || amount === "" || Number.isNaN(Number(amount))) return "—";
  return numberFmt(lang, { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount));
}

/** formatNumber(1234.5, "de") → "1.234,5". */
export function formatNumber(n, lang = DEFAULT_LOCALE, opts = {}) {
  if (n == null || Number.isNaN(Number(n))) return "—";
  return numberFmt(lang, opts).format(Number(n));
}

/** formatPercent(5, "tr") → "%5"; formatPercent(7.5, "fr") → "7,5 %". */
export function formatPercent(pct, lang = DEFAULT_LOCALE) {
  if (pct == null || Number.isNaN(Number(pct))) return "—";
  return numberFmt(lang, { style: "percent", maximumFractionDigits: 2 }).format(Number(pct) / 100);
}

/**
 * formatDate(d, lang) → medium date in the locale ("5 Ara 2026"). Accepts Date, ISO string or
 * "YYYY-MM-DD" (treated as a UTC calendar day). opts.time adds the time; opts.style: "short"|"medium"|"long".
 */
export function formatDate(d, lang = DEFAULT_LOCALE, opts = {}) {
  if (d == null || d === "") return "";
  const dayOnly = typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const date = d instanceof Date ? d : new Date(dayOnly ? `${d}T00:00:00Z` : d);
  if (Number.isNaN(date.getTime())) return String(d);
  const o = { dateStyle: opts.style || "medium", ...(opts.time ? { timeStyle: "short" } : {}), ...(dayOnly || opts.utc ? { timeZone: "UTC" } : {}) };
  try { return memo(`d:${lang}:${JSON.stringify(o)}`, () => new Intl.DateTimeFormat(localeInfo(lang).intl, { numberingSystem: "latn", ...o })).format(date); }
  catch { return date.toISOString().slice(0, 10); }
}

/** formatData(5120, "fr") → "5 Go"; null data_mb = unlimited → "Illimité". */
export function formatData(mb, lang = DEFAULT_LOCALE) {
  const [gb, mbUnit, unlimited] = UNITS[lang] || UNITS.en;
  if (mb == null) return unlimited;
  const big = Number(mb) >= 1024;
  const n = big ? Math.round((Number(mb) / 1024) * 10) / 10 : Number(mb);
  return `${formatNumber(n, lang, { maximumFractionDigits: 1 })} ${big ? gb : mbUnit}`;
}

/** formatDays(7, "ru") → "7 дней"; formatDays(1, "en") → "1 day". */
export function formatDays(n, lang = DEFAULT_LOCALE) {
  const forms = DAYS[lang] || DAYS.en;
  const word = forms[pluralCategory(lang, n)] || forms.other;
  return `${formatNumber(n, lang)}${NO_SPACE.has(lang) ? "" : " "}${word}`;
}

/** Localised country / region name for an ISO 3166-1 alpha-2 code. */
export function regionName(code, lang = DEFAULT_LOCALE, fallback) {
  try {
    const n = memo(`r:${lang}`, () => new Intl.DisplayNames([localeInfo(lang).intl], { type: "region" })).of(String(code).toUpperCase());
    return n && n !== code ? n : fallback || code;
  } catch { return fallback || code; }
}

// ───────── translator ─────────
const get = (obj, key) => {
  if (obj == null) return undefined;
  if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];
  let cur = obj;
  for (const part of String(key).split(".")) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = cur[part];
  }
  return cur;
};
const fill = (s, vars) => (vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k]))) : String(s));

/**
 * makeT(dict, lang, fallbackDict?) → t(key, vars)
 *  - nested keys with dots ("hero.title"); {name} placeholders
 *  - plurals: t("items", { count: 3 }) picks items_one / items_few / … / items_other via Intl.PluralRules
 *  - fallback: language → English → the key itself
 *  - t.raw(key) raw value (arrays/objects), t.has(key) true when the language itself has the key,
 *    t.rich(key, vars, { a: (text) => node }) splits "<a>…</a>" tags (see lib/i18n-client.js for React)
 */
export function makeT(dict, lang = DEFAULT_LOCALE, fallback) {
  const lookup = (key) => {
    const v = get(dict, key);
    return v !== undefined ? v : get(fallback, key);
  };
  const t = (key, vars) => {
    let v;
    if (vars && typeof vars.count === "number") {
      v = lookup(`${key}_${pluralCategory(lang, vars.count)}`);
      if (v === undefined) v = lookup(`${key}_other`);
    }
    if (v === undefined) v = lookup(key);
    if (v === undefined || v === null) return key;
    if (typeof v !== "string") return typeof v === "number" ? String(v) : key;
    return fill(v, vars);
  };
  t.raw = (key) => lookup(key);
  t.has = (key) => get(dict, key) !== undefined;
  t.lang = lang;
  /** Tokenise "<a>text</a>" markup: [{ tag: null|"a", text }]. */
  t.parts = (key, vars) => {
    const s = t(key, vars);
    const out = [];
    const re = /<(\w+)>(.*?)<\/\1>/gs;
    let last = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > last) out.push({ tag: null, text: s.slice(last, m.index) });
      out.push({ tag: m[1], text: m[2] });
      last = m.index + m[0].length;
    }
    if (last < s.length) out.push({ tag: null, text: s.slice(last) });
    return out;
  };
  return t;
}

/** Deep merge used for the English fallback (arrays are replaced, not merged). */
export function mergeDict(base, over) {
  if (over === undefined) return base;
  if (Array.isArray(base) || Array.isArray(over) || typeof base !== "object" || typeof over !== "object" || !base || !over) return over;
  const out = { ...base };
  for (const k of Object.keys(over)) out[k] = mergeDict(base[k], over[k]);
  return out;
}
