"use client";
import { useEffect, useState } from "react";
import { Gate, PageHead, useConsole } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";
import { ColumnChart, CHART } from "../../../components/charts";
import { DataState, DateRange, ErrorBox, Loading, Pagination, Pill, Stat, Tabs, label, money, num, pct, d, dt, gb, rangeText, presetRange, useRpc, useDebounced, fetchAll } from "../../../components/ui";

const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const month = (v) => `${MONTHS[Number(String(v).slice(5, 7)) - 1]} ${String(v).slice(0, 4)}`;
const SALES = [{ key: "date", label: "Tarih", format: "date" }, { key: "reference", label: "Referans" }, { key: "product", label: "Paket" }, { key: "channel_tr", label: "Kanal" },
  { key: "units", label: "Adet", format: "number" }, { key: "gross_usd", label: "Satış tutarı", format: "money" }, { key: "net_profit_usd", label: "Net kâr", format: "money" }, { key: "payout_usd", label: "Hak edişiniz", format: "money" }];
const SETTLE = [{ key: "month_tr", label: "Ay" }, { key: "transactions", label: "İşlem", format: "number" }, { key: "units", label: "Adet", format: "number" }, { key: "gross_usd", label: "Satış", format: "money" },
  { key: "cost_usd", label: "Maliyet", format: "money" }, { key: "fees_usd", label: "Ücretler", format: "money" }, { key: "net_profit_usd", label: "Net kâr", format: "money" }, { key: "partner_payout_usd", label: "Hak edişiniz", format: "money" }];
const ESIMS = [{ key: "iccid", label: "ICCID" }, { key: "status_tr", label: "Durum" }, { key: "product", label: "Paket" }, { key: "order_no", label: "Sipariş" }, { key: "installed_at", label: "Kurulum", format: "date" }, { key: "created_at", label: "Oluşturma", format: "date" }];

export default function Page() { return <Gate perms={["reseller.portal"]}><Reseller /></Gate>; }

