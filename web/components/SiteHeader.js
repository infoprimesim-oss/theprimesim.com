"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { LANG_EVENT, detectLang, setLang } from "../lib/lang";

export default function SiteHeader() {
  const [email, setEmail] = useState(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user?.email ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setEmail(s?.user?.email ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);
  return (
    <header className="sitebar">
      <a className="brand dark" href="/"><img src="/logo.png" alt="PrimeSIM" />primesim</a>
      <nav>
        <a href="/">Plans</a>
        {email && <a href="/esims">My eSIMs</a>}
        {email && <a href="/wallet">Wallet</a>}
        {email && <a href="/calls">Calls</a>}
        <a href="/help">Help</a>
        <LangSwitch />
        <a className="btn small" href="/account">{email ? "Account" : "Sign in"}</a>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="footer">
      © {new Date().getFullYear()} Prime Telekom &amp; Teknoloji A.S. · PrimeSIM — The Future of Connection<br />
      <a href="/#business">For business</a> · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a> · <a href="/refund">Refund policy</a> · <a href="/help">Help center</a> · <a href="/support">Support</a> · <a href="mailto:support@primesimobile.com">support@primesimobile.com</a>
    </footer>
  );
}

/** Current site language ("en" | "tr"). Renders "en" on the server, then follows lib/lang.js rules. */
export function useLang() {
  const [lang, setL] = useState("en");
  useEffect(() => {
    const l = detectLang();
    setL(l);
    try { document.documentElement.lang = l; } catch {}
    const on = (e) => setL(e.detail);
    window.addEventListener(LANG_EVENT, on);
    return () => window.removeEventListener(LANG_EVENT, on);
  }, []);
  return lang;
}

/** Small TR/EN switch. Stores the choice in localStorage "ps_lang" and re-renders listening pages. */
export function LangSwitch({ className = "" }) {
  const lang = useLang();
  return (
    <span className={`home-lang ${className}`.trim()} role="group" aria-label={lang === "tr" ? "Dil" : "Language"}>
      {[["tr", "TR", "Türkçe"], ["en", "EN", "English"]].map(([code, short, full]) => (
        <button key={code} type="button" lang={code} aria-pressed={lang === code} aria-label={full} title={full}
          onClick={() => setLang(code)}>{short}</button>
      ))}
    </span>
  );
}
