"use client";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { requireSession, callFn } from "../../lib/session";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import TierCard, { ExpiringNote } from "../../components/TierCard";
import { formatDate, formatMoney, formatPercent, useLang, useT } from "../../lib/i18n";
import { errorText } from "../../lib/errors";

// wallet_ledger.kind → locales/wallet kind.*
const KINDS = ["topup", "purchase", "cashback", "refund", "referral", "adjustment", "expiry"];

export default function Wallet() {
  const { lang } = useLang();
  const t = useT("wallet");
  const tc = useT("common");
  const [acct, setAcct] = useState(null);
  const [ledger, setLedger] = useState([]);
  const [amount, setAmount] = useState(20);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const money = (v) => formatMoney(v, lang);

  async function load(uid) {
    const [{ data: a }, { data: l }] = await Promise.all([
      supabase.rpc("my_account"),
      supabase.from("wallet_ledger").select("id,amount_usd,kind,note,created_at,customers!inner(auth_user_id)").eq("customers.auth_user_id", uid).order("created_at", { ascending: false }).limit(50),
    ]);
    setAcct(a); setLedger(l || []);
  }
  useEffect(() => {
    (async () => {
      const s = await requireSession(); if (!s) return;
      if (new URLSearchParams(window.location.search).get("topup") === "ok") setMsg({ t: "good", m: t("page.topupOk") });
      load(s.user.id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function topup(e) {
    e.preventDefault(); setMsg(null); setBusy(true);
    try {
      const { data, error } = await supabase.rpc("topup_wallet", { p_amount: Number(amount) });
      if (error) throw new Error(error.message);
      if (data.status === "requires_payment") {
        const { url } = await callFn("payments", { action: "create", payment_id: data.payment_id });
        window.location.href = url; return;
      }
      setMsg({ t: "good", m: t("page.toppedUp") }); setBusy(false);
    } catch (e2) { setMsg({ t: "bad", m: errorText(e2.message, tc) }); setBusy(false); }
  }
  const kind = (r) => (r.amount_usd < 0 && r.kind === "cashback" ? t("kind.cashbackReversed") : KINDS.includes(r.kind) ? t(`kind.${r.kind}`) : r.kind);

  return (
    <>
      <SiteHeader />
      <main className="page">
        <h1>{t("page.title")}</h1>
        <div className="row2">
          <div className="card kpi">
            <div className="label">{t("page.balance")}</div><div className="value">{money(acct?.wallet_balance_usd)}</div>
            <div className="sub">{t("page.balanceSub", { pct: formatPercent(acct?.cashback_pct, lang) })}</div>
            <ExpiringNote acct={acct} />
          </div>
          <form className="card" onSubmit={topup}>
            <h3>{t("page.topupTitle")}</h3>
            <div className="i18n-row i18n-wrap">
              {[10, 20, 50, 100].map((v) => <button type="button" key={v} className={`btn ${Number(amount) === v ? "" : "secondary"} small`} onClick={() => setAmount(v)}>{formatMoney(v, lang).replace(/[.,]00/, "")}</button>)}
            </div>
            <label htmlFor="topup-amount">{t("page.amountLabel")}</label>
            <input id="topup-amount" className="input" type="number" min="5" max="500" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} dir="ltr" />
            <button className="btn wide" disabled={busy}>{busy ? t("page.redirecting") : t("page.topupBtn", { amount: money(amount) })}</button>
          </form>
        </div>
        {msg && <p className={`pill ${msg.t} block`} role="status">{msg.m}</p>}
        <div className="i18n-gap-top"><TierCard acct={acct} /></div>
        <div className="card i18n-gap-top">
          <h3>{t("page.history")}</h3>
          {ledger.length === 0 ? <p className="note">{t("page.noTx")}</p> : (
            <table><thead><tr><th>{t("cols.date")}</th><th>{t("cols.type")}</th><th className="r">{t("cols.amount")}</th></tr></thead>
              <tbody>{ledger.map((r) => (
                <tr key={r.id}><td>{formatDate(r.created_at, lang, { time: true })}</td><td>{kind(r)}</td>
                  <td className="r" style={{ color: r.amount_usd > 0 ? "var(--good)" : "inherit" }}><span dir="ltr">{r.amount_usd > 0 ? "+" : ""}{money(r.amount_usd)}</span></td></tr>
              ))}</tbody></table>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
