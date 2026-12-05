"use client";
import { useEffect, useState } from "react";
import { supabase, money } from "../../lib/supabase";
import { requireSession, callFn, gbLabel } from "../../lib/session";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import Flag from "../../components/Flag";

// Promo error codes returned by validate_promo / checkout → shopper-friendly text.
const PROMO_ERR = {
  promo_invalid: "This promo code does not exist.",
  promo_inactive: "This promo code is no longer active.",
  promo_not_started: "This promo code is not valid yet.",
  promo_expired: "This promo code has expired.",
  promo_min_order: "This plan does not reach the code's minimum order.",
  promo_exhausted: "This promo code has been fully used.",
  promo_already_used: "You have already used this promo code.",
  promo_unavailable: "A promo code cannot be added to this order.",
};
const errText = (m) => PROMO_ERR[m] || m;

export default function Buy() {
  const [plan, setPlan] = useState(null);
  const [acct, setAcct] = useState(null);
  const [useWallet, setUseWallet] = useState(true);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [code, setCode] = useState("");
  const [promo, setPromo] = useState(null);        // validated quote from validate_promo
  const [promoMsg, setPromoMsg] = useState(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("p");
    supabase.from("catalogue").select("*").eq("id", id).maybeSingle().then(({ data }) => setPlan(data || false));
    supabase.auth.getSession().then(({ data }) => { if (data.session) supabase.rpc("my_account").then(({ data }) => setAcct(data)); });
  }, []);

  async function applyPromo(e) {
    e?.preventDefault(); setPromoMsg(null); setPromo(null);
    if (!code.trim()) return;
    const session = await requireSession(); if (!session) return;
    setChecking(true);
    const { data, error } = await supabase.rpc("validate_promo", { p_code: code.trim(), p_product: plan.id });
    setChecking(false);
    if (error) return setPromoMsg({ t: "bad", m: errText(error.message) });
    if (!data.ok) return setPromoMsg({ t: "bad", m: data.message || errText(data.error) });
    setPromo(data);
    setPromoMsg({ t: "good", m: data.type === "bonus_cashback" ? `Code applied: +${Number(data.bonus_cashback_pct)}% extra cashback.` : `Code applied: −${money(data.discount_usd)}.` });
  }

  async function buy() {
    setErr(null);
    const session = await requireSession(); if (!session) return;
    setBusy(true);
    try {
      const key = crypto.randomUUID();
      const { data, error } = await supabase.rpc("checkout", { p_product: plan.id, p_use_wallet: useWallet, p_idempotency_key: key, p_promo_code: promo?.code || null });
      if (error) throw new Error(error.message);
      if (data.next === "card_payment") {
        const { url } = await callFn("payments", { action: "create", order_id: data.order_id });
        window.location.href = url; return;
      }
      window.location.href = `/order?id=${data.order_id}`;
    } catch (e) {
      setErr(errText(e.message));
      if (PROMO_ERR[e.message]) { setPromo(null); setPromoMsg({ t: "bad", m: errText(e.message) }); }
      setBusy(false);
    }
  }

  if (plan === null) return <><SiteHeader /><main className="page"><p className="note">Loading…</p></main></>;
  if (plan === false) return <><SiteHeader /><main className="page"><h1>Plan not found</h1><a href="/">Back to plans</a></main></>;
  const bal = Number(acct?.wallet_balance_usd || 0), price = Number(plan.retail_price_usd);
  const discount = Number(promo?.discount_usd || 0), net = Math.max(0, price - discount);
  const fromWallet = useWallet ? Math.min(bal, net) : 0, card = Math.round((net - fromWallet) * 100) / 100;
  const cbPct = Number(acct?.cashback_pct || 0) + Number(promo?.bonus_cashback_pct || 0);

  return (
    <>
      <SiteHeader />
      <main className="page">
        <a href="/" className="note">← All plans</a>
        <div className="row2" style={{ marginTop: 12 }}>
          <div className="card">
            <div className="note">{plan.coverage === "country" ? "Local plan" : plan.coverage === "global" ? "Global plan" : "Regional plan"}</div>
            <div className="buy-title">
              <Flag name={plan.name} coverage={plan.coverage} countries={plan.countries} size="lg" />
              <h1>{plan.name}</h1>
            </div>
            <div className="plan-facts">
              <div><span>Data</span><b>{gbLabel(plan.data_mb)}</b></div>
              <div><span>Validity</span><b>{plan.validity_days} days</b></div>
              <div><span>Network</span><b>{plan.network_speed}</b></div>
            </div>
            {plan.data_mb == null && <p className="note">Fair use: full speed up to {plan.fair_use_gb || 50} GB, then reduced speed.</p>}
            {plan.countries?.length > 1 && <p className="note">Covers {plan.countries.length} destinations: {plan.countries.join(", ")}</p>}
            <h3 style={{ marginTop: 18 }}>Before you buy</h3>
            <ul className="note">
              <li>Your phone must support eSIM and be carrier-unlocked.</li>
              <li>Validity starts when the plan first connects in a covered destination.</li>
              <li>Data only — keep your own SIM for calls and SMS.</li>
            </ul>
          </div>
          <div className="card">
            <h3>Order summary</h3>
            <table><tbody>
              <tr><td>{plan.name}</td><td className="r">{money(price)}</td></tr>
              {discount > 0 && <tr><td>Promo {promo.code}</td><td className="r">−{money(discount)}</td></tr>}
              {acct && bal > 0 && <tr><td><label style={{ margin: 0 }}><input type="checkbox" checked={useWallet} onChange={(e) => setUseWallet(e.target.checked)} /> Use wallet ({money(bal)})</label></td><td className="r">−{money(fromWallet)}</td></tr>}
              <tr><td><b>Pay by card</b></td><td className="r"><b>{money(card)}</b></td></tr>
            </tbody></table>
            <form onSubmit={applyPromo} style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <input className="input" placeholder="Promo code" value={code} maxLength={32} aria-label="Promo code"
                onChange={(e) => { setCode(e.target.value.toUpperCase()); if (promo) { setPromo(null); setPromoMsg(null); } }} />
              <button className="btn secondary small" disabled={checking || !code.trim()}>{checking ? "Checking…" : "Apply"}</button>
            </form>
            {promoMsg && <p className={`pill ${promoMsg.t} block`}>{promoMsg.m}</p>}
            {card > 0 && acct && <p className="note">You earn {money(Math.round(card * cbPct) / 100)} cashback ({cbPct}%{acct.tier ? `, ${acct.tier[0].toUpperCase() + acct.tier.slice(1)} tier` : ""}) to your wallet.</p>}
            <label style={{ marginTop: 14 }}><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I agree to the <a href="/terms" target="_blank">Terms</a> and the <a href="/refund" target="_blank">Refund policy</a>.</label>
            <button className="btn wide" disabled={!agree || busy} onClick={buy}>{busy ? "Processing…" : card > 0 ? `Pay ${money(card)}` : "Get my eSIM"}</button>
            {err && <p className="pill bad block">{err}</p>}
            <p className="note small">Secure payment by Stripe. Test mode: card 4242 4242 4242 4242, any future date, any CVC.</p>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
