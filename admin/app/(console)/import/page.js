"use client";
import { useState } from "react";
import { supabase, errText } from "../../../lib/supabase";
import { readRows, detectKind } from "../../../lib/excel";
import { Gate, PageHead, useCan } from "../../../components/Console";

const RPC = { orders: "admin_import_orders", products: "admin_import_products", bulk: "admin_import_bulk" };
const NAMES = { orders: "Sipariş raporu", products: "Paket (data plan) raporu", bulk: "Partner toplu satış" };
const NEED = { orders: ["import.run"], products: ["import.run", "catalog.edit"], bulk: ["import.run"] };
const CHUNK = 300;

export default function Page() { return <Gate perms={["import.run", "catalog.edit"]}><ImportPage /></Gate>; }

function ImportPage() {
  const can = useCan();
  const kinds = Object.keys(NAMES).filter((k) => can(NEED[k]));
  const [kind, setKind] = useState(kinds[0]);
  const [log, setLog] = useState([]);
  const [busy, setBusy] = useState(false);
  const add = (m) => setLog((l) => [...l, m]);

  async function run(file, k) {
    if (!kinds.includes(k)) return setLog([`Bu dosya türü (${NAMES[k]}) için yetkiniz yok.`]);
    setBusy(true); setLog([]);
    try {
      add(`Dosya okunuyor: ${file.name} (${NAMES[k]})`);
      const rows = await readRows(file, k);
      add(`${rows.length} satır bulundu. Aktarılıyor…`);
      const total = {};
      for (let i = 0; i < rows.length; i += CHUNK) {
        const { data, error } = await supabase.rpc(RPC[k], { p_rows: rows.slice(i, i + CHUNK) });
        if (error) throw new Error(errText(error));
        for (const [key, v] of Object.entries(data || {})) total[key] = Array.isArray(v) ? [...(total[key] || []), ...v] : (total[key] || 0) + v;
        add(`  ${Math.min(i + CHUNK, rows.length)} / ${rows.length}`);
      }
      add(`Tamamlandı: ${JSON.stringify(total)}`);
      if (total.unknown_partners?.length) add(`Uyarı: tanımsız partner kodları → ${[...new Set(total.unknown_partners)].join(", ")}. Önce “Partnerler” sayfasından ekleyin.`);
    } catch (e) { add(`Hata: ${e.message}`); }
    setBusy(false);
  }

  return (
    <>
      <PageHead title="Veri aktar" sub="Eski panelden alınan Excel raporlarını ve partnerlerin toplu (QR) satış listelerini yükleyin. Aynı sipariş iki kez yüklenirse tekrar eklenmez. Her aktarım denetim kaydına yazılır." />
      <div className="card">
        <label>Dosya türü</label>
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value)} style={{ maxWidth: 360 }}>
          {kinds.map((key) => <option key={key} value={key}>{NAMES[key]}</option>)}
        </select>
        <div className="drop" style={{ marginTop: 14 }}>
          <p>Excel (.xlsx) veya CSV dosyası seçin</p>
          <input type="file" accept=".xlsx,.csv" disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) { const n = f.name.toLowerCase(); const k = n.includes("order") || n.includes("product") ? detectKind(f.name) : kind; setKind(k); run(f, k); } e.target.value = ""; }} />
        </div>
        <p className="note" style={{ marginTop: 12 }}>
          Önerilen sıra: 1) Paket raporu → 2) Sipariş raporu → 3) Partner toplu satışları.<br />
          Toplu satış sütunları: <code>partner_slug, destination, data_gb, validity_days, quantity, unit_price, unit_cost, date, name, notes</code>
        </p>
      </div>
      {!!log.length && <div className="log" style={{ marginTop: 14 }}>{log.join("\n")}</div>}
    </>
  );
}
