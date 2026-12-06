"use client";
import { useEffect, useState } from "react";
import { Gate, PageHead } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";
import OrderDrawer from "../../../components/OrderDrawer";
import { DataState, DateRange, Pagination, Pill, label, money, num, dt, rangeText, presetRange, useRpc, useDebounced, fetchAll } from "../../../components/ui";

const COLUMNS = [
  { key: "order_no", label: "Sipariş no" }, { key: "created_at", label: "Tarih", format: "date" }, { key: "status_tr", label: "Durum" },
  { key: "channel_tr", label: "Kanal" }, { key: "tenant", label: "Partner" }, { key: "email", label: "Müşteri" }, { key: "product", label: "Paket" },
  { key: "units", label: "Adet", format: "number" }, { key: "gross_usd", label: "Liste fiyatı", format: "money" }, { key: "discount_usd", label: "İndirim", format: "money" },
  { key: "net_usd", label: "Net tutar", format: "money" }, { key: "refunded_usd", label: "İade", format: "money" },
];
const flat = (r) => ({ ...r, status_tr: label("order", r.status), channel_tr: label("channel", r.channel) });

export default function Page() { return <Gate perms={["orders.view"]}><Orders /></Gate>; }

function Orders() {
  const [q, setQ] = useState(""); const dq = useDebounced(q);
  const [range, setRange] = useState(presetRange("30d"));
  const [f, setF] = useState({ status: "", channel: "", tenant: "" });
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null);
  const meta = useRpc("admin_ops_meta", {});
  const args = { p_q: dq || null, p_from: range.from, p_to: range.to, p_status: f.status || null, p_channel: f.channel || null, p_tenant: f.tenant || null };
  const list = useRpc("admin_orders_search", { ...args, p_limit: 50, p_offset: offset });
  useEffect(() => { setOffset(0); }, [dq, range.from, range.to, f.status, f.channel, f.tenant]);
  useEffect(() => { const id = new URLSearchParams(window.location.search).get("id"); if (id) setOpen(id); }, []);
  const rows = list.data?.rows || [], m = meta.data || {};
  const tenantName = (m.tenants || []).find((t) => t.id === f.tenant)?.name;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <>
      <PageHead title="Siparişler" sub="Sipariş no, müşteri e-postası, ICCID veya Stripe oturum kimliğiyle arayın. Satıra tıklayınca ayrıntı açılır."
        actions={<ExportButtons filename="siparisler" title="Siparişler" columns={COLUMNS} report="orders"
          rows={async () => (await fetchAll("admin_orders_search", args)).map(flat)}
          meta={{ filters: { Dönem: rangeText(range), Arama: dq, Durum: f.status && label("order", f.status), Kanal: f.channel && label("channel", f.channel), Partner: tenantName } }} disabled={!rows.length} />} />
      <div className="filters">
        <div className="grow"><label htmlFor="o-q">Ara</label><input id="o-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="PS-100123, ornek@eposta.com, 8990…" /></div>
        <DateRange value={range} onChange={setRange} allowAll />
        <div><label htmlFor="o-st">Durum</label><select id="o-st" className="input" value={f.status} onChange={set("status")}><option value="">Tümü</option>
          <option value="paid,provisioning,completed">Ödenmiş (tümü)</option>{(m.order_statuses || []).map((s) => <option key={s} value={s}>{label("order", s)}</option>)}</select></div>
        <div><label htmlFor="o-ch">Kanal</label><select id="o-ch" className="input" value={f.channel} onChange={set("channel")}><option value="">Tümü</option>
          {(m.channels || []).map((s) => <option key={s} value={s}>{label("channel", s)}</option>)}</select></div>
        <div><label htmlFor="o-tn">Partner</label><select id="o-tn" className="input" value={f.tenant} onChange={set("tenant")}><option value="">Tümü</option>
          {(m.tenants || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      </div>
      <div className="card flush">
        <div className="card-head"><h3>{num(list.data?.total ?? 0)} sipariş</h3>
          {list.data && <span className="note">Ödenmiş {num(list.data.paid_count)} sipariş · net {money(list.data.paid_net_usd)}</span>}</div>
        <DataState loading={list.loading} error={list.error} empty={!rows.length} onRetry={list.reload} emptyTitle="Bu filtrede sipariş yok" emptyText="Dönemi genişletin veya aramayı temizleyin.">
          <div className="table-scroll"><table>
            <thead><tr><th>Sipariş</th><th>Müşteri</th><th>Paket</th><th>Durum</th><th>Kanal</th><th className="r">Net tutar</th><th className="r">eSIM</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className={`click${open === r.id ? " sel" : ""}`} tabIndex={0} onClick={() => setOpen(r.id)} onKeyDown={(e) => { if (e.key === "Enter") setOpen(r.id); }}>
                <td className="nowrap"><b>{r.order_no}</b><span className="sub">{dt(r.created_at)}</span></td>
                <td>{r.email || "—"}<span className="sub">{r.customer_name}</span></td>
                <td>{r.product || "—"}{r.units > 1 && <span className="sub">{num(r.units)} adet</span>}</td>
                <td><Pill kind="order" value={r.status} />{r.pending_refund && <span className="sub">iade onay bekliyor</span>}</td>
                <td>{label("channel", r.channel)}<span className="sub">{r.tenant_type !== "house" ? r.tenant : ""}</span></td>
                <td className="r">{money(r.net_usd)}{Number(r.refunded_usd) > 0 && <span className="sub">iade {money(r.refunded_usd)}</span>}</td>
                <td className="r">{num(r.esims)}</td>
              </tr>))}</tbody>
          </table></div>
        </DataState>
        <Pagination total={list.data?.total} limit={50} offset={offset} onChange={setOffset} />
      </div>
      {open && <OrderDrawer id={open} onClose={() => setOpen(null)} onChanged={list.reload} />}
    </>
  );
}
