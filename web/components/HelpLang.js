"use client";
import { useCallback, useEffect, useState } from "react";
import { HELP_UI, normLang } from "../lib/help-content";

// Site-wide language key (shared with the home page).
export const LANG_KEY = "ps_lang";

function readStored() {
  try { return normLang(window.localStorage.getItem(LANG_KEY)); } catch { return null; }
}
function store(lang) {
  try { window.localStorage.setItem(LANG_KEY, lang); } catch { /* private mode etc. */ }
}

/**
 * Language for the help pages. Order: ?lang= (already resolved on the server and passed as
 * `initial` with fromQuery=true) → localStorage ps_lang → navigator.language (tr* → tr, else en).
 */
export function useHelpLang(initial, fromQuery) {
  const [lang, setLangState] = useState(initial);

  useEffect(() => {
    let l = initial;
    if (fromQuery) store(initial);
    else {
      const nav = typeof navigator !== "undefined" ? String(navigator.language || "") : "";
      l = readStored() || (nav.toLowerCase().startsWith("tr") ? "tr" : "en");
    }
    setLangState(l);
  }, [initial, fromQuery]);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const setLang = useCallback((l) => {
    setLangState(l);
    store(l);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("lang", l);
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    } catch { /* ignore */ }
  }, []);

  return [lang, setLang];
}

export function LangToggle({ lang, setLang }) {
  const t = HELP_UI[lang];
  return (
    <div className="help-lang" role="group" aria-label={t.language}>
      {[["tr", "TR", "Türkçe"], ["en", "EN", "English"]].map(([id, short, long]) => (
        <button key={id} type="button" className={lang === id ? "on" : ""} aria-pressed={lang === id}
          onClick={() => setLang(id)} lang={id} title={long}>
          <span aria-hidden="true">{short}</span><span className="help-sr">{long}</span>
        </button>
      ))}
    </div>
  );
}

// Adds ?lang= to internal help links so the choice survives navigation without JS too.
export function withLang(href, lang) {
  if (!href.startsWith("/help")) return href;
  return `${href}${href.includes("?") ? "&" : "?"}lang=${lang}`;
}

const ICONS = {
  sim: "M7 2h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm1 9v7h8v-7H8zm2 2h4v3h-4v-3z",
  cart: "M3 3h2l2.4 11.2A2 2 0 0 0 9.4 16H18v-2H9.4l-.3-1.5H18l2-7H6.2L5.7 3.6A1 1 0 0 0 4.7 3H3zm6 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm8 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  phone: "M8 1h8a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2zm0 3v14h8V4H8zm4 15.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2z",
  signal: "M3 18h3v4H3v-4zm5-4h3v8H8v-8zm5-4h3v12h-3V10zm5-5h3v17h-3V5z",
  wallet: "M4 5h14a2 2 0 0 1 2 2v1h-6a4 4 0 0 0 0 8h6v1a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm10 5h8v4h-8a2 2 0 1 1 0-4zm0 1.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6z",
  user: "M12 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 12c5 0 9 2.5 9 5.5V22H3v-2.5C3 16.5 7 14 12 14z",
};

export function HelpIcon({ name }) {
  return (
    <svg className="help-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="currentColor" d={ICONS[name] || ICONS.sim} />
    </svg>
  );
}
