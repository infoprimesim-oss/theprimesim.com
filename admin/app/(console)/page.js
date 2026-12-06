"use client";
import { useState } from "react";
import { Gate, PageHead, useCan } from "../../components/Console";
import ExportButtons from "../../components/ExportButtons";
import { ColumnChart, RankBars, SplitBar, CHART } from "../../components/charts";
import { DateRange, ErrorBox, Loading, Stat, label, money, num, pct, d, delta, rangeText, presetRange, useRpc } from "../../components/ui";

const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const monthLabel = (v) => `${MONTHS[Number(String(v).slice(5, 7)) - 1]} ${String(v).slice(2, 4)}`;
const dayLabel = (v, long) => (long ? d(v) : `${String(v).slice(8, 10)}.${String(v).slice(5, 7)}`);
const DAILY_COLS = [{ key: "day", label: "Gün", format: "date" }, { key: "orders", label: "Sipariş", format: "number" }, { key: "units", label: "Adet", format: "number" },
  { key: "revenue_usd", label: "Gelir", format: "money" }, { key: "net_profit_usd", label: "Net kâr", format: "money" }];

export default function Page() { return <Gate perms={["dashboard.view"]}><Dashboard /></Gate>; }

function Quick({ title, k }) {
  return (<div className="card"><h3>{title}</h3>
    <table><tbody>
      <tr><td>Gelir</td><td className="r"><b>{money(k.revenue_usd)}</b></td></tr><tr><td>Sipariş</td><td className="r">{num(k.orders)}</td></tr>
      <tr><td>eSIM</td><td className="r">{num(k.esims)}</td></tr><tr><td>Net marj</td><td className="r">{pct(k.margin_pct)}</td></tr>
    </tbody></table></div>);
}

