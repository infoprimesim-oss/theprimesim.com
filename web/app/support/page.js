"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { callFn } from "../../lib/session";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";

const WHO = { customer: "You", ai: "PrimeSIM Assistant", agent: "PrimeSIM Support", system: "System" };

export default function Support() {
  const [session, setSession] = useState(undefined);
  const [tickets, setTickets] = useState([]);
  const [active, setActive] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const end = useRef(null);
  const input = useRef(null);
  const startNew = () => { setActive(null); setTimeout(() => { input.current?.scrollIntoView({ block: "center" }); input.current?.focus(); }, 50); };

  async function loadTickets(uid) {
    const { data } = await supabase.from("tickets").select("id,case_no,subject,status,created_at,customers!inner(auth_user_id)")
      .eq("customers.auth_user_id", uid).order("created_at", { ascending: false }).limit(20);
    setTickets(data || []);
  }
  async function loadMsgs(id) {
    const { data } = await supabase.from("ticket_messages").select("id,author,body,created_at").eq("ticket_id", id).order("created_at");
    setMsgs(data || []);
  }
  useEffect(() => { supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (data.session) loadTickets(data.session.user.id); }); }, []);
  useEffect(() => { if (active) loadMsgs(active); else setMsgs([]); }, [active]);
  useEffect(() => { if (msgs.length) end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [msgs]);

  async function send(e) {
    e.preventDefault(); if (!text.trim()) return;
    setBusy(true); setErr(null);
    const body = text; setText("");
    setMsgs((m) => [...m, { id: "tmp", author: "customer", body }]);
    try {
      const r = await callFn("support-ai", { ticket_id: active, message: body });
      if (!active) { setActive(r.ticket_id); loadTickets(session.user.id); } else loadMsgs(active);
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  }

  const current = tickets.find((t) => t.id === active);
  return (
    <>
      <SiteHeader />
      <main className="page">
        <h1>Help &amp; support</h1>
        <p className="note">Our assistant answers 24/7 in your language and hands over to a person when needed. You can also e-mail <a href="mailto:support@primesimobile.com">support@primesimobile.com</a>.</p>
        {session === undefined ? <p className="note">Loading…</p> : !session ? (
          <div className="card"><p>Please <a href="/account?next=/support">sign in</a> so we can see your eSIMs and orders.</p></div>
        ) : (
          <div className="chat-wrap">
            <aside className="card chat-list">
              <button className="btn wide small" onClick={startNew}>+ New conversation</button>
              {tickets.map((t) => (
                <a key={t.id} href="#" className={`chat-item ${t.id === active ? "on" : ""}`} onClick={(e) => { e.preventDefault(); setActive(t.id); }}>
                  <b>{t.subject.slice(0, 40)}</b><span className="note">{t.case_no} · {t.status.replace("_", " ")}</span>
                </a>
              ))}
            </aside>
            <section className="card chat">
              <div className="chat-msgs">
                {!active && msgs.length === 0 && <p className="note">Ask anything: installing your eSIM, no connection, top-ups, which plan to choose…</p>}
                {msgs.map((m, i) => (
                  <div key={m.id + "-" + i} className={`bubble ${m.author === "customer" ? "me" : "them"}`}>
                    <div className="who">{WHO[m.author]}</div>{m.body}
                  </div>
                ))}
                {busy && <div className="bubble them"><div className="who">PrimeSIM Assistant</div>Typing…</div>}
                <div ref={end} />
              </div>
              {current?.status === "open" && current && msgs.some((m) => m.author === "ai") && <p className="pill warn block">A support colleague has been notified and will reply here.</p>}
              <form className="chat-input" onSubmit={send}>
                <input ref={input} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type your message…" maxLength={4000} disabled={busy} />
                <button className="btn" disabled={busy || !text.trim()}>Send</button>
              </form>
              {err && <p className="pill bad block">{err}</p>}
            </section>
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