function Reseller() {
  const { me } = useConsole();
  const [preview, setPreview] = useState("");               // staff preview: chosen partner
  const [needPick, setNeedPick] = useState(false);
  const [range, setRange] = useState(presetRange("30d"));
  const [tab, setTab] = useState("sales");
  const meta = useRpc("admin_ops_meta", {}, { skip: !needPick });
  const tenant = preview || null;
  const ov = useRpc("admin_reseller_overview", { p_from: range.from, p_to: range.to, p_tenant: tenant });
  useEffect(() => { if (ov.error?.message === "tenant_required") setNeedPick(true); }, [ov.error]);
  const picker = needPick && (
    <div><label htmlFor="r-tn">Partner (önizleme)</label><select id="r-tn" className="input" value={preview} onChange={(e) => setPreview(e.target.value)}><option value="">— Partner seçin —</option>
      {(meta.data?.tenants || []).filter((t) => t.type !== "house").map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>);

  if (ov.error && !(needPick && !preview)) {
    return <><PageHead title="Bayi portalı" />{needPick && <div className="filters">{picker}</div>}
      {ov.error.message === "no_tenant_assigned" ? <div className="card"><div className="state empty"><b>Hesabınız henüz bir partnere bağlı değil</b><p className="note">PrimeSIM yöneticinizden hesabınızı ({me.email}) partner kaydınıza bağlamasını isteyin.</p></div></div>
        : <ErrorBox error={ov.error} onRetry={ov.reload} />}</>;
  }
  if (needPick && !preview) return <><PageHead title="Bayi portalı" sub="Önizleme: bir partner seçin. Bayi kullanıcıları yalnızca kendi partner kayıtlarını görür." /><div className="filters">{picker}</div></>;
  if (!ov.data) return <><PageHead title="Bayi portalı" /><Loading /></>;
  const o = ov.data, k = o.kpi;
  return (
    <>
      <PageHead title={`Bayi portalı — ${o.tenant.name}`} sub={`Satışlarınız, eSIM'leriniz ve aylık hak edişiniz. Pay oranınız: net kârın %${Number(o.tenant.share_pct)}'i.${o.preview ? " (Yönetici önizlemesi)" : ""}`} />
      <div className="filters">{picker}<DateRange value={range} onChange={setRange} /></div>
      <div className={ov.loading ? "stale" : ""}>
        <div className="kpis">
          <Stat label="Satış tutarı" value={money(k.revenue_usd)} sub={`${num(k.units)} adet`} /><Stat label="Net kâr" value={money(k.net_profit_usd)} sub={`marj ${pct(k.margin_pct)}`} />
          <Stat label="Hak edişiniz" value={money(k.payout_usd)} sub={rangeText(range)} /><Stat label="eSIM" value={num(k.esims)} sub={k.esims ? `${pct((100 * k.esims_installed) / k.esims)} kuruldu` : "—"} />
        </div>
        <div className="card" style={{ marginBottom: 14 }}><h3>Günlük satış tutarı</h3>
          <ColumnChart rows={o.daily} xKey="day" xLabel={(v, long) => (long ? d(v) : `${String(v).slice(8, 10)}.${String(v).slice(5, 7)}`)} series={[{ key: "revenue_usd", label: "Satış", color: CHART.BLUE }]} format={money} ariaLabel="Günlük satış" /></div>
      </div>
      <Tabs tabs={[["sales", "Satışlar"], ["esims", "eSIM'ler"], ["settlement", "Aylık hak ediş"], o.promo_codes.length > 0 && ["promos", "Promosyon kodlarım"]].filter(Boolean)} value={tab} onChange={setTab} />
      {tab === "sales" && <Sales range={range} tenant={tenant} name={o.tenant.name} />}
      {tab === "esims" && <Esims tenant={tenant} />}
      {tab === "settlement" && <Settle tenant={tenant} name={o.tenant.name} />}
      {tab === "promos" && <div className="card flush"><div className="table-scroll short"><table><thead><tr><th>Kod</th><th>Tür</th><th>Durum</th><th className="r">Kullanım</th></tr></thead>
        <tbody>{o.promo_codes.map((p) => <tr key={p.code}><td><code>{p.code}</code></td><td>{p.type === "fixed_off" ? money(p.value) : `%${Number(p.value)}`} {p.type === "bonus_cashback" ? "ek cashback" : "indirim"}</td>
          <td><span className={`pill ${p.active ? "good" : "muted"}`}>{p.active ? "Aktif" : "Pasif"}</span></td><td className="r">{num(p.uses)}</td></tr>)}</tbody></table></div></div>}
    </>
  );
}

function Sales({ range, tenant, name }) {
  const [offset, setOffset] = useState(0);
  const args = { p_from: range.from, p_to: range.to, p_tenant: tenant };
  const list = useRpc("admin_reseller_sales", { ...args, p_limit: 50, p_offset: offset });
  useEffect(() => { setOffset(0); }, [range.from, range.to, tenant]);
  const flat = (r) => ({ ...r, channel_tr: label("channel", r.channel) });
  const rows = (list.data?.rows || []).map(flat);
  return (
    <div className="card flush">
      <div className="card-head"><h3>{num(list.data?.total ?? 0)} satış</h3>
        <ExportButtons filename="bayi-satislar" title={`Satışlar — ${name}`} columns={SALES} report="reseller.sales" rows={async () => (await fetchAll("admin_reseller_sales", args)).map(flat)} meta={{ filters: { Dönem: rangeText(range), Partner: name } }} disabled={!rows.length} /></div>
      <DataState loading={list.loading} error={list.error} empty={!rows.length} onRetry={list.reload} emptyTitle="Bu dönemde satış yok">
        <div className="table-scroll"><table><thead><tr><th>Tarih</th><th>Referans</th><th>Paket</th><th className="r">Adet</th><th className="r">Satış</th><th className="r">Net kâr</th><th className="r">Hak edişiniz</th></tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}><td className="nowrap">{d(r.date)}</td><td>{r.reference}<span className="sub">{r.channel_tr}</span></td><td>{r.product || "Toplu (QR) dağıtım"}</td><td className="r">{num(r.units)}</td>
            <td className="r">{money(r.gross_usd)}</td><td className="r">{money(r.net_profit_usd)}</td><td className="r"><b>{money(r.payout_usd)}</b></td></tr>)}</tbody></table></div>
      </DataState>
      <Pagination total={list.data?.total} limit={50} offset={offset} onChange={setOffset} />
    </div>
  );
}
function Esims({ tenant }) {
  const [q, setQ] = useState(""); const dq = useDebounced(q); const [offset, setOffset] = useState(0);
  const args = { p_q: dq || null, p_tenant: tenant };
  const list = useRpc("admin_reseller_esims", { ...args, p_limit: 50, p_offset: offset });
  useEffect(() => { setOffset(0); }, [dq, tenant]);
  const flat = (r) => ({ ...r, status_tr: label("esim", r.status) });
  const rows = list.data?.rows || [];
  return (
    <div className="card flush">
      <div className="card-head"><div style={{ minWidth: 240 }}><input className="input" type="search" aria-label="ICCID ara" placeholder="ICCID ara" value={q} onChange={(e) => setQ(e.target.value.replace(/\D/g, ""))} /></div>
        <ExportButtons filename="bayi-esimler" title="eSIM'ler" columns={ESIMS} report="reseller.esims" rows={async () => (await fetchAll("admin_reseller_esims", args)).map(flat)} disabled={!rows.length} /></div>
      <DataState loading={list.loading} error={list.error} empty={!rows.length} onRetry={list.reload} emptyTitle="eSIM yok">
        <div className="table-scroll"><table><thead><tr><th>ICCID</th><th>Paket</th><th>Durum</th><th className="r">Kullanım</th><th>Kurulum</th><th>Sipariş</th></tr></thead>
          <tbody>{rows.map((e, i) => <tr key={(e.iccid || "") + i}><td className="mono">{e.iccid || "—"}</td><td>{e.product}</td><td><Pill kind="esim" value={e.status} /></td><td className="r">{gb(e.data_used_mb ?? 0)} / {gb(e.data_total_mb)}</td>
            <td className="nowrap">{dt(e.installed_at)}</td><td>{e.order_no || "—"}</td></tr>)}</tbody></table></div>
      </DataState>
      <Pagination total={list.data?.total} limit={50} offset={offset} onChange={setOffset} />
    </div>
  );
}
function Settle({ tenant, name }) {
  const { data, error, loading, reload } = useRpc("admin_reseller_settlement", { p_from: null, p_to: null, p_tenant: tenant });
  const rows = (data?.rows || []).map((r) => ({ ...r, month_tr: month(r.month) })), t = data?.totals || {};
  return (
    <div className="card flush">
      <div className="card-head"><h3>Son 12 ay · toplam hak ediş {money(t.partner_payout_usd)}</h3>
        <ExportButtons filename="bayi-hak-edis" title={`Hak ediş ekstresi — ${name}`} columns={SETTLE} rows={rows} report="reseller.settlement" disabled={!rows.length}
          meta={{ filters: { Partner: name }, totals: { units: t.units, gross_usd: t.gross_usd, net_profit_usd: t.net_profit_usd, partner_payout_usd: t.partner_payout_usd } }} /></div>
      <DataState loading={loading} error={error} empty={!rows.length} onRetry={reload} emptyTitle="Henüz hak ediş yok">
        <div className="table-scroll"><table><thead><tr><th>Ay</th><th className="r">Adet</th><th className="r">Satış</th><th className="r">Maliyet</th><th className="r">Ücretler</th><th className="r">Net kâr</th><th className="r">Hak edişiniz</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.month}><td>{r.month_tr}</td><td className="r">{num(r.units)}</td><td className="r">{money(r.gross_usd)}</td><td className="r">{money(r.cost_usd)}</td><td className="r">{money(r.fees_usd)}</td>
            <td className="r">{money(r.net_profit_usd)}</td><td className="r"><b>{money(r.partner_payout_usd)}</b></td></tr>)}</tbody></table></div>
      </DataState>
    </div>
  );
}
