"use client";
import { useEffect, useState } from "react";
import { money, dt } from "../../lib/supabase";
import { rpc, pct } from "./api";
import { Overlay } from "./ui";

const SKIP = { product_archived: "arşivde", no_price: "fiyatı yok", no_cost: "maliyeti yok", invalid_price: "geçersiz sonuç", unchanged: "değişmiyor", price_required: "fiyatı yok" };
export const skipText = (k) => SKIP[k] || k;
const SOURCE = { admin_product_upsert: "Paket düzenleme", admin_product_bulk_price: "Fiyat işlemi", admin_product_duplicate: "Kopyalama", insert: "Oluşturma / aktarım", update: "Aktarım / sistem" };

/* Bulk price: % / fixed / target margin, server-side preview (dry run) before applying. */
export function BulkPriceModal({ ids, onClose, onDone }) {
  const [mode, setMode] = useState("percent");
  const [value, setValue] = useState("");
  const [rounding, setRounding] = useState("cent");
  const [reason, setReason] = useState("");
  const [prev, setPrev] = useState(null);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const args = (dry) => ({ p_ids: ids, p_mode: mode, p_value: Number(String(value).replace(",", ".")), p_reason: reason.trim() || null, p_dry_run: dry, p_rounding: mode === "set" ? "cent" : rounding });
  const reset = () => { setPrev(null); setAck(false); setErr(null); };

  async function preview(e) {
    e?.preventDefault(); setErr(null);
    if (value === "" || Number.isNaN(args(true).p_value)) return setErr("Bir değer girin.");
    setBusy(true);
    try { setPrev(await rpc("admin_product_bulk_price", args(true))); setAck(false); } catch (x) { setErr(x.message); setPrev(null); }
    setBusy(false);
  }
  async function apply() {
    setErr(null);
    if (reason.trim().length < 3) return setErr("Neden yazın (en az 3 karakter); fiyat geçmişine ve denetim kaydına yazılır.");
    const risky = prev.low_margin + prev.below_cost;
    if (risky > 0 && !ack) return setErr("Düşük marjlı / zararına satırlar var. Devam etmek için onay kutusunu işaretleyin.");
    setBusy(true);
    try { onDone(await rpc("admin_product_bulk_price", args(false))); } catch (x) { setErr(x.message); setBusy(false); }
  }
  const unit = mode === "set" ? "USD" : "%";
  return (
    <Overlay kind="modal" title={`Toplu fiyat: ${ids.length} paket`} onClose={onClose} busy={busy} footer={<>
      <span className="note small">{prev ? `${prev.changed} paket değişecek, ${prev.skipped} atlanacak${prev.missing ? `, ${prev.missing} bulunamadı` : ""}.` : "Önce önizleme alın; önizleme hiçbir şeyi değiştirmez."}</span>
      <span className="grow" />
      <button type="button" className="btn secondary" disabled={busy} onClick={onClose}>Vazgeç</button>
      {prev ? <button type="button" className="btn" disabled={busy || !prev.changed} onClick={apply}>{busy ? "Uygulanıyor…" : `${prev.changed} paketin fiyatını uygula`}</button>
        : <button type="submit" form="ct-bulk-form" className="btn" disabled={busy}>{busy ? "Hesaplanıyor…" : "Önizle"}</button>}
    </>}>
      <form id="ct-bulk-form" onSubmit={preview}>
        <label id="ct-bulk-mode">Yöntem</label>
        <div className="ct-seg" role="group" aria-labelledby="ct-bulk-mode">
          {[["percent", "Yüzde değişim"], ["set", "Sabit fiyat"], ["margin", "Hedef marj"]].map(([k, v]) =>
            <button type="button" key={k} aria-pressed={mode === k} className={mode === k ? "on" : ""} onClick={() => { setMode(k); reset(); }}>{v}</button>)}
        </div>
        <div className="ct-grid three">
          <div><label htmlFor="ct-bulk-val">{mode === "percent" ? "Değişim (%; indirim için eksi)" : mode === "set" ? "Yeni fiyat (USD)" : "Brüt marj (% — satış fiyatı üzerinden)"}</label>
            <div className="ct-inline"><input id="ct-bulk-val" data-autofocus className="input" inputMode="decimal" value={value} placeholder={mode === "percent" ? "ör. 10 veya -5" : mode === "set" ? "ör. 9.90" : "ör. 50"}
              onChange={(e) => { setValue(e.target.value.replace(/[^0-9.,-]/g, "")); reset(); }} /><span className="note">{unit}</span></div></div>
          <div><label htmlFor="ct-bulk-round">Yuvarlama</label>
            <select id="ct-bulk-round" className="input" disabled={mode === "set"} value={mode === "set" ? "cent" : rounding} onChange={(e) => { setRounding(e.target.value); reset(); }}>
              <option value="cent">Kuruş (0,01)</option><option value="0.99">…,99 ile bitir</option><option value="0.50">En yakın 0,50</option><option value="1.00">En yakın tam dolar</option>
            </select></div>
          <div><label htmlFor="ct-bulk-reason">Neden</label><input id="ct-bulk-reason" className="input" maxLength={300} placeholder="ör. Tedarikçi fiyat güncellemesi" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        </div>
        <p className="ct-hint">{mode === "percent" ? "Yeni fiyat = mevcut fiyat × (1 + % / 100). Aralık: −90 … +500." : mode === "set" ? "Seçili tüm paketler aynı fiyata çekilir."
          : "Yeni fiyat = maliyet ÷ (1 − marj / 100). Örn. maliyet 5 USD, marj %50 → 10 USD. Maliyeti olmayan paketler atlanır."}</p>
      </form>
      {err && <p className="ct-warn bad" role="alert">{err}</p>}
      {prev && (<>
        {(prev.low_margin > 0 || prev.below_cost > 0) && (
          <div className={`ct-warn${prev.below_cost ? " bad" : ""}`} role="alert">
            {prev.below_cost > 0 && <div><b>{prev.below_cost}</b> paket maliyetin altına düşüyor (zararına satış).</div>}
            {prev.low_margin > 0 && <div><b>{prev.low_margin}</b> paket maliyet + %20 eşiğinin altında kalıyor.</div>}
            <label className="check" style={{ marginTop: 6 }}><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />Uyarıları gördüm, yine de uygula</label>
          </div>
        )}
        <div className="table-wrap" style={{ marginTop: 12, maxHeight: 340, overflow: "auto" }}>
          <table className="ct-table"><thead><tr><th>Paket</th><th className="r">Maliyet</th><th className="r">Mevcut</th><th className="r">Yeni</th><th className="r">Değişim</th><th className="r">Marj</th><th>Not</th></tr></thead>
            <tbody>{prev.rows.slice(0, 500).map((r) => (
              <tr key={r.id} className={r.skipped ? "ct-off" : ""}>
                <td>{r.name}</td><td className="r">{money(r.cost_usd)}</td><td className="r">{money(r.old_price)}</td>
                <td className="r"><b>{r.skipped ? "—" : money(r.new_price)}</b></td><td className="r">{r.change_pct == null ? "—" : `${r.change_pct > 0 ? "+" : "−"}${pct(Math.abs(r.change_pct))}`}</td>
                <td className="r">{pct(r.margin_pct)}</td>
                <td>{r.skipped ? <span className="pill muted">Atlandı: {skipText(r.skipped)}</span> : r.below_cost ? <span className="pill bad">Zararına</span> : r.low_margin ? <span className="pill warn">Düşük marj</span> : ""}</td>
              </tr>))}</tbody></table>
        </div>
        {prev.rows.length > 500 && <p className="ct-hint">İlk 500 satır gösteriliyor; işlem {prev.rows.length} satırın tamamına uygulanır.</p>}
      </>)}
    </Overlay>
  );
}

