"use client";
import { useEffect, useRef, useState } from "react";
import { Gate, PageHead, useCan } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";
import OrderDrawer from "../../../components/OrderDrawer";
import { DataState, ErrorBox, Loading, Pagination, Pill, Tabs, KV, label, money, num, dt, gb, useRpc, useDebounced, useConfirm, act, fetchAll } from "../../../components/ui";

const WHO = { customer: "Müşteri", ai: "AI asistan", agent: "Destek ekibi", system: "Sistem" };
const COLUMNS = [
  { key: "case_no", label: "Talep no" }, { key: "created_at", label: "Açılış", format: "date" }, { key: "subject", label: "Konu" }, { key: "email", label: "Müşteri" },
  { key: "category", label: "Kategori" }, { key: "priority_tr", label: "Öncelik" }, { key: "status_tr", label: "Durum" }, { key: "assigned_to", label: "Sorumlu" },
  { key: "messages", label: "Mesaj", format: "number" }, { key: "last_at", label: "Son mesaj", format: "date" }, { key: "resolved_at", label: "Çözüm", format: "date" },
];
const flat = (r) => ({ ...r, priority_tr: label("priority", r.priority), status_tr: label("ticket", r.status) });

export default function Page() { return <Gate perms={["support.view"]}><Support /></Gate>; }

