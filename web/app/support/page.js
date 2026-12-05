"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { callFn } from "../../lib/session";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import { useLang, useT } from "../../lib/i18n";
import { errorText } from "../../lib/errors";

export default function Support() {
  const { href } = useLang();
  const t = useT("support");
  const tc = useT("common");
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
  const who = (author) => (t.raw(`who.${author}`) ? t(`who.${author}`) : author);
  const status = (s) => (t.raw(`status.${s}`) ? t(`status.${s}`) : String(s || "").replace(/_/g, " "));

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
    } catch (e2) { setErr(errorText(e2.message, tc)); }
    setBusy(false);
  }

  const current = tickets.find((x) => x.id === active);
  return (
    <>
      <SiteHeader />
      <main className="page">
        <h1>{t("page.title")}</h1>
        <p className="note">{t.rich("page.intro", null, { a: (label, i) => <a key={i} href="mailto:support@primesimobile.com" dir="ltr">{label}</a> })}{" "}
          {t.rich("page.helpCenter", null, { a: (label, i) => <a key={i} href={href("/help")}>{label}</a> })}</p>
        {session === undefined ? <p className="note">{tc("ui.loading")}</p> : !session ? (
          <div className="card"><p>{t.rich("page.signin", null, { a: (label, i) => <a key={i} href={`${href("/account")}?next=${encodeURIComponent(href("/support"))}`}>{label}</a> })}</p></div>
        ) : (
          <div className="chat-wrap">
            <aside className="card chat-list">
              <button className="btn wide small" onClick={startNew}>+ {t("page.new")}</button>
              {tickets.map((x) => (
                <a key={x.id} href="#" className={`chat-item ${x.id === active ? "on" : ""}`} onClick={(e) => { e.preventDefault(); setActive(x.id); }}>
                  <b dir="auto">{x.subject.slice(0, 40)}</b><span className="note">{x.case_no} · {status(x.status)}</span>
                </a>
              ))}
            </aside>
            <section className="card chat">
              <div className="chat-msgs">
                {!active && msgs.length === 0 && <p className="note">{t("page.empty")}</p>}
                {msgs.map((m, i) => (
                  <div key={m.id + "-" + i} className={`bubble ${m.author === "customer" ? "me" : "them"}`} dir="auto">
                    <div className="who">{who(m.author)}</div>{m.body}
                  </div>
                ))}
                {busy && <div className="bubble them"><div className="who">{t("who.ai")}</div>{t("page.typing")}</div>}
                <div ref={end} />
              </div>
              {current?.status === "open" && current && msgs.some((m) => m.author === "ai") && <p className="pill warn block">{t("page.handoff")}</p>}
              <form className="chat-input" onSubmit={send}>
                <input ref={input} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("page.placeholder")} aria-label={t("page.placeholder")} maxLength={4000} disabled={busy} dir="auto" />
                <button className="btn" disabled={busy || !text.trim()}>{t("page.send")}</button>
              </form>
              {err && <p className="pill bad block" role="alert">{err}</p>}
            </section>
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
