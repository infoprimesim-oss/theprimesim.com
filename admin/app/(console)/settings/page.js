"use client";
import { useEffect, useState } from "react";
import { supabase, dt, errText } from "../../../lib/supabase";
import { IDLE_LIMIT_MS } from "../../../lib/session";
import { PageHead, Msg, useCan, useConsole } from "../../../components/Console";
import { useConfirm, useRpc, act, ErrorBox } from "../../../components/ui";

const SETTINGS = [
  ["cashback_pct", "Silver cashback (%)"], ["cashback_gold_pct", "Gold cashback (%)"], ["cashback_platinum_pct", "Platinum cashback (%)"],
  ["tier_gold_min_spend_usd", "Gold eşiği (USD, 12 ay)"], ["tier_platinum_min_spend_usd", "Platinum eşiği (USD, 12 ay)"],
  ["tier_window_months", "Kademe penceresi (ay)"], ["cashback_expiry_days", "Cashback geçerlilik (gün, 0 = süresiz)"],
  ["referral_bonus_usd", "Davet bonusu (USD)"], ["promo_reservation_minutes", "Ödenmemiş siparişte kod rezervi (dk)"],
  ["admin_adjust_max_usd", "Tek düzeltme üst sınırı (USD)"],
];
const strong = (p) => p.length >= 12 && /[a-zçğıöşü]/.test(p) && /[A-ZÇĞİÖŞÜ]/.test(p) && /\d/.test(p);

export default function SettingsPage() {
  const { me } = useConsole(); const can = useCan(); const confirm = useConfirm();
  const [factors, setFactors] = useState([]);
  const [pw, setPw] = useState({ a: "", b: "" });
  const [amsg, setAmsg] = useState(null);
  const [settings, setSettings] = useState(null);
  const [smsg, setSmsg] = useState(null);

  useEffect(() => {
    supabase.auth.mfa.listFactors().then(({ data }) => setFactors(data?.all || []));
    if (can("settings.edit")) supabase.rpc("admin_wallet_settings").then(({ data, error }) => error ? setSmsg({ t: "bad", m: errText(error) }) : setSettings(data));
  }, []);

  async function changePw(e) {
    e.preventDefault(); setAmsg(null);
    if (!strong(pw.a)) return setAmsg({ t: "bad", m: "Şifre en az 12 karakter olmalı ve büyük harf, küçük harf ve rakam içermeli." });
    if (pw.a !== pw.b) return setAmsg({ t: "bad", m: "Şifreler aynı değil." });
    const { error } = await supabase.auth.updateUser({ password: pw.a });
    setAmsg(error ? { t: "bad", m: error.message } : { t: "good", m: "Şifre değiştirildi." }); setPw({ a: "", b: "" });
  }
  async function signOutOthers() {
    const { error } = await supabase.auth.signOut({ scope: "others" });
    setAmsg(error ? { t: "bad", m: error.message } : { t: "good", m: "Diğer tüm cihazlardaki oturumlar kapatıldı." });
  }
  async function saveSetting(key, value) {
    setSmsg(null);
    const { data, error } = await supabase.rpc("admin_set_wallet_setting", { p_key: key, p_value: Number(value) });
    if (error) return setSmsg({ t: "bad", m: errText(error) });
    setSettings(data); setSmsg({ t: "good", m: "Ayar kaydedildi ve denetim kaydına yazıldı." });
  }
  async function runExpiry() {
    if (!(await confirm({ title: "Süresi dolan cashback şimdi işlensin mi?", body: "Gece çalışan iş elle başlatılır; süresi dolmuş ve kullanılmamış krediler cüzdanlardan düşülür.", confirmLabel: "Şimdi işle" }))) return;
    const { data, error } = await supabase.rpc("admin_run_cashback_expiry");
    setSmsg(error ? { t: "bad", m: errText(error) } : { t: "good", m: `${data.entries} süresi dolan kayıt işlendi.` });
  }

  return (
    <>
      <PageHead title="Ayarlar" sub="Hesap güvenliği ve (yetkiniz varsa) platform ayarları." />
      <div className="row2">
        <div className="card">
          <h3>Hesabım</h3>
          <dl className="kv">
            <dt>Ad</dt><dd>{me.full_name || "—"}</dd>
            <dt>E-posta</dt><dd>{me.email}</dd>
            <dt>Rol</dt><dd>{me.role_name} <span className="note mono small">{me.role_key}</span></dd>
            <dt>Yetkiler</dt><dd className="note small">{me.permissions.join(", ")}</dd>
            <dt>Oturum zaman aşımı</dt><dd>{IDLE_LIMIT_MS / 60000} dk hareketsizlik</dd>
          </dl>
          <h3 style={{ marginTop: 18 }}>İki adımlı doğrulama</h3>
          {factors.filter((f) => f.status === "verified").map((f) => (
            <p key={f.id} className="note"><span className="pill good">{f.factor_type.toUpperCase()}</span> {f.friendly_name || "Doğrulayıcı"} · eklendi {dt(f.created_at)}</p>
          ))}
          <p className="note small">MFA tüm yöneticiler için zorunludur ve kaldırılamaz. Cihaz değişikliğinde Owner faktörünüzü sıfırlar (Supabase → Authentication → Users).</p>
        </div>
        <div className="card">
          <form onSubmit={changePw}>
            <h3>Şifre değiştir</h3>
            <label>Yeni şifre</label><input className="input" type="password" autoComplete="new-password" required value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} />
            <label>Yeni şifre (tekrar)</label><input className="input" type="password" autoComplete="new-password" required value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} />
            <button className="btn" style={{ marginTop: 12 }}>Şifreyi değiştir</button>
          </form>
          <h3 style={{ marginTop: 18 }}>Oturumlar</h3>
          <button className="btn secondary" onClick={signOutOthers}>Diğer cihazlardaki oturumları kapat</button>
          <Msg m={amsg} />
        </div>
      </div>

      {can("settings.edit") && (
        <div className="card" style={{ marginTop: 14 }}>
          <h3>Cüzdan, cashback ve kademe ayarları</h3>
          {settings && <div className="perm-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "0 18px" }}>
            {SETTINGS.map(([k, label]) => (
              <form key={k} onSubmit={(e) => { e.preventDefault(); saveSetting(k, e.target.v.value); }} style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                <div style={{ flex: 1 }}><label>{label}</label><input className="input" name="v" type="number" step="0.01" min="0" defaultValue={settings[k]} /></div>
                <button className="btn small secondary">Kaydet</button>
              </form>
            ))}
          </div>}
          <button className="btn secondary" style={{ marginTop: 14 }} onClick={runExpiry}>Süresi dolan cashback'i şimdi işle</button>
          <Msg m={smsg} />
        </div>
      )}
      {can(["settings.edit", "calling.manage"]) && <Platform />}
    </>
  );
}

