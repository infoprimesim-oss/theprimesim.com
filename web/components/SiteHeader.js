"use client";
import { useEffect, useId, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { LOCALES, localePath, useLang, useT } from "../lib/i18n";
import ThemeToggle from "./ThemeToggle";

/**
 * Site header, one component for every page.
 *   <SiteHeader />                 white sticky bar
 *   <SiteHeader variant="hero" />  transparent bar inside the dark home hero
 * Right side: language switcher, theme toggle, then "Sign in" or the signed-in profile menu.
 */
export default function SiteHeader({ variant = "bar" }) {
  const t = useT("common");
  const { href } = useLang();
  const hero = variant === "hero";
  return (
    <header className={hero ? "topbar hdr hdr-hero" : "sitebar hdr"}>
      <a className={`brand${hero ? "" : " dark"} hdr-brand`} href={href("/")}>
        <img src="/logo.png" alt="PrimeSIM" /><span className="hdr-brand-text">primesim</span>
      </a>
      <nav className="hdr-nav" aria-label={t("nav.main")}>
        <a href={href("/plans")}>{t("nav.plans")}</a>
        <a className="hdr-extra" href={href("/#business")}>{t("nav.business")}</a>
        <a href={href("/help")}>{t("nav.help")}</a>
      </nav>
      <div className="hdr-tools">
        <LangSwitcher />
        <ThemeToggle />
        <UserMenu hero={hero} />
      </div>
    </header>
  );
}

export function SiteFooter() {
  const t = useT("common");
  const { href } = useLang();
  return (
    <footer className="footer">
      © {new Date().getFullYear()} Prime Telekom &amp; Teknoloji A.S. · PrimeSIM — {t("footer.tagline")}<br />
      <a href={href("/plans")}>{t("nav.plans")}</a> · <a href={href("/#business")}>{t("nav.business")}</a> · <a href={href("/terms")}>{t("footer.terms")}</a> · <a href={href("/privacy")}>{t("footer.privacy")}</a> · <a href={href("/refund")}>{t("footer.refund")}</a> · <a href={href("/help")}>{t("footer.help")}</a> · <a href={href("/support")}>{t("footer.support")}</a> · <a href="mailto:support@primesimobile.com" dir="ltr">support@primesimobile.com</a>
    </footer>
  );
}

// Open/close state for a small popover: closes on outside click, Escape and focus leaving.
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      ref.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return { open, setOpen, ref };
}

