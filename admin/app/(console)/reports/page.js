"use client";
import { useState } from "react";
import { Gate, PageHead, useCan } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";
import { ColumnChart, RankBars, CHART } from "../../../components/charts";
import { DataState, DateRange, Stat, Tabs, label, money, num, pct, d, dt, rangeText, presetRange, useRpc } from "../../../components/ui";

const M = "money", N = "number", P = "percent", D = "date";
const c = (key, lbl, format) => ({ key, label: lbl, format });
const PTYPE = { percent_off: "% indirim", fixed_off: "$ indirim", bonus_cashback: "+% cashback" };
// One entry per report: RPC, columns (screen = export), optional row mapping / chart / summary tiles.
const REPORTS = {
  daily: { name: "Günlük satış", fn: "admin_report_sales_daily", file: "satis-gunluk",
    cols: [c("day", "Gün", D), c("orders", "Sipariş", N), c("units", "Adet", N), c("revenue_usd", "Gelir", M), c("cost_usd", "Maliyet", M), c("fees_usd", "Ödeme ücreti + vergi", M), c("net_profit_usd", "Net kâr", M), c("margin_pct", "Net marj", P)],
    chart: (rows) => <ColumnChart rows={rows} xKey="day" xLabel={(v, long) => (long ? d(v) : `${String(v).slice(8, 10)}.${String(v).slice(5, 7)}`)} series={[{ key: "revenue_usd", label: "Gelir", color: CHART.BLUE }]} format={money} ariaLabel="Günlük gelir" />,
    reverse: true },
  destination: { name: "Destinasyon", fn: "admin_report_sales_by_destination", file: "satis-destinasyon",
    cols: [c("destination", "Destinasyon"), c("country_iso2", "Ülke kodu"), c("orders", "Sipariş", N), c("units", "Adet", N), c("revenue_usd", "Gelir", M), c("cost_usd", "Maliyet", M), c("margin_usd", "Brüt kâr", M), c("share_pct", "Gelir payı", P)],
    chart: (rows) => <RankBars rows={rows.slice(0, 12).map((x) => ({ name: x.destination, value: Number(x.revenue_usd), hint: `${x.units} adet` }))} format={money} /> },
  channel: { name: "Kanal", fn: "admin_report_sales_by_channel", file: "satis-kanal", map: (r) => ({ ...r, channel_tr: label("channel", r.channel) }),
    cols: [c("channel_tr", "Kanal"), c("transactions", "İşlem", N), c("units", "Adet", N), c("revenue_usd", "Gelir", M), c("cost_usd", "Maliyet", M), c("fees_usd", "Ücretler", M), c("net_profit_usd", "Net kâr", M), c("margin_pct", "Net marj", P), c("share_pct", "Gelir payı", P)] },
  partner: { name: "Partner", fn: "admin_report_sales_by_partner", file: "satis-partner", map: (r) => ({ ...r, type_tr: label("tenant", r.type) }),
    cols: [c("partner", "Partner"), c("type_tr", "Tür"), c("share_pct", "Pay oranı", P), c("transactions", "İşlem", N), c("units", "Adet", N), c("revenue_usd", "Gelir", M), c("net_profit_usd", "Net kâr", M), c("partner_payout_usd", "Partner payı", M), c("primesim_profit_usd", "PrimeSIM kârı", M), c("margin_pct", "Net marj", P)] },
  margin: { name: "Paket marjı", fn: "admin_report_margin", file: "paket-marji", map: (r) => ({ ...r, est: r.cost_is_estimate ? "Tahmini" : "" }),
    note: "Brüt marj: indirim sonrası gelir − alış maliyeti. Ödeme ücretleri sipariş düzeyindedir ve burada yer almaz.",
    cols: [c("product", "Paket"), c("destination", "Destinasyon"), c("units", "Adet", N), c("revenue_usd", "Gelir", M), c("cost_usd", "Maliyet", M), c("margin_usd", "Brüt kâr", M), c("margin_pct", "Brüt marj", P), c("est", "Maliyet")] },
  cashback: { name: "Cashback yükümlülüğü", fn: "admin_report_cashback_liability", file: "cashback-yukumlulugu", months: true,
    note: "Yükümlülük = müşteri cüzdanlarındaki toplam bakiye. Süresi dolabilen kısım cashback ve davet kredisidir.",
    tiles: (s) => [["Toplam cüzdan yükümlülüğü", money(s.wallet_liability_usd), `${num(s.customers_with_balance)} müşteri`], ["Süresi dolabilen kredi", money(s.promo_credit_usd), "cashback + davet"],
      ["30 günde dolacak", money(s.expiring_30d_usd)], ["90 günde dolacak", money(s.expiring_90d_usd)]],
    cols: [c("month", "Ay", D), c("cashback_issued_usd", "Verilen cashback", M), c("cashback_clawed_usd", "Geri alınan", M), c("referral_usd", "Davet bonusu", M), c("spent_usd", "Harcanan", M), c("expired_usd", "Süresi dolan", M),
      c("topup_usd", "Yükleme", M), c("refund_usd", "Cüzdana iade", M), c("adjustment_usd", "Düzeltme", M), c("net_change_usd", "Net değişim", M)] },
  refunds: { name: "İadeler", fn: "admin_report_refunds", file: "iadeler", map: (r) => ({ ...r, method_tr: label("method", r.method), status_tr: label("refund", r.status) }),
    tiles: (_, t) => [["İade edilen", money(t.amount_usd), `${num(t.count)} kayıt`], ["Cüzdana", money(t.wallet_usd)], ["Karta", money(t.card_usd)], ["Onay bekleyen", money(t.pending_usd)]],
    cols: [c("created_at", "Tarih", D), c("order_no", "Sipariş"), c("email", "Müşteri"), c("method_tr", "Yöntem"), c("amount_usd", "Tutar", M), c("status_tr", "Durum"), c("reason", "Gerekçe"), c("clawback_usd", "Geri alınan cashback", M), c("requested_by", "Talep eden")] },
  promos: { name: "Promosyon performansı", fn: "admin_report_promos", file: "promosyon-performansi", map: (r) => ({ ...r, type_tr: `${r.type === "fixed_off" ? money(r.value) : `%${Number(r.value)}`} ${PTYPE[r.type] || r.type}`, active_tr: r.active ? "Aktif" : "Pasif" }),
    cols: [c("code", "Kod"), c("type_tr", "Tür"), c("partner", "Partner"), c("active_tr", "Durum"), c("uses", "Kullanım", N), c("customers", "Müşteri", N), c("discount_usd", "Verilen indirim", M), c("bonus_cashback_usd", "Ek cashback", M), c("revenue_usd", "Gelir", M), c("avg_order_usd", "Ort. sipariş", M)] },
  calling: { name: "Arama kullanımı", fn: "admin_report_calling", file: "arama-kullanimi", perms: ["reports.view", "calling.manage"],
    tiles: (_, t) => [["Arama", num(t.calls), `${pct(t.answer_rate_pct)} yanıtlandı`], ["Toplam süre", `${num(t.minutes)} dk`], ["Görüntülü", num(t.video)], ["Bölge engeli", num(t.blocked)]],
    cols: [c("day", "Gün", D), c("calls", "Arama", N), c("answered", "Yanıtlanan", N), c("missed", "Cevapsız", N), c("declined", "Reddedilen", N), c("blocked", "Engellenen", N), c("failed", "Başarısız", N), c("video", "Görüntülü", N), c("callers", "Arayan kişi", N), c("minutes", "Dakika", N), c("answer_rate_pct", "Yanıt oranı", P)] },
};
const cell = (v, f) => (v == null || v === "" ? "—" : f === M ? money(v) : f === N ? num(v) : f === P ? pct(v) : f === D ? (String(v).length > 10 ? dt(v) : d(v)) : String(v));

