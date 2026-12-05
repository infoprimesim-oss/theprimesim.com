import { createClient } from "@supabase/supabase-js";

// Public (publishable) credentials only. Every admin action is checked in the database
// (active admin + permission + MFA aal2; migration 030).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://lqcoqzqagdejxwnywaxq.supabase.co";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_Vm0qYA1pZUNOkKLbe4A1yw_vYPB34d4";

// Invite / recovery links arrive with tokens or an error in the URL hash; supabase-js clears the hash
// while it signs the user in, so keep a copy for /accept-invite.
export const INITIAL_HASH = typeof window !== "undefined" ? window.location.hash : "";

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "ps-admin-auth" },
});

export const money = (v) =>
  v == null ? "—" : "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (v) => (v == null ? "—" : Number(v).toLocaleString("tr-TR"));
export const dt = (v) => (v ? new Date(v).toLocaleString("tr-TR") : "—");
export const d = (v) => (v ? new Date(v).toLocaleDateString("tr-TR") : "—");
export const errText = (e) => {
  if (!e) return "";
  const m = { forbidden: "Bu işlem için yetkiniz yok.", mfa_required: "İki adımlı doğrulama gerekli. Lütfen yeniden doğrulayın." };
  return [m[e.message] || e.message, e.details].filter(Boolean).join(" — ");
};
