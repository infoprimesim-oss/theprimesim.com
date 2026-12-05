"use client";
// MINIMAL STUB — the real i18n module is built on feat/i18n and replaces this file on merge.
// Contract kept here:  useLang() → { lang, dir }   ·   useT(namespace) → t(key, vars)   ·   formatMoney(amount, lang)
// Language: cookie "ps_lang", else the site's current localStorage "ps_lang" (TR/EN switch), else "en".
import { useCallback, useMemo, useSyncExternalStore } from "react";
import PLANS from "../locales/plans";

export const LANGS = ["en", "tr", "ar", "es", "it", "de", "fr", "ru", "ja", "zh", "sr", "sq"];
const RTL = new Set(["ar"]);
const NAMESPACES = { plans: PLANS };

function readLang() {
  try {
    const m = document.cookie.match(/(?:^|;\s*)ps_lang=([^;]+)/);
    const c = m && decodeURIComponent(m[1]);
    if (LANGS.includes(c)) return c;
    const s = window.localStorage.getItem("ps_lang");
    if (LANGS.includes(s)) return s;
  } catch { /* cookies or storage blocked */ }
  return "en";
}
function subscribe(onChange) {
  window.addEventListener("ps-lang-change", onChange);
  window.addEventListener("storage", onChange);
  return () => { window.removeEventListener("ps-lang-change", onChange); window.removeEventListener("storage", onChange); };
}

export function useLang() {
  const lang = useSyncExternalStore(subscribe, readLang, () => "en");
  return useMemo(() => ({ lang, dir: RTL.has(lang) ? "rtl" : "ltr" }), [lang]);
}

export function useT(namespace) {
  const { lang } = useLang();
  return useCallback((key, vars) => {
    const dict = NAMESPACES[namespace] || {};
    const text = dict[lang]?.[key] ?? dict.en?.[key];
    if (typeof text !== "string") return key;
    return vars ? text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k]))) : text;
  }, [namespace, lang]);
}

export function formatMoney(amount, lang = "en", currency = "USD") {
  if (amount == null || !Number.isFinite(Number(amount))) return "—";
  const locale = lang === "sr" ? "sr-Latn" : lang;
  try { return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).format(Number(amount)); }
  catch { return `$${Number(amount).toFixed(2)}`; }
}
