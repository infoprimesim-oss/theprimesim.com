"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "../../lib/supabase";

const NAV = [
  ["/admin", "Genel bakış"],
  ["/admin/support", "Destek"],
  ["/admin/import", "Veri aktar"],
  ["/admin/partners", "Partnerler ve hak ediş"],
  ["/admin/wallet", "Cüzdan ve kampanya"],
];

export default function AdminLayout({ children }) {
  const path = usePathname();
  const [state, setState] = useState({ ready: false, email: null, admin: false });

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        // Keep OAuth error details (error / error_description) so /login can show a friendly message.
        const carry = /(^|[?#&])error(_code|_description)?=/.test(window.location.search + window.location.hash);
        window.location.href = "/login" + (carry ? window.location.search + window.location.hash : "");
        return;
      }
      const { data } = await supabase.from("platform_admins").select("user_id").eq("user_id", session.user.id).maybeSingle();
      setState({ ready: true, email: session.user.email, admin: !!data });
    })();
  }, []);

  if (!state.ready) return <div className="center note">Yükleniyor…</div>;
  if (!state.admin) return (
    <div className="center"><div className="card" style={{ maxWidth: 440 }}>
      <h2>Yetki bekleniyor</h2>
      <p className="note">{state.email} hesabı oluşturuldu, ancak henüz yönetici yetkisi verilmedi. Yetki verildikten sonra sayfayı yenileyin.</p>
      <button className="btn secondary" onClick={() => supabase.auth.signOut().then(() => (window.location.href = "/login"))}>Çıkış</button>
    </div></div>
  );

  return (
    <div className="shell">
      <aside className="side">
        <div className="logo"><img src="/logo.png" alt="PrimeSIM" /></div>
        {NAV.map(([href, label]) => (
          <a key={href} href={href} className={path === href ? "active" : ""}>{label}</a>
        ))}
        <a href="/" target="_blank">Vitrini aç ↗</a>
        <div className="who">{state.email}<br />
          <a href="#" style={{ padding: 0, display: "inline" }} onClick={() => supabase.auth.signOut().then(() => (window.location.href = "/login"))}>Çıkış yap</a>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