function Support() {
  const [view, setView] = useState("needs_human");
  const [q, setQ] = useState(""); const dq = useDebounced(q);
  const [prio, setPrio] = useState(""); const [cat, setCat] = useState("");
  const [offset, setOffset] = useState(0);
  const [active, setActive] = useState(null);
  const args = { p_view: view, p_q: dq || null, p_priority: prio || null, p_category: cat || null };
  const list = useRpc("admin_tickets_search", { ...args, p_limit: 30, p_offset: offset });
  useEffect(() => { setOffset(0); }, [view, dq, prio, cat]);
  useEffect(() => { const id = new URLSearchParams(window.location.search).get("ticket"); if (id) { setActive(id); setView("all"); } }, []);
  const rows = list.data?.rows || [], n = list.data?.counts || {};
  const tabs = [["needs_human", "İnsan gerekli", n.needs_human], ["unassigned", "Sahipsiz", n.unassigned], ["mine", "Bende", n.mine], ["escalated", "Yükseltilen", n.escalated],
    ["waiting", "Müşteri bekleniyor", n.waiting], ["open", "Tüm açıklar", n.open], ["resolved", "Çözülenler"], ["all", "Tümü"]];
  return (
    <>
      <PageHead title="Destek kuyruğu" sub="AI asistan tüm talepleri ilk karşılar; iade, kredi, değişim ve çözülemeyen bağlantı sorunlarını insana devreder."
        actions={<ExportButtons filename="destek-talepleri" title="Destek talepleri" columns={COLUMNS} report="support.tickets"
          rows={async () => (await fetchAll("admin_tickets_search", args)).map(flat)} meta={{ filters: { Görünüm: tabs.find((t) => t[0] === view)?.[1], Arama: dq, Öncelik: prio && label("priority", prio), Kategori: cat } }} disabled={!rows.length} />} />
      <Tabs tabs={tabs} value={view} onChange={setView} />
      <div className="filters">
        <div className="grow"><label htmlFor="t-q">Ara</label><input id="t-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="talep no, konu veya müşteri e-postası" /></div>
        <div><label htmlFor="t-pr">Öncelik</label><select id="t-pr" className="input" value={prio} onChange={(e) => setPrio(e.target.value)}><option value="">Tümü</option>
          {["urgent", "high", "medium", "low"].map((p) => <option key={p} value={p}>{label("priority", p)}</option>)}</select></div>
        <div><label htmlFor="t-cat">Kategori</label><select id="t-cat" className="input" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Tümü</option>
          {(list.data?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
      </div>
      <div className="ticket-layout">
        <div className="card flush">
          <DataState loading={list.loading} error={list.error} empty={!rows.length} onRetry={list.reload} emptyTitle="Bu görünümde talep yok" emptyText={view === "needs_human" ? "İnsan bekleyen talep kalmadı." : undefined}>
            <div className="table-scroll"><table>
              <thead><tr><th>Talep</th><th>Öncelik</th><th>Durum</th><th>Sorumlu</th></tr></thead>
              <tbody>{rows.map((x) => (
                <tr key={x.id} className={`click${x.id === active ? " sel" : ""}`} tabIndex={0} onClick={() => setActive(x.id)} onKeyDown={(e) => { if (e.key === "Enter") setActive(x.id); }}>
                  <td><b>{x.subject.slice(0, 60)}</b><span className="sub">{x.case_no} · {x.email || "—"} · {dt(x.created_at)}</span>
                    {x.last_author === "customer" && x.status !== "resolved" && <span className="sub" style={{ color: "var(--warn)" }}>Müşteri yanıt bekliyor · {dt(x.last_at)}</span>}</td>
                  <td><Pill kind="priority" value={x.priority} />{x.escalated_at && <span className="sub">yükseltildi</span>}</td>
                  <td><Pill kind="ticket" value={x.status} /></td>
                  <td>{x.assigned_to ? (x.assigned_to_me ? <b>Siz</b> : x.assigned_to) : <span className="note">{x.assignee === "human" ? "Sahipsiz" : "AI"}</span>}</td>
                </tr>))}</tbody>
            </table></div>
          </DataState>
          <Pagination total={list.data?.total} limit={30} offset={offset} onChange={setOffset} />
        </div>
        <div className="ticket-side">{active ? <Ticket key={active} id={active} onChanged={list.reload} /> : <div className="card"><div className="state empty"><b>Bir talep seçin</b><p className="note">Konuşma, müşteri bilgileri ve işlemler burada açılır.</p></div></div>}</div>
      </div>
    </>
  );
}

function Ticket({ id, onChanged }) {
  const can = useCan(); const confirm = useConfirm();
  const { data, error, reload } = useRpc("admin_ticket_detail", { p_ticket: id });
  const [text, setText] = useState(""); const [busy, setBusy] = useState(false); const [order, setOrder] = useState(null);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [data?.messages?.length]);
  if (error) return <div className="card"><ErrorBox error={error} onRetry={reload} /></div>;
  if (!data) return <div className="card"><Loading /></div>;
  const t = data.ticket, ops = data.ops, c = data.customer, reply = data.can_reply;
  const done = () => { reload(); onChanged?.(); };
  const run = async (fn, args, ok) => { setBusy(true); if (await act(fn, args, ok)) done(); setBusy(false); };
  async function send(e) {
    e.preventDefault(); if (!text.trim()) return;
    setBusy(true);
    if (await act("admin_ticket_reply", { p_ticket: id, p_body: text.trim() }, "Yanıt gönderildi.")) { setText(""); done(); }
    setBusy(false);
  }
  async function escalate() {
    const r = await confirm({ title: "Talep yükseltilsin mi?", body: "Öncelik “Acil” olur ve talep “Yükseltilen” görünümüne düşer.", reason: true, reasonLabel: "Neden yükseltiyorsunuz? (ekip görür)", confirmLabel: "Yükselt" });
    if (r) run("admin_ticket_escalate", { p_ticket: id, p_reason: r.reason }, "Talep yükseltildi.");
  }
  async function resolve() {
    if (await confirm({ title: "Talep çözüldü olarak kapatılsın mı?", body: "Müşteri yeniden yazarsa talep tekrar açılır.", confirmLabel: "Çözüldü olarak kapat" })) run("admin_ticket_set_status", { p_ticket: id, p_status: "resolved" }, "Talep çözüldü olarak kapatıldı.");
  }
  return (
    <>
      <div className="card">
        <div className="card-head"><h3>{t.subject}</h3><span className="btnrow"><Pill kind="priority" value={t.priority} /><Pill kind="ticket" value={t.status} /></span></div>
        <p className="note">{t.case_no} · {dt(t.created_at)} · {t.category || "—"} · Sorumlu: {ops.assigned_to ? (ops.assigned_to_me ? "siz" : ops.assigned_to) : "yok"}</p>
        {ops.escalated_at && <p className="banner" style={{ marginTop: 10 }}>Yükseltildi ({dt(ops.escalated_at)}, {ops.escalated_by || "—"}): {ops.escalation_reason}</p>}
        {reply && <div className="btnrow" style={{ marginTop: 10 }}>
          {!ops.assigned_to_me && t.is_open && <button className="btn small" disabled={busy} onClick={() => run("admin_ticket_assign", { p_ticket: id }, "Talep size atandı.")}>Bana ata</button>}
          {ops.assigned_admin && t.is_open && <button className="btn small secondary" disabled={busy} onClick={() => run("admin_ticket_assign", { p_ticket: id, p_release: true }, "Talep kuyruğa bırakıldı.")}>Kuyruğa bırak</button>}
          {t.is_open && !ops.escalated_at && <button className="btn small secondary" disabled={busy} onClick={escalate}>Yükselt</button>}
          {ops.escalated_at && <button className="btn small secondary" disabled={busy} onClick={() => run("admin_ticket_escalate", { p_ticket: id, p_clear: true }, "Yükseltme kaldırıldı.")}>Yükseltmeyi kaldır</button>}
          {t.is_open ? <button className="btn small secondary" disabled={busy} onClick={resolve}>Çözüldü olarak kapat</button>
            : <button className="btn small secondary" disabled={busy} onClick={() => run("admin_ticket_set_status", { p_ticket: id, p_status: "open" }, "Talep yeniden açıldı.")}>Yeniden aç</button>}
        </div>}
        <div className="chat-msgs" style={{ marginTop: 12 }}>
          {data.messages.map((m) => <div key={m.id} className={`bubble ${m.author === "customer" ? "them" : "me"}`}><span className="who">{WHO[m.author] || m.author} · {dt(m.created_at)}</span>{m.body}</div>)}
          <div ref={end} />
        </div>
        {reply ? (
          <form className="chat-input" onSubmit={send}>
            <textarea className="input" style={{ minHeight: 44 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Müşteriye yanıt yazın…" maxLength={4000} aria-label="Yanıt"
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(e); }} />
            <button className="btn" disabled={busy || !text.trim()}>Yanıtı gönder</button>
          </form>
        ) : <p className="note small" style={{ marginTop: 10 }}>Bu talebi görüntüleyebilirsiniz; yanıt için “Destek taleplerine yanıt verme” yetkisi gerekir.</p>}
      </div>
      {c && <div className="card">
        <h3>Müşteri</h3>
        <KV rows={[["E-posta", <a key="e" href={`/customers?id=${c.id}`}>{c.email || "—"}</a>], ["Ad soyad", c.full_name], ["Ülke", c.country_iso2], ["Müşteri olduğu tarih", dt(c.created_at)],
          ["Toplam talep", num(c.tickets)], c.wallet_usd != null && ["Cüzdan", money(c.wallet_usd)]]} />
        {c.masked && <p className="note small" style={{ marginTop: 6 }}>Kişisel veriler maskeli (customers.pii yetkisi yok).</p>}
        {c.orders?.length > 0 && <><div className="section-title">Son siparişler</div>
          <table><tbody>{c.orders.map((o) => <tr key={o.id} className="click" tabIndex={0} onClick={() => setOrder(o.id)}><td><b>{o.order_no}</b><span className="sub">{o.product}</span></td><td><Pill kind="order" value={o.status} /></td><td className="r">{money(o.net_usd)}</td></tr>)}</tbody></table></>}
        {c.esims?.length > 0 && <><div className="section-title">eSIM'ler</div>
          <table><tbody>{c.esims.map((e, i) => <tr key={e.iccid || i}><td className="mono">{e.iccid}<span className="sub">{e.product}</span></td><td><Pill kind="esim" value={e.status} /></td><td className="r">{gb(e.data_used_mb ?? 0)} / {gb(e.data_total_mb)}</td></tr>)}</tbody></table></>}
      </div>}
      {order && <OrderDrawer id={order} onClose={() => setOrder(null)} onChanged={reload} />}
    </>
  );
}
