"use client";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import SocialButtons, { consumeAuthErrorFromUrl } from "../../components/SocialButtons";

export default function Login() {
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  // Social sign-in errors come back in the URL (forwarded here from /admin when there is no session).
  useEffect(() => {
    const authErr = consumeAuthErrorFromUrl("tr");
    if (authErr) setMsg({ t: "bad", m: authErr });
  }, []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const fn = mode === "signin" ? supabase.auth.signInWithPassword : supabase.auth.signUp;
    const { error } = await fn.call(supabase.auth, { email, password });
    setBusy(false);
    if (error) return setMsg({ t: "bad", m: error.message });
    if (mode === "signup") return setMsg({ t: "good", m: "Hesap oluşturuldu. Yönetici yetkisi verildikten sonra giriş yapabilirsiniz." });
    window.location.href = "/admin";
  }

  return (
    <div className="center">
      <form className="card" style={{ width: "100%", maxWidth: 380 }} onSubmit={submit}>
        <div style={{ textAlign: "center", marginBottom: 12 }}><img src="/logo.png" alt="PrimeSIM" width={96} /></div>
        <h2 style={{ textAlign: "center" }}>{mode === "signin" ? "Yönetim paneli girişi" : "Hesap oluştur"}</h2>
        {mode === "signin" && (
          <SocialButtons lang="tr" redirectTo={() => `${window.location.origin}/admin`}
            onError={(m) => setMsg(m ? { t: "bad", m } : null)} />
        )}
        <label>E-posta</label>
        <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        <label>Şifre</label>
        <input className="input" type="password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "signin" ? "current-password" : "new-password"} />
        <button className="btn" style={{ width: "100%", justifyContent: "center", marginTop: 16 }} disabled={busy}>
          {busy ? "Lütfen bekleyin…" : mode === "signin" ? "Giriş yap" : "Kayıt ol"}
        </button>
        {msg && <p className={`pill ${msg.t}`} style={{ marginTop: 12, display: "block" }}>{msg.m}</p>}
        <p className="note" style={{ textAlign: "center", marginTop: 14 }}>
          {mode === "signin" ? <a href="#" onClick={() => setMode("signup")}>İlk kez mi? Hesap oluştur</a>
            : <a href="#" onClick={() => setMode("signin")}>Zaten hesabım var</a>}
        </p>
      </form>
    </div>
  );
}
