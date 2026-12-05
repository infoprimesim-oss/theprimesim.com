"use client";
import { useEffect, useState } from "react";
import { supabase, INITIAL_HASH } from "../../lib/supabase";
import { touch } from "../../lib/session";
import AuthCard from "../../components/AuthCard";
import { Msg } from "../../components/Console";

// Landing page of the invite e-mail (and of "forgot password"): set a password, then enrol MFA.
const strong = (p) => p.length >= 12 && /[a-zçğıöşü]/.test(p) && /[A-ZÇĞİÖŞÜ]/.test(p) && /\d/.test(p);

export default function AcceptInvite() {
  const [state, setState] = useState({ step: "loading" });   // loading | form | error
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const h = new URLSearchParams(INITIAL_HASH.replace(/^#/, "") || window.location.search.slice(1));
      if (h.get("error")) {
        const expired = h.get("error_code") === "otp_expired";
        return setState({ step: "error", m: expired ? "Bağlantının süresi dolmuş veya daha önce kullanılmış. Owner'dan daveti yeniden göndermesini isteyin." : (h.get("error_description") || "Bağlantı geçersiz.") });
      }
      const { data } = await supabase.auth.getSession();
      if (!data.session) return setState({ step: "error", m: "Geçerli bir davet bağlantısı bulunamadı. E-postadaki bağlantıyı yeniden açın." });
      const { data: me } = await supabase.rpc("admin_me");
      if (!me?.is_admin) {
        await supabase.auth.signOut({ scope: "local" });
        return setState({ step: "error", m: "Bu hesap yönetim paneline erişemez." });
      }
      // Password reset of an admin who already has MFA: verify the TOTP code first, then set the password.
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.nextLevel === "aal2" && aal?.currentLevel !== "aal2") {
        window.location.href = `/mfa?next=${encodeURIComponent("/accept-invite?type=" + (h.get("type") || "recovery"))}`;
        return;
      }
      setState({ step: "form", email: me.email, name: me.full_name, type: h.get("type") });
    })();
  }, []);

  async function save(e) {
    e.preventDefault(); setMsg(null);
    if (!strong(pw)) return setMsg({ t: "bad", m: "Şifre en az 12 karakter olmalı ve büyük harf, küçük harf ve rakam içermeli." });
    if (pw !== pw2) return setMsg({ t: "bad", m: "Şifreler aynı değil." });
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setMsg({ t: "bad", m: error.message });
    touch();
    window.location.href = "/mfa";   // already aal2 (reset case) → /mfa forwards straight to the console
  }

  if (state.step === "error") return <AuthCard title="Davet"><Msg m={{ t: "bad", m: state.m }} /><p className="note" style={{ marginTop: 12 }}><a href="/login">Giriş sayfası</a></p></AuthCard>;
  if (state.step === "loading") return <AuthCard title="Davet" sub="Bağlantı kontrol ediliyor…" />;
  return (
    <AuthCard title={state.type === "recovery" ? "Yeni şifre belirleyin" : "Hesabınızı etkinleştirin"}
      sub={`${state.name ? state.name + " · " : ""}${state.email}. Sonraki adımda iki adımlı doğrulamayı kuracaksınız.`}>
      <form onSubmit={save}>
        <label htmlFor="pw">Şifre (en az 12 karakter, büyük/küçük harf ve rakam)</label>
        <input id="pw" className="input" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
        <label htmlFor="pw2">Şifre (tekrar)</label>
        <input id="pw2" className="input" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} />
        <button className="btn wide" disabled={busy}>{busy ? "Kaydediliyor…" : "Şifreyi kaydet ve devam et"}</button>
      </form>
      <Msg m={msg} />
    </AuthCard>
  );
}
