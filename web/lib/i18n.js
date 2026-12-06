// PrimeSIM i18n — the one module pages and components import (client + server safe).
//
//   import { LOCALES, DEFAULT_LOCALE, getLocaleFromPath, useLang, useT,
//            formatMoney, formatDate, formatData } from "@/lib/i18n"   (relative path in this repo)
//
//   LOCALES            [{ code, name (native), dir, flag, intl, hreflang }] — 12 languages
//   DEFAULT_LOCALE     "en" (un-prefixed URLs)
//   getLocaleFromPath  "/tr/plans" → "tr", "/plans" → "en"
//   useLang()          { lang, dir, setLang(code), href(path), path }            (Client Components)
//   useT(ns)           t(key, vars) · t.raw(key) · t.has(key) · t.rich(key, vars, tags)   (Client Components)
//   formatMoney(amount, lang, currency = "USD") · formatDate(d, lang) · formatData(mb, lang)
//   extras: formatDays, formatNumber, formatPercent, regionName, localePath, stripLocale
//
// Server Components use lib/i18n-server.js (getLang, getT, pageMetadata) for the same dictionaries.
// Dictionaries live in web/locales/<ns>/<lang>.json and are registered in web/locales/index.js.
export * from "./i18n-core";
export { I18nProvider, useLang, useT, rememberLang } from "./i18n-client";
