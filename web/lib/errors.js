// Turns raw Supabase / network error messages into a sentence in the visitor's language.
// `tc` is the translator of the "common" namespace. Unknown messages keep the original detail in
// brackets so support can still identify the cause.
export function errorText(e, tc) {
  const raw = typeof e === "string" ? e : e?.message || String(e || "");
  if (/rate limit|too many|only request this after|over_email_send_rate_limit/i.test(raw)) return tc("error.rateLimit");
  if (/failed to fetch|networkerror|network request failed|load failed|timeout/i.test(raw)) return tc("error.network");
  if (/jwt expired|not authenticated|not_authenticated|invalid jwt|session.*(expired|missing)|refresh token/i.test(raw)) return tc("error.session");
  return raw ? `${tc("error.generic")} (${raw})` : tc("error.generic");
}
