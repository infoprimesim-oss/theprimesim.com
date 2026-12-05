"use client";
import { useEffect, useState } from "react";
import { supabase, money } from "../../lib/supabase";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import SocialButtons, { consumeAuthErrorFromUrl } from "../../components/SocialButtons";
import TierCard, { ExpiringNote } from "../../components/TierCard";

export default function Account() {
  const [session, setSession] = useState(undefined);
  const [acct, setAcct] = useState(null);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState(null);
  const [code, setCode] = useState("");
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const next = params?.get("next");
  // Where the e-mail link / social sign-in returns: /account, keeping ?next= so the shopper lands back on the plan.
  const returnUrl = () => `${window.location.origin}/account${next && next.startsWith("/") ? `?next=${encodeURIComponent(next)}` : ""}`;

  useEffect(() => {
    const ref = params?.get("ref");
    if (ref) { try { localStorage.setItem("ps_ref", ref.toUpperCase()); } catch {} }
    const authErr = consumeAuthErrorFromUrl("en");
    if (authErr) setMsg({ t: "bad", m: authErr });
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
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
  }, [session]);

  async function sendLink(e) {
    e.preventDefault(); setMsg(null);
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: returnUrl() } });
    setMsg(error ? { t: "bad", m: error.message } : { t: "good", m: `We sent a sign-in link to ${email}. Open it on this device.` });
  }

  async function applyCode(e) {
    e.preventDefault(); setMsg(null);
    const { error } = await supabase.rpc("apply_referral", { p_code: code });
    setMsg(error ? { t: "bad", m: error.message } : { t: "good", m: "Referral code applied." });
  }

  const shareLink = acct ? `${typeof window !== "undefined" ? window.location.origin : ""}/account?ref=${acct.referral_code}` : "";

  return (
    <>
      <SiteHeader />
      <main className="page">
        {session === undefined ? <p className="note">Loading…</p> : !session ? (
          <form className="card narrow" onSubmit={sendLink}>
            <h1>Sign in to PrimeSIM</h1>
            <p className="note">New here? Signing in creates your account.</p>
            <SocialButtons lang="en" redirectTo={returnUrl} onError={(m) => setMsg(m ? { t: "bad", m } : null)} />
            <p className="note">No password needed — we e-mail you a secure sign-in link.</p>
            <label>E-mail</label>
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            <button className="btn wide">Send sign-in link</button>
            {msg && <p className={`pill ${msg.t} block`}>{msg.m}</p>}
            <p className="note small">By continuing you agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.</p>
          </form>
        ) : (
          <>
            <h1>Your account</h1>
            <p className="note">{session.user.email}</p>
            <div className="kpis">
              <div className="card kpi"><div className="label">Wallet balance</div><div className="value">{money(acct?.wallet_balance_usd)}</div><div className="sub"><a href="/wallet">Top up or view history →</a></div><ExpiringNote acct={acct} /></div>
              {acct?.tier ? <TierCard acct={acct} /> : <div className="card kpi"><div className="label">Cashback</div><div className="value">{acct ? `${acct.cashback_pct}%` : "—"}</div><div className="sub">of every card payment, back to your wallet</div></div>}
              <div className="card kpi"><div className="label">My eSIMs</div><div className="value">{acct?.esims ?? "—"}</div><div className="sub"><a href="/esims">Install & manage →</a></div></div>
            </div>
            <div className="row2">
              <div className="card">
                <h3>Invite friends, earn {money(acct?.referral_bonus_usd)}</h3>
                <p className="note">When a friend makes their first purchase with your link, {money(acct?.referral_bonus_usd)} lands in your wallet.</p>
                <input className="input" readOnly value={shareLink} onFocus={(e) => e.target.select()} />
                <button className="btn secondary" style={{ marginTop: 10 }} onClick={() => navigator.clipboard?.writeText(shareLink)}>Copy link</button>
              </div>
              <form className="card" onSubmit={applyCode}>
                <h3>Have a referral code?</h3>
                <p className="note">Apply it before your first purchase.</p>
                <input className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. C348AF05" />
                <button className="btn secondary" style={{ marginTop: 10 }}>Apply</button>
              </form>
            </div>
            {msg && <p className={`pill ${msg.t} block`}>{msg.m}</p>}
            <button className="btn secondary" style={{ marginTop: 20 }} onClick={() => supabase.auth.signOut()}>Sign out</button>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
