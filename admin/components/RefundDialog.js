"use client";
import { useState } from "react";
import { supabase, errText } from "../lib/supabase";
import { callFn } from "../lib/session";
import { useCan } from "./Console";
import { Modal, money, toast, toastError } from "./ui";

// Refund of one paid order. order: { id, order_no, refundable_usd, card_refundable_usd }
// Wallet refunds need refunds.approve. Card refunds: refunds.request opens a request; with refunds.approve the
// request is sent to Stripe at once (payments edge function, action "refund").
export default function RefundDialog({ order, onClose, onDone }) {
  const can = useCan();
  const approve = can("refunds.approve");
  const cardOk = Number(order.card_refundable_usd) > 0;
  const [f, setF] = useState({ method: approve ? "wallet" : "card", amount: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const max = f.method === "card" ? Number(order.card_refundable_usd) : Number(order.refundable_usd);

  async function submit(e) {
    e.preventDefault(); setBusy(true);
    const { data, error } = await supabase.rpc("admin_refund_order", { p_order: order.id, p_method: f.method, p_amount: f.amount ? Number(f.amount) : null, p_reason: f.reason });
    if (error) { setBusy(false); return toastError(error); }
    if (f.method === "wallet") {
      toast("good", `${money(data.amount_usd)} cüzdana iade edildi${Number(data.clawback_usd) > 0 ? `, ${money(data.clawback_usd)} cashback geri alındı` : ""}.`);
    } else if (!approve) {
      toast("warn", `Kart iadesi talebi açıldı (${money(data.amount_usd)}). Finans onayladığında Stripe'a gönderilir.`);
    } else {
      try {
        const res = await callFn("payments", { action: "refund", refund_id: data.refund_id });
        toast(res.status === "failed" ? "bad" : "good", `Kart iadesi: ${res.status === "succeeded" ? "tamamlandı" : res.status}${res.clawback_usd ? ` · geri alınan cashback ${money(res.clawback_usd)}` : ""}`);
      } catch (x) {
        toast("bad", `İade talebi kaydedildi ama Stripe'a gönderilemedi: ${errText(x.message)}. “İade onay kuyruğu”ndan yeniden gönderin.`);
      }
    }
    setBusy(false); onDone?.(); onClose();
  }

  if (!approve && !cardOk) return (
    <Modal title="İade" onClose={onClose}><p className="modal-body">Bu sipariş karta iade edilemiyor (kart ödemesi yok). Cüzdana iade için “İade onaylama” yetkisi gerekir.</p>
      <div className="modal-foot"><button className="btn secondary" onClick={onClose}>Kapat</button></div></Modal>
  );
  return (
    <Modal title={`İade: ${order.order_no || ""}`} onClose={onClose}>
      <form onSubmit={submit}>
        <label htmlFor="rf-method">Yöntem</label>
        <select id="rf-method" className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
          {approve && <option value="wallet">Cüzdana (anında)</option>}
          {cardOk && <option value="card">{approve ? "Karta (Stripe)" : "Karta (Stripe) — finans onayına düşer"}</option>}
        </select>
        <label htmlFor="rf-amount">Tutar (boş = kalan {money(max)} tutarın tamamı)</label>
        <input id="rf-amount" className="input" type="number" step="0.01" min="0.01" max={max || undefined} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <label htmlFor="rf-reason">Gerekçe</label>
        <textarea id="rf-reason" className="input" required minLength={5} maxLength={300} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
        <p className="note small" style={{ marginTop: 8 }}>Bu siparişten kazanılan cashback orantılı olarak geri alınır. Tam iadede sipariş “İade edildi” olur ve eSIM iptal edilir.</p>
        <div className="modal-foot"><button type="button" className="btn secondary" onClick={onClose}>Vazgeç</button>
          <button className="btn danger-solid" disabled={busy}>{busy ? "İşleniyor…" : f.method === "card" && !approve ? "İade talebi aç" : "İade et"}</button></div>
      </form>
    </Modal>
  );
}
