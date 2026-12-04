"use client";
import { useEffect, useState } from "react";
import { supabase, money } from "../../lib/supabase";
import { requireSession, callFn } from "../../lib/session";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import EsimCard from "../../components/EsimCard";

export default function OrderPage() {
  const [state, setState] = useState({ phase: "loading" });

  async function load(orderId) {
    const { data, error } = await supabase.rpc("order_summary", { p_order: orderId });
    if (error) return setState({ phase: "error", msg: error.message });
    setState({ phase: data.status === "completed" ? "done" : "pending", order: data });
  }

  useEffect(() => {
    (async () => {
      const session = await requireSession(); if (!session) return;
      const q = new URLSearchParams(window.location.search);
      if (q.get("session_id")) {
        setState({ phase: "confirming" });
        try {
          for (let i = 0; i < 4; i++) {           // Stripe may need a moment to mark the session paid
            const r = await callFn("payments", { action: "confirm", session_id: q.get("session_id") });
            if (r.order_id) return load(r.order_id);
            if (r.purpose === "wallet_topup" || (r.status === "confirmed" && !r.order_id)) { window.location.href = "/wallet?topup=ok"; return; }
            if (r.error) throw new Error(r.error);
            await new Promise((res) => setTimeout(res, 1500));
          }
          setState({ phase: "error", msg: "Payment not confirmed yet. If you were charged, your eSIM will appear under My eSIMs shortly." });
        } catch (e) { setState({ phase: "error", msg: e.message }); }
      } else if (q.get("id")) {
        if (q.get("cancelled")) return setState({ phase: "cancelled", id: q.get("id") });
        load(q.get("id"));
      } else setState({ phase: "error", msg: "Missing order." });
    })();
  }, []);

  async function retry(id) {
    try { const { url } = await callFn("payments", { action: "create", order_id: id }); window.location.href = url; }
    catch (e) { setState({ phase: "error", msg: e.message }); }
  }

  const o = state.order;
  return (
    <>
      <SiteHeader />
      <main className="page">
        {state.phase === "loading" && <p className="note">Loading…</p>}
        {state.phase === "confirming" && <p className="note">Confirming your payment with Stripe…</p>}
        {state.phase === "error" && <div className="card"><h2>Something needs attention</h2><p className="note">{state.msg}</p><a href="/support">Contact support</a></div>}
        {state.phase === "cancelled" && <div className="card"><h2>Payment cancelled</h2><p className="note">No money was taken. You can try again.</p><button className="btn" onClick={() => retry(state.id)}>Try payment again</button></div>}
        {state.phase === "pending" && <div className="card"><h2>Waiting for payment</h2><p className="note">Order {o.order_no}</p><button className="btn" onClick={() => retry(o.order_id)}>Complete payment</button></div>}
        {state.phase === "done" && (
          <>
            <h1>Your eSIM is ready 🎉</h1>
            <p className="note">Order {o.order_no} · Total {money(o.total_usd)}
              {o.paid_by && <> · Paid: {Object.entries(o.paid_by).map(([k, v]) => `${k === "wallet" ? "wallet" : "card"} ${money(v)}`).join(" + ")}</>}
              {Number(o.cashback_usd) > 0 && <> · <b>{money(o.cashback_usd)} cashback</b> added to your wallet</>}</p>
            {o.esims.map((e) => <EsimCard key={e.iccid} esim={e} />)}
            <p className="note">You can always find this eSIM under <a href="/esims">My eSIMs</a>. Need help? Our <a href="/support">24/7 assistant</a> is here.</p>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
