// Site language (TR / EN). Same rule as the help center:
// ?lang=tr|en  >  localStorage "ps_lang"  >  navigator.language starts with "tr"  >  "en".
export const LANGS = ["en", "tr"];
export const LANG_KEY = "ps_lang";
export const LANG_EVENT = "ps-lang-change";

const valid = (l) => (LANGS.includes(l) ? l : null);

export function detectLang() {
  if (typeof window === "undefined") return "en";
  try {
    const q = valid(new URLSearchParams(window.location.search).get("lang"));
    if (q) return q;
  } catch {}
  try {
    const s = valid(window.localStorage.getItem(LANG_KEY));
    if (s) return s;
  } catch {}
  try {
    if (String(navigator.language || "").toLowerCase().startsWith("tr")) return "tr";
  } catch {}
  return "en";
}

export function setLang(lang) {
  const l = valid(lang) || "en";
  try { window.localStorage.setItem(LANG_KEY, l); } catch {}
  // Drop ?lang= so the stored choice wins from now on.
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("lang")) { url.searchParams.delete("lang"); window.history.replaceState(null, "", url); }
  } catch {}
  try { document.documentElement.lang = l; } catch {}
  window.dispatchEvent(new CustomEvent(LANG_EVENT, { detail: l }));
  return l;
}
