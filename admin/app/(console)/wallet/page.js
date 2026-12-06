"use client";
import { useEffect, useState } from "react";
import { supabase, errText } from "../../../lib/supabase";
import { callFn } from "../../../lib/session";
import { Gate, PageHead, useCan } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";
import RefundDialog from "../../../components/RefundDialog";
import OrderDrawer from "../../../components/OrderDrawer";
import { DataState, Modal, Pagination, Pill, Tabs, label, money, num, d, dt, useRpc, useConfirm, act, toast, toastError } from "../../../components/ui";

const TIER = { silver: "Silver", gold: "Gold", platinum: "Platinum" };
const PTYPE = { percent_off: "% indirim", fixed_off: "$ indirim", bonus_cashback: "+% cashback" };
const EMPTY_PROMO = { id: "", code: "", type: "percent_off", value: "", min_order_usd: "", max_uses: "", per_customer_limit: "1", starts_at: "", ends_at: "", active: true, tenant_id: "", note: "" };
const local = (v) => (v ? new Date(new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
const ALL = ["wallet.view", "wallet.adjust", "refunds.request", "refunds.approve", "promos.manage", "reports.view", "finance.export"];

export default function Page() { return <Gate perms={ALL}><Wallet /></Gate>; }

function Wallet() {
  const can = useCan();
  const tabs = [can("wallet.view") && ["customer", "Müşteri cüzdanı"], can(["refunds.approve", "refunds.request", "wallet.view"]) && ["refunds", "İade onay kuyruğu"],
    can(["promos.manage", "wallet.view", "reports.view"]) && ["promos", "Promosyon kodları"], can(["reports.view", "wallet.view", "finance.export"]) && ["report", "Aylık rapor"]].filter(Boolean);
  const [tab, setTab] = useState(tabs[0]?.[0]);
  const [pendingCount, setPendingCount] = useState(null);
  useEffect(() => { const q = new URLSearchParams(window.location.search); if (q.get("tab") && tabs.some((t) => t[0] === q.get("tab"))) setTab(q.get("tab")); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <PageHead title="Cüzdan ve kampanya" sub="Müşteri cüzdanı, iadeler ve promosyon kodları. Her işlem veritabanında yetki kontrolünden geçer ve denetim kaydına yazılır. Cashback ve kademe oranları: Ayarlar." />
      <Tabs tabs={tabs.map(([k, l]) => [k, l, k === "refunds" ? pendingCount : null])} value={tab} onChange={setTab} />
      {tab === "customer" && <Customer />}
      {tab === "refunds" && <Refunds onCount={setPendingCount} />}
      {tab === "promos" && <Promos />}
      {tab === "report" && <Report />}
    </>
  );
}

function Customer() {
  const can = useCan();
  const [email, setEmail] = useState(""); const [cust, setCust] = useState(null); const [busy, setBusy] = useState(false);
  const [adj, setAdj] = useState(null); const [refund, setRefund] = useState(null); const [order, setOrder] = useState(null);
  const [last, setLast] = useState(null);       // how the current customer was loaded (for reload)

  async function load(how) {
    setBusy(true);
    const { data, error } = how.id ? await supabase.rpc("admin_customer_wallet", { p_customer: how.id }) : await supabase.rpc("admin_wallet_lookup", { p_email: how.email });
    setBusy(false);
    if (error) return toastError(error);
    if (!data.found) { setCust(null); return toast("warn", "Bu e-posta ile müşteri bulunamadı."); }
    setCust(data); setLast(how);
  }
  useEffect(() => { const id = new URLSearchParams(window.location.search).get("customer"); if (id) load({ id }); }, []);
  const reload = () => last && load(last);
  const t = cust?.tier;
  const LEDGER = [{ key: "created_at", label: "Tarih", format: "date" }, { key: "kind_tr", label: "Tür" }, { key: "note", label: "Not" }, { key: "expires_at", label: "Son kullanma", format: "date" }, { key: "amount_usd", label: "Tutar", format: "money" }];
  return (
    <>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); if (email.trim()) load({ email: email.trim() }); }}>
        <div className="grow"><label htmlFor="w-email">Müşteri e-postası</label><input id="w-email" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ornek@eposta.com" /></div>
        <button className="btn" disabled={busy}>{busy ? "Aranıyor…" : "Cüzdanı aç"}</button>
      </form>
      {!cust ? <div className="card"><div className="state empty"><b>Bir müşteri seçin</b><p className="note">E-posta adresini yazın ya da Müşteriler ekranından “Cüzdan işlemleri”ne tıklayın. Her görüntüleme denetim kaydına yazılır.</p></div></div> : (<>
        <div className="kpis">
          <div className="card kpi"><div className="label">Bakiye</div><div className="value">{money(cust.balance_usd)}</div><div className="sub">{cust.customer.email} · davet kodu {cust.customer.referral_code}</div></div>
          <div className="card kpi"><div className="label">Kademe</div><div className="value">{TIER[t.tier]} · %{Number(t.cashback_pct)}</div>
            <div className="sub">12 ay harcama {money(t.spend_12m_usd)}{t.next_tier && ` · ${TIER[t.next_tier]} için ${money(t.to_next_tier_usd)}`}</div></div>
          <div className="card kpi"><div className="label">Süresi dolacak kredi</div><div className="value">{money((cust.expiring || []).reduce((a, x) => a + Number(x.amount_usd), 0))}</div>
            <div className="sub">{(cust.expiring || []).slice(0, 2).map((x) => `${money(x.amount_usd)} → ${d(x.expires_at)}`).join(" · ") || "—"}</div></div>
        </div>
        <div className="card flush">
          <div className="card-head"><h3>Siparişler</h3>{can("wallet.adjust") && <button className="btn small secondary" onClick={() => setAdj({ amount: "", reason: "" })}>Bakiyeyi düzelt</button>}</div>
          {cust.orders.length ? <div className="table-scroll short"><table>
            <thead><tr><th>Sipariş</th><th>Durum</th><th className="r">Ödenen</th><th className="r">Kart</th><th className="r">İade</th><th></th></tr></thead>
            <tbody>{cust.orders.map((o) => { const left = Number(o.paid_usd) - Number(o.refunded_usd); const cardLeft = Math.min(left, Number(o.stripe_usd) - o.refunds.filter((r) => r.method === "card" && r.status !== "failed").reduce((a, r) => a + Number(r.amount_usd), 0));
              return (<tr key={o.id}>
                <td>{can("orders.view") ? <a href="#" onClick={(e) => { e.preventDefault(); setOrder(o.id); }}><b>{o.order_no || o.id.slice(0, 8)}</b></a> : <b>{o.order_no || o.id.slice(0, 8)}</b>}
                  <span className="sub">{d(o.created_at)}{Number(o.discount_usd) > 0 && ` · indirim ${money(o.discount_usd)}`}</span>
                  {o.refunds.map((r) => <span className="sub" key={r.id}>{label("method", r.method)} iade {money(r.amount_usd)} · {label("refund", r.status)}</span>)}</td>
                <td><Pill kind="order" value={o.status} /></td><td className="r">{money(o.paid_usd)}</td><td className="r">{money(o.stripe_usd)}</td><td className="r">{money(o.refunded_usd)}</td>
                <td className="r">{can(["refunds.request", "refunds.approve"]) && ["paid", "provisioning", "completed"].includes(o.status) && left > 0 &&
                  <button className="btn small secondary" onClick={() => setRefund({ id: o.id, order_no: o.order_no, refundable_usd: left, card_refundable_usd: Math.max(cardLeft, 0) })}>İade et</button>}</td>
              </tr>); })}</tbody></table></div> : <p className="note" style={{ padding: "0 18px 16px" }}>Sipariş yok.</p>}
        </div>
        <div className="card flush">
          <div className="card-head"><h3>Cüzdan hareketleri</h3><ExportButtons filename="cuzdan-hareketleri" title={`Cüzdan hareketleri — ${cust.customer.email}`} columns={LEDGER} report="wallet.ledger" disabled={!cust.ledger.length}
            rows={cust.ledger.map((l) => ({ ...l, kind_tr: l.kind === "cashback" && l.amount_usd < 0 ? "Cashback iptali" : label("wallet", l.kind) }))} meta={{ filters: { Müşteri: cust.customer.email } }} /></div>
          {cust.ledger.length ? <div className="table-scroll short"><table>
            <thead><tr><th>Tarih</th><th>Tür</th><th>Not</th><th>Son kullanma</th><th className="r">Tutar</th></tr></thead>
            <tbody>{cust.ledger.map((l) => (<tr key={l.id}><td className="nowrap">{dt(l.created_at)}</td><td>{l.kind === "cashback" && l.amount_usd < 0 ? "Cashback iptali" : label("wallet", l.kind)}</td>
              <td className="note">{l.note}</td><td>{d(l.expires_at)}</td><td className="r" style={{ color: l.amount_usd > 0 ? "var(--good)" : undefined }}>{l.amount_usd > 0 ? "+" : ""}{money(l.amount_usd)}</td></tr>))}</tbody></table></div>
            : <p className="note" style={{ padding: "0 18px 16px" }}>Hareket yok.</p>}
        </div>
      </>)}
      {adj && <Modal title="Bakiyeyi düzelt" onClose={() => setAdj(null)}>
        <form onSubmit={async (e) => { e.preventDefault(); const r = await act("admin_adjust_wallet", { p_customer: cust.customer.id, p_amount: Number(adj.amount), p_reason: adj.reason }, (x) => `Düzeltme kaydedildi. Yeni bakiye: ${money(x.balance_usd)}`); if (r) { setAdj(null); reload(); } }}>
          <p className="modal-body">Pozitif tutar cüzdana ekler, negatif tutar düşer. Bakiye sıfırın altına inemez.</p>
          <label htmlFor="adj-a">Tutar (USD)</label><input id="adj-a" className="input" type="number" step="0.01" required value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} autoFocus />
          <label htmlFor="adj-r">Gerekçe (denetim kaydına yazılır)</label><input id="adj-r" className="input" required minLength={5} value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} placeholder="ör. Destek CASE-1234 — bağlantı sorunu telafisi" />
          <div className="modal-foot"><button type="button" className="btn secondary" onClick={() => setAdj(null)}>Vazgeç</button><button className="btn">Düzeltmeyi kaydet</button></div>
        </form></Modal>}
      {refund && <RefundDialog order={refund} onClose={() => setRefund(null)} onDone={reload} />}
      {order && <OrderDrawer id={order} onClose={() => setOrder(null)} onChanged={reload} />}
    </>
  );
}