const Chevron = () => (
  <svg className="hdr-chevron" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" focusable="false">
    <path d="M2 4.2 6 8l4-3.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Language dropdown: native names + flags. Keeps path + query, stores cookie + localStorage "ps_lang". */
export function LangSwitcher() {
  const t = useT("common");
  const { lang, setLang, path } = useLang();
  const { open, setOpen, ref } = usePopover();
  const id = useId();
  const current = LOCALES.find((l) => l.code === lang) || LOCALES[0];
  return (
    <div className="hdr-lang" ref={ref}>
      <button type="button" className="hdr-lang-btn" aria-haspopup="true" aria-expanded={open} aria-controls={id}
        aria-label={`${t("lang.label")}: ${current.name}`} title={t("lang.label")} onClick={() => setOpen((o) => !o)}>
        <span className={`hdr-flag fi fi-${current.flag}`} aria-hidden="true" />
        <span className="hdr-lang-code">{current.code.toUpperCase()}</span>
        <Chevron />
      </button>
      <ul id={id} className="hdr-menu hdr-lang-menu" hidden={!open} aria-label={t("lang.label")}>
        {LOCALES.map((l) => (
          <li key={l.code}>
            <a href={localePath(path, l.code)} hrefLang={l.hreflang} lang={l.hreflang} dir={l.dir}
              className={l.code === lang ? "hdr-on" : undefined} aria-current={l.code === lang ? "true" : undefined}
              onClick={(e) => { e.preventDefault(); setOpen(false); if (l.code !== lang) setLang(l.code); }}>
              <span className={`hdr-flag fi fi-${l.flag}`} aria-hidden="true" />
              <span>{l.name}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

const nameOf = (u) => String(u?.user_metadata?.full_name || u?.user_metadata?.name || "").trim();
const labelOf = (u) => nameOf(u) || u?.email || "";
export function initialsOf(u) {
  const words = (nameOf(u) || String(u?.email || "").split("@")[0]).split(/[\s._-]+/).filter(Boolean);
  const first = words[0] || "?";
  return (first.charAt(0) + (words.length > 1 ? words[1].charAt(0) : first.charAt(1))).toUpperCase();
}

// Mirrors the signed-in state on <html> for CSS (see components/AuthScript.js for the pre-paint part).
function syncAuthHint(user) {
  try {
    const d = document.documentElement;
    if (user?.email) {
      const css = (v) => `"${String(v).replace(/["\\\n\r<>]/g, "").slice(0, 60)}"`;
      d.setAttribute("data-ps-auth", "1");
      d.style.setProperty("--ps-initials", css(initialsOf(user)));
      d.style.setProperty("--ps-user", css(labelOf(user)));
    } else {
      d.removeAttribute("data-ps-auth");
      d.style.removeProperty("--ps-initials");
      d.style.removeProperty("--ps-user");
    }
  } catch {}
}

/** Signed-in user (undefined until known, null when signed out); follows supabase.auth.onAuthStateChange. */
export function useAuthUser() {
  const [user, setUser] = useState(undefined);
  useEffect(() => {
    let live = true;
    const apply = (session) => { if (!live) return; const u = session?.user ?? null; setUser(u); syncAuthHint(u); };
    supabase.auth.getSession().then(({ data }) => apply(data.session)).catch(() => apply(null));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => apply(session));
    return () => { live = false; sub.subscription.unsubscribe(); };
  }, []);
  return user;
}

/**
 * "Sign in" for guests, avatar + name/e-mail with a dropdown for signed-in users. Both are always in
 * the markup; html[data-ps-auth] (set before paint by AuthScript, then kept in sync here) decides
 * which one is visible, so the header never flashes the wrong state.
 */
function UserMenu({ hero }) {
  const t = useT("common");
  const { href } = useLang();
  const user = useAuthUser();
  const { open, setOpen, ref } = usePopover();
  const id = useId();
  const label = user ? labelOf(user) : "";

  async function signOut() {
    setOpen(false);
    try { await supabase.auth.signOut(); } catch {}
    window.location.assign(href("/"));
  }

  return (
    <>
      <a className={`btn small${hero ? " secondary" : ""} hdr-guest`} href={href("/account")}>{t("nav.signIn")}</a>
      <div className="hdr-user" ref={ref}>
        <button type="button" className="hdr-user-btn" aria-haspopup="menu" aria-expanded={open} aria-controls={id}
          aria-label={label ? `${t("nav.profile")}: ${label}` : t("nav.profile")} onClick={() => setOpen((o) => !o)}>
          <span className="hdr-avatar" aria-hidden="true">{user ? initialsOf(user) : null}</span>
          <span className="hdr-user-name" dir="auto">{user ? label : null}</span>
          <Chevron />
        </button>
        <div id={id} className="hdr-menu hdr-user-menu" role="menu" hidden={!open}>
          {user?.email && (
            <div className="hdr-menu-head">
              {nameOf(user) && <strong dir="auto">{nameOf(user)}</strong>}
              <span dir="ltr">{user.email}</span>
            </div>
          )}
          <a role="menuitem" href={href("/esims")}>{t("nav.esims")}</a>
          <a role="menuitem" href={href("/wallet")}>{t("nav.wallet")}</a>
          <a role="menuitem" href={href("/calls")}>{t("nav.calls")}</a>
          <a role="menuitem" href={href("/account")}>{t("nav.account")}</a>
          <button type="button" role="menuitem" className="hdr-signout" onClick={signOut}>{t("nav.signOut")}</button>
        </div>
      </div>
    </>
  );
}
