"use client";
import { Fragment, useEffect, useState } from "react";
import { supabase, dt, errText } from "../../../lib/supabase";
import { callFn } from "../../../lib/session";
import { Gate, PageHead, Msg } from "../../../components/Console";

const ua = (s) => {
  const u = s || "";
  const b = /Edg\//.test(u) ? "Edge" : /Chrome\//.test(u) ? "Chrome" : /Firefox\//.test(u) ? "Firefox" : /Safari\//.test(u) ? "Safari" : "Tarayıcı";
  const o = /Windows/.test(u) ? "Windows" : /Mac OS/.test(u) ? "macOS" : /Android/.test(u) ? "Android" : /iPhone|iPad/.test(u) ? "iOS" : /Linux/.test(u) ? "Linux" : "";
  return `${b}${o ? " · " + o : ""}`;
};

export default function Page() { return <Gate perms={["users.manage"]}><Users /></Gate>; }

function Users() {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [f, setF] = useState({ email: "", full_name: "", role_key: "" });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);

  async function load() {
    const [u, r] = await Promise.all([supabase.rpc("admin_list_users"), supabase.rpc("admin_list_roles")]);
    if (u.error) setMsg({ t: "bad", m: errText(u.error) });
    setUsers(u.data || []); setRoles(r.data || []);
  }
  useEffect(() => { load(); }, []);
  const grantable = roles.filter((r) => r.grantable);

  async function invite(e) {
    e.preventDefault(); setMsg(null); setBusy(true);
    try {
      await callFn("admin-users", { action: "invite", ...f, email: f.email.trim() });
      setMsg({ t: "good", m: `${f.email} adresine davet gönderildi. Kişi bağlantıdan şifre belirleyip iki adımlı doğrulamayı kuracak.` });
      setF({ email: "", full_name: "", role_key: "" }); load();
    } catch (x) { setMsg({ t: "bad", m: x.message }); }
    setBusy(false);
  }
  async function act(u, action) {
    const label = { resend: "Davet yeniden gönderilsin mi?", deactivate: `${u.email} devre dışı bırakılsın mı? Tüm oturumları kapanır ve giriş yapamaz.`, activate: `${u.email} yeniden etkinleştirilsin mi?` }[action];
    if (!confirm(label)) return;
    setMsg(null);
    try { await callFn("admin-users", { action, user_id: u.user_id }); setMsg({ t: "good", m: "İşlem tamam." }); load(); }
    catch (x) { setMsg({ t: "bad", m: x.message }); }
  }
  async function setRole(u, role) {
    if (role === u.role_key) return;
    if (!confirm(`${u.email} için rol "${roles.find((r) => r.key === role)?.name}" olarak değiştirilsin mi?`)) return load();
    const { error } = await supabase.rpc("admin_set_user_role", { p_user_id: u.user_id, p_role_key: role });
    setMsg(error ? { t: "bad", m: errText(error) } : { t: "good", m: "Rol güncellendi. Kişinin açık oturumu bir sonraki işlemde yeni yetkilerle çalışır." });
    load();
  }

  return (
    <>
      <PageHead title="Kullanıcılar" sub="Yönetim konsoluna yalnızca davet edilen, ayrı yönetici hesapları girebilir. Müşteri hesapları yönetici yapılamaz. Tüm değişiklikler denetim kaydına yazılır." />
      <Msg m={msg} />
      <div className="row2" style={{ marginTop: 12, gridTemplateColumns: "minmax(0, 2.2fr) minmax(280px, 1fr)" }}>
        <div className="card table-wrap">
          <table><thead><tr><th>Kullanıcı</th><th>Rol</th><th>Durum</th><th>MFA</th><th>Son giriş / görülme</th><th></th></tr></thead>
            <tbody>{users.map((u) => (
              <Fragment key={u.user_id}>
                <tr style={{ opacity: u.active ? 1 : 0.55 }}>
                  <td><b>{u.full_name || "—"}</b>{u.is_me && <span className="pill" style={{ marginLeft: 6 }}>siz</span>}<div className="note small">{u.email}</div>
                    {u.invited_by_email && <div className="note small">Davet: {u.invited_by_email}</div>}</td>
                  <td>{u.manageable && u.active ? (
                    <select className="input" style={{ minWidth: 150 }} value={u.role_key} onChange={(e) => setRole(u, e.target.value)}>
                      {!grantable.some((r) => r.key === u.role_key) && <option value={u.role_key}>{u.role_name}</option>}
                      {grantable.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
                    </select>) : u.role_name}</td>
                  <td>{!u.active ? <span className="pill bad">Devre dışı</span> : u.pending_invite ? <span className="pill warn">Davet bekliyor</span> : <span className="pill good">Aktif</span>}</td>
                  <td>{u.mfa == null ? <span className="note">?</span> : u.mfa.verified_factors > 0 ? <span className="pill good">Kurulu</span> : <span className="pill warn">Kurulmadı</span>}</td>
                  <td className="note small" style={{ whiteSpace: "nowrap" }}>{dt(u.last_sign_in_at)}<br />{u.last_seen_at ? `görüldü ${dt(u.last_seen_at)}` : ""}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button className="btn small secondary" onClick={() => setOpen(open === u.user_id ? null : u.user_id)}>Oturumlar</button>{" "}
                    {u.manageable && u.active && u.pending_invite && <button className="btn small secondary" onClick={() => act(u, "resend")}>Yeniden gönder</button>}{" "}
                    {u.manageable && (u.active
                      ? <button className="btn small danger" onClick={() => act(u, "deactivate")}>Devre dışı</button>
                      : <button className="btn small secondary" onClick={() => act(u, "activate")}>Etkinleştir</button>)}
                  </td>
                </tr>
                {open === u.user_id && (
                  <tr><td colSpan={6} style={{ background: "#fafbfe" }}>
                    {u.sessions == null ? <p className="note">Oturum bilgisi okunamadı (auth.sessions erişimi).</p>
                      : !u.sessions.length ? <p className="note">Açık oturum yok.</p>
                      : <table><thead><tr><th>Başlangıç</th><th>Son yenileme</th><th>Seviye</th><th>Cihaz</th><th>IP</th></tr></thead>
                        <tbody>{u.sessions.map((s, i) => (
                          <tr key={i}><td>{dt(s.created_at)}</td><td>{dt(s.refreshed_at || s.updated_at)}</td><td>{s.aal || "—"}</td><td>{ua(s.user_agent)}</td><td className="mono">{s.ip || "—"}</td></tr>
                        ))}</tbody></table>}
                  </td></tr>
                )}
              </Fragment>
            ))}</tbody></table>
        </div>
        <form className="card" onSubmit={invite}>
          <h3>Yönetici davet et</h3>
          <p className="note small">Kişiye bir davet e-postası gider: şifre belirler, ardından ilk girişte doğrulama uygulamasıyla (TOTP) MFA kurar. Kurumsal e-posta kullanın.</p>
          <label>Ad soyad</label><input className="input" required minLength={3} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
          <label>E-posta</label><input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <label>Rol</label>
          <select className="input" required value={f.role_key} onChange={(e) => setF({ ...f, role_key: e.target.value })}>
            <option value="">— Seçin —</option>{grantable.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
          </select>
          {f.role_key && <p className="note small" style={{ marginTop: 6 }}>{roles.find((r) => r.key === f.role_key)?.description}</p>}
          <button className="btn wide" disabled={busy}>{busy ? "Gönderiliyor…" : "Davet gönder"}</button>
          <p className="note small" style={{ marginTop: 10 }}>Yalnızca kendi yetkilerinizin alt kümesi olan roller verilebilir; Owner rolünü yalnızca Owner verebilir.</p>
        </form>
      </div>
    </>
  );
}
