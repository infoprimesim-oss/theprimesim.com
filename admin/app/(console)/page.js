"use client";
import { useEffect, useState } from "react";
import { supabase, money, num } from "../../lib/supabase";
import { Gate, PageHead } from "../../components/Console";

const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const label = (d) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(2, 4)}`;

function MonthlyChart({ rows }) {
  if (!rows.length) return <p className="note">Henüz veri yok. “Veri aktar” sayfasından Excel yükleyin.</p>;
  const W = 720, H = 220, pad = 36, bw = (W - pad * 2) / rows.length;
  const max = Math.max(1, ...rows.map((r) => Math.max(Number(r.revenue_usd || 0), Number(r.lost_usd || 0))));
  const y = (v) => H - 28 - (Number(v || 0) / max) * (H - 56);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Aylık tahsil edilen ve kaybedilen gelir">
      <line x1={pad} x2={W - pad} y1={H - 28} y2={H - 28} stroke="#cfd5e6" />
      {rows.map((r, i) => {
        const x = pad + i * bw;
        return (
          <g key={r.month}>
            <rect x={x + bw * 0.14} y={y(r.revenue_usd)} width={bw * 0.34} height={H - 28 - y(r.revenue_usd)} rx="3" fill="#22609a">
              <title>{label(r.month)} tahsil edilen: {money(r.revenue_usd)}</title></rect>
            <rect x={x + bw * 0.52} y={y(r.lost_usd)} width={bw * 0.34} height={H - 28 - y(r.lost_usd)} rx="3" fill="#c2413b" opacity=".75">
              <title>{label(r.month)} başarısız ödeme: {money(r.lost_usd)}</title></rect>
            <text x={x + bw / 2} y={H - 10} textAnchor="middle" fontSize="11" fill="#5d6585">{label(r.month)}</text>
          </g>
        );
      })}
      <g fontSize="12" fill="#1b2140"><rect x={pad} y="6" width="10" height="10" fill="#22609a" /><text x={pad + 16} y="15">Tahsil edilen</text>
        <rect x={pad + 120} y="6" width="10" height="10" fill="#c2413b" opacity=".75" /><text x={pad + 136} y="15">Başarısız ödeme (kayıp)</text></g>
    </svg>
  );
}

export default function Page() {
  return <Gate perms={["dashboard.view"]}><Dashboard /></Gate>;
}

function Dashboard() {
  const [d, setD] = useState(null);

  useEffect(() => {
    (async () => {
      const [m, s, dest, u] = await Promise.all([
        supabase.from("v_monthly_overview").select("*").order("month"),
        supabase.from("v_partner_settlement_monthly").select("*").order("month", { ascending: false }),
        supabase.from("v_sales_by_destination_monthly").select("*"),
        supabase.from("v_usage_breakage").select("*"),
      ]);
      setD({ monthly: m.data || [], settle: s.data || [], dest: dest.data || [], usage: u.data || [] });
    })();
  }, []);

  if (!d) return <p className="note">Raporlar yükleniyor…</p>;
  const sum = (arr, k) => arr.reduce((a, r) => a + Number(r[k] || 0), 0);
  const orders = sum(d.monthly, "orders"), ok = sum(d.monthly, "successful"), failed = sum(d.monthly, "failed");
  const revenue = sum(d.monthly, "revenue_usd"), lost = sum(d.monthly, "lost_usd"), free = sum(d.monthly, "free_or_partner");
  const net = sum(d.settle, "net_profit_usd"), payout = sum(d.settle, "partner_payout_usd"), units = sum(d.settle, "units");
  const esims = sum(d.usage, "esims"), installed = sum(d.usage, "installed");
  const byDest = Object.values(d.dest.reduce((a, r) => {
    a[r.country_iso2] = a[r.country_iso2] || { c: r.country_iso2, units: 0, rev: 0 };
    a[r.country_iso2].units += Number(r.units); a[r.country_iso2].rev += Number(r.revenue_usd); return a;
  }, {})).sort((a, b) => b.units - a.units).slice(0, 8);

  return (
    <>
      <PageHead title="Genel bakış" sub="Tüm kanallar: online siparişler + partner/toplu (QR) satışlar. Maliyeti bilinmeyen paketlerde %50 marj varsayımı kullanılır." />
      <div className="kpis">
        <div className="card kpi"><div className="label">Satılan eSIM (tüm kanallar)</div><div className="value">{num(units)}</div><div className="sub">{num(free)} ücretsiz / partner dağıtımı</div></div>
        <div className="card kpi"><div className="label">Online tahsilat</div><div className="value">{money(revenue)}</div><div className="sub">{num(ok)} başarılı sipariş</div></div>
        <div className="card kpi alert"><div className="label">Başarısız ödemeler</div><div className="value">{money(lost)}</div>
          <div className="sub">{num(failed)} sipariş · %{orders ? Math.round((100 * failed) / orders) : 0} başarısızlık</div></div>
        <div className="card kpi"><div className="label">Net kâr</div><div className="value">{money(net)}</div><div className="sub">Partner payı: {money(payout)}</div></div>
        <div className="card kpi"><div className="label">eSIM kurulum oranı</div><div className="value">%{esims ? Math.round((100 * installed) / esims) : 0}</div><div className="sub">{num(installed)} / {num(esims)} eSIM</div></div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}><h3>Aylık gelir ve kayıp</h3><MonthlyChart rows={d.monthly} /></div>

      <div className="row2">
        <div className="card">
          <h3>Partner hak edişi (aylık)</h3>
          <div className="table-wrap"><table><thead><tr><th>Ay</th><th>Partner</th><th className="r">Adet</th><th className="r">Net kâr</th><th className="r">Partner</th><th className="r">PrimeSIM</th></tr></thead>
            <tbody>{d.settle.slice(0, 12).map((r) => (
              <tr key={r.month + r.tenant_id}><td>{label(r.month)}</td><td>{r.tenant}</td><td className="r">{num(r.units)}</td>
                <td className="r">{money(r.net_profit_usd)}</td><td className="r">{money(r.partner_payout_usd)}</td><td className="r">{money(r.primesim_profit_usd)}</td></tr>
            ))}</tbody></table></div>
        </div>
        <div className="card">
          <h3>En çok satan destinasyonlar</h3>
          <table><thead><tr><th>Ülke</th><th className="r">Adet</th><th className="r">Gelir</th></tr></thead>
            <tbody>{byDest.map((r) => (<tr key={r.c}><td>{r.c}</td><td className="r">{num(r.units)}</td><td className="r">{money(r.rev)}</td></tr>))}</tbody></table>
        </div>
      </div>
    </>
  );
}
