"use client";
import { useMemo, useState } from "react";
import { supabase, errText } from "../../../lib/supabase";
import { readRows, detectKind } from "../../../lib/excel";
import { Gate, PageHead, useCan } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";
import { num, toast, useConfirm } from "../../../components/ui";

const RPC = { orders: "admin_import_orders", products: "admin_import_products", bulk: "admin_import_bulk" };
const NAMES = { orders: "Sipariş raporu", products: "Paket (data plan) raporu", bulk: "Partner toplu satış" };
const NEED = { orders: ["import.run"], products: ["import.run", "catalog.edit"], bulk: ["import.run"] };
const HEAD = {
  orders: [["order_no", "Sipariş no"], ["email", "E-posta"], ["product_name", "Paket"], ["amount", "Tutar"], ["order_status", "Sipariş"], ["payment_status", "Ödeme"], ["iccid", "ICCID"], ["destination", "Ülke/bölge"], ["order_date", "Tarih"]],
  products: [["product_id", "Ürün no"], ["name", "Paket"], ["destination", "Ülke/bölge"], ["data_gb", "GB"], ["validity_days", "Gün"], ["external_id", "Tedarikçi kodu"]],
  bulk: [["partner_slug", "Partner kodu"], ["destination", "Destinasyon"], ["data_gb", "GB"], ["validity_days", "Gün"], ["quantity", "Adet"], ["unit_price", "Birim fiyat"], ["unit_cost", "Birim maliyet"], ["date", "Tarih"]],
};
const CHUNK = 300;
const isNum = (v) => v != null && v !== "" && !isNaN(Number(String(v).replace(",", ".")));
const isDate = (v) => v != null && !isNaN(new Date(v));
// Row checks before anything is sent. Returns a list of problems (empty = ok).
const CHECK = {
  orders: (r) => [!r.order_no && "sipariş no yok", !r.email && "e-posta yok", r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email) && "e-posta geçersiz",
    r.amount != null && !isNum(r.amount) && "tutar sayı değil", r.order_date && !isDate(r.order_date) && "tarih okunamadı"],
  products: (r) => [!r.name && "paket adı yok", !r.destination && "ülke/bölge yok", !isNum(r.data_gb) && "GB sayı değil", !isNum(r.validity_days) && "gün sayı değil"],
  bulk: (r) => [!r.partner_slug && "partner kodu yok", !r.destination && "destinasyon yok", !(isNum(r.quantity) && Number(r.quantity) > 0) && "adet geçersiz",
    !isNum(r.unit_price) && "birim fiyat sayı değil", r.unit_cost != null && !isNum(r.unit_cost) && "birim maliyet sayı değil", r.date && !isDate(r.date) && "tarih okunamadı"],
};
const KEYLABEL = { inserted: "Eklenen", updated: "Güncellenen", skipped: "Atlanan (zaten vardı)", errors: "Hatalı", customers: "Yeni müşteri", esims: "eSIM", batches: "Toplu kayıt", products: "Paket" };

export default function Page() { return <Gate perms={["import.run", "catalog.edit"]}><ImportPage /></Gate>; }

