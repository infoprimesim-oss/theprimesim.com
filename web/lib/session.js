import { supabase } from "./supabase";
import { getLocaleFromPath, localePath } from "./i18n-core";

// Returns the session or sends the visitor to sign in, coming back to the current page afterwards.
export async function requireSession() {
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session;
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  window.location.href = `${localePath("/account", getLocaleFromPath(window.location.pathname))}?next=${next}`;
  return null;
}

export async function callFn(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body: { ...body, origin: window.location.origin } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context?.json(); if (j?.error) msg = j.error; } catch {}
    throw new Error(msg);
  }
  return data;
}
