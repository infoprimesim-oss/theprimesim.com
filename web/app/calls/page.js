"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { requireSession } from "../../lib/session";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import { useCalls } from "../../components/calls/CallProvider";
import { HANDLE_RE, callError, fmtDuration, getCallConfig, inviteLink, normHandle, rpc } from "../../lib/calls";
import { formatDate, useLang, useT } from "../../lib/i18n";

const bold = (text, i) => <b key={i} dir="auto">{text}</b>;

export default function Calls() {
  const calls = useCalls();
  const { lang } = useLang();
  const t = useT("calls");
  const tc = useT("common");
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [recent, setRecent] = useState([]);
  const [cfg, setCfg] = useState(null);
  const [msg, setMsg] = useState(null);
  const [invite, setInvite] = useState(null);   // { handle, display_name } from ?add=
  const [qr, setQr] = useState(null);

  async function loadLists() {
    const [c, r] = await Promise.all([rpc("my_contacts"), rpc("my_recent_calls", { p_limit: 30 })]);
    setContacts(c || []); setRecent(r || []);
  }
  async function load() {
    const p = await rpc("my_call_profile");
    setProfile(p);
    if (p?.handle) await loadLists();
    return p;
  }

  useEffect(() => {
    (async () => {
      const s = await requireSession(); if (!s) return;
      try {
        const [p, c] = await Promise.all([load(), getCallConfig(true)]);
        setCfg(c);
        const add = normHandle(new URLSearchParams(window.location.search).get("add"));
        if (add && HANDLE_RE.test(add) && add !== p?.handle) setInvite({ handle: add, pending: true });
      } catch (e) { setMsg({ t: "bad", m: callError(e, t) }); }
      setReady(true);
    })();
  }, []);

  // refresh history after a call ends
  const inCall = !!calls?.call;
  useEffect(() => { if (!inCall && profile?.handle) loadLists().catch(() => {}); }, [inCall]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!profile?.handle) return;
    QRCode.toDataURL(inviteLink(profile.handle), { margin: 1, width: 220, color: { dark: "#262f5e" } }).then(setQr).catch(() => {});
  }, [profile?.handle]);

  // resolve invite preview once the user has a handle
  useEffect(() => {
    if (!profile?.handle || !invite?.pending) return;
    rpc("find_user", { p_handle: invite.handle })
      .then((u) => setInvite(u ? { ...u, pending: false } : { handle: invite.handle, missing: true }))
      .catch(() => setInvite(null));
  }, [profile?.handle, invite?.pending]); // eslint-disable-line react-hooks/exhaustive-deps

  const blocked = cfg?.calling?.blocked || profile?.region_blocked;
  const disabled = cfg?.calling?.enabled === false || profile?.calling_enabled === false;
  const canCall = !blocked && !disabled && !inCall && !calls?.busy;

  async function call(handle, kind) {
    setMsg(null);
    try { await calls.startCall(handle, kind); } catch (e) { setMsg({ t: "bad", m: e.message }); }
  }
  async function act(fn, ok) {
    setMsg(null);
    try { await fn(); await loadLists(); if (ok) setMsg({ t: "good", m: ok }); } catch (e) { setMsg({ t: "bad", m: callError(e, t) }); }
  }

  if (!ready) return (<><SiteHeader /><main className="page"><h1>{t("page.title")}</h1><p className="note">{tc("ui.loading")}</p></main><SiteFooter /></>);

  return (
    <>
      <SiteHeader />
      <main className="page call-page">
        <h1>{t("page.title")}</h1>
        <p className="note">{t("page.intro")}</p>

        {blocked && (
          <div className="call-notice bad">
            <b>{t("page.blockedTitle")}</b> {t("page.blockedText")}
          </div>
        )}
        {disabled && !blocked && <div className="call-notice">{t("page.disabled")}</div>}
        {cfg && !cfg.turn && !blocked && !disabled && (
          <p className="note call-small">{t("page.noTurn")}</p>
        )}
        {msg && <p className={`pill ${msg.t} block`}>{msg.m}</p>}

        {!profile?.handle ? (
          <HandleSetup t={t} profile={profile} onDone={async (p) => { setProfile({ ...profile, ...p }); await loadLists(); }} />
        ) : (
          <>
            {invite && !invite.pending && (
              <div className="card call-invite">
                {invite.missing ? (
                  <span>{t.rich("invite.missing", { handle: invite.handle }, { b: bold })}</span>
                ) : contacts.some((c) => c.handle === invite.handle) ? (
                  <span>{t.rich("invite.inContacts", { name: invite.display_name, handle: invite.handle }, { b: bold })}</span>
                ) : (
                  <>
                    <span>{t.rich("invite.ask", { name: invite.display_name, handle: invite.handle }, { b: bold })}</span>
                    <button className="btn small" onClick={() => act(() => rpc("add_contact", { p_handle: invite.handle }), t("invite.added", { handle: invite.handle }))}>{t("invite.add")}</button>
                  </>
                )}
                <button className="btn secondary small" onClick={() => setInvite(null)}>{t("invite.dismiss")}</button>
              </div>
            )}

            <div className="row2">
              <div className="card">
                <h3>{t("contacts.title")}</h3>
                <AddContact t={t} onAdded={(u) => act(async () => {}, t("invite.added", { handle: u.handle }))} />
                {contacts.length === 0 ? (
                  <p className="note">{t("contacts.empty")}</p>
                ) : (
                  <ul className="call-list">
                    {contacts.map((c) => (
                      <li key={c.handle} className={c.blocked ? "call-blocked" : ""}>
                        <div className="call-who"><b dir="auto">{c.display_name}</b><span><span dir="ltr">@{c.handle}</span>{c.blocked ? ` · ${t("contacts.blocked")}` : ""}</span></div>
                        <div className="call-actions">
                          {!c.blocked && <>
                            <button className="btn small" disabled={!canCall} onClick={() => call(c.handle, "audio")}>{t("contacts.voice")}</button>
                            <button className="btn small secondary" disabled={!canCall} onClick={() => call(c.handle, "video")}>{t("contacts.video")}</button>
                          </>}
                          <details className="call-more">
                            <summary aria-label={t("contacts.more")} title={t("contacts.more")}>⋯</summary>
                            <div>
                              <button className="btn small secondary" onClick={() => act(() => rpc("block_contact", { p_handle: c.handle, p_blocked: !c.blocked }), c.blocked ? t("contacts.unblockedOk") : t("contacts.blockedOk", { handle: c.handle }))}>{c.blocked ? t("contacts.unblock") : t("contacts.block")}</button>
                              {!c.blocked && <button className="btn small secondary" onClick={() => act(() => rpc("remove_contact", { p_handle: c.handle }), t("contacts.removedOk"))}>{t("contacts.remove")}</button>}
                            </div>
                          </details>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <MyCard t={t} profile={profile} qr={qr} onChange={(p) => setProfile({ ...profile, ...p })} />
            </div>

            <div className="card i18n-gap-top">
              <h3>{t("recent.title")}</h3>
              {recent.length === 0 ? <p className="note">{t("recent.empty")}</p> : (
                <table>
                  <thead><tr><th></th><th>{t("recent.contact")}</th><th>{t("recent.type")}</th><th>{t("recent.result")}</th><th>{t("recent.when")}</th><th className="r">{t("recent.duration")}</th><th></th></tr></thead>
                  <tbody>{recent.map((r) => (
                    <tr key={r.id}>
                      <td className={`call-dir ${r.direction} ${r.status === "missed" && r.direction === "incoming" ? "missed" : ""}`}><span className="i18n-arrow" role="img" aria-label={t(r.direction === "outgoing" ? "recent.outgoing" : "recent.incoming")} title={t(r.direction === "outgoing" ? "recent.outgoing" : "recent.incoming")}>{r.direction === "outgoing" ? "↗" : "↙"}</span></td>
                      <td><span dir="auto">{r.peer?.display_name || "—"}</span> <span className="note" dir="ltr">@{r.peer?.handle}</span></td>
                      <td>{t(r.kind === "video" ? "contacts.video" : "contacts.voice")}</td>
                      <td>{r.reason === "region_blocked" ? t("recent.unavailableRegion") : r.reason === "busy" ? t("recent.busy") : t.raw(`status.${r.status}`) ? t(`status.${r.status}`) : r.status}</td>
                      <td>{formatDate(r.created_at || r.started_at, lang, { time: true })}</td>
                      <td className="r" dir="ltr">{r.duration_s != null ? fmtDuration(r.duration_s) : ""}</td>
                      <td className="r">{r.peer?.handle && <button className="btn small secondary" disabled={!canCall} onClick={() => call(r.peer.handle, r.kind)}>{t("recent.call")}</button>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </div>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}

function HandleSetup({ profile, onDone, t }) {
  const suggestion = normHandle((profile?.suggested_name || "").replace(/\s+/g, ".")).replace(/[^a-z0-9_.]/g, "").slice(0, 20);
  const [handle, setHandle] = useState(suggestion.length >= 3 ? suggestion : "");
  const [name, setName] = useState(profile?.suggested_name || "");
  const [discoverable, setDiscoverable] = useState(true);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const h = normHandle(handle);
  async function save(e) {
    e.preventDefault(); setErr(null); setBusy(true);
    try { onDone(await rpc("set_my_handle", { p_handle: h, p_display_name: name, p_discoverable: discoverable })); }
    catch (e) { setErr(callError(e, t)); }
    setBusy(false);
  }
  return (
    <form className="card call-setup" onSubmit={save}>
      <h3>{t("setup.title")}</h3>
      <p className="note">{t("setup.text")}</p>
      <label htmlFor="call-handle">{t("setup.handle")}</label>
      <div className="call-handle-input" dir="ltr"><span>@</span><input id="call-handle" className="input" value={handle} onChange={(e) => setHandle(e.target.value)} maxLength={21} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={t("setup.handlePh")} /></div>
      <div className={`note ${h && !HANDLE_RE.test(h) ? "call-warn" : ""}`}>{t("setup.rule")}</div>
      <label htmlFor="call-name">{t("setup.displayName")}</label>
      <input id="call-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={t("setup.namePh")} dir="auto" />
      <label className="call-check"><input type="checkbox" checked={discoverable} onChange={(e) => setDiscoverable(e.target.checked)} /> {t("setup.discoverable")}</label>
      {err && <p className="pill bad block" role="alert">{err}</p>}
      <button className="btn" disabled={busy || !HANDLE_RE.test(h)}>{busy ? t("setup.saving") : t("setup.save")}</button>
    </form>
  );
}

function AddContact({ onAdded, t }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState(null);
  const [err, setErr] = useState(null);
  async function search(e) {
    e.preventDefault(); setErr(null); setFound(null);
    const h = normHandle(q);
    if (!HANDLE_RE.test(h)) { setErr(callError("invalid_handle", t)); return; }
    try {
      const u = await rpc("find_user", { p_handle: h });
      if (!u) setErr(callError("user_not_found", t)); else setFound(u);
    } catch (e) { setErr(callError(e, t)); }
  }
  async function add() {
    try { const u = await rpc("add_contact", { p_handle: found.handle }); setFound(null); setQ(""); onAdded(u); }
    catch (e) { setErr(callError(e, t)); }
  }
  return (
    <div className="call-add">
      <form onSubmit={search} className="call-row">
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("contacts.addPlaceholder")} aria-label={t("contacts.addPlaceholder")} autoCapitalize="none" spellCheck={false} />
        <button className="btn secondary">{t("contacts.find")}</button>
      </form>
      {found && <div className="call-found"><span><b dir="auto">{found.display_name}</b> <span dir="ltr">@{found.handle}</span></span><button className="btn small" onClick={add}>{t("contacts.add")}</button></div>}
      {err && <div className="note call-warn">{err}</div>}
    </div>
  );
}

function MyCard({ profile, qr, onChange, t }) {
  const [copied, setCopied] = useState(false);
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(profile.display_name);
  const [err, setErr] = useState(null);
  const link = inviteLink(profile.handle);
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
  }
  async function share() {
    if (navigator.share) { try { await navigator.share({ title: t("me.shareTitle"), text: t("me.shareText", { handle: profile.handle }), url: link }); } catch {} }
    else copy();
  }
  async function save(patch) {
    setErr(null);
    try { onChange(await rpc("set_my_handle", { p_handle: profile.handle, p_display_name: patch.name ?? profile.display_name, p_discoverable: patch.discoverable ?? profile.discoverable })); setEdit(false); }
    catch (e) { setErr(callError(e, t)); }
  }
  return (
    <div className="card call-me">
      <h3>{t("me.title")}</h3>
      <div className="call-myhandle" dir="ltr">@{profile.handle}</div>
      {edit ? (
        <div className="call-row">
          <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-label={t("setup.displayName")} dir="auto" />
          <button className="btn small" onClick={() => save({ name })}>{t("me.save")}</button>
        </div>
      ) : (
        <div className="note"><span dir="auto">{profile.display_name}</span> · <a href="#" onClick={(e) => { e.preventDefault(); setEdit(true); }}>{t("me.editName")}</a></div>
      )}
      {qr && <img className="call-qr" src={qr} alt={t("me.qrAlt", { link })} width={180} height={180} />}
      <div className="call-link" dir="ltr">{link.replace("https://", "")}</div>
      <div className="call-row">
        <button className="btn small" onClick={share}>{t("me.share")}</button>
        <button className="btn small secondary" onClick={copy}>{copied ? t("me.copied") : t("me.copy")}</button>
      </div>
      <label className="call-check">
        <input type="checkbox" checked={!!profile.discoverable} onChange={(e) => save({ discoverable: e.target.checked })} /> {t("me.findable")}
      </label>
      {err && <div className="note call-warn">{err}</div>}
    </div>
  );
}
