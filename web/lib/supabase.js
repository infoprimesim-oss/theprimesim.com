import { createClient } from "@supabase/supabase-js";

// Public (publishable) credentials only. Data access is enforced by Row Level Security.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://lqcoqzqagdejxwnywaxq.supabase.co";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_Vm0qYA1pZUNOkKLbe4A1yw_vYPB34d4";

export const SUPABASE_URL = url;
export const SUPABASE_PUBLISHABLE_KEY = key;

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
});

export const money = (v) =>
  v == null ? "—" : "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (v) => (v == null ? "—" : Number(v).toLocaleString("tr-TR"));
