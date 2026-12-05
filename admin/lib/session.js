import { supabase } from "./supabase";

export const IDLE_LIMIT_MS = 30 * 60 * 1000;          // 30 min inactivity → sign out
const LAST_KEY = "ps-admin-last-activity";

export const touch = () => { try { localStorage.setItem(LAST_KEY, String(Date.now())); } catch {} };
export const lastActivity = () => { try { return Number(localStorage.getItem(LAST_KEY) || 0); } catch { return 0; } };
export const idleExpired = () => { const t = lastActivity(); return t > 0 && Date.now() - t > IDLE_LIMIT_MS; };

export async function signOut(reason) {
  try { localStorage.removeItem(LAST_KEY); } catch {}
  await supabase.auth.signOut({ scope: "local" });
  window.location.href = "/login" + (reason ? `?reason=${encodeURIComponent(reason)}` : "");
}

// Edge function call with the admin's JWT; returns data or throws with the server's error text.
export async function callFn(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body: { ...body, origin: window.location.origin } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context?.json(); if (j?.error) msg = j.detail ? `${j.error}: ${j.detail}` : j.error; } catch {}
    throw new Error(msg);
  }
  return data;
}

// Where to go after sign-in: MFA step if the session is not aal2 yet.
export async function afterSignIn(next) {
  const { data: me, error } = await supabase.rpc("admin_me");
  if (error) throw error;
  if (!me?.is_admin) {
    await supabase.auth.signOut({ scope: "local" });
    const why = me?.reason === "deactivated" ? "Bu yönetici hesabı devre dışı bırakılmış." : "Bu hesap yönetim paneline erişemez. Yalnızca davet edilen yönetici hesapları giriş yapabilir.";
    throw new Error(why);
  }
  touch();
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  window.location.href = me.aal_ok ? safeNext : `/mfa?next=${encodeURIComponent(safeNext)}`;
}