function Refunds({ onCount }) {
  const confirm = useConfirm();
  const [status, setStatus] = useState("pending"); const [offset, setOffset] = useState(0); const [busy, setBusy] = useState(null); const [order, setOrder] = useState(null);
  const { data, error, loading, reload } = useRpc("admin_refunds_queue", { p_status: status || null, p_method: null, p_limit: 50, p_offset: offset });
  useEffect(() => { if (data) onCount(data.pending_card || null); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setOffset(0); }, [status]);
  const rows = data?.rows || [];
  async function approve(r) {
    if (!(await confirm({ title: `${money(r.amount_usd)} karta iade edilsin mi?`, confirmLabel: "Onayla ve Stripe'a gönder", danger: true,
      body: <><p>Sipariş {r.order_no} · {r.email}</p><p>Gerekçe: {r.reason}</p><p>Talep eden: {r.requested_by || "—"}. Onaylanınca tutar Stripe üzerinden karta iade edilir ve geri alınamaz.</p></> }))) return;
    setBusy(r.id);
    try {
      const res = await callFn("payments", { action: "refund", refund_id: r.id });
      toast(res.status === "failed" ? "bad" : "good", `Kart iadesi: ${res.status === "succeeded" ? "tamamlandı" : res.status}${res.clawback_usd ? ` · geri alınan cashback ${money(res.clawback_usd)}` : ""}`);
    } catch (x) { toast("bad", `Stripe'a gönderilemedi: ${errText(x.message)}`); }
    setBusy(null); reload();
  }
  const COLS = [{ key: "created_at", label: "Talep", format: "date" }, { key: "order_no", label: "Sipariş" }, { key: "email", label: "Müşteri" }, { key: "method_tr", label: "Yöntem" }, { key: "amount_usd", label: "Tutar", format: "money" },
    { key: "status_tr", label: "Durum" }, { key: "reason", label: "Gerekçe" }, { key: "requested_by", label: "Talep eden" }, { key: "confirmed_at", label: "Sonuç", format: "date" }, { key: "error", label: "Hata" }];
  return (
    <>
      <div className="filters">
        <div><label htmlFor="rq-st">Durum</label><select id="rq-st" className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="pending">Onay bekleyen</option><option value="processing">Stripe'ta işlenen</option><option value="succeeded">Tamamlanan</option><option value="failed">Başarısız</option><option value="">Tümü</option></select></div>
        <ExportButtons filename="iade-kuyrugu" title="İadeler" columns={COLS} report="refunds.queue" disabled={!rows.length} rows={rows.map((r) => ({ ...r, method_tr: label("method", r.method), status_tr: label("refund", r.status) }))} />
      </div>
      {data && <p className="note" style={{ margin: "-4px 0 12px" }}>Onay bekleyen kart iadesi: {num(data.pending_card)} · {money(data.pending_card_usd)}.{!data.can_approve && " Onay için “İade onaylama” yetkisi gerekir; burada taleplerin durumunu izleyebilirsiniz."}</p>}
      <div className="card flush">
        <DataState loading={loading} error={error} empty={!rows.length} onRetry={reload} emptyTitle={status === "pending" ? "Onay bekleyen iade yok" : "Kayıt yok"}>
          <div className="table-scroll"><table>
            <thead><tr><th>Talep</th><th>Sipariş</th><th>Yöntem</th><th>Gerekçe</th><th className="r">Tutar</th><th>Durum</th><th></th></tr></thead>
            <tbody>{rows.map((r) => (<tr key={r.id}>
              <td className="nowrap">{dt(r.created_at)}<span className="sub">{r.requested_by || "—"}</span></td>
              <td><a href="#" onClick={(e) => { e.preventDefault(); setOrder(r.order_id); }}><b>{r.order_no}</b></a><span className="sub">{r.email}</span></td>
              <td>{label("method", r.method)}</td><td className="note" style={{ maxWidth: 280 }}>{r.reason}{r.error && <span className="sub" style={{ color: "var(--bad)" }}>{r.error}</span>}</td>
              <td className="r">{money(r.amount_usd)}{Number(r.clawback_usd) > 0 && <span className="sub">cashback −{money(r.clawback_usd)}</span>}</td>
              <td><Pill kind="refund" value={r.status} tone={r.status === "pending" ? "warn" : undefined} /></td>
              <td className="r">{data.can_approve && r.method === "card" && r.status === "pending" && <button className="btn small" disabled={busy === r.id} onClick={() => approve(r)}>{busy === r.id ? "Gönderiliyor…" : "Onayla"}</button>}</td>
            </tr>))}</tbody></table></div>
        </DataState>
        <Pagination total={data?.total} limit={50} offset={offset} onChange={setOffset} />
      </div>
      {order && <OrderDrawer id={order} onClose={() => setOrder(null)} onChanged={reload} />}
    </>
  );
}