const TZ = ["Europe/Istanbul", "UTC", "Europe/Berlin", "Europe/London", "Asia/Dubai", "Europe/Belgrade"];
function Platform() {
  const { data, error, reload } = useRpc("admin_platform_settings", {});
  const [v, setV] = useState(null);
  const [countries, setCountries] = useState(""); const [max, setMax] = useState("");
  const cur = v || data;
  useEffect(() => { if (cur) { setCountries((cur.calling.calling_blocked_countries || []).join(", ")); setMax(String(cur.calling.calling_max_starts_per_hour)); } }, [cur]);
  if (error) return <div className="card" style={{ marginTop: 14 }}><ErrorBox error={error} onRetry={reload} /></div>;
  if (!cur) return null;
  const c = cur.calling, edit = cur.can_edit_calling;
  const save = async (key, value, ok) => { const r = await act("admin_set_calling_setting", { p_key: key, p_value: value }, ok); if (r) setV(r); };
  const saveTz = async (tz) => { const r = await act("admin_set_platform_setting", { p_key: "report_timezone", p_value: tz }, "Rapor saat dilimi kaydedildi."); if (r) setV(r); };
  return (
    <div className="grid2" style={{ marginTop: 14 }}>
      <div className="card">
        <h3>Ödeme ve raporlama</h3>
        <dl className="kv">
          <dt>Ödeme modu</dt><dd><span className={`pill ${cur.payment_mode === "test" ? "warn" : ""}`}>{cur.payment_mode === "stripe" ? "Stripe" : cur.payment_mode === "test" ? "Test (ödeme alınmaz)" : cur.payment_mode || "—"}</span></dd>
          <dt>Son Stripe ödemesi</dt><dd>{cur.last_stripe_livemode == null ? "—" : cur.last_stripe_livemode === "true" ? <span className="pill good">Canlı anahtar</span> : <span className="pill warn">Test anahtarı</span>}</dd>
          <dt>Rapor saat dilimi</dt><dd>{cur.can_edit_platform
            ? <select className="input" style={{ maxWidth: 220 }} aria-label="Rapor saat dilimi" value={cur.report_timezone} onChange={(e) => saveTz(e.target.value)}>{[...new Set([cur.report_timezone, ...TZ])].map((z) => <option key={z} value={z}>{z}</option>)}</select>
            : cur.report_timezone}</dd>
        </dl>
        <p className="note small" style={{ marginTop: 10 }}>Ödeme modu ve Stripe anahtarı buradan değiştirilemez: anahtarı yalnızca sahibi Supabase → Edge Functions → Secrets'a girer. Gün ve ay sınırları tüm raporlarda bu saat dilimine göre hesaplanır.</p>
      </div>
      <div className="card">
        <h3>Uygulama içi arama</h3>
        <label className="check"><input type="checkbox" checked={!!c.calling_enabled} disabled={!edit} onChange={(e) => save("calling_enabled", e.target.checked, e.target.checked ? "Arama açıldı." : "Arama kapatıldı.")} />Arama özelliği açık</label>
        <form onSubmit={(e) => { e.preventDefault(); save("calling_blocked_countries", countries.split(/[\s,;]+/).filter(Boolean).map((x) => x.toUpperCase()), "Engellenen ülkeler kaydedildi."); }}>
          <label htmlFor="cl-c">Aramanın kapalı olduğu ülkeler (ISO kodları, virgülle)</label>
          <div className="btnrow"><input id="cl-c" className="input" style={{ flex: 1 }} disabled={!edit} value={countries} onChange={(e) => setCountries(e.target.value)} placeholder="AE, …" pattern="[A-Za-z,; ]*" />{edit && <button className="btn small secondary">Kaydet</button>}</div>
        </form>
        <form onSubmit={(e) => { e.preventDefault(); save("calling_max_starts_per_hour", Number(max), "Saatlik arama sınırı kaydedildi."); }}>
          <label htmlFor="cl-m">Kişi başı saatlik arama başlatma sınırı</label>
          <div className="btnrow"><input id="cl-m" className="input" style={{ flex: 1 }} type="number" min="1" max="1000" step="1" required disabled={!edit} value={max} onChange={(e) => setMax(e.target.value)} />{edit && <button className="btn small secondary">Kaydet</button>}</div>
        </form>
        <p className="note small" style={{ marginTop: 10 }}>Çalma süresi: {Number(c.calling_ring_seconds)} sn. BAE (AE) için arama, e&amp;/du ortaklığı veya TDRA onayı alınana kadar kapalı kalmalıdır.{!edit && " Değiştirmek için “Uygulama içi arama ayarları” yetkisi gerekir."}</p>
      </div>
    </div>
  );
}
