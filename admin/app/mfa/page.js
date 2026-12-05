"use client";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { idleExpired, signOut, touch } from "../../lib/session";
import AuthCard from "../../components/AuthCard";
import { Msg } from "../../components/Console";

// Mandatory TOTP: first sign-in enrols an authenticator (QR), later sign-ins verify a 6-digit code.
export default function Mfa() {
  const [state, setState] = useState({ step: "loading" });   // loading | enroll | verify
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) return (window.location.href = "/login");
      if (idleExpired()) return signOut("timeout");
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.currentLevel === "aal2") return go();
      const { data: f, error } = await supabase.auth.mfa.listFactors();
      if (error) return setMsg({ t: "bad", m: error.message });
      const verified = (f?.totp || []).find((x) => x.status === "verified");
      if (verified) return setState({ step: "verify", factorId: verified.id });
      // Clean up half-finished enrolments, then start a new one.
      for (const x of f?.all || []) if (x.factor_type === "totp" && x.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: x.id });
      const { data: en, error: enErr } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `PrimeSIM Admin ${new Date().toISOString().slice(0, 10)}` });
      if (enErr) return setMsg({ t: "bad", m: enErr.message });
      setState({ step: "enroll", factorId: en.id, qr: en.totp.qr_code, secret: en.totp.secret });
    })();
  }, []);

  function go() {
    touch();
    const n = new URLSearchParams(window.location.search).get("next") || "/";
    window.location.href = n.startsWith("/") && !n.startsWith("//") ? n : "/";
  }

  async function verify(e) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: state.factorId, code: code.replace(/\s/g, "") });
    setBusy(false);
    if (error) { setCode(""); return setMsg({ t: "bad", m: "Kod doğrulanamadı. Uygulamadaki güncel 6 haneli kodu girin." }); }
    go();
  }

  return (
    <AuthCard title={state.step === "enroll" ? "İki adımlı doğrulamayı kurun" : "Doğrulama kodu"}
      sub={state.step === "enroll" ? "Google Authenticator, Microsoft Authenticator, 1Password vb. ile QR kodu tarayın, ardından 6 haneli kodu girin."
        : state.step === "verify" ? "Doğrulama uygulamanızdaki 6 haneli kodu girin." : "Hazırlanıyor…"}>
      {state.step === "enroll" && (
        <>
          <img className="qr" src={state.qr} alt="TOTP QR kodu" />
          <details><summary>QR okutamıyor musunuz? Anahtarı elle girin</summary><p className="mono" style={{ wordBreak: "break-all" }}>{state.secret}</p></details>
        </>
      )}
      {state.step !== "loading" && (
        <form onSubmit={verify}>
          <label htmlFor="code">6 haneli kod</label>
          <input id="code" className="input code-input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required
            value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
          <button className="btn wide" disabled={busy}>{busy ? "Doğrulanıyor…" : "Doğrula"}</button>
        </form>
      )}
      <Msg m={msg} />
      <p className="note small" style={{ marginTop: 14, textAlign: "center" }}>
        <a href="#" onClick={(e) => { e.preventDefault(); signOut("signed_out"); }}>Farklı hesapla giriş yap</a>
        {state.step === "verify" && <><br />Cihazınızı kaybettiyseniz Owner'dan MFA sıfırlaması isteyin.</>}
      </p>
    </AuthCard>
  );
}
