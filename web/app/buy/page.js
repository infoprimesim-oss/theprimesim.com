"use client";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { requireSession, callFn } from "../../lib/session";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import Flag from "../../components/Flag";
import { tierName } from "../../components/TierCard";
import { formatData, formatDays, formatMoney, formatPercent, useLang, useT } from "../../lib/i18n";
import { countryLabel, planTitle } from "../../lib/plan-names";
import { errorText } from "../../lib/errors";

// Promo error codes returned by validate_promo / checkout (texts: locales/buy → promoErr.*).
const PROMO_CODES = ["promo_invalid", "promo_inactive", "promo_not_started", "promo_expired", "promo_min_order", "promo_exhausted", "promo_already_used", "promo_unavailable"];

export default function Buy() {
  const { lang, href } = useLang();
  const t = useT("buy");
  const tc = useT("common");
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
  const money = (v) => formatMoney(v, lang);
  const promoCode = (m) => PROMO_CODES.find((c) => String(m || "").includes(c));
  const errText = (m) => (promoCode(m) ? t(`promoErr.${promoCode(m)}`) : errorText(m, tc));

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
    if (!data.ok) return setPromoMsg({ t: "bad", m: errText(data.error || data.message) });
    setPromo(data);
    setPromoMsg({ t: "good", m: data.type === "bonus_cashback"
      ? t("promo.appliedCashback", { pct: formatPercent(data.bonus_cashback_pct, lang) })
      : t("promo.appliedDiscount", { amount: money(data.discount_usd) }) });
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
      window.location.href = href(`/order?id=${data.order_id}`);
    } catch (e) {
      setErr(errText(e.message));
      if (promoCode(e.message)) { setPromo(null); setPromoMsg({ t: "bad", m: errText(e.message) }); }
      setBusy(false);
    }
  }

  if (plan === null) return <><SiteHeader /><main className="page"><p className="note">{tc("ui.loading")}</p></main></>;
  if (plan === false) return <><SiteHeader /><main className="page"><h1>{t("page.notFound")}</h1><a href={href("/")}>{t("page.backToPlans")}</a></main><SiteFooter /></>;
  const bal = Number(acct?.wallet_balance_usd || 0), price = Number(plan.retail_price_usd);
  const discount = Number(promo?.discount_usd || 0), net = Math.max(0, price - discount);
  const fromWallet = useWallet ? Math.min(bal, net) : 0, card = Math.round((net - fromWallet) * 100) / 100;
  const cbPct = Number(acct?.cashback_pct || 0) + Number(promo?.bonus_cashback_pct || 0);
  const title = planTitle(plan, lang, tc);
  const earnVars = { amount: money(Math.round(card * cbPct) / 100), pct: formatPercent(cbPct, lang), tier: tierName(acct?.tier) };

  return (
    <>
      <SiteHeader />
      <main className="page">
        <a href={href("/")} className="note"><span className="i18n-arrow" aria-hidden="true">←</span> {t("page.allPlans")}</a>
        <div className="row2 i18n-gap-top">
          <div className="card">
            <div className="note">{t(`coverage.${plan.coverage === "country" ? "country" : plan.coverage === "global" ? "global" : "region"}`)}</div>
            <div className="buy-title">
              <Flag name={plan.name} coverage={plan.coverage} countries={plan.countries} size="lg" label={title} />
              <h1>{title}</h1>
            </div>
            <div className="plan-facts">
              <div><span>{t("facts.data")}</span><b>{formatData(plan.data_mb, lang)}</b></div>
              <div><span>{t("facts.validity")}</span><b>{formatDays(plan.validity_days, lang)}</b></div>
              <div><span>{t("facts.network")}</span><b dir="ltr">{plan.network_speed}</b></div>
            </div>
            {plan.data_mb == null && <p className="note">{t("info.fairUse", { gb: formatData((plan.fair_use_gb || 50) * 1024, lang) })}</p>}
            {plan.countries?.length > 1 && <p className="note">{t("info.covers", { count: plan.countries.length, list: plan.countries.map((c) => countryLabel(c, lang)).join(", ") })}</p>}
            <h3 className="i18n-gap-top-lg">{t("before.title")}</h3>
            <ul className="note">
              <li>{t("before.i1")}</li>
              <li>{t("before.i2")}</li>
              <li>{t("before.i3")}</li>
            </ul>
          </div>
          <div className="card">
            <h3>{t("summary.title")}</h3>
            <table><tbody>
              <tr><td>{title}</td><td className="r">{money(price)}</td></tr>
              {discount > 0 && <tr><td>{t("summary.promo", { code: promo.code })}</td><td className="r">−{money(discount)}</td></tr>}
              {acct && bal > 0 && <tr><td><label className="i18n-inline-label"><input type="checkbox" checked={useWallet} onChange={(e) => setUseWallet(e.target.checked)} /> {t("summary.useWallet", { amount: money(bal) })}</label></td><td className="r">−{money(fromWallet)}</td></tr>}
              <tr><td><b>{t("summary.payByCard")}</b></td><td className="r"><b>{money(card)}</b></td></tr>
            </tbody></table>
            <form onSubmit={applyPromo} className="i18n-row i18n-gap-top">
              <input className="input" placeholder={t("promo.label")} value={code} maxLength={32} aria-label={t("promo.label")} dir="ltr"
                onChange={(e) => { setCode(e.target.value.toUpperCase()); if (promo) { setPromo(null); setPromoMsg(null); } }} />
              <button className="btn secondary small" disabled={checking || !code.trim()}>{checking ? t("promo.checking") : t("promo.apply")}</button>
            </form>
            {promoMsg && <p className={`pill ${promoMsg.t} block`}>{promoMsg.m}</p>}
            {card > 0 && acct && <p className="note">{acct.tier ? t("pay.earnTier", earnVars) : t("pay.earn", earnVars)}</p>}
            <label className="i18n-gap-top"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> {t.rich("pay.agree", null, {
              a: (text, i) => <a key={i} href={href("/terms")} target="_blank">{text}</a>,
              r: (text, i) => <a key={i} href={href("/refund")} target="_blank">{text}</a>,
            })}</label>
            <button className="btn wide" disabled={!agree || busy} onClick={buy}>{busy ? t("pay.processing") : card > 0 ? t("pay.pay", { amount: money(card) }) : t("pay.getEsim")}</button>
            {err && <p className="pill bad block" role="alert">{err}</p>}
            <p className="note small">{t("pay.secure")}</p>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