function Dashboard() {
  const can = useCan();
  const [range, setRange] = useState(presetRange("30d"));
  const [view, setView] = useState("chart");
  const { data, error, loading, reload } = useRpc("admin_dashboard_kpis", { p_from: range.from, p_to: range.to });
  if (error && !data) return <><PageHead title="Genel bakış" /><ErrorBox error={error} onRetry={reload} /></>;
  if (!data) return <><PageHead title="Genel bakış" /><Loading text="Göstergeler hesaplanıyor…" /></>;
  const k = data.kpis, r = k.range, p = k.prev, at = data.attention || {}, s = data.support;
  const prevText = `önceki ${data.range.days} güne göre`;
  const partners = (data.partners || []).filter((x) => Number(x.gross_usd) > 0);
  const attention = [
    at.pending_card_refunds > 0 && can(["refunds.approve", "wallet.view"]) && [`${num(at.pending_card_refunds)} kart iadesi onay bekliyor`, "/wallet?tab=refunds"],
    s?.needs_human_now > 0 && can("support.view") && [`${num(s.needs_human_now)} destek talebi insan bekliyor (${num(s.unassigned_now)} sahipsiz)`, "/support"],
    at.pending_reviews > 0 && [`${num(at.pending_reviews)} müşteri yorumu onay bekliyor`, "/reviews"],
    at.pending_orders > 0 && can("orders.view") && [`${num(at.pending_orders)} sipariş ödeme bekliyor`, "/orders"],
  ].filter(Boolean);

  return (
    <>
      <PageHead title="Genel bakış" sub={`Tüm kanallar: online siparişler + partner / toplu (QR) satışlar. Gelir promosyon indirimleri düşülmüş tutardır. Saat dilimi: ${data.range.timezone}.`}
        actions={<ExportButtons filename="gunluk-satis" title="Günlük satış özeti" columns={DAILY_COLS} rows={data.daily} report="dashboard.daily"
          meta={{ filters: { Dönem: rangeText(range) }, totals: { orders: r.orders, units: r.units, revenue_usd: r.revenue_usd, net_profit_usd: r.net_profit_usd } }} />} />
      <div className="filters"><DateRange value={range} onChange={setRange} /></div>
      {attention.length > 0 && <div className="banner">{attention.map(([t, href], i) => <span key={href}>{i > 0 && " · "}<a href={href}>{t}</a></span>)}</div>}

      <div className={loading ? "stale" : ""}>
        <div className="kpis">
          <Stat label="Gelir" value={money(r.revenue_usd)} delta={delta(r.revenue_usd, p.revenue_usd)} sub={prevText} />
          <Stat label="Sipariş" value={num(r.orders)} delta={delta(r.orders, p.orders)} sub={`${num(r.units)} adet (toplu dahil)`} />
          <Stat label="Üretilen eSIM" value={num(r.esims)} sub={r.esims ? `${pct((100 * r.esims_installed) / r.esims)} kuruldu` : "—"} />
          <Stat label="Net kâr" value={money(r.net_profit_usd)} delta={delta(r.net_profit_usd, p.net_profit_usd)} sub={`net marj ${pct(r.margin_pct)}`} />
          {at.failed_orders > 0 && <Stat tone="alert" label="Başarısız ödeme" value={money(at.failed_usd)} sub={`${num(at.failed_orders)} sipariş`} />}
        </div>

        <div className="grid2" style={{ marginBottom: 14 }}>
          <Quick title="Bugün" k={k.today} /><Quick title="Son 7 gün" k={k.d7} /><Quick title="Son 30 gün" k={k.d30} />
        </div>

        <div className="card" style={{ marginBottom: 14 }}>
          <div className="card-head"><h3>Günlük gelir · {rangeText(range)}</h3>
            <span className="viewswitch"><button className={view === "chart" ? "on" : ""} onClick={() => setView("chart")}>Grafik</button><button className={view === "table" ? "on" : ""} onClick={() => setView("table")}>Tablo</button></span></div>
          {view === "chart"
            ? <ColumnChart rows={data.daily} xKey="day" xLabel={dayLabel} series={[{ key: "revenue_usd", label: "Gelir", color: CHART.BLUE }]} format={money} ariaLabel="Günlük gelir" />
            : <div className="table-scroll short"><table><thead><tr><th>Gün</th><th className="r">Sipariş</th><th className="r">Adet</th><th className="r">Gelir</th><th className="r">Net kâr</th></tr></thead>
              <tbody>{[...data.daily].reverse().map((x) => <tr key={x.day}><td>{d(x.day)}</td><td className="r">{num(x.orders)}</td><td className="r">{num(x.units)}</td><td className="r">{money(x.revenue_usd)}</td><td className="r">{money(x.net_profit_usd)}</td></tr>)}</tbody></table></div>}
        </div>

        <div className="split" style={{ marginBottom: 14 }}>
          <div className="card"><h3>Aylık tahsilat ve başarısız ödeme (son 12 ay)</h3>
            {data.monthly_overview?.length
              ? <ColumnChart rows={data.monthly_overview} xKey="month" xLabel={monthLabel} format={money} ariaLabel="Aylık tahsilat ve başarısız ödeme"
                  series={[{ key: "revenue_usd", label: "Tahsil edilen", color: CHART.BLUE }, { key: "lost_usd", label: "Başarısız ödeme (kayıp)", color: CHART.RED }]} />
              : <p className="note">Aylık özet için henüz veri yok.</p>}
          </div>
          <div className="card"><h3>En çok satan destinasyonlar</h3>
            {data.top_destinations.length ? <RankBars rows={data.top_destinations.map((x) => ({ name: x.destination, value: x.units, hint: money(x.revenue_usd) }))} format={(v) => `${num(v)} adet`} />
              : <p className="note">Bu dönemde satış yok.</p>}
          </div>
        </div>

        <div className="split">
          <div className="card"><h3>Kanal dağılımı (gelir)</h3>
            {data.channels.length ? <SplitBar parts={data.channels.map((c) => ({ name: label("channel", c.channel), value: Number(c.revenue_usd) }))} format={money} /> : <p className="note">Bu dönemde satış yok.</p>}
            {data.partners && <>
              <h3 style={{ marginTop: 20 }}>Partner payı</h3>
              {partners.length ? <div className="table-wrap"><table><thead><tr><th>Partner</th><th className="r">Adet</th><th className="r">Net kâr</th><th className="r">Partner payı</th><th className="r">PrimeSIM</th></tr></thead>
                <tbody>{partners.map((x) => <tr key={x.tenant_id}><td>{x.tenant}<span className="sub" style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{label("tenant", x.tenant_type)}{x.tenant_type !== "house" ? ` · %${Number(x.share_pct)}` : ""}</span></td>
                  <td className="r">{num(x.units)}</td><td className="r">{money(x.net_profit_usd)}</td><td className="r">{money(x.partner_payout_usd)}</td><td className="r">{money(x.primesim_profit_usd)}</td></tr>)}</tbody></table></div>
                : <p className="note">Bu dönemde partner satışı yok.</p>}
            </>}
          </div>
          {s && <div className="card"><h3>Destek sağlığı</h3>
            <table><tbody>
              <tr><td>Dönemde açılan talep</td><td className="r"><b>{num(s.opened)}</b></td></tr>
              <tr><td>AI'ın tek başına yürüttüğü</td><td className="r">{s.opened ? pct((100 * s.ai_handled) / s.opened) : "—"}</td></tr>
              <tr><td>Ortalama çözüm süresi</td><td className="r">{s.avg_resolution_hours == null ? "—" : `${num(s.avg_resolution_hours)} saat`}</td></tr>
              <tr><td>Şu an açık</td><td className="r">{num(s.open_now)}</td></tr>
              <tr><td>İnsan bekleyen / sahipsiz</td><td className="r">{num(s.needs_human_now)} / {num(s.unassigned_now)}</td></tr>
            </tbody></table>
            {s.monthly?.length > 0 && <details style={{ marginTop: 10 }}><summary>Kategori bazında (aylık)</summary>
              <table><thead><tr><th>Ay</th><th>Kategori</th><th className="r">Talep</th><th className="r">AI payı</th><th className="r">Çözüm (saat)</th></tr></thead>
                <tbody>{s.monthly.map((x) => <tr key={x.month + x.category}><td>{monthLabel(x.month)}</td><td>{x.category}</td><td className="r">{num(x.tickets)}</td><td className="r">{pct(x.ai_share_pct)}</td><td className="r">{x.avg_resolution_hours ?? "—"}</td></tr>)}</tbody></table></details>}
          </div>}
        </div>
      </div>
    </>
  );
}