export default function Page() { return <Gate perms={["reports.view"]}><Reports /></Gate>; }

function Reports() {
  const can = useCan();
  const keys = Object.keys(REPORTS).filter((k) => can(REPORTS[k].perms || ["reports.view"]));
  const [key, setKey] = useState(keys[0]);
  const [range, setRange] = useState(presetRange("30d"));
  const rep = REPORTS[key];
  const { data, error, loading, reload } = useRpc(rep.fn, { p_from: range.from, p_to: range.to });
  const rows = (data?.rows || []).map(rep.map || ((x) => x));
  const totals = data?.totals || {};
  const shown = rep.reverse ? [...rows].reverse() : rows;
  const hasTotals = rep.cols.some((x) => totals[x.key] != null);
  return (
    <>
      <PageHead title="Raporlar" sub="Dönemi seçin; her rapor Excel veya PDF olarak indirilebilir. İndirmeler denetim kaydına yazılır."
        actions={<ExportButtons filename={rep.file} title={`${rep.name} raporu`} columns={rep.cols} rows={rows} report={`reports.${key}`} disabled={!rows.length}
          meta={{ filters: { Dönem: data ? `${d(data.from)} – ${d(data.to)}` : rangeText(range) }, totals: hasTotals ? totals : undefined, note: rep.note }} />} />
      <Tabs tabs={keys.map((k) => [k, REPORTS[k].name])} value={key} onChange={setKey} />
      <div className="filters"><DateRange value={range} onChange={setRange} /></div>
      {rep.note && <p className="note" style={{ margin: "-4px 0 12px" }}>{rep.note}</p>}
      {data && rep.tiles && <div className="kpis">{rep.tiles(data.summary || {}, totals).map(([l, v, s]) => <Stat key={l} label={l} value={v} sub={s} />)}</div>}
      {data && rep.chart && rows.length > 0 && <div className={`card${loading ? " stale" : ""}`} style={{ marginBottom: 14 }}>{rep.chart(rows)}</div>}
      <div className="card flush">
        <div className="card-head"><h3>{rep.name} · {data ? `${d(data.from)} – ${d(data.to)}` : "…"}</h3><span className="note">{num(rows.length)} satır</span></div>
        <DataState loading={loading} error={error} empty={!rows.length} onRetry={reload} emptyTitle="Bu dönemde kayıt yok" emptyText="Daha geniş bir dönem seçin.">
          <div className="table-scroll"><table>
            <thead><tr>{rep.cols.map((x) => <th key={x.key} className={[M, N, P].includes(x.format) ? "r" : ""}>{x.label}</th>)}</tr></thead>
            <tbody>{shown.map((r, i) => <tr key={i}>{rep.cols.map((x) => <td key={x.key} className={[M, N, P].includes(x.format) ? "r" : x.format === D ? "nowrap" : ""}>{cell(r[x.key], x.format)}</td>)}</tr>)}</tbody>
            {hasTotals && <tfoot><tr>{rep.cols.map((x, i) => <td key={x.key} className={[M, N, P].includes(x.format) ? "r" : ""}>{totals[x.key] != null ? cell(totals[x.key], x.format) : i === 0 ? "Toplam" : ""}</td>)}</tr></tfoot>}
          </table></div>
        </DataState>
      </div>
      {key === "calling" && data?.by_country?.length > 0 && <div className="card" style={{ marginTop: 14 }}><h3>Arayan ülkeye göre</h3>
        <RankBars rows={data.by_country.slice(0, 12).map((x) => ({ name: x.country, value: x.calls, hint: `${x.blocked} engellendi` }))} format={(v) => `${num(v)} arama`} /></div>}
    </>
  );
}