function ImportPage() {
  const can = useCan(); const confirm = useConfirm();
  const kinds = Object.keys(NAMES).filter((k) => can(NEED[k]));
  const [kind, setKind] = useState(kinds[0]);
  const [file, setFile] = useState(null);         // { name, rows, problems }
  const [err, setErr] = useState(null);
  const [run, setRun] = useState(null);           // { done, total, result, failed }
  const [skipBad, setSkipBad] = useState(true);

  async function pick(f) {
    setErr(null); setRun(null); setFile(null);
    const n = f.name.toLowerCase();
    const k = n.includes("order") || n.includes("product") ? detectKind(f.name) : kind;
    if (!kinds.includes(k)) return setErr(`Bu dosya türü (${NAMES[k]}) için yetkiniz yok.`);
    setKind(k);
    try {
      const rows = await readRows(f, k);
      const seen = new Set();
      const problems = rows.map((r, i) => {
        const p = CHECK[k](r).filter(Boolean);
        if (k === "orders" && r.order_no) { if (seen.has(r.order_no)) p.push("dosyada tekrar ediyor"); seen.add(r.order_no); }
        return p.length ? { row: i + 2, problems: p.join(", "), ...r } : null;
      }).filter(Boolean);
      setFile({ name: f.name, rows, problems });
    } catch (e) { setErr(e.message); }
  }
  const bad = useMemo(() => new Set((file?.problems || []).map((p) => p.row)), [file]);
  const toSend = file ? file.rows.filter((_, i) => !skipBad || !bad.has(i + 2)) : [];

  async function start() {
    if (!(await confirm({ title: `${num(toSend.length)} satır aktarılsın mı?`, confirmLabel: "Aktarımı başlat",
      body: `${NAMES[kind]} · ${file.name}. Aynı sipariş daha önce yüklendiyse tekrar eklenmez. İşlem denetim kaydına yazılır.` }))) return;
    const total = {}; let done = 0;
    setRun({ done: 0, total: toSend.length });
    for (let i = 0; i < toSend.length; i += CHUNK) {
      const { data, error } = await supabase.rpc(RPC[kind], { p_rows: toSend.slice(i, i + CHUNK) });
      if (error) { setRun({ done, total: toSend.length, result: total, failed: `${errText(error)} (satır ${i + 2}–${Math.min(i + CHUNK, toSend.length) + 1} aktarılamadı; öncekiler kaydedildi)` }); toast("bad", "Aktarım yarıda kaldı."); return; }
      for (const [key, v] of Object.entries(data || {})) total[key] = Array.isArray(v) ? [...(total[key] || []), ...v] : typeof v === "number" ? (total[key] || 0) + v : v;
      done = Math.min(i + CHUNK, toSend.length);
      setRun({ done, total: toSend.length });
    }
    setRun({ done, total: toSend.length, result: total });
    toast("good", `Aktarım tamamlandı: ${num(done)} satır işlendi.`);
  }
  const res = run?.result;
  const unknown = res?.unknown_partners?.length ? [...new Set(res.unknown_partners)] : [];
  const resultRows = res ? Object.entries(res).filter(([, v]) => typeof v === "number").map(([k, v]) => ({ item: KEYLABEL[k] || k, count: v })) : [];

  return (
    <>
      <PageHead title="Veri aktar" sub="Eski panelden alınan Excel raporlarını ve partnerlerin toplu (QR) satış listelerini yükleyin. Önce dosya kontrol edilir, siz onaylayınca aktarılır." />
      <div className="card">
        <div className="formgrid">
          <div><label htmlFor="im-kind">Dosya türü</label><select id="im-kind" className="input" value={kind} disabled={!!run && !run.result && !run.failed} onChange={(e) => { setKind(e.target.value); setFile(null); setRun(null); }}>
            {kinds.map((key) => <option key={key} value={key}>{NAMES[key]}</option>)}</select></div>
          <div><label htmlFor="im-file">Excel (.xlsx) veya CSV dosyası</label><input id="im-file" className="input" type="file" accept=".xlsx,.csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = ""; }} /></div>
        </div>
        <p className="note" style={{ marginTop: 12 }}>Önerilen sıra: 1) Paket raporu → 2) Sipariş raporu → 3) Partner toplu satışları. Toplu satış sütunları:{" "}
          <code>partner_slug, destination, data_gb, validity_days, quantity, unit_price, unit_cost, date, name, notes</code></p>
        {err && <p className="pill bad block" role="alert">{err}</p>}
      </div>

      {file && <div className="card">
        <div className="card-head"><h3>Ön izleme: {file.name}</h3><span className="note">{NAMES[kind]} · {num(file.rows.length)} satır · {file.problems.length ? `${num(file.problems.length)} sorunlu satır` : "sorun bulunmadı"}</span></div>
        <div className="table-scroll short"><table>
          <thead><tr><th>#</th>{HEAD[kind].map(([k, l]) => <th key={k}>{l}</th>)}<th>Kontrol</th></tr></thead>
          <tbody>{file.rows.slice(0, 15).map((r, i) => (<tr key={i}><td className="note">{i + 2}</td>{HEAD[kind].map(([k]) => <td key={k}>{r[k] == null ? <span className="note">—</span> : String(r[k]).slice(0, 40)}</td>)}
            <td>{bad.has(i + 2) ? <span className="pill bad">{file.problems.find((p) => p.row === i + 2).problems}</span> : <span className="pill good">Uygun</span>}</td></tr>))}</tbody>
        </table></div>
        {file.rows.length > 15 && <p className="note small" style={{ marginTop: 6 }}>İlk 15 satır gösteriliyor.</p>}
        {file.problems.length > 0 && <>
          <div className="card-head" style={{ marginTop: 14 }}><h3>Sorunlu satırlar ({num(file.problems.length)})</h3>
            <ExportButtons filename="aktarim-sorunlu-satirlar" title={`Sorunlu satırlar — ${file.name}`} report="import.problems" rows={file.problems}
              columns={[{ key: "row", label: "Satır", format: "number" }, { key: "problems", label: "Sorun" }, ...HEAD[kind].map(([k, l]) => ({ key: k, label: l }))]} /></div>
          <div className="table-scroll short"><table><thead><tr><th>Satır</th><th>Sorun</th><th>{HEAD[kind][0][1]}</th></tr></thead>
            <tbody>{file.problems.slice(0, 50).map((p) => <tr key={p.row}><td>{p.row}</td><td>{p.problems}</td><td>{p[HEAD[kind][0][0]] || "—"}</td></tr>)}</tbody></table></div>
          <label className="check" style={{ marginTop: 10 }}><input type="checkbox" checked={skipBad} onChange={(e) => setSkipBad(e.target.checked)} />Sorunlu satırları atla (önerilir)</label>
        </>}
        {!run && <div className="btnrow" style={{ marginTop: 14 }}><button className="btn" disabled={!toSend.length} onClick={start}>{num(toSend.length)} satırı aktar</button>
          <button className="btn secondary" onClick={() => setFile(null)}>Vazgeç</button></div>}
        {run && <div style={{ marginTop: 14 }} role="status">
          <div className="meter" style={{ height: 10 }}><i style={{ width: `${run.total ? (100 * run.done) / run.total : 0}%` }} /></div>
          <p className="note" style={{ marginTop: 6 }}>{num(run.done)} / {num(run.total)} satır gönderildi{!run.result && !run.failed ? "…" : ""}</p>
          {run.failed && <p className="pill bad block" role="alert">{run.failed}</p>}
        </div>}
      </div>}

      {res && <div className="card">
        <div className="card-head"><h3>Sonuç raporu</h3><ExportButtons filename="aktarim-sonucu" title={`Aktarım sonucu — ${file?.name || ""}`} report="import.result" rows={resultRows}
          columns={[{ key: "item", label: "Kalem" }, { key: "count", label: "Adet", format: "number" }]} meta={{ filters: { Dosya: file?.name, Tür: NAMES[kind] } }} disabled={!resultRows.length} /></div>
        {resultRows.length ? <table><tbody>{resultRows.map((r) => <tr key={r.item}><td>{r.item}</td><td className="r"><b>{num(r.count)}</b></td></tr>)}</tbody></table> : <p className="note">Sunucu sayısal özet döndürmedi.</p>}
        {unknown.length > 0 && <p className="pill warn block">Tanımsız partner kodları: {unknown.join(", ")}. Önce “Partnerler” ekranından ekleyin, sonra dosyayı yeniden yükleyin.</p>}
        <details style={{ marginTop: 8 }}><summary>Ham yanıt</summary><pre className="json">{JSON.stringify(res, null, 2)}</pre></details>
      </div>}
    </>
  );
}
