"use client";
// React side of PrimeSIM i18n. The root layout (server) resolves the language from the proxy header
// and hands the dictionaries of that ONE language (already merged with the English fallback) to
// <I18nProvider>; no dictionary is bundled into client JavaScript.
import { createContext, createElement, useCallback, useContext, useMemo } from "react";
import { DEFAULT_LOCALE, LANG_COOKIE, dirOf, isLocale, localePath, makeT, stripLocale } from "./i18n-core";
import { withRich } from "./i18n-rich";

const I18nContext = createContext({ lang: DEFAULT_LOCALE, path: "/", dict: {} });

export function I18nProvider({ lang = DEFAULT_LOCALE, path = "/", dict, children }) {
  const value = useMemo(() => ({ lang, path, dict: dict || {} }), [lang, path, dict]);
  return createElement(I18nContext.Provider, { value }, children);
}

/** Persist the choice (cookie 1 year + localStorage) without navigating. */
export function rememberLang(code) {
  if (!isLocale(code) || typeof document === "undefined") return;
  try { document.cookie = `${LANG_COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`; } catch {}
  try { window.localStorage.setItem(LANG_COOKIE, code); } catch {}
}

/**
 * useLang() → { lang, dir, setLang(code), href(path), path }
 *  - setLang stores the choice and navigates to the same page in the new language (path + query + hash kept)
 *  - href("/esims") → "/tr/esims" in Turkish, "/esims" in English
 *  - path is the current un-prefixed pathname ("/help/what-is-esim")
 */
export function useLang() {
  const { lang, path } = useContext(I18nContext);
  const setLang = useCallback((code) => {
    if (!isLocale(code)) return;
    rememberLang(code);
    const { pathname, search, hash } = window.location;
    window.location.assign(localePath(stripLocale(pathname), code) + search + hash);
  }, []);
  const href = useCallback((p) => localePath(p, lang), [lang]);
  return useMemo(() => ({ lang, dir: dirOf(lang), setLang, href, path }), [lang, setLang, href, path]);
}

/**
 * useT("buy") → t(key, vars). Fallback: language → English → key.
 * Extras: t.raw(key) (arrays / objects), t.has(key),
 * t.rich(key, vars, { a: (text, i) => <a key={i} href="…">{text}</a> }) for sentences with links.
 */
export function useT(ns) {
  const { lang, dict } = useContext(I18nContext);
  return useMemo(() => withRich(makeT(dict[ns], lang)), [dict, ns, lang]);
}
