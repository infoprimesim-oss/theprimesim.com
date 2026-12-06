"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { IDLE_LIMIT_MS, idleExpired, signOut, touch } from "../../lib/session";
import { NAV, visibleNav, firstAllowed, allowed } from "../../lib/nav";
import { ConsoleCtx } from "../../components/Console";
import Icon from "../../components/Icon";
import { ToastHost, ConfirmProvider } from "../../components/ui";

const ACTIVITY = ["mousedown", "keydown", "scroll", "touchstart", "mousemove"];

export default function ConsoleLayout({ children }) {
  const path = usePathname();
  const [me, setMe] = useState(null);
  const [fail, setFail] = useState(null);
  const [open, setOpen] = useState(false);
  const lastWrite = useRef(0);

  // Guard: session → not idle → active admin → aal2 (MFA). Anything else leaves the console.
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return (window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`);
      if (idleExpired()) return signOut("timeout");
      const { data, error } = await supabase.rpc("admin_me");
      if (error) return setFail(error.message);
      if (!data?.is_admin) {
        await supabase.auth.signOut({ scope: "local" });
        return (window.location.href = `/login?reason=${data?.reason === "deactivated" ? "deactivated" : "signed_out"}`);
      }
      if (!data.aal_ok) return (window.location.href = `/mfa?next=${encodeURIComponent(window.location.pathname)}`);
      touch();
      setMe(data);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") window.location.href = "/login"; });
    return () => sub.subscription.unsubscribe();
  }, []);

  // 30-minute inactivity timeout, shared across tabs through localStorage.
  useEffect(() => {
    if (!me) return;
    const onAct = () => { const now = Date.now(); if (now - lastWrite.current > 15000) { lastWrite.current = now; touch(); } };
    ACTIVITY.forEach((ev) => window.addEventListener(ev, onAct, { passive: true }));
    const timer = setInterval(() => { if (idleExpired()) signOut("timeout"); }, 20000);
    return () => { ACTIVITY.forEach((ev) => window.removeEventListener(ev, onAct)); clearInterval(timer); };
  }, [me]);

  const perms = useMemo(() => me?.permissions || [], [me]);
  const nav = useMemo(() => visibleNav(perms), [perms]);
  const current = NAV.flatMap((g) => g.items).find((i) => i.href === path) || NAV.flatMap((g) => g.items).find((i) => i.href !== "/" && path.startsWith(i.href));

  // Home without dashboard permission → first screen the role allows.
  useEffect(() => {
    if (me && path === "/" && !allowed(perms, ["dashboard.view"])) window.location.replace(firstAllowed(perms));
  }, [me, path, perms]);
  useEffect(() => setOpen(false), [path]);

  if (fail) return <div className="center"><div className="card"><h2>Konsol yüklenemedi</h2><p className="note">{fail}</p>
    <button className="btn secondary" onClick={() => signOut()}>Çıkış</button></div></div>;
  if (!me) return <div className="center">Yükleniyor…</div>;

  const initials = (me.full_name || me.email || "?").split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join("");
  return (
    <ConsoleCtx.Provider value={{ me, perms }}>
      <div className={`shell${open ? " open" : ""}`}>
        <aside className="side" aria-label="Ana menü">
          <div className="side-brand"><img src="/logo.png" alt="" /><div><b>PrimeSIM</b><span>YÖNETİM KONSOLU</span></div></div>
          <nav>
            {nav.map((g) => (
              <div key={g.group}>
                <div className="grp">{g.group}</div>
                {g.items.map((i) => {
                  const active = i.href === "/" ? path === "/" : path.startsWith(i.href);
                  return <a key={i.href} href={i.href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}><Icon name={i.icon} />{i.label}</a>;
                })}
              </div>
            ))}
          </nav>
          <div className="side-foot">Oturum {IDLE_LIMIT_MS / 60000} dk hareketsizlikte kapanır.</div>
        </aside>
        <div className="scrim" onClick={() => setOpen(false)} />
        <div className="body">
          <header className="top">
            <button className="iconbtn menu-btn" aria-label="Menüyü aç" onClick={() => setOpen(!open)}><Icon name="menu" /></button>
            <div className="crumb">{current?.label || "Konsol"}</div>
            {process.env.NEXT_PUBLIC_ENV_BADGE && <span className="env">{process.env.NEXT_PUBLIC_ENV_BADGE}</span>}
            <div className="who">
              <div className="meta"><b>{me.full_name || me.email}</b><span>{me.role_name}</span></div>
              <div className="avatar" title={`${me.email} · ${me.role_name}`}>{initials}</div>
              <button className="iconbtn" title="Çıkış yap" aria-label="Çıkış yap" onClick={() => signOut("signed_out")}><Icon name="logout" /></button>
            </div>
          </header>
          <main className="main"><ConfirmProvider>{children}</ConfirmProvider></main>
          <ToastHost />
        </div>
      </div>
    </ConsoleCtx.Provider>
  );
}