function Promos() {
  const can = useCan(); const confirm = useConfirm(); const manage = can("promos.manage");
  const { data, error, loading, reload } = useRpc("admin_list_promos", {});
  const meta = useRpc("admin_ops_meta", {}, { skip: !manage });
  const [pf, setPf] = useState(null);
  const promos = data || [];
  const toggle = async (p) => { if (await act("admin_upsert_promo", { p_promo: { ...p, active: !p.active } }, p.active ? "Kod durduruldu." : "Kod yeniden açıldı.")) reload(); };
  async function remove(p) {
    if (!(await confirm({ title: `${p.code} silinsin mi?`, danger: true, confirmLabel: "Kodu sil", body: "Hiç kullanılmamış kod silinir; kullanılmış kod geçmişi korunarak yalnızca durdurulur." }))) return;
    const r = await act("admin_delete_promo", { p_id: p.id }, (x) => (x.deleted ? "Kod silindi." : "Kod kullanıldığı için durduruldu.")); if (r) reload();
  }
  const edit = (p) => setPf({ id: p.id, code: p.code, type: p.type, value: String(p.value), min_order_usd: String(p.min_order_usd ?? ""), max_uses: p.max_uses ?? "", per_customer_limit: p.per_customer_limit ?? "",
    starts_at: local(p.starts_at), ends_at: local(p.ends_at), active: p.active, tenant_id: p.tenant_id || "", note: p.note || "" });
  const COLS = [{ key: "code", label: "Kod" }, { key: "type_tr", label: "Tür" }, { key: "value", label: "Değer", format: "number" }, { key: "min_order_usd", label: "Min. sepet", format: "money" }, { key: "tenant_name", label: "Partner" },
    { key: "starts_at", label: "Başlangıç", format: "date" }, { key: "ends_at", label: "Bitiş", format: "date" }, { key: "active_tr", label: "Durum" }, { key: "uses", label: "Kullanım", format: "number" },
    { key: "max_uses", label: "Sınır", format: "number" }, { key: "discount_total_usd", label: "Verilen indirim", format: "money" }, { key: "paid_usd", label: "Gelir", format: "money" }, { key: "note", label: "Not" }];
  return (
    <>
      <div className="filters"><div className="grow" />
        <ExportButtons filename="promosyon-kodlari" title="Promosyon kodları" columns={COLS} report="promos" disabled={!promos.length} rows={promos.map((p) => ({ ...p, type_tr: PTYPE[p.type], active_tr: p.active ? "Aktif" : "Durduruldu" }))} />
        {manage && <button className="btn" onClick={() => setPf({ ...EMPTY_PROMO })}>Kod oluştur</button>}</div>
      <div className="card flush">
        <DataState loading={loading} error={error} empty={!promos.length} onRetry={reload} emptyTitle="Henüz promosyon kodu yok">
          <div className="table-scroll"><table>
            <thead><tr><th>Kod</th><th>Tür</th><th>Geçerlilik</th><th>Partner</th><th className="r">Kullanım</th><th className="r">İndirim</th><th>Durum</th><th></th></tr></thead>
            <tbody>{promos.map((p) => (<tr key={p.id} style={{ opacity: p.active ? 1 : 0.6 }}>
              <td><code>{p.code}</code><span className="sub">{p.note}</span></td>
              <td>{p.type === "fixed_off" ? money(p.value) : `%${Number(p.value)}`} {PTYPE[p.type]}{Number(p.min_order_usd) > 0 && <span className="sub">min {money(p.min_order_usd)}</span>}</td>
              <td className="nowrap">{d(p.starts_at)} – {d(p.ends_at)}</td><td>{p.tenant_name || "—"}</td>
              <td className="r">{num(p.uses)}{p.max_uses ? ` / ${num(p.max_uses)}` : ""}</td><td className="r">{money(p.discount_total_usd)}</td>
              <td><span className={`pill ${p.active ? "good" : "muted"}`}>{p.active ? "Aktif" : "Durduruldu"}</span></td>
              <td className="nowrap">{manage && <span className="btnrow"><button className="btn small secondary" onClick={() => edit(p)}>Düzenle</button>
                <button className="btn small secondary" onClick={() => toggle(p)}>{p.active ? "Durdur" : "Aç"}</button><button className="btn small danger" onClick={() => remove(p)}>Sil</button></span>}</td>
            </tr>))}</tbody></table></div>
        </DataState>
      </div>
      {pf && <PromoForm value={pf} tenants={(meta.data?.tenants || []).filter((x) => x.type !== "house" && !x.archived)} onClose={() => setPf(null)} onSaved={() => { setPf(null); reload(); }} />}
    </>
  );
}
function PromoForm({ value, tenants, onClose, onSaved }) {
  const [pf, setPf] = useState(value); const [busy, setBusy] = useState(false);
  const setP = (k) => (e) => setPf({ ...pf, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  async function save(e) {
    e.preventDefault(); setBusy(true);
    const body = { ...pf, starts_at: pf.starts_at ? new Date(pf.starts_at).toISOString() : "", ends_at: pf.ends_at ? new Date(pf.ends_at).toISOString() : "" };
    const ok = await act("admin_upsert_promo", { p_promo: body }, pf.id ? "Kod güncellendi." : "Kod oluşturuldu.");
    setBusy(false); if (ok) onSaved();
  }
  return (
    <Modal title={pf.id ? `Kodu düzenle: ${value.code}` : "Promosyon kodu oluştur"} onClose={onClose} wide>
      <form onSubmit={save}>
        <div className="formgrid">
          <div><label htmlFor="pr-code">Kod (harf, rakam, - _)</label><input id="pr-code" className="input" required pattern="[A-Za-z0-9_\-]{3,32}" value={pf.code} onChange={(e) => setPf({ ...pf, code: e.target.value.toUpperCase() })} /></div>
          <div><label htmlFor="pr-type">Tür</label><select id="pr-type" className="input" value={pf.type} onChange={setP("type")}><option value="percent_off">Yüzde indirim</option><option value="fixed_off">Sabit indirim (USD)</option><option value="bonus_cashback">Ek cashback (%)</option></select></div>
          <div><label htmlFor="pr-val">Değer {pf.type === "fixed_off" ? "(USD)" : "(%)"}</label><input id="pr-val" className="input" type="number" step="0.01" min="0.01" required value={pf.value} onChange={setP("value")} /></div>
          <div><label htmlFor="pr-min">Minimum sepet (USD)</label><input id="pr-min" className="input" type="number" step="0.01" min="0" value={pf.min_order_usd} onChange={setP("min_order_usd")} /></div>
          <div><label htmlFor="pr-max">Toplam kullanım sınırı (boş = sınırsız)</label><input id="pr-max" className="input" type="number" min="1" value={pf.max_uses} onChange={setP("max_uses")} /></div>
          <div><label htmlFor="pr-per">Müşteri başına sınır (boş = sınırsız)</label><input id="pr-per" className="input" type="number" min="1" value={pf.per_customer_limit} onChange={setP("per_customer_limit")} /></div>
          <div><label htmlFor="pr-st">Başlangıç</label><input id="pr-st" className="input" type="datetime-local" value={pf.starts_at} onChange={setP("starts_at")} /></div>
          <div><label htmlFor="pr-en">Bitiş</label><input id="pr-en" className="input" type="datetime-local" value={pf.ends_at} onChange={setP("ends_at")} /></div>
          <div><label htmlFor="pr-tn">Partner / influencer (satış bu partnere yazılır)</label><select id="pr-tn" className="input" value={pf.tenant_id} onChange={setP("tenant_id")}><option value="">— Yok —</option>{tenants.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          <div><label htmlFor="pr-note">Not</label><input id="pr-note" className="input" value={pf.note} onChange={setP("note")} /></div>
        </div>
        <label className="check" style={{ marginTop: 10 }}><input type="checkbox" checked={pf.active} onChange={setP("active")} />Aktif</label>
        <p className="note small">Kod ve tür, ilk kullanımdan sonra değiştirilemez.</p>
        <div className="modal-foot"><button type="button" className="btn secondary" onClick={onClose}>Vazgeç</button><button className="btn" disabled={busy}>{busy ? "Kaydediliyor…" : "Kodu kaydet"}</button></div>
      </form>
    </Modal>
  );
}

function Report() {
  const { data, error, loading, reload } = useRpc("admin_wallet_report", { p_months: 12 });
  const rows = data || [];
  const COLS = [{ key: "month", label: "Ay", format: "date" }, { key: "cashback_issued_usd", label: "Verilen cashback", format: "money" }, { key: "cashback_clawed_usd", label: "Geri alınan", format: "money" },
    { key: "redeemed_usd", label: "Harcanan kredi", format: "money" }, { key: "expired_usd", label: "Süresi dolan", format: "money" }, { key: "referral_issued_usd", label: "Davet bonusu", format: "money" },
    { key: "promo_discount_usd", label: "Promosyon indirimi", format: "money" }, { key: "promo_orders", label: "Promosyonlu sipariş", format: "number" }];
  return (
    <div className="card flush">
      <div className="card-head"><h3>Son 12 ay</h3><ExportButtons filename="cuzdan-aylik-rapor" title="Cüzdan ve kampanya — aylık rapor" columns={COLS} rows={rows} report="wallet.monthly" disabled={!rows.length} /></div>
      <DataState loading={loading} error={error} empty={!rows.length} onRetry={reload}>
        <div className="table-scroll"><table>
          <thead><tr><th>Ay</th><th className="r">Verilen cashback</th><th className="r">Geri alınan</th><th className="r">Harcanan</th><th className="r">Süresi dolan</th><th className="r">Davet</th><th className="r">Promosyon indirimi</th></tr></thead>
          <tbody>{rows.map((r) => (<tr key={r.month}><td>{String(r.month).slice(0, 7)}</td><td className="r">{money(r.cashback_issued_usd)}</td><td className="r">{money(r.cashback_clawed_usd)}</td><td className="r">{money(r.redeemed_usd)}</td>
            <td className="r">{money(r.expired_usd)}</td><td className="r">{money(r.referral_issued_usd)}</td><td className="r">{money(r.promo_discount_usd)} <span className="note small">({r.promo_orders})</span></td></tr>))}</tbody></table></div>
      </DataState>
      <p className="note small" style={{ padding: "8px 18px 14px" }}>Harcanan: cashback ve davet kredisinin satın almalarda kullanılan kısmı (önce süresi en yakın kredi kullanılır). Yükümlülük ve vade tablosu: Raporlar → Cashback yükümlülüğü.</p>
    </div>
  );
}
