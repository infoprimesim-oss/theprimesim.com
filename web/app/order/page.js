"use client";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { requireSession, callFn } from "../../lib/session";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import EsimCard from "../../components/EsimCard";
import { formatMoney, useLang, useT } from "../../lib/i18n";
import { errorText } from "../../lib/errors";

export default function OrderPage() {
  const { lang, href } = useLang();
  const t = useT("order");
  const tc = useT("common");
  const [state, setState] = useState({ phase: "loading" });
  const money = (v) => formatMoney(v, lang);

  async function load(orderId) {
    const { data, error } = await supabase.rpc("order_summary", { p_order: orderId });
    if (error) return setState({ phase: "error", msg: errorText(error.message, tc) });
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
            if (r.purpose === "wallet_topup" || (r.status === "confirmed" && !r.order_id)) { window.location.href = href("/wallet?topup=ok"); return; }
            if (r.error) throw new Error(r.error);
            await new Promise((res) => setTimeout(res, 1500));
          }
          setState({ phase: "error", msg: t("state.notConfirmed") });
        } catch (e) { setState({ phase: "error", msg: errorText(e.message, tc) }); }
      } else if (q.get("id")) {
        if (q.get("cancelled")) return setState({ phase: "cancelled", id: q.get("id") });
        load(q.get("id"));
      } else setState({ phase: "error", msg: t("state.missing") });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function retry(id) {
    try { const { url } = await callFn("payments", { action: "create", order_id: id }); window.location.href = url; }
    catch (e) { setState({ phase: "error", msg: errorText(e.message, tc) }); }
  }

  const o = state.order;
  return (
    <>
      <SiteHeader />
      <main className="page">
        {state.phase === "loading" && <p className="note">{tc("ui.loading")}</p>}
        {state.phase === "confirming" && <p className="note">{t("state.confirming")}</p>}
        {state.phase === "error" && <div className="card"><h2>{t("error.title")}</h2><p className="note">{state.msg}</p><a href={href("/support")}>{t("error.contact")}</a></div>}
        {state.phase === "cancelled" && <div className="card"><h2>{t("cancelled.title")}</h2><p className="note">{t("cancelled.text")}</p><button className="btn" onClick={() => retry(state.id)}>{t("cancelled.retry")}</button></div>}
        {state.phase === "pending" && <div className="card"><h2>{t("pending.title")}</h2><p className="note">{t("state.orderNo", { no: o.order_no })}</p><button className="btn" onClick={() => retry(o.order_id)}>{t("pending.complete")}</button></div>}
        {state.phase === "done" && (
          <>
            <h1>{t("done.title")}</h1>
            <p className="note">{t("state.orderNo", { no: o.order_no })} · {t("done.total", { amount: money(o.total_usd) })}
              {o.paid_by && <> · {t("done.paid", { list: Object.entries(o.paid_by).map(([k, v]) => t(k === "wallet" ? "done.wallet" : "done.card", { amount: money(v) })).join(" + ") })}</>}
              {Number(o.cashback_usd) > 0 && <> · {t.rich("done.cashback", { amount: money(o.cashback_usd) }, { b: (text, i) => <b key={i}>{text}</b> })}</>}</p>
            {o.esims.map((e) => <EsimCard key={e.iccid} esim={e} />)}
            <p className="note">{t.rich("done.find", null, {
              a: (text, i) => <a key={i} href={href("/esims")}>{text}</a>,
              s: (text, i) => <a key={i} href={href("/support")}>{text}</a>,
            })}</p>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
