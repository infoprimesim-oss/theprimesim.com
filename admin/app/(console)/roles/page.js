"use client";
import { useEffect, useMemo, useState } from "react";
import { supabase, errText } from "../../../lib/supabase";
import { AREAS } from "../../../lib/nav";
import { Gate, PageHead, Msg, useConsole } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";

const EMPTY = { key: "", name: "", description: "", permissions: [], isNew: true };

export default function Page() { return <Gate perms={["roles.manage", "users.manage"]}><Roles /></Gate>; }

function Roles() {
  const { me, perms } = useConsole();
  const editor = me.is_owner && perms.includes("roles.manage");     // Owner only
  const [roles, setRoles] = useState([]);
  const [catalogue, setCatalogue] = useState([]);
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  const [view, setView] = useState("matrix");

  async function load() {
    const [r, p] = await Promise.all([supabase.rpc("admin_list_roles"), supabase.rpc("admin_list_permissions")]);
    if (r.error) setMsg({ t: "bad", m: errText(r.error) });
    setRoles(r.data || []); setCatalogue(p.data || []);
  }
  useEffect(() => { load(); }, []);
  const areas = useMemo(() => Object.entries(catalogue.reduce((a, p) => ((a[p.area] ||= []).push(p), a), {})), [catalogue]);

  const toggle = (k) => setF({ ...f, permissions: f.permissions.includes(k) ? f.permissions.filter((x) => x !== k) : [...f.permissions, k] });
  const toggleArea = (list, on) => setF({ ...f, permissions: on ? [...new Set([...f.permissions, ...list.map((p) => p.key)])] : f.permissions.filter((k) => !list.some((p) => p.key === k)) });

  async function save(e) {
    e.preventDefault(); setMsg(null);
    const { error } = await supabase.rpc("admin_upsert_role", { p_key: f.key, p_name: f.name, p_description: f.description, p_permissions: f.permissions });
    if (error) return setMsg({ t: "bad", m: errText(error) });
    setMsg({ t: "good", m: `Rol kaydedildi: ${f.name}. Bu roldeki kullanıcılar bir sonraki işlemde yeni yetkilerle çalışır.` }); setF(null); load();
  }
  const clone = (r) => setF({ key: `${r.key}_custom`.slice(0, 32), name: `${r.name} (özel)`, description: r.description || "", permissions: [...r.permissions], isNew: true });

  return (
    <>
      <PageHead title="Roller ve yetkiler" sub="Rol = yetki paketi. Sistem rolleri sabittir; Owner bunları kopyalayıp özel roller oluşturabilir. Her yetki veritabanında ayrıca kontrol edilir."
        actions={<>
          <div className="tabs" style={{ margin: 0, border: 0 }}>
            <button className={view === "matrix" ? "on" : ""} onClick={() => setView("matrix")}>Yetki matrisi</button>
            <button className={view === "list" ? "on" : ""} onClick={() => setView("list")}>Roller</button>
          </div>
          <ExportButtons filename="yetki-matrisi" title="Roller ve yetki matrisi" report="roles" disabled={!roles.length}
            columns={[{ key: "area", label: "Alan" }, { key: "label", label: "Yetki" }, { key: "key", label: "Anahtar" }, ...roles.map((r) => ({ key: `r_${r.key}`, label: r.name }))]}
            rows={catalogue.map((p) => ({ area: AREAS[p.area] || p.area, label: p.label_tr, key: p.key, ...Object.fromEntries(roles.map((r) => [`r_${r.key}`, r.permissions.includes(p.key) ? "✓" : ""])) }))} />
          {editor && <button className="btn" onClick={() => setF({ ...EMPTY })}>Yeni rol</button>}
        </>} />
      <Msg m={msg} />
      {!editor && <p className="note" style={{ margin: "8px 0" }}>Rolleri yalnızca Owner düzenleyebilir.</p>}

      {f && editor && (
        <form className="card" onSubmit={save} style={{ margin: "12px 0" }}>
          <h3>{f.isNew ? "Yeni özel rol" : `Düzenle: ${f.name}`}</h3>
          <div className="row2" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <div><label>Anahtar (kalıcı, ör. support_senior)</label>
              <input className="input" required pattern="[a-z][a-z0-9_]{2,31}" disabled={!f.isNew} value={f.key} onChange={(e) => setF({ ...f, key: e.target.value.toLowerCase() })} /></div>
            <div><label>Ad</label><input className="input" required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          </div>
          <label>Açıklama</label><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          {areas.map(([area, list]) => {
            const all = list.every((p) => f.permissions.includes(p.key));
            return (
              <div className="perm-area" key={area}>
                <h4><label className="check" style={{ display: "inline-flex", margin: 0 }}><input type="checkbox" checked={all} onChange={(e) => toggleArea(list, e.target.checked)} />{AREAS[area] || area}</label></h4>
                <div className="perm-grid">{list.map((p) => (
                  <label key={p.key} className="check" title={p.key}><input type="checkbox" checked={f.permissions.includes(p.key)} onChange={() => toggle(p.key)} />
                    <span>{p.label_tr} <span className="note small mono">{p.key}</span></span></label>
                ))}</div>
              </div>
            );
          })}
          {f.permissions.some((k) => k === "users.manage" || k === "roles.manage") &&
            <p className="pill warn block">Bu rol yönetici kullanıcılarını / rolleri yönetebilir. Dikkatli verin.</p>}
          <div style={{ marginTop: 14 }}><button className="btn">Kaydet</button> <button type="button" className="btn secondary" onClick={() => setF(null)}>Vazgeç</button></div>
        </form>
      )}

      {view === "matrix" ? (
        <div className="card table-wrap matrix">
          <table><thead><tr><th>Yetki</th>{roles.map((r) => <th key={r.key} className="rot c">{r.name}</th>)}</tr></thead>
            <tbody>{areas.map(([area, list]) => [
              <tr key={area}><td colSpan={roles.length + 1} style={{ background: "#f3f5fa", fontWeight: 700, fontSize: 12 }}>{AREAS[area] || area}</td></tr>,
              ...list.map((p) => (
                <tr key={p.key}><td>{p.label_tr}<div className="note small mono">{p.key}</div></td>
                  {roles.map((r) => <td key={r.key} className="c"><span className={`dot${r.permissions.includes(p.key) ? "" : " off"}`} title={r.permissions.includes(p.key) ? "Var" : "Yok"} /></td>)}</tr>
              )),
            ])}</tbody></table>
        </div>
      ) : (
        <div className="card table-wrap">
          <table><thead><tr><th>Rol</th><th>Açıklama</th><th className="r">Yetki</th><th className="r">Aktif kullanıcı</th><th></th></tr></thead>
            <tbody>{roles.map((r) => (
              <tr key={r.key}><td><b>{r.name}</b> {r.is_system ? <span className="pill muted">sistem</span> : <span className="pill">özel</span>}<div className="note small mono">{r.key}</div></td>
                <td className="note">{r.description}</td><td className="r">{r.permissions.length}</td><td className="r">{r.users}</td>
                <td style={{ whiteSpace: "nowrap" }}>{editor && <>
                  {!r.is_system && <button className="btn small secondary" onClick={() => setF({ key: r.key, name: r.name, description: r.description || "", permissions: [...r.permissions], isNew: false })}>Düzenle</button>}{" "}
                  {r.key !== "owner" && <button className="btn small secondary" onClick={() => clone(r)}>Kopyala</button>}</>}</td></tr>
            ))}</tbody></table>
        </div>
      )}
    </>
  );
}
