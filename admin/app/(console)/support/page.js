"use client";
import { useEffect, useState } from "react";
import { supabase, dt, errText } from "../../../lib/supabase";
import { Gate, PageHead, Msg, useCan, usePii } from "../../../components/Console";

const WHO = { customer: "Müşteri", ai: "AI asistan", agent: "Destek ekibi", system: "Sistem" };
const PRIO = { urgent: "bad", high: "bad", medium: "warn", low: "muted" };
const FILTERS = [["needs_human", "İnsan gerekli"], ["open", "Açık"], ["all", "Tümü"]];

export default function Page() { return <Gate perms={["support.view"]}><Support /></Gate>; }

function Support() {
  const can = useCan(); const mask = usePii();
  const [tickets, setTickets] = useState([]);
  const [filter, setFilter] = useState("needs_human");
  const [active, setActive] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState(null);

  async function load() {
    let q = supabase.from("tickets").select("id,case_no,subject,status,priority,assignee,handled_by_ai,created_at,customers(email)").order("created_at", { ascending: false }).limit(100);
    if (filter === "needs_human") q = q.eq("assignee", "human").in("status", ["open", "in_progress"]);
    if (filter === "open") q = q.in("status", ["open", "in_progress", "waiting_customer"]);
    const { data, error } = await q;
    if (error) setMsg({ t: "bad", m: errText(error) });
    setTickets(data || []);
  }
  const loadMsgs = (id) => supabase.from("ticket_messages").select("id,author,body,created_at").eq("ticket_id", id).order("created_at").then(({ data }) => setMsgs(data || []));
  useEffect(() => { load(); }, [filter]);
  useEffect(() => { if (active) loadMsgs(active); }, [active]);

  async function reply(e) {
    e.preventDefault(); if (!text.trim()) return; setMsg(null);
    const { error } = await supabase.rpc("reply_ticket", { p_ticket: active, p_body: text });
    if (error) return setMsg({ t: "bad", m: errText(error) });
    setText(""); loadMsgs(active); load();
  }

  const t = tickets.find((x) => x.id === active);
  return (
    <>
      <PageHead title="Destek kuyruğu" sub="AI asistan tüm talepleri ilk karşılar; iade, kredi, değişim ve çözülemeyen bağlantı sorunlarını “İnsan gerekli” kuyruğuna aktarır."
        actions={<div className="tabs" style={{ margin: 0, border: 0 }}>{FILTERS.map(([k, l]) => (
          <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{l}</button>))}</div>} />
      <Msg m={msg} />
      <div className="row2" style={{ marginTop: 10 }}>
        <div className="card table-wrap">
          <table><thead><tr><th>Talep</th><th>Müşteri</th><th>Öncelik</th><th>Durum</th></tr></thead>
            <tbody>{tickets.map((x) => (
              <tr key={x.id} onClick={() => setActive(x.id)} style={{ cursor: "pointer" }} className={x.id === active ? "sel" : ""}>
                <td><b>{x.subject.slice(0, 56)}</b><br /><span className="note small">{x.case_no} · {dt(x.created_at)} {x.handled_by_ai && "· AI"}</span></td>
                <td className="note">{mask(x.customers?.email)}</td>
                <td><span className={`pill ${PRIO[x.priority] || ""}`}>{x.priority}</span></td>
                <td className="note">{x.status}</td></tr>
            ))}</tbody></table>
          {!tickets.length && <p className="note" style={{ padding: 12 }}>Bu filtrede talep yok.</p>}
        </div>
        <div className="card">
          {!t ? <p className="note">Bir talep seçin.</p> : (
            <>
              <h3>{t.subject}</h3><p className="note">{t.case_no} · {mask(t.customers?.email)}</p>
              <div className="chat-msgs">
                {msgs.map((m) => <div key={m.id} className={`bubble ${m.author === "customer" ? "them" : "me"}`}><span className="who">{WHO[m.author] || m.author} · {dt(m.created_at)}</span>{m.body}</div>)}
              </div>
              {can("support.reply") ? (
                <form className="chat-input" onSubmit={reply}>
                  <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Müşteriye yanıt yazın…" maxLength={4000} />
                  <button className="btn">Gönder</button>
                </form>
              ) : <p className="note small">Yanıt yetkiniz yok (support.reply).</p>}
            </>
          )}
        </div>
      </div>
    </>
  );
}
