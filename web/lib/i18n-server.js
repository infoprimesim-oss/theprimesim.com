// Server-side i18n helpers (Server Components, layouts, generateMetadata, sitemap). Never import
// this file from a Client Component — it reads request headers and holds every dictionary.
import { headers } from "next/headers";
import * as REGISTRY from "../locales";
import {
  DEFAULT_LOCALE, LANG_HEADER, LOCALES, PATH_HEADER, SITE_URL,
  isLocale, localeInfo, localePath, makeT, mergeDict,
} from "./i18n-core";
import { withRich } from "./i18n-rich";

const langsOf = (ns) => {
  const mod = REGISTRY[ns];
  if (!mod) return null;
  return mod.default && typeof mod.default === "object" ? mod.default : mod;   // default map or named exports
};

/** Language of the current request (set by proxy.js). */
export async function getLang() {
  const h = await headers();
  const l = h.get(LANG_HEADER);
  return isLocale(l) ? l : DEFAULT_LOCALE;
}

/** { lang, dir, path } of the current request; path is the un-prefixed pathname. */
export async function getRequestLocale() {
  const h = await headers();
  const l = h.get(LANG_HEADER);
  const lang = isLocale(l) ? l : DEFAULT_LOCALE;
  const p = h.get(PATH_HEADER);
  return { lang, dir: localeInfo(lang).dir, path: p && p.startsWith("/") ? p : "/" };
}

const merged = new Map();
/** Dictionary of one namespace in one language, deep-merged over English. */
export function getDictionary(ns, lang = DEFAULT_LOCALE) {
  const key = `${ns}:${lang}`;
  if (merged.has(key)) return merged.get(key);
  const all = langsOf(ns) || {};
  const d = lang === DEFAULT_LOCALE ? all.en || {} : mergeDict(all.en || {}, all[lang] || {});
  merged.set(key, d);
  return d;
}

/** The language's own dictionary without the English fallback (to detect untranslated keys). */
export const getOwnDictionary = (ns, lang) => (langsOf(ns) || {})[lang] || {};

/** Dictionaries shipped to the browser for useT(): every registered namespace not marked `lazy`. */
export function getClientDictionaries(lang) {
  const out = {};
  for (const ns of Object.keys(REGISTRY)) if (!REGISTRY[ns]?.lazy) out[ns] = getDictionary(ns, lang);
  return out;
}

/**
 * const t = await getT("help");            // language of the current request
 * const t = await getT("help", "de");      // explicit language (no request needed)
 * Same API as useT(): t(key, vars), t.raw, t.rich; t.has(key) is true only when the language itself
 * (not the English fallback) has the key.
 */
export async function getT(ns, lang) {
  const l = lang || (await getLang());
  const t = withRich(makeT(getDictionary(ns, l), l));
  const own = makeT(getOwnDictionary(ns, l), l);
  t.has = (key) => l === DEFAULT_LOCALE || own.has(key);
  return t;
}

/** hreflang map for a public path: { en: "/x", tr: "/tr/x", …, "x-default": "/x" }. */
export function languageAlternates(path = "/") {
  const out = {};
  for (const l of LOCALES) out[l.hreflang] = localePath(path, l.code);
  out["x-default"] = localePath(path, DEFAULT_LOCALE);
  return out;
}

/**
 * Metadata for a page, in the request language:
 *   export const generateMetadata = () => pageMetadata({ ns: "buy", path: "/buy", index: false });
 *  - title / description: keys "meta.title" / "meta.description" of the namespace (or pass strings)
 *  - canonical + hreflang alternates for public pages (index !== false)
 */
export async function pageMetadata({ ns, path = "/", title, description, titleKey = "meta.title", descKey = "meta.description", index = true, type = "website" } = {}) {
  const lang = await getLang();
  const t = ns ? await getT(ns, lang) : null;
  const pick = (given, key) => given ?? (t && t.raw(key) !== undefined ? t(key) : undefined);
  const ttl = pick(title, titleKey);
  const desc = pick(description, descKey);
  const info = localeInfo(lang);
  const meta = {
    ...(ttl ? { title: ttl } : {}),
    ...(desc ? { description: desc } : {}),
    openGraph: {
      type, siteName: "PrimeSIM", locale: info.og, url: localePath(path, lang),
      ...(ttl ? { title: ttl } : {}), ...(desc ? { description: desc } : {}),
      images: [{ url: "/logo.png", alt: "PrimeSIM" }],
    },
  };
  if (index) meta.alternates = { canonical: localePath(path, lang), languages: languageAlternates(path) };
  else meta.robots = { index: false, follow: false };
  return meta;
}

export { SITE_URL };
