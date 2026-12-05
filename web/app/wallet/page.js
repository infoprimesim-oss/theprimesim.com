"use client";
import { useEffect, useState } from "react";
import { supabase, money } from "../../lib/supabase";
import { requireSession, callFn } from "../../lib/session";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import TierCard, { ExpiringNote } from "../../components/TierCard";

const KIND = { topup: "Top-up", purchase: "eSIM purchase", cashback: "Cashback", refund: "Refund", referral: "Referral bonus", adjustment: "Adjustment", expiry: "Expired credit" };

export default function Wallet() {
  const [acct, setAcct] = useState(null);
  const [ledger, setLedger] = useState([]);
  const [amount, setAmount] = useState(20);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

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
      if (new URLSearchParams(window.location.search).get("topup") === "ok") setMsg({ t: "good", m: "Top-up received. Thank you!" });
      load(s.user.id);
    })();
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
      setMsg({ t: "good", m: "Wallet topped up." }); setBusy(false);
    } catch (e) { setMsg({ t: "bad", m: e.message }); setBusy(false); }
  }

  return (
    <>
      <SiteHeader />
      <main className="page">
        <h1>Wallet</h1>
        <div className="row2">
          <div className="card kpi">
            <div className="label">Balance</div><div className="value">{money(acct?.wallet_balance_usd)}</div>
            <div className="sub">Used automatically at checkout. You earn {acct?.cashback_pct ?? "—"}% cashback on card payments.</div>
            <ExpiringNote acct={acct} />
          </div>
          <form className="card" onSubmit={topup}>
            <h3>Top up</h3>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {[10, 20, 50, 100].map((v) => <button type="button" key={v} className={`btn ${Number(amount) === v ? "" : "secondary"} small`} onClick={() => setAmount(v)}>${v}</button>)}
            </div>
            <label>Amount (USD, 5–500)</label>
            <input className="input" type="number" min="5" max="500" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <button className="btn wide" disabled={busy}>{busy ? "Redirecting…" : `Top up ${money(amount)}`}</button>
          </form>
        </div>
        {msg && <p className={`pill ${msg.t} block`}>{msg.m}</p>}
        <div style={{ marginTop: 14 }}><TierCard acct={acct} /></div>
        <div className="card" style={{ marginTop: 14 }}>
          <h3>History</h3>
          {ledger.length === 0 ? <p className="note">No transactions yet.</p> : (
            <table><thead><tr><th>Date</th><th>Type</th><th className="r">Amount</th></tr></thead>
              <tbody>{ledger.map((r) => (
                <tr key={r.id}><td>{new Date(r.created_at).toLocaleString()}</td><td>{r.amount_usd < 0 && r.kind === "cashback" ? "Cashback reversed" : KIND[r.kind] || r.kind}</td>
                  <td className="r" style={{ color: r.amount_usd > 0 ? "var(--good)" : "inherit" }}>{r.amount_usd > 0 ? "+" : ""}{money(r.amount_usd)}</td></tr>
              ))}</tbody></table>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
