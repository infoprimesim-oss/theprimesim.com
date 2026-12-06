"use client";
import { useEffect, useState } from "react";
import { Gate, PageHead, useCan } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";
import OrderDrawer from "../../../components/OrderDrawer";
import { DataState, Drawer, Loading, ErrorBox, Pagination, Pill, KV, Copy, Tabs, label, money, num, dt, d, gb, useRpc, useDebounced, fetchAll } from "../../../components/ui";

const COLUMNS = [
  { key: "email", label: "E-posta" }, { key: "full_name", label: "Ad soyad" }, { key: "country_iso2", label: "Ülke" }, { key: "tenant", label: "Kanal / partner" },
  { key: "created_at", label: "Kayıt", format: "date" }, { key: "orders", label: "Sipariş", format: "number" }, { key: "spend_usd", label: "Harcama", format: "money" },
  { key: "wallet_usd", label: "Cüzdan", format: "money" }, { key: "last_order_at", label: "Son sipariş", format: "date" },
];
const TIER = { silver: "Silver", gold: "Gold", platinum: "Platinum" };

export default function Page() { return <Gate perms={["customers.view"]}><Customers /></Gate>; }

function Customers() {
  const can = useCan();
  const [q, setQ] = useState(""); const dq = useDebounced(q);
  const [sort, setSort] = useState("recent");
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null);
  const args = { p_q: dq || null, p_tenant: null, p_sort: sort };
  const list = useRpc("admin_customers_search", { ...args, p_limit: 50, p_offset: offset });
  useEffect(() => { setOffset(0); }, [dq, sort]);
  useEffect(() => { const id = new URLSearchParams(window.location.search).get("id"); if (id) setOpen(id); }, []);
  const rows = list.data?.rows || [], masked = list.data?.masked;
  return (
    <>
      <PageHead title="Müşteriler" sub={masked ? "Kişisel veriler maskeli gösterilir. Bir müşteriyi bulmak için e-posta adresinin tamamını, davet kodunu veya sipariş numarasını yazın." : "E-posta, ad, davet kodu veya sipariş numarasıyla arayın."}
        actions={<ExportButtons filename="musteriler" title="Müşteriler" columns={COLUMNS.filter((c) => c.key !== "wallet_usd" || can("wallet.view"))} report="customers"
          rows={() => fetchAll("admin_customers_search", args)} meta={{ filters: { Arama: dq, Sıralama: sort } }} disabled={!rows.length} />} />
      <div className="filters">
        <div className="grow"><label htmlFor="c-q">Ara</label><input id="c-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={masked ? "tam e-posta adresi, davet kodu veya sipariş no" : "e-posta, ad, davet kodu, sipariş no"} /></div>
        <div><label htmlFor="c-sort">Sıralama</label><select id="c-sort" className="input" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="recent">En yeni kayıt</option><option value="spend">En çok harcayan</option><option value="orders">En çok sipariş</option></select></div>
      </div>
      <div className="card flush">
        <div className="card-head"><h3>{num(list.data?.total ?? 0)} müşteri</h3></div>
        <DataState loading={list.loading} error={list.error} empty={!rows.length} onRetry={list.reload} emptyTitle="Müşteri bulunamadı">
          <div className="table-scroll"><table>
            <thead><tr><th>Müşteri</th><th>Ülke</th><th>Kayıt</th><th className="r">Sipariş</th><th className="r">Harcama</th>{can("wallet.view") && <th className="r">Cüzdan</th>}<th>Son sipariş</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className={`click${open === r.id ? " sel" : ""}`} tabIndex={0} onClick={() => setOpen(r.id)} onKeyDown={(e) => { if (e.key === "Enter") setOpen(r.id); }}>
                <td><b>{r.email || "—"}</b><span className="sub">{r.full_name}{r.open_tickets > 0 ? ` · ${r.open_tickets} açık talep` : ""}</span></td>
                <td>{r.country_iso2 || "—"}</td><td className="nowrap">{d(r.created_at)}</td><td className="r">{num(r.orders)}</td><td className="r">{money(r.spend_usd)}</td>
                {can("wallet.view") && <td className="r">{money(r.wallet_usd)}</td>}<td className="nowrap">{d(r.last_order_at)}</td>
              </tr>))}</tbody>
          </table></div>
        </DataState>
        <Pagination total={list.data?.total} limit={50} offset={offset} onChange={setOffset} />
      </div>
      {open && <CustomerDrawer id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function CustomerDrawer({ id, onClose }) {
  const can = useCan();
  const { data, error, reload } = useRpc("admin_customer_detail", { p_customer: id });
  const [tab, setTab] = useState("orders");
  const [order, setOrder] = useState(null);
  const c = data?.customer, s = data?.stats || {}, w = data?.wallet, ref = data?.referral;
  const tabs = [["orders", "Siparişler", data?.orders?.length], data?.esims && ["esims", "eSIM", data.esims.length], w && ["wallet", "Cüzdan"],
    data?.tickets && ["tickets", "Talepler", data.tickets.length], ["referral", "Davet", ref?.referred_count]].filter(Boolean);
  return (
    <Drawer title={c ? c.email || "Müşteri" : "Müşteri"} sub={c ? `${c.full_name || ""}${c.masked ? " · kişisel veriler maskeli" : ""}` : null} onClose={onClose}
      actions={c && w && can("wallet.view") && <a className="btn small secondary" href={`/wallet?customer=${c.id}`}>Cüzdan işlemleri</a>}>
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : (<>
        <div className="kpis">
          <div className="card kpi"><div className="label">Harcama</div><div className="value">{money(s.spend_usd)}</div><div className="sub">{num(s.paid_orders)} ödenmiş sipariş</div></div>
          {w && <div className="card kpi"><div className="label">Cüzdan</div><div className="value">{money(w.balance_usd)}</div><div className="sub">{TIER[w.tier?.tier] || "—"} · %{Number(w.tier?.cashback_pct || 0)} cashback</div></div>}
          <div className="card kpi"><div className="label">eSIM</div><div className="value">{num(s.esims)}</div><div className="sub">{num(s.tickets)} destek talebi</div></div>
        </div>
        <div className="card"><KV rows={[
          ["E-posta", <Copy key="e" text={c.masked ? null : c.email}>{c.email}</Copy>], ["Ad soyad", c.full_name], ["Telefon", c.phone], ["Ülke", c.country_iso2],
          ["Kayıt", dt(c.created_at)], ["Kanal / partner", c.tenant], ["Hesap", c.has_account ? "Giriş yapabilen hesap" : "Hesap açılmamış (yalnızca kayıt)"],
          c.handle && ["Arama adı", `@${c.handle}`], c.legacy_source && ["Kaynak", c.legacy_source], ["İlk / son sipariş", `${d(s.first_order_at)} / ${d(s.last_order_at)}`],
        ]} /></div>
        <div style={{ marginTop: 16 }}><Tabs tabs={tabs} value={tab} onChange={setTab} /></div>
        {tab === "orders" && (data.orders.length ? <div className="card flush"><div className="table-scroll short"><table>
          <thead><tr><th>Sipariş</th><th>Paket</th><th>Durum</th><th className="r">Tutar</th></tr></thead>
          <tbody>{data.orders.map((o) => (<tr key={o.id} className={can("orders.view") ? "click" : ""} tabIndex={can("orders.view") ? 0 : undefined} onClick={() => can("orders.view") && setOrder(o.id)}>
            <td className="nowrap"><b>{o.order_no}</b><span className="sub">{dt(o.created_at)}</span></td><td>{o.product}</td><td><Pill kind="order" value={o.status} /></td>
            <td className="r">{money(o.net_usd)}{Number(o.refunded_usd) > 0 && <span className="sub">iade {money(o.refunded_usd)}</span>}</td></tr>))}</tbody></table></div></div> : <p className="note">Sipariş yok.</p>)}
        {tab === "esims" && (data.esims.length ? <div className="card flush"><div className="table-scroll short"><table>
          <thead><tr><th>ICCID</th><th>Paket</th><th>Durum</th><th className="r">Kullanım</th><th>Sipariş</th></tr></thead>
          <tbody>{data.esims.map((e, i) => (<tr key={e.iccid || i}><td className="mono"><Copy text={e.iccid} /></td><td>{e.product}</td><td><Pill kind="esim" value={e.status} /></td>
            <td className="r">{gb(e.data_used_mb ?? 0)} / {gb(e.data_total_mb)}</td><td>{e.order_no}</td></tr>))}</tbody></table></div></div> : <p className="note">eSIM yok.</p>)}
        {tab === "wallet" && w && (<>
          {(w.expiring || []).length > 0 && <p className="banner">Süresi dolacak kredi: {w.expiring.slice(0, 3).map((x) => `${money(x.amount_usd)} → ${d(x.expires_at)}`).join(" · ")}</p>}
          <div className="card flush"><div className="table-scroll short"><table>
            <thead><tr><th>Tarih</th><th>Tür</th><th>Not</th><th className="r">Tutar</th></tr></thead>
            <tbody>{w.ledger.map((l) => (<tr key={l.id}><td className="nowrap">{dt(l.created_at)}</td><td>{l.kind === "cashback" && l.amount_usd < 0 ? "Cashback iptali" : label("wallet", l.kind)}</td><td className="note">{l.note}</td>
              <td className="r" style={{ color: l.amount_usd > 0 ? "var(--good)" : undefined }}>{l.amount_usd > 0 ? "+" : ""}{money(l.amount_usd)}</td></tr>))}</tbody></table></div></div></>)}
        {tab === "tickets" && data.tickets && (data.tickets.length ? <div className="card flush"><div className="table-scroll short"><table>
          <thead><tr><th>Talep</th><th>Durum</th><th>Öncelik</th><th>Tarih</th></tr></thead>
          <tbody>{data.tickets.map((t) => (<tr key={t.id}><td><a href={`/support?ticket=${t.id}`}><b>{t.case_no}</b></a><span className="sub">{t.subject}</span></td><td><Pill kind="ticket" value={t.status} /></td>
            <td><Pill kind="priority" value={t.priority} /></td><td className="nowrap">{dt(t.created_at)}</td></tr>))}</tbody></table></div></div> : <p className="note">Destek talebi yok.</p>)}
        {tab === "referral" && (<div className="card"><KV rows={[["Davet kodu", <Copy key="r" text={ref.code} />], ["Davet eden", ref.referred_by?.email], ["Davet ettiği kişi", num(ref.referred_count)], ["Kazanılan bonus", money(ref.bonus_usd)]]} />
          {ref.referred.length > 0 && <table style={{ marginTop: 10 }}><thead><tr><th>Davet edilen</th><th>Kayıt</th><th>İlk ödeme</th></tr></thead>
            <tbody>{ref.referred.map((r) => <tr key={r.id}><td>{r.email}</td><td>{d(r.created_at)}</td><td>{d(r.first_paid_at)}</td></tr>)}</tbody></table>}</div>)}
      </>)}
      {order && <OrderDrawer id={order} onClose={() => setOrder(null)} onChanged={reload} />}
    </Drawer>
  );
}
