"use client";
import { useEffect, useState } from "react";

/**
 * Light / dark ("gündüz / gece") theme for the customer site. Tokens live in app/theme.css.
 *
 * Mounting (root layout + header):
 *   <html lang="en" suppressHydrationWarning>      ← the script below sets attributes on <html> before React hydrates
 *     <head><ThemeScript /></head>
 *   ...
 *   <ThemeToggle />                                 ← in a navigation bar; on the navy hero it restyles itself
 *
 * State: the visitor's choice "light" | "dark" | "system" is kept in localStorage "ps_theme" and in a
 * cookie "ps_theme" (1 year). <html data-theme="light|dark"> is the theme in effect and
 * <html data-theme-pref="light|dark|system"> the choice. Every change also fires a window event
 * "ps-theme-change" with detail { pref, theme }.
 */

export const THEME_KEY = "ps_theme";
export const THEME_EVENT = "ps-theme-change";
export const THEMES = ["light", "dark", "system"]; // cycle order of the button

const QUERY = "(prefers-color-scheme: dark)";
const valid = (v) => (THEMES.includes(v) ? v : null);

/** Stored choice: localStorage, then the cookie, then "system". */
export function getThemePref() {
  if (typeof window === "undefined") return "system";
  try {
    const s = valid(window.localStorage.getItem(THEME_KEY));
    if (s) return s;
  } catch {}
  try {
    const m = document.cookie.match(/(?:^|;\s*)ps_theme=(light|dark|system)/);
    if (m) return m[1];
  } catch {}
  return "system";
}

const systemTheme = () => {
  try { return window.matchMedia(QUERY).matches ? "dark" : "light"; } catch { return "light"; }
};
const resolve = (pref) => (pref === "system" ? systemTheme() : pref);

let fadeTimer = null;

/** Puts the stored choice on <html>. `animate` adds the short cross-fade defined in theme.css. */
export function applyTheme(animate = false) {
  if (typeof document === "undefined") return null;
  const el = document.documentElement;
  const pref = getThemePref();
  const theme = resolve(pref);
  if (el.getAttribute("data-theme") !== theme) {
    if (animate) {
      el.classList.add("theme-switching");
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(() => el.classList.remove("theme-switching"), 320);
    }
    el.setAttribute("data-theme", theme);
  }
  if (el.getAttribute("data-theme-pref") !== pref) el.setAttribute("data-theme-pref", pref);
  try { window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { pref, theme } })); } catch {}
  return { pref, theme };
}

/** Saves the choice ("light" | "dark" | "system") and applies it. */
export function setTheme(next) {
  const pref = valid(next) || "system";
  try { window.localStorage.setItem(THEME_KEY, pref); } catch {}
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${THEME_KEY}=${pref}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  } catch {}
  return applyTheme(true);
}

// Follows the operating system while the choice is "system", and other tabs. Started once per page.
let listening = false;
function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  const onSystem = () => { if (getThemePref() === "system") applyTheme(true); };
  try {
    const mq = window.matchMedia(QUERY);
    if (mq.addEventListener) mq.addEventListener("change", onSystem);
    else if (mq.addListener) mq.addListener(onSystem);
  } catch {}
  window.addEventListener("storage", (e) => { if (!e.key || e.key === THEME_KEY) applyTheme(true); });
}

// Runs in <head> before the first paint: same rules as getThemePref()/applyTheme(), kept tiny.
const BOOT = `(function(){try{var d=document.documentElement,t=null;try{t=localStorage.getItem("ps_theme")}catch(e){}if(t!=="light"&&t!=="dark"&&t!=="system"){var m=document.cookie.match(/(?:^|;\\s*)ps_theme=(light|dark|system)/);t=m?m[1]:"system"}var r=t==="system"?(window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t;d.setAttribute("data-theme",r);d.setAttribute("data-theme-pref",t)}catch(e){}})();`;

/** Inline script for <head>: sets data-theme before paint (no flash). Also keeps "system" in sync afterwards. */
export function ThemeScript({ nonce }) {
  useEffect(() => { listen(); }, []);
  return <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: BOOT }} />;
}

const LABELS = {
  en: { theme: "Theme", light: "Light", dark: "Dark", system: "System", change: "Change theme", next: (n) => `switch to ${n}` },
  tr: { theme: "Tema", light: "Gündüz", dark: "Gece", system: "Sistem", change: "Temayı değiştir", next: (n) => `${n} temasına geç` },
  de: { theme: "Design", light: "Hell", dark: "Dunkel", system: "System", change: "Design ändern", next: (n) => `zu ${n} wechseln` },
  es: { theme: "Tema", light: "Claro", dark: "Oscuro", system: "Sistema", change: "Cambiar tema", next: (n) => `cambiar a ${n}` },
  ru: { theme: "Тема", light: "Светлая", dark: "Тёмная", system: "Системная", change: "Сменить тему", next: (n) => `переключить: ${n}` },
  ar: { theme: "المظهر", light: "فاتح", dark: "داكن", system: "النظام", change: "تغيير المظهر", next: (n) => `التبديل إلى ${n}` },
};

/** Current choice and theme, live. `pref` is null until mounted (server render). */
export function useTheme() {
  const [state, setState] = useState({ pref: null, theme: null });
  useEffect(() => {
    listen();
    const on = (e) => setState(e.detail);
    window.addEventListener(THEME_EVENT, on);
    const now = applyTheme(false); // also covers pages where ThemeScript is not mounted
    if (now) setState(now);
    return () => window.removeEventListener(THEME_EVENT, on);
  }, []);
  return state;
}

// Page language from <html lang>, which the language switch keeps up to date.
function useHtmlLang() {
  const [lang, setLang] = useState("en");
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setLang(String(el.lang || "en").slice(0, 2).toLowerCase());
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["lang"] });
    return () => mo.disconnect();
  }, []);
  return lang;
}

const svg = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, focusable: "false" };

/**
 * Button that cycles Light → Dark → System.
 * Props: className (e.g. "on-dark"), lang (defaults to <html lang>), labels (override the built-in en/tr/de/es/ru/ar texts).
 */
export default function ThemeToggle({ className = "", lang, labels }) {
  const { pref } = useTheme();
  const [said, setSaid] = useState("");   // announced only after the visitor switches, not on page load
  const htmlLang = useHtmlLang();
  const t = { ...(LABELS[lang || htmlLang] || LABELS.en), ...labels };
  const next = THEMES[(THEMES.indexOf(pref || "system") + 1) % THEMES.length];
  const label = pref ? `${t.theme}: ${t[pref]} — ${t.next(t[next])}` : t.change;
  return (
    <>
      <button type="button" className={`theme-toggle ${className}`.trim()} aria-label={label} title={label} onClick={() => { setTheme(next); setSaid(`${t.theme}: ${t[next]}`); }}>
        <svg className="theme-icon-light" {...svg}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>
        <svg className="theme-icon-dark" {...svg}><path d="M20 14.2A8 8 0 0 1 9.8 4a8 8 0 1 0 10.2 10.2Z" /></svg>
        <svg className="theme-icon-system" {...svg}><rect x="3" y="4.5" width="18" height="12" rx="2" /><path d="M8.5 20h7M12 16.5V20" /></svg>
      </button>
      <span className="theme-sr" role="status" aria-live="polite">{said}</span>
    </>
  );
}
