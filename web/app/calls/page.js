"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { requireSession } from "../../lib/session";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import { useCalls } from "../../components/calls/CallProvider";
import { HANDLE_RE, callError, fmtDuration, getCallConfig, inviteLink, normHandle, rpc } from "../../lib/calls";

const STATUS_TEXT = { ended: "Answered", accepted: "In progress", declined: "Declined", missed: "Missed", failed: "Failed", blocked: "Not connected", ringing: "Ringing" };

export default function Calls() {
  const calls = useCalls();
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
      } catch (e) { setMsg({ t: "bad", m: callError(e) }); }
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
    try { await fn(); await loadLists(); if (ok) setMsg({ t: "good", m: ok }); } catch (e) { setMsg({ t: "bad", m: callError(e) }); }
  }

  if (!ready) return (<><SiteHeader /><main className="page"><h1>Calls</h1><p className="note">Loading…</p></main><SiteFooter /></>);

  return (
    <>
      <SiteHeader />
      <main className="page call-page">
        <h1>Calls</h1>
        <p className="note">Free voice and video calls between PrimeSIM users, over any internet connection — including your PrimeSIM eSIM data. Calls are peer-to-peer and end-to-end encrypted.</p>

        {blocked && (
          <div className="call-notice bad">
            <b>Calling is not available in your current country.</b> Internet calling apps are restricted by local regulations
            (for example in the United Arab Emirates), so PrimeSIM calls are switched off there. Your eSIM data works as usual.
          </div>
        )}
        {disabled && !blocked && <div className="call-notice">Calling is temporarily unavailable. Please try again later.</div>}
        {cfg && !cfg.turn && !blocked && !disabled && (
          <p className="note call-small">Network relay is not enabled yet: calls on very strict networks (some hotels or offices) may fail to connect.</p>
        )}
        {msg && <p className={`pill ${msg.t} block`}>{msg.m}</p>}

        {!profile?.handle ? (
          <HandleSetup profile={profile} onDone={async (p) => { setProfile({ ...profile, ...p }); await loadLists(); }} />
        ) : (
          <>
            {invite && !invite.pending && (
              <div className="card call-invite">
                {invite.missing ? (
                  <span>No PrimeSIM user found for <b>@{invite.handle}</b>.</span>
                ) : contacts.some((c) => c.handle === invite.handle) ? (
                  <span><b>{invite.display_name}</b> (@{invite.handle}) is in your contacts.</span>
                ) : (
                  <>
                    <span>Add <b>{invite.display_name}</b> (@{invite.handle}) to your contacts?</span>
                    <button className="btn small" onClick={() => act(() => rpc("add_contact", { p_handle: invite.handle }), `@${invite.handle} added.`)}>Add contact</button>
                  </>
                )}
                <button className="btn secondary small" onClick={() => setInvite(null)}>Dismiss</button>
              </div>
            )}

            <div className="row2">
              <div className="card">
                <h3>Contacts</h3>
                <AddContact onAdded={(u) => act(async () => {}, `@${u.handle} added.`)} />
                {contacts.length === 0 ? (
                  <p className="note">No contacts yet. Add a friend by handle, or share your invite link.</p>
                ) : (
                  <ul className="call-list">
                    {contacts.map((c) => (
                      <li key={c.handle} className={c.blocked ? "call-blocked" : ""}>
                        <div className="call-who"><b>{c.display_name}</b><span>@{c.handle}{c.blocked ? " · blocked" : ""}</span></div>
                        <div className="call-actions">
                          {!c.blocked && <>
                            <button className="btn small" disabled={!canCall} onClick={() => call(c.handle, "audio")}>Voice</button>
                            <button className="btn small secondary" disabled={!canCall} onClick={() => call(c.handle, "video")}>Video</button>
                          </>}
                          <details className="call-more">
                            <summary aria-label="More">⋯</summary>
                            <div>
                              <button className="btn small secondary" onClick={() => act(() => rpc("block_contact", { p_handle: c.handle, p_blocked: !c.blocked }), c.blocked ? "Unblocked." : `@${c.handle} blocked.`)}>{c.blocked ? "Unblock" : "Block"}</button>
                              {!c.blocked && <button className="btn small secondary" onClick={() => act(() => rpc("remove_contact", { p_handle: c.handle }), "Removed.")}>Remove</button>}
                            </div>
                          </details>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <MyCard profile={profile} qr={qr} onChange={(p) => setProfile({ ...profile, ...p })} />
            </div>

            <div className="card" style={{ marginTop: 14 }}>
              <h3>Recent calls</h3>
              {recent.length === 0 ? <p className="note">No calls yet.</p> : (
                <table>
                  <thead><tr><th></th><th>Contact</th><th>Type</th><th>Result</th><th>When</th><th className="r">Duration</th><th></th></tr></thead>
                  <tbody>{recent.map((r) => (
                    <tr key={r.id}>
                      <td className={`call-dir ${r.direction} ${r.status === "missed" && r.direction === "incoming" ? "missed" : ""}`}>{r.direction === "outgoing" ? "↗" : "↙"}</td>
                      <td>{r.peer?.display_name || "—"} <span className="note">@{r.peer?.handle}</span></td>
                      <td>{r.kind === "video" ? "Video" : "Voice"}</td>
                      <td>{r.reason === "region_blocked" ? "Unavailable in region" : r.reason === "busy" ? "Busy" : STATUS_TEXT[r.status] || r.status}</td>
                      <td>{new Date(r.created_at || r.started_at).toLocaleString()}</td>
                      <td className="r">{r.duration_s != null ? fmtDuration(r.duration_s) : ""}</td>
                      <td className="r">{r.peer?.handle && <button className="btn small secondary" disabled={!canCall} onClick={() => call(r.peer.handle, r.kind)}>Call</button>}</td>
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

function HandleSetup({ profile, onDone }) {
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
    catch (e) { setErr(callError(e)); }
    setBusy(false);
  }
  return (
    <form className="card call-setup" onSubmit={save}>
      <h3>Choose your PrimeSIM handle</h3>
      <p className="note">Friends call you by your handle — your phone number and e-mail stay private.</p>
      <label>Handle</label>
      <div className="call-handle-input"><span>@</span><input className="input" value={handle} onChange={(e) => setHandle(e.target.value)} maxLength={21} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="yourname" /></div>
      <div className={`note ${h && !HANDLE_RE.test(h) ? "call-warn" : ""}`}>3–20 characters: lowercase letters, numbers, dot and underscore.</div>
      <label>Display name</label>
      <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Your name" />
      <label className="call-check"><input type="checkbox" checked={discoverable} onChange={(e) => setDiscoverable(e.target.checked)} /> Let people find me by my exact handle</label>
      {err && <p className="pill bad block">{err}</p>}
      <button className="btn" disabled={busy || !HANDLE_RE.test(h)}>{busy ? "Saving…" : "Save handle"}</button>
    </form>
  );
}

function AddContact({ onAdded }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState(null);
  const [err, setErr] = useState(null);
  async function search(e) {
    e.preventDefault(); setErr(null); setFound(null);
    const h = normHandle(q);
    if (!HANDLE_RE.test(h)) { setErr(callError("invalid_handle")); return; }
    try {
      const u = await rpc("find_user", { p_handle: h });
      if (!u) setErr(callError("user_not_found")); else setFound(u);
    } catch (e) { setErr(callError(e)); }
  }
  async function add() {
    try { const u = await rpc("add_contact", { p_handle: found.handle }); setFound(null); setQ(""); onAdded(u); }
    catch (e) { setErr(callError(e)); }
  }
  return (
    <div className="call-add">
      <form onSubmit={search} className="call-row">
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add by handle, e.g. @ayse" autoCapitalize="none" spellCheck={false} />
        <button className="btn secondary">Find</button>
      </form>
      {found && <div className="call-found"><span><b>{found.display_name}</b> @{found.handle}</span><button className="btn small" onClick={add}>Add</button></div>}
      {err && <div className="note call-warn">{err}</div>}
    </div>
  );
}

function MyCard({ profile, qr, onChange }) {
  const [copied, setCopied] = useState(false);
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(profile.display_name);
  const [err, setErr] = useState(null);
  const link = inviteLink(profile.handle);
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
  }
  async function share() {
    if (navigator.share) { try { await navigator.share({ title: "Call me on PrimeSIM", text: `Add me on PrimeSIM: @${profile.handle}`, url: link }); } catch {} }
    else copy();
  }
  async function save(patch) {
    setErr(null);
    try { onChange(await rpc("set_my_handle", { p_handle: profile.handle, p_display_name: patch.name ?? profile.display_name, p_discoverable: patch.discoverable ?? profile.discoverable })); setEdit(false); }
    catch (e) { setErr(callError(e)); }
  }
  return (
    <div className="card call-me">
      <h3>Your PrimeSIM ID</h3>
      <div className="call-myhandle">@{profile.handle}</div>
      {edit ? (
        <div className="call-row">
          <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          <button className="btn small" onClick={() => save({ name })}>Save</button>
        </div>
      ) : (
        <div className="note">{profile.display_name} · <a href="#" onClick={(e) => { e.preventDefault(); setEdit(true); }}>edit name</a></div>
      )}
      {qr && <img className="call-qr" src={qr} alt={`QR code for ${link}`} width={180} height={180} />}
      <div className="call-link">{link.replace("https://", "")}</div>
      <div className="call-row">
        <button className="btn small" onClick={share}>Share invite</button>
        <button className="btn small secondary" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
      </div>
      <label className="call-check">
        <input type="checkbox" checked={!!profile.discoverable} onChange={(e) => save({ discoverable: e.target.checked })} /> Findable by exact handle
      </label>
      {err && <div className="note call-warn">{err}</div>}
    </div>
  );
}
