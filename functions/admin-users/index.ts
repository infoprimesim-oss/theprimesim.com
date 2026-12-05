// PrimeSIM admin-users: invite / resend / deactivate / activate admin console users.
// Deploy with verify_jwt = true. Caller must be an active admin with permission users.manage AND an
// MFA-verified session (JWT claim aal = "aal2"). All rules (who may grant which role, last owner,
// no self-change) are enforced again in the database (svc_admin_* functions, migration 030).
// Secrets: none of its own. SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY come from the platform.
// Never log tokens, keys or request bodies.
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const CONSOLE = "https://admin.theprimesim.com";
const ORIGINS = [CONSOLE, "https://primesim-admin.vercel.app"];
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && ORIGINS.includes(origin) ? origin : ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BAN_FOREVER = "876000h"; // ~100 years

// Claims of the (already verified) caller JWT. Only used for "aal"; identity comes from auth.getUser().
function claims(token: string): Record<string, unknown> {
  try {
    const part = token.split(".")[1] ?? "";
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    return JSON.parse(atob(b64));
  } catch {
    return {};
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, origin);

  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  const userDb = createClient(URL_, ANON, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await userDb.auth.getUser(token);
  if (!user) return json({ error: "sign in required" }, 401, origin);
  if (claims(token).aal !== "aal2") return json({ error: "mfa_required" }, 403, origin);

  const svc = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: allowed, error: permErr } = await svc.rpc("svc_admin_has", { p_uid: user.id, p_perm: "users.manage" });
  if (permErr) return json({ error: "permission check failed" }, 500, origin);
  if (allowed !== true) return json({ error: "forbidden" }, 403, origin);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return json({ error: "invalid body" }, 400, origin); }
  const action = String(body.action ?? "");

  try {
    if (action === "invite") {
      const email = String(body.email ?? "").trim().toLowerCase();
      const role = String(body.role_key ?? "").trim();
      const fullName = String(body.full_name ?? "").trim().slice(0, 120);
      if (!EMAIL_RE.test(email)) return json({ error: "invalid_email" }, 400, origin);
      if (!role) return json({ error: "role_required" }, 400, origin);

      const { data: canGrant } = await svc.rpc("svc_admin_can_grant", { p_actor: user.id, p_role: role });
      if (canGrant !== true) return json({ error: "forbidden", detail: "You cannot grant this role." }, 403, origin);

      const { data: found, error: lookErr } = await svc.rpc("svc_admin_lookup_email", { p_email: email });
      if (lookErr) return json({ error: "lookup failed" }, 500, origin);
      if (found?.exists) {
        // Dedicated admin accounts only: an existing customer account is never turned into an admin.
        if (!found.admin_status) return json({ error: "email_in_use", detail: "Bu e-posta bir müşteri hesabında kayıtlı. Yönetici için ayrı (kurumsal) bir e-posta kullanın." }, 409, origin);
        return json({ error: "already_admin", detail: "Bu kişi zaten yönetici. Daveti yeniden göndermek için 'Yeniden gönder' kullanın." }, 409, origin);
      }

      const { data: inv, error: invErr } = await svc.auth.admin.inviteUserByEmail(email, {
        redirectTo: `${CONSOLE}/accept-invite`,
        data: { full_name: fullName || null, account_type: "admin_console" },
      });
      if (invErr || !inv?.user) return json({ error: "invite_failed", detail: invErr?.message ?? "no user" }, 502, origin);

      const { error: regErr } = await svc.rpc("svc_admin_register", {
        p_user_id: inv.user.id, p_role_key: role, p_full_name: fullName || null, p_actor: user.id,
      });
      if (regErr) {
        // Do not leave a dangling, role-less invited user able to accept the invite.
        await svc.auth.admin.updateUserById(inv.user.id, { ban_duration: BAN_FOREVER });
        return json({ error: regErr.message }, 400, origin);
      }
      return json({ ok: true, user_id: inv.user.id, email }, 200, origin);
    }

    const target = String(body.user_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(target)) return json({ error: "user_id required" }, 400, origin);
    if (target === user.id) return json({ error: "cannot_change_self" }, 400, origin);

    if (action === "resend") {
      const { data: t } = await svc.auth.admin.getUserById(target);
      const u = t?.user;
      if (!u?.email) return json({ error: "not found" }, 404, origin);
      const { data: st } = await svc.rpc("svc_admin_lookup_email", { p_email: u.email });
      if (!st?.admin_status) return json({ error: "not an admin user" }, 404, origin);
      if (st.confirmed) return json({ error: "already_accepted", detail: "Davet kabul edilmiş. Şifre sıfırlama için kişi giriş ekranındaki bağlantıyı kullanmalı." }, 409, origin);
      const { error } = await svc.auth.admin.inviteUserByEmail(u.email, { redirectTo: `${CONSOLE}/accept-invite` });
      if (error) return json({ error: "invite_failed", detail: error.message }, 502, origin);
      await svc.rpc("svc_admin_log", { p_action: "admin_user_invite_resent", p_input: { user_id: target }, p_actor: user.id });
      return json({ ok: true }, 200, origin);
    }

    if (action === "deactivate" || action === "activate") {
      const active = action === "activate";
      // Database first (enforces owner / last-owner / grant rules); then block or unblock sign-in.
      const { error } = await svc.rpc("svc_admin_set_active", { p_user_id: target, p_active: active, p_actor: user.id });
      if (error) return json({ error: error.message, detail: (error as { details?: string }).details }, 400, origin);
      // A banned user cannot sign in or refresh a session, so open sessions die at the next token refresh
      // (max. JWT expiry, default 1 h); every admin RPC already refuses the user immediately (active = false).
      const { error: banErr } = await svc.auth.admin.updateUserById(target, { ban_duration: active ? "none" : BAN_FOREVER });
      return json({ ok: true, active, signed_out: !active && !banErr, ban_error: banErr ? "ban failed" : undefined }, 200, origin);
    }

    return json({ error: "unknown action" }, 400, origin);
  } catch (e) {
    console.error("admin-users error", action, e instanceof Error ? e.message : "unknown");
    return json({ error: "admin-users error" }, 500, origin);
  }
});
