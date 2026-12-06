"use client";
import { Fragment, useEffect, useState } from "react";
import { supabase, dt, errText } from "../../../lib/supabase";
import { callFn } from "../../../lib/session";
import { Gate, PageHead, Msg } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";
import { useConfirm, act } from "../../../components/ui";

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
  const [f, setF] = useState({ email: "", full_name: "", role_key: "", tenant_id: "" });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);
  const [tenants, setTenants] = useState([]);       // partners (reseller users are linked to one)
  const [links, setLinks] = useState({});
  const confirm = useConfirm();

  async function load() {
    const [u, r, t, m] = await Promise.all([supabase.rpc("admin_list_users"), supabase.rpc("admin_list_roles"), supabase.rpc("admin_user_tenants"), supabase.rpc("admin_ops_meta")]);
    if (u.error) setMsg({ t: "bad", m: errText(u.error) });
    setUsers(u.data || []); setRoles(r.data || []);
    setLinks(Object.fromEntries((t.data || []).map((x) => [x.user_id, x])));
    setTenants((m.data?.tenants || []).filter((x) => x.type !== "house" && !x.archived));
  }
  const needsTenant = (roleKey) => (roles.find((r) => r.key === roleKey)?.permissions || []).includes("reseller.portal") && roleKey !== "owner";
  async function setTenant(u, tenantId) {
    if (await act("admin_set_user_tenant", { p_user_id: u.user_id, p_tenant_id: tenantId || null }, tenantId ? "Kullanıcı partnere bağlandı." : "Partner bağlantısı kaldırıldı.")) load();
  }
  useEffect(() => { load(); }, []);
  const grantable = roles.filter((r) => r.grantable);

  async function invite(e) {
    e.preventDefault(); setMsg(null); setBusy(true);
    try {
      if (needsTenant(f.role_key) && !f.tenant_id) throw new Error("Bayi kullanıcısı için partner seçin.");
      const res = await callFn("admin-users", { action: "invite", email: f.email.trim(), full_name: f.full_name, role_key: f.role_key });
      if (f.tenant_id && res?.user_id) await act("admin_set_user_tenant", { p_user_id: res.user_id, p_tenant_id: f.tenant_id });
      setMsg({ t: "good", m: `${f.email} adresine davet gönderildi. Kişi bağlantıdan şifre belirleyip iki adımlı doğrulamayı kuracak.` });
      setF({ email: "", full_name: "", role_key: "", tenant_id: "" }); load();
    } catch (x) { setMsg({ t: "bad", m: x.message }); }
    setBusy(false);
  }
  async function act(u, action) {
    const label = { resend: "Davet yeniden gönderilsin mi?", deactivate: `${u.email} devre dışı bırakılsın mı? Tüm oturumları kapanır ve giriş yapamaz.`, activate: `${u.email} yeniden etkinleştirilsin mi?` }[action];
    if (!(await confirm({ title: label, danger: action === "deactivate", confirmLabel: { resend: "Daveti yeniden gönder", deactivate: "Devre dışı bırak", activate: "Etkinleştir" }[action] }))) return;
    setMsg(null);
    try { await callFn("admin-users", { action, user_id: u.user_id }); setMsg({ t: "good", m: "İşlem tamam." }); load(); }
    catch (x) { setMsg({ t: "bad", m: x.message }); }
  }
  async function setRole(u, role) {
    if (role === u.role_key) return;
    if (!(await confirm({ title: "Rol değiştirilsin mi?", body: `${u.email} için yeni rol: ${roles.find((r) => r.key === role)?.name}. Kişinin açık oturumu bir sonraki işlemde yeni yetkilerle çalışır.`, confirmLabel: "Rolü değiştir" }))) return load();
    const { error } = await supabase.rpc("admin_set_user_role", { p_user_id: u.user_id, p_role_key: role });
    setMsg(error ? { t: "bad", m: errText(error) } : { t: "good", m: "Rol güncellendi. Kişinin açık oturumu bir sonraki işlemde yeni yetkilerle çalışır." });
    load();
  }

  return (
    <>
      <PageHead title="Kullanıcılar" sub="Yönetim konsoluna yalnızca davet edilen, ayrı yönetici hesapları girebilir. Müşteri hesapları yönetici yapılamaz. Tüm değişiklikler denetim kaydına yazılır."
        actions={<ExportButtons filename="yonetici-kullanicilar" title="Yönetici kullanıcılar" report="users" disabled={!users.length}
          columns={[{ key: "full_name", label: "Ad soyad" }, { key: "email", label: "E-posta" }, { key: "role_name", label: "Rol" }, { key: "partner", label: "Partner" }, { key: "durum", label: "Durum" }, { key: "mfa_tr", label: "MFA" },
            { key: "last_sign_in_at", label: "Son giriş", format: "date" }, { key: "created_at", label: "Eklenme", format: "date" }, { key: "invited_by_email", label: "Davet eden" }]}
          rows={users.map((u) => ({ ...u, partner: links[u.user_id]?.tenant || "", durum: !u.active ? "Devre dışı" : u.pending_invite ? "Davet bekliyor" : "Aktif", mfa_tr: u.mfa?.verified_factors > 0 ? "Kurulu" : "Kurulmadı" }))} />} />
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
                    </select>) : u.role_name}
                    {needsTenant(u.role_key) && (u.manageable && u.active
                      ? <select className="input" style={{ minWidth: 150, marginTop: 6 }} aria-label="Partner" value={links[u.user_id]?.tenant_id || ""} onChange={(e) => setTenant(u, e.target.value)}>
                          <option value="">— Partner seçin —</option>{tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                      : <div className="note small">{links[u.user_id]?.tenant || "Partner bağlı değil"}</div>)}
                    {needsTenant(u.role_key) && !links[u.user_id] && <div className="pill warn" style={{ marginTop: 4 }}>Partner bağlı değil</div>}</td>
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
          {needsTenant(f.role_key) && <><label>Partner (bayi yalnızca bu partnerin verisini görür)</label>
            <select className="input" required value={f.tenant_id} onChange={(e) => setF({ ...f, tenant_id: e.target.value })}><option value="">— Seçin —</option>{tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></>}
          <button className="btn wide" disabled={busy}>{busy ? "Gönderiliyor…" : "Davet gönder"}</button>
          <p className="note small" style={{ marginTop: 10 }}>Yalnızca kendi yetkilerinizin alt kümesi olan roller verilebilir; Owner rolünü yalnızca Owner verebilir.</p>
        </form>
      </div>
    </>
  );
}
