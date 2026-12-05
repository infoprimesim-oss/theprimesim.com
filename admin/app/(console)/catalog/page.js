"use client";
import { useEffect, useMemo, useState } from "react";
import { supabase, money, num, errText } from "../../../lib/supabase";
import { Gate, PageHead, Msg, useCan } from "../../../components/Console";

const gb = (mb) => (mb == null ? "Sınırsız" : mb < 1024 ? `${mb} MB` : `${Math.round(mb / 1024)} GB`);

export default function Page() { return <Gate perms={["catalog.view", "catalog.edit", "pricing.edit"]}><Catalog /></Gate>; }

function Catalog() {
  const can = useCan();
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    supabase.from("catalogue").select("id,name,coverage,countries,data_mb,validity_days,network_speed,retail_price_usd").order("name").limit(5000)
      .then(({ data, error }) => { if (error) setMsg({ t: "bad", m: errText(error) }); setRows(data || []); });
  }, []);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows || []).filter((r) => !s || r.name.toLowerCase().includes(s) || (r.countries || []).some((c) => c.toLowerCase() === s));
  }, [rows, q]);

  return (
    <>
      <PageHead title="Paket kataloğu" sub="Vitrinde aktif eSIM paketleri. Paket ekleme / revizyon ve fiyat değişikliği operatör API'si (Dalga 2) ile bu ekrana gelecek; şimdilik paket raporu “Veri aktar”dan yüklenir." />
      <Msg m={msg} />
      <div className="kpis">
        <div className="card kpi"><div className="label">Aktif paket</div><div className="value">{num(rows?.length)}</div></div>
        <div className="card kpi"><div className="label">Destinasyon</div><div className="value">{num(new Set((rows || []).flatMap((r) => r.countries || [])).size)}</div></div>
        <div className="card kpi"><div className="label">Düzenleme yetkisi</div><div className="value" style={{ fontSize: 16 }}>{can("catalog.edit") ? "Katalog ✓" : "—"} {can("pricing.edit") ? "· Fiyat ✓" : ""}</div></div>
      </div>
      <div className="card">
        <div className="toolbar"><div className="grow"><input className="input" placeholder="Paket adı veya ülke kodu (TR, AE…)" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <span className="note">{num(list.length)} sonuç</span></div>
        <div className="table-wrap"><table><thead><tr><th>Paket</th><th>Kapsam</th><th className="r">Veri</th><th className="r">Gün</th><th>Hız</th><th className="r">Fiyat</th></tr></thead>
          <tbody>{list.slice(0, 300).map((r) => (
            <tr key={r.id}><td>{r.name}</td><td className="note small">{r.coverage || (r.countries || []).slice(0, 6).join(", ")}{(r.countries || []).length > 6 ? ` +${r.countries.length - 6}` : ""}</td>
              <td className="r">{gb(r.data_mb)}</td><td className="r">{r.validity_days}</td><td className="note">{r.network_speed}</td><td className="r">{money(r.retail_price_usd)}</td></tr>
          ))}</tbody></table></div>
        {list.length > 300 && <p className="note small" style={{ marginTop: 8 }}>İlk 300 sonuç gösteriliyor; aramayı daraltın.</p>}
      </div>
    </>
  );
}
