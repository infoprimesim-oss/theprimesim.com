"use client";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import SocialButtons, { consumeAuthErrorFromUrl } from "../../components/SocialButtons";
import TierCard, { ExpiringNote } from "../../components/TierCard";
import { formatMoney, formatNumber, formatPercent, useLang, useT } from "../../lib/i18n";
import { errorText } from "../../lib/errors";

export default function Account() {
  const { lang, href } = useLang();
  const t = useT("account");
  const tc = useT("common");
  const [session, setSession] = useState(undefined);
  const [acct, setAcct] = useState(null);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState(null);
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const next = params?.get("next");
  const money = (v) => formatMoney(v, lang);
  // Where the e-mail link / social sign-in returns: the un-prefixed /account (the URL allow-listed in
  // Supabase Auth), keeping ?next=. The proxy then sends the visitor on to their language (ps_lang cookie).
  const returnUrl = () => `${window.location.origin}/account${next && next.startsWith("/") ? `?next=${encodeURIComponent(next)}` : ""}`;

  useEffect(() => {
    const ref = params?.get("ref");
    if (ref) { try { localStorage.setItem("ps_ref", ref.toUpperCase()); } catch {} }
    const authErr = consumeAuthErrorFromUrl(t);
    if (authErr) setMsg({ t: "bad", m: authErr });
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!session) return;
    (async () => {
      // Apply a stored referral first, also when we are about to send the shopper back to checkout.
      let saved = null; try { saved = localStorage.getItem("ps_ref"); } catch {}
      if (saved) { await supabase.rpc("apply_referral", { p_code: saved }); try { localStorage.removeItem("ps_ref"); } catch {} }
      if (next && next.startsWith("/") && !next.startsWith("//")) { window.location.href = next; return; }
      const { data } = await supabase.rpc("my_account"); setAcct(data);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  async function sendLink(e) {
    e.preventDefault(); setMsg(null);
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: returnUrl() } });
    setMsg(error ? { t: "bad", m: errorText(error.message, tc) } : { t: "good", m: t("signin.sent", { email }) });
  }

  async function applyCode(e) {
    e.preventDefault(); setMsg(null);
    const { error } = await supabase.rpc("apply_referral", { p_code: code });
    setMsg(error ? { t: "bad", m: errorText(error.message, tc) } : { t: "good", m: t("referral.applied") });
  }

  const shareLink = acct ? `${typeof window !== "undefined" ? window.location.origin : ""}/account?ref=${acct.referral_code}` : "";
  async function copyLink() {
    try { await navigator.clipboard.writeText(shareLink); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
  }
  const bonus = money(acct?.referral_bonus_usd);

  return (
    <>
      <SiteHeader />
      <main className="page">
        {session === undefined ? <p className="note">{tc("ui.loading")}</p> : !session ? (
          <form className="card narrow" onSubmit={sendLink}>
            <h1>{t("signin.title")}</h1>
            <p className="note">{t("signin.newHere")}</p>
            <SocialButtons redirectTo={returnUrl} onError={(m) => setMsg(m ? { t: "bad", m } : null)} />
            <p className="note">{t("signin.noPassword")}</p>
            <label htmlFor="signin-email">{t("signin.email")}</label>
            <input id="signin-email" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" dir="ltr" />
            <button className="btn wide">{t("signin.send")}</button>
            {msg && <p className={`pill ${msg.t} block`} role="status">{msg.m}</p>}
            <p className="note small">{t.rich("signin.agree", null, {
              a: (text, i) => <a key={i} href={href("/terms")}>{text}</a>,
              p: (text, i) => <a key={i} href={href("/privacy")}>{text}</a>,
            })}</p>
          </form>
        ) : (
          <>
            <h1>{t("page.title")}</h1>
            <p className="note" dir="ltr">{session.user.email}</p>
            <div className="kpis">
              <div className="card kpi"><div className="label">{t("page.walletBalance")}</div><div className="value">{money(acct?.wallet_balance_usd)}</div><div className="sub"><a href={href("/wallet")}>{t("page.walletLink")} <span className="i18n-arrow" aria-hidden="true">→</span></a></div><ExpiringNote acct={acct} /></div>
              {acct?.tier ? <TierCard acct={acct} /> : <div className="card kpi"><div className="label">{t("page.cashback")}</div><div className="value">{acct ? formatPercent(acct.cashback_pct, lang) : "—"}</div><div className="sub">{t("page.cashbackSub")}</div></div>}
              <div className="card kpi"><div className="label">{t("page.esims")}</div><div className="value">{acct?.esims == null ? "—" : formatNumber(acct.esims, lang)}</div><div className="sub"><a href={href("/esims")}>{t("page.esimsLink")} <span className="i18n-arrow" aria-hidden="true">→</span></a></div></div>
            </div>
            <div className="row2">
              <div className="card">
                <h3>{t("invite.title", { amount: bonus })}</h3>
                <p className="note">{t("invite.text", { amount: bonus })}</p>
                <input className="input" readOnly value={shareLink} onFocus={(e) => e.target.select()} dir="ltr" aria-label={t("invite.copy")} />
                <button className="btn secondary i18n-gap-top-sm" onClick={copyLink}>{copied ? t("invite.copied") : t("invite.copy")}</button>
              </div>
              <form className="card" onSubmit={applyCode}>
                <h3>{t("referral.title")}</h3>
                <p className="note">{t("referral.text")}</p>
                <input className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("referral.placeholder")} dir="ltr" aria-label={t("referral.title")} />
                <button className="btn secondary i18n-gap-top-sm">{t("referral.apply")}</button>
              </form>
            </div>
            {msg && <p className={`pill ${msg.t} block`} role="status">{msg.m}</p>}
            <button className="btn secondary i18n-gap-top-lg" onClick={() => supabase.auth.signOut()}>{t("page.signOut")}</button>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
