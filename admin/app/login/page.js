"use client";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { afterSignIn, idleExpired, signOut } from "../../lib/session";
import AuthCard from "../../components/AuthCard";
import { Msg } from "../../components/Console";

const REASONS = {
  timeout: "30 dakika işlem yapılmadığı için oturum kapatıldı. Lütfen yeniden giriş yapın.",
  signed_out: "Oturum kapatıldı.",
  deactivated: "Bu yönetici hesabı devre dışı bırakıldı.",
};

// E-mail + password only. No social sign-in, no self sign-up: admins are invited (Users screen).
export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [next, setNext] = useState("/");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (REASONS[q.get("reason")]) setMsg({ t: "warn", m: REASONS[q.get("reason")] });
    setNext(q.get("next") || "/");
    // Already signed in (and not idle) → continue to MFA / console.
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return;
      if (idleExpired()) return signOut("timeout");
      try { await afterSignIn(q.get("next") || "/"); } catch (e) { setMsg({ t: "bad", m: e.message }); }
    });
  }, []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) { setBusy(false); return setMsg({ t: "bad", m: error.message === "Invalid login credentials" ? "E-posta veya şifre hatalı." : error.message }); }
    try { await afterSignIn(next); } catch (x) { setBusy(false); setMsg({ t: "bad", m: x.message }); }
  }

  async function forgot(e) {
    e.preventDefault();
    if (!email.trim()) return setMsg({ t: "warn", m: "Önce e-posta adresinizi yazın." });
    await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/accept-invite` });
    setMsg({ t: "good", m: "Bu adres bir yönetici hesabıysa şifre yenileme bağlantısı gönderildi." });
  }

  return (
    <AuthCard title="Yönetici girişi" sub="İki adımlı doğrulama (TOTP) zorunludur.">
      <form onSubmit={submit}>
        <label htmlFor="email">E-posta</label>
        <input id="email" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoFocus />
        <label htmlFor="pw">Şifre</label>
        <input id="pw" className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        <button className="btn wide" disabled={busy}>{busy ? "Kontrol ediliyor…" : "Giriş yap"}</button>
      </form>
      <Msg m={msg} />
      <p className="note small" style={{ marginTop: 14, textAlign: "center" }}><a href="#" onClick={forgot}>Şifremi unuttum</a></p>
    </AuthCard>
  );
}