export function PriceHistoryModal({ product, onClose }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { rpc("admin_price_history", { p_product_id: product.id }).then(setData).catch((x) => setErr(x.message)); }, [product.id]);
  const cost = data?.can_price;
  return (
    <Overlay kind="modal" title={`Fiyat geçmişi: ${product.name}`} onClose={onClose} footer={<><span className="grow" /><button type="button" className="btn secondary" data-autofocus onClick={onClose}>Kapat</button></>}>
      {err && <p className="ct-warn bad" role="alert">{err}</p>}
      {!data && !err && <p className="note" style={{ marginTop: 12 }}>Yükleniyor…</p>}
      {data && !data.rows.length && <p className="note" style={{ marginTop: 12 }}>Bu paket için kayıtlı fiyat değişikliği yok. (Geçmiş, katalog yönetimi devreye girdikten sonraki değişiklikleri içerir.)</p>}
      {data && !!data.rows.length && (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table><thead><tr><th>Tarih</th><th className="r">Eski fiyat</th><th className="r">Yeni fiyat</th>{cost && <><th className="r">Eski maliyet</th><th className="r">Yeni maliyet</th></>}<th>Kim</th><th>Kaynak</th><th>Neden</th></tr></thead>
            <tbody>{data.rows.map((h) => (
              <tr key={h.id}><td style={{ whiteSpace: "nowrap" }}>{dt(h.changed_at)}</td><td className="r">{money(h.old_retail_usd)}</td><td className="r"><b>{money(h.new_retail_usd)}</b></td>
                {cost && <><td className="r">{money(h.old_cost_usd)}</td><td className="r">{money(h.new_cost_usd)}</td></>}
                <td className="note small">{h.changed_by_email || "sistem"}</td><td className="note small">{SOURCE[h.source] || h.source || "—"}</td><td>{h.reason || "—"}</td></tr>))}</tbody></table>
        </div>
      )}
    </Overlay>
  );
}

/* Small confirm dialog with an optional (or required) reason. */
export function ReasonModal({ title, text, confirmLabel, danger, requireReason, onClose, onConfirm }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  async function go(e) {
    e.preventDefault(); setErr(null);
    if (requireReason && reason.trim().length < 3) return setErr("Neden yazın (en az 3 karakter).");
    setBusy(true);
    try { await onConfirm(reason.trim() || null); } catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <Overlay kind="modal" narrow title={title} onClose={onClose} busy={busy} footer={<><span className="grow" />
      <button type="button" className="btn secondary" disabled={busy} onClick={onClose}>Vazgeç</button>
      <button type="submit" form="ct-reason-form" className={`btn${danger ? " danger" : ""}`} disabled={busy}>{busy ? "İşleniyor…" : confirmLabel}</button></>}>
      <form id="ct-reason-form" onSubmit={go}>
        <p className="note" style={{ marginTop: 12 }}>{text}</p>
        <label htmlFor="ct-reason-in">Neden{requireReason ? "" : " (isteğe bağlı)"}</label>
        <input id="ct-reason-in" data-autofocus className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        <p className="ct-hint">Denetim kaydına yazılır.</p>
        {err && <p className="ct-warn bad" role="alert">{err}</p>}
      </form>
    </Overlay>
  );
}
