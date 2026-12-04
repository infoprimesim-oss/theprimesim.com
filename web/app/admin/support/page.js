"use client";
import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase";

const WHO = { customer: "Müşteri", ai: "AI asistan", agent: "Destek ekibi", system: "Sistem" };
const PRIO = { urgent: "bad", high: "bad", medium: "warn", low: "" };

export default function AdminSupport() {
  const [tickets, setTickets] = useState([]);
  const [filter, setFilter] = useState("needs_human");
  const [active, setActive] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");

  async function load() {
    let q = supabase.from("tickets").select("id,case_no,subject,status,priority,assignee,handled_by_ai,created_at,customers(email)").order("created_at", { ascending: false }).limit(100);
    if (filter === "needs_human") q = q.eq("assignee", "human").in("status", ["open", "in_progress"]);
    if (filter === "open") q = q.in("status", ["open", "in_progress", "waiting_customer"]);
    const { data } = await q; setTickets(data || []);
  }
  useEffect(() => { load(); }, [filter]);
  useEffect(() => {
    if (!active) return;
    supabase.from("ticket_messages").select("id,author,body,created_at").eq("ticket_id", active).order("created_at").then(({ data }) => setMsgs(data || []));
  }, [active]);

  async function reply(e) {
    e.preventDefault(); if (!text.trim()) return;
    const { error } = await supabase.rpc("reply_ticket", { p_ticket: active, p_body: text });
    if (!error) { setText(""); const { data } = await supabase.from("ticket_messages").select("id,author,body,created_at").eq("ticket_id", active).order("created_at"); setMsgs(data || []); load(); }
  }

  const t = tickets.find((x) => x.id === active);
  return (
    <>
      <h1>Destek</h1>
      <p className="note">AI asistan tüm talepleri ilk karşılar; iade, kredi, değişim ve çözülemeyen bağlantı sorunlarını “İnsan gerekli” kuyruğuna aktarır.</p>
      <div style={{ display: "flex", gap: 8, margin: "12px 0" }}>
        {[["needs_human", "İnsan gerekli"], ["open", "Açık"], ["all", "Tümü"]].map(([k, l]) => (
          <button key={k} className={`btn small ${filter === k ? "" : "secondary"}`} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      <div className="row2">
        <div className="card">
          <table><thead><tr><th>Talep</th><th>Müşteri</th><th>Öncelik</th><th>Durum</th></tr></thead>
            <tbody>{tickets.map((x) => (
              <tr key={x.id} onClick={() => setActive(x.id)} style={{ cursor: "pointer", background: x.id === active ? "#eef4fb" : "" }}>
                <td><b>{x.subject.slice(0, 48)}</b><br /><span className="note">{x.case_no} {x.handled_by_ai && "· AI"}</span></td>
                <td className="note">{x.customers?.email}</td>
                <td><span className={`pill ${PRIO[x.priority]}`}>{x.priority}</span></td>
                <td className="note">{x.status}</td></tr>
            ))}</tbody></table>
          {!tickets.length && <p className="note">Bu filtrede talep yok.</p>}
        </div>
        <div className="card">
          {!t ? <p className="note">Bir talep seçin.</p> : (
            <>
              <h3>{t.subject}</h3><p className="note">{t.case_no} · {t.customers?.email}</p>
              <div className="chat-msgs" style={{ maxHeight: 420 }}>
                {msgs.map((m) => <div key={m.id} className={`bubble ${m.author === "customer" ? "them" : "me"}`}><div className="who">{WHO[m.author]}</div>{m.body}</div>)}
              </div>
              <form className="chat-input" onSubmit={reply}>
                <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Müşteriye yanıt yazın…" />
                <button className="btn">Gönder</button>
              </form>
            </>
          )}
        </div>
      </div>
    </>
  );
}
