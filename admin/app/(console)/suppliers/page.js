"use client";
import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { Gate, PageHead } from "../../../components/Console";
import { ErrorBox, Loading, dt, useRpc, useConfirm, toast, toastError } from "../../../components/ui";

const AUTH = { bearer: "Bearer token", api_key_header: "API anahtarı başlığı", basic: "Basic (kullanıcı + şifre)", hmac: "HMAC imza", oauth2_client: "OAuth2 client credentials" };
const SECRETS = [["api_key_secret", "API anahtarı — secret adı", "SUPPLIER_API_KEY"], ["api_secret_secret", "API gizli anahtarı — secret adı (varsa)", "SUPPLIER_API_SECRET"], ["webhook_secret", "Webhook imza anahtarı — secret adı (varsa)", "SUPPLIER_WEBHOOK_SECRET"]];

export default function Page() { return <Gate perms={["supplier_api.manage"]}><Suppliers /></Gate>; }

function Suppliers() {
  const confirm = useConfirm();
  const { data, error, reload } = useRpc("admin_supplier_config_get", {});
  const [f, setF] = useState(null); const [busy, setBusy] = useState(false); const [saved, setSaved] = useState(null);
  useEffect(() => { if (data) { setF({ ...data.config, timeout_ms: String(data.config.timeout_ms ?? 15000) }); setSaved(data); } }, [data]);
  if (error) return <><PageHead title="Tedarikçi API" /><ErrorBox error={error} onRetry={reload} /></>;
  if (!f) return <><PageHead title="Tedarikçi API" /><Loading /></>;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const ready = [["API adresi", !!f.base_url], ["API anahtarı secret adı", !!f.api_key_secret], ["Tedarikçi seçildi", !!f.supplier_code]];

  async function save(e) {
    e.preventDefault();
    if (f.mode === "live" && saved?.config?.mode !== "live") {
      const r = await confirm({ title: "Canlı moda geçilsin mi?", danger: true, confirmLabel: "Canlı moda geç", check: "Tedarikçi anahtarlarının Supabase'e girildiğini ve canlı siparişin gerçek maliyet doğuracağını biliyorum",
        body: "Bu ayar, operatör adaptörünün gerçek tedarikçi API'sini kullanmasını ister. Test ödemeleri canlı eSIM alamaz (veritabanı koruması değişmez)." });
      if (!r || !r.checked) return;
    }
    setBusy(true);
    const { data: res, error: err } = await supabase.rpc("admin_supplier_config_set", { p_config: { ...f, timeout_ms: Number(f.timeout_ms) } });
    setBusy(false);
    if (err) return toastError(err);
    setSaved(res); toast("good", "Tedarikçi API ayarları kaydedildi.");
  }
  return (
    <>
      <PageHead title="Tedarikçi API" sub="Operatör (SM-DP+) bağlantı ayarları. Burada yalnızca adres, mod ve secret ADLARI tutulur; anahtarların kendisi Supabase → Edge Functions → Secrets'a girilir ve bu ekranda asla görünmez." />
      <div className="split">
        <form className="card" onSubmit={save}>
          <h3>Bağlantı</h3>
          <div className="formgrid">
            <div><label htmlFor="s-sup">Tedarikçi</label><select id="s-sup" className="input" value={f.supplier_code || ""} onChange={set("supplier_code")}><option value="">— Seçin —</option>
              {(saved?.suppliers || []).filter((s) => s.code).map((s) => <option key={s.code} value={s.code}>{s.name || s.code} ({s.status})</option>)}</select></div>
            <div><label htmlFor="s-mode">Mod</label><select id="s-mode" className="input" value={f.mode} onChange={set("mode")}><option value="test">Test (sandbox)</option><option value="live">Canlı</option></select></div>
          </div>
          <label htmlFor="s-url">API temel adresi</label>
          <input id="s-url" className="input" type="url" placeholder="https://api.operator.example/v1" value={f.base_url || ""} onChange={set("base_url")} pattern="https://.+" title="https:// ile başlamalı" />
          <div className="formgrid">
            <div><label htmlFor="s-auth">Kimlik doğrulama</label><select id="s-auth" className="input" value={f.auth_type} onChange={set("auth_type")}>{Object.entries(AUTH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div><label htmlFor="s-to">Zaman aşımı (ms)</label><input id="s-to" className="input" type="number" min="1000" max="120000" step="500" required value={f.timeout_ms} onChange={set("timeout_ms")} /></div>
          </div>
          <h3 style={{ marginTop: 18 }}>Secret adları</h3>
          <p className="note small">Yalnızca ad yazın (BÜYÜK_HARF_VE_ALT_ÇİZGİ). Değeri sahibi Supabase panelinden aynı adla girer.</p>
          {SECRETS.map(([k, l, ph]) => (<div key={k}><label htmlFor={`s-${k}`}>{l}</label>
            <input id={`s-${k}`} className="input mono" placeholder={ph} pattern="[A-Z][A-Z0-9_]{2,63}" title="Secret adı: A-Z, 0-9 ve _ (değerin kendisini yazmayın)" autoComplete="off" spellCheck={false}
              value={f[k] || ""} onChange={(e) => setF({ ...f, [k]: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") })} /></div>))}
          <label htmlFor="s-notes">Not (anahtar yazmayın)</label>
          <textarea id="s-notes" className="input" maxLength={500} value={f.notes || ""} onChange={set("notes")} />
          <div className="btnrow" style={{ marginTop: 14 }}><button className="btn" disabled={busy}>{busy ? "Kaydediliyor…" : "Ayarları kaydet"}</button>
            {saved?.updated_at && <span className="note small">Son değişiklik: {dt(saved.updated_at)} · {saved.updated_by || "—"}</span>}</div>
        </form>
        <div>
          <div className="card"><h3>Hazırlık durumu</h3>
            <table><tbody>{ready.map(([l, ok]) => <tr key={l}><td>{l}</td><td className="r"><span className={`pill ${ok ? "good" : "warn"}`}>{ok ? "Tamam" : "Eksik"}</span></td></tr>)}
              <tr><td>Kayıtlı mod</td><td className="r"><span className={`pill ${saved?.config?.mode === "live" ? "bad" : ""}`}>{saved?.config?.mode === "live" ? "Canlı" : "Test"}</span></td></tr>
              <tr><td>Ödeme modu</td><td className="r">{saved?.payment_mode || "—"}</td></tr></tbody></table>
            <p className="note small" style={{ marginTop: 10 }}>Operatör adaptörü (sipariş, eSIM, kullanım, top-up, webhook) API dokümanı gelince bu ayarları okuyacak (BACKLOG #9).</p></div>
          <div className="card"><h3>Tedarikçiler</h3>
            {(saved?.suppliers || []).length ? <table><thead><tr><th>Kod</th><th>Ad</th><th>Durum</th></tr></thead>
              <tbody>{saved.suppliers.map((s, i) => <tr key={s.code || i}><td><code>{s.code}</code></td><td>{s.name}</td><td><span className={`pill ${s.status === "active" ? "good" : s.status === "testing" ? "warn" : "muted"}`}>{s.status}</span></td></tr>)}</tbody></table>
              : <p className="note">Tedarikçi kaydı bulunamadı.</p>}</div>
        </div>
      </div>
    </>
  );
}
