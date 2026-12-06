"use client";
import { useEffect, useState } from "react";
import { Gate, PageHead, useCan } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";
import OrderDrawer, { EsimCard } from "../../../components/OrderDrawer";
import { DataState, Drawer, Loading, ErrorBox, Pagination, Pill, KV, label, num, dt, gb, pct, useRpc, useDebounced, fetchAll } from "../../../components/ui";

const COLUMNS = [
  { key: "iccid", label: "ICCID" }, { key: "status_tr", label: "Durum" }, { key: "product", label: "Paket" }, { key: "used_gb", label: "Kullanılan (GB)", format: "number" },
  { key: "total_gb", label: "Toplam (GB)", format: "number" }, { key: "installed_at", label: "Kurulum", format: "date" }, { key: "expires_at", label: "Bitiş", format: "date" },
  { key: "order_no", label: "Sipariş" }, { key: "email", label: "Müşteri" }, { key: "tenant", label: "Partner" }, { key: "created_at", label: "Oluşturma", format: "date" },
];
const flat = (r) => ({ ...r, status_tr: label("esim", r.status), used_gb: r.data_used_mb == null ? null : r.data_used_mb / 1024, total_gb: r.data_total_mb == null ? null : r.data_total_mb / 1024 });

export default function Page() { return <Gate perms={["esims.view"]}><Esims /></Gate>; }

function Esims() {
  const can = useCan();
  const [q, setQ] = useState(""); const dq = useDebounced(q);
  const [status, setStatus] = useState(""); const [tenant, setTenant] = useState("");
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null); const [order, setOrder] = useState(null);
  const meta = useRpc("admin_ops_meta", {});
  const args = { p_q: dq || null, p_status: status || null, p_tenant: tenant || null };
  const list = useRpc("admin_esims_search", { ...args, p_limit: 50, p_offset: offset });
  useEffect(() => { setOffset(0); }, [dq, status, tenant]);
  const rows = list.data?.rows || [], m = meta.data || {};
  return (
    <>
      <PageHead title="eSIM'ler" sub="ICCID'nin tamamı, başı veya son 4+ hanesi, sipariş numarası ya da müşterinin tam e-postasıyla arayın."
        actions={<ExportButtons filename="esimler" title="eSIM'ler" columns={COLUMNS} report="esims" rows={async () => (await fetchAll("admin_esims_search", args)).map(flat)}
          meta={{ filters: { Arama: dq, Durum: status && label("esim", status) } }} disabled={!rows.length} />} />
      <div className="filters">
        <div className="grow"><label htmlFor="e-q">Ara</label><input id="e-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="8990…, son 4 hane, PS-100123" /></div>
        <div><label htmlFor="e-st">Durum</label><select id="e-st" className="input" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Tümü</option>
          {(m.esim_statuses || []).map((s) => <option key={s} value={s}>{label("esim", s)}</option>)}</select></div>
        <div><label htmlFor="e-tn">Partner</label><select id="e-tn" className="input" value={tenant} onChange={(e) => setTenant(e.target.value)}><option value="">Tümü</option>
          {(m.tenants || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      </div>
      <div className="card flush">
        <div className="card-head"><h3>{num(list.data?.total ?? 0)} eSIM</h3>{list.data?.total > 0 && <span className="note">Kurulum oranı {pct((100 * list.data.installed) / list.data.total)}</span>}</div>
        <DataState loading={list.loading} error={list.error} empty={!rows.length} onRetry={list.reload} emptyTitle="eSIM bulunamadı">
          <div className="table-scroll"><table>
            <thead><tr><th>ICCID</th><th>Paket</th><th>Durum</th><th>Kullanım</th><th>Kurulum</th><th>Sipariş</th><th>Müşteri</th></tr></thead>
            <tbody>{rows.map((r, i) => { const u = r.data_total_mb ? Math.min(100, (100 * Number(r.data_used_mb || 0)) / r.data_total_mb) : null; return (
              <tr key={(r.iccid || "x") + i} className="click" tabIndex={0} onClick={() => r.iccid && setOpen(r.iccid)} onKeyDown={(e) => { if (e.key === "Enter" && r.iccid) setOpen(r.iccid); }}>
                <td className="mono nowrap">{r.iccid || "—"}<span className="sub">{dt(r.created_at)}</span></td><td>{r.product || "—"}<span className="sub">{r.tenant}</span></td>
                <td><Pill kind="esim" value={r.status} /></td>
                <td style={{ minWidth: 130 }}>{gb(r.data_used_mb ?? 0)} / {gb(r.data_total_mb)}{u != null && <span className={`meter${u > 85 ? " warn" : ""}`} style={{ display: "block", marginTop: 4 }}><i style={{ width: `${u}%` }} /></span>}</td>
                <td className="nowrap">{dt(r.installed_at)}</td>
                <td>{r.order_no ? (can("orders.view") ? <a href="#" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOrder(r.order_id); }}>{r.order_no}</a> : r.order_no) : "—"}</td>
                <td>{r.email || "—"}</td>
              </tr>); })}</tbody>
          </table></div>
        </DataState>
        <Pagination total={list.data?.total} limit={50} offset={offset} onChange={setOffset} />
      </div>
      {open && <EsimDrawer iccid={open} onClose={() => setOpen(null)} onOrder={setOrder} />}
      {order && <OrderDrawer id={order} onClose={() => setOrder(null)} onChanged={list.reload} />}
    </>
  );
}

function EsimDrawer({ iccid, onClose, onOrder }) {
  const { data, error, reload } = useRpc("admin_esim_detail", { p_iccid: iccid });
  const e = data?.esim;
  return (
    <Drawer title="eSIM" sub={iccid} onClose={onClose} actions={data?.order && <button className="btn small secondary" onClick={() => onOrder(data.order.id)}>Siparişi aç ({data.order.order_no})</button>}>
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : (<>
        <EsimCard e={{ ...e, product: data.product?.name }} secrets={data.secrets_visible} />
        <div className="card"><KV rows={[
          ["Kullanım oranı", e.usage_pct == null ? "—" : pct(e.usage_pct)], ["Oluşturma", dt(e.created_at)], ["Etkinleşme", dt(e.activated_at)], ["Partner", e.tenant],
          data.product && ["Paket", `${data.product.name} · ${gb(data.product.data_mb)} · ${data.product.validity_days} gün`],
          data.customer && ["Müşteri", <a key="c" href={`/customers?id=${data.customer.id}`}>{data.customer.email || "—"}</a>],
          data.order && ["Sipariş", `${data.order.order_no} · ${label("order", data.order.status)}`],
        ]} /></div>
        <p className="note small" style={{ marginTop: 10 }}>Askıya alma ve kullanım yenileme, operatör API'si bağlandığında (Dalga 2) bu ekrana eklenecek.</p>
      </>)}
    </Drawer>
  );
}
