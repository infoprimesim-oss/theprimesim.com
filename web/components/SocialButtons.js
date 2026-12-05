"use client";
import { useState } from "react";
import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "../lib/supabase";

// Social sign-in (Supabase Auth OAuth). Provider client IDs / secrets live ONLY in
// Supabase → Authentication → Providers; see docs/auth-providers.md.

const TEXT = {
  en: {
    cta: (name) => `Continue with ${name}`,
    notEnabled: "This sign-in option is being activated — please use e-mail for now.",
    cancelled: "Sign-in was cancelled. You can try again or use e-mail.",
    failed: "We couldn't sign you in with that option. Please try again or use e-mail.",
    or: "or",
  },
  tr: {
    cta: (name) => `${name} ile devam et`,
    notEnabled: "Bu giriş seçeneği etkinleştiriliyor — şimdilik lütfen e-posta ile giriş yapın.",
    cancelled: "Giriş iptal edildi. Tekrar deneyebilir ya da e-posta kullanabilirsiniz.",
    failed: "Bu seçenekle giriş yapılamadı. Lütfen tekrar deneyin ya da e-posta kullanın.",
    or: "veya",
  },
};

const GoogleLogo = () => (
  <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

const AppleLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
  </svg>
);

const LinkedInLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
  </svg>
);

const FacebookLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <circle cx="12" cy="12" r="12" fill="#fff" />
    <path fill="#1877F2" d="M16.671 15.469 17.203 12h-3.328V9.75c0-.949.465-1.875 1.956-1.875h1.513V4.922s-1.374-.235-2.686-.235c-2.741 0-4.533 1.662-4.533 4.669V12H7.078v3.469h3.047v8.385a12.09 12.09 0 0 0 3.75 0v-8.385h2.796z" />
  </svg>
);

export const PROVIDERS = [
  { id: "google", name: "Google", cls: "google", Logo: GoogleLogo },
  { id: "apple", name: "Apple", cls: "apple", Logo: AppleLogo },
  { id: "linkedin_oidc", name: "LinkedIn", cls: "linkedin", Logo: LinkedInLogo },
  { id: "facebook", name: "Facebook", cls: "facebook", Logo: FacebookLogo },
];

// Public Supabase Auth settings ({ external: { google: true, apple: false, ... } }).
// signInWithOAuth does not call the API — it just navigates to /authorize, where a disabled
// provider shows a raw JSON error on supabase.co. So we check first and stay on our page.
let settingsPromise = null;
function enabledProviders() {
  if (!settingsPromise) {
    settingsPromise = fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_PUBLISHABLE_KEY } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.external || null)
      .catch(() => null);
  }
  return settingsPromise;
}

const NOT_ENABLED_RE = /provider is not enabled|unsupported provider|provider.*disabled/i;

// Maps a raw Supabase / provider error to a friendly message.
export function friendlyAuthError(raw, lang = "en") {
  const t = TEXT[lang] || TEXT.en;
  const s = String(raw || "");
  if (NOT_ENABLED_RE.test(s)) return t.notEnabled;
  if (/access_denied|cancel|denied/i.test(s)) return t.cancelled;
  return t.failed;
}

// Reads `error` / `error_code` / `error_description` that Supabase (or the provider) appends to
// the redirect URL in the query or the hash. Removes them from the address bar while keeping other
// parameters such as ?next= and ?ref=. Returns a friendly message or null.
export function consumeAuthErrorFromUrl(lang = "en") {
  if (typeof window === "undefined") return null;
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const keys = ["error", "error_code", "error_description"];
  const pick = (k) => url.searchParams.get(k) || hash.get(k);
  if (!keys.some(pick)) return null;
  const raw = [pick("error"), pick("error_code"), pick("error_description")].filter(Boolean).join(" ");
  keys.forEach((k) => { url.searchParams.delete(k); hash.delete(k); });
  const h = hash.toString();
  window.history.replaceState(window.history.state, "", url.pathname + url.search + (h ? `#${h}` : ""));
  return friendlyAuthError(raw, lang);
}

/**
 * Props:
 *  - redirectTo: absolute URL Supabase returns to (must be in Auth → URL Configuration allow list)
 *  - lang: "en" | "tr"
 *  - onError(message): show a friendly message in the host page
 */
export default function SocialButtons({ redirectTo, lang = "en", onError }) {
  const t = TEXT[lang] || TEXT.en;
  const [busy, setBusy] = useState(null);

  async function go(provider) {
    setBusy(provider);
    onError?.(null);
    const enabled = await enabledProviders();
    if (enabled && enabled[provider] === false) {
      setBusy(null);
      return onError?.(t.notEnabled);
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: typeof redirectTo === "function" ? redirectTo() : redirectTo },
    });
    if (error) {
      setBusy(null);
      onError?.(friendlyAuthError(error.message, lang));
    }
    // On success the browser navigates away to the provider.
  }

  return (
    <>
      <div className="social">
        {PROVIDERS.map(({ id, name, cls, Logo }) => (
          <button key={id} type="button" className={`social-btn ${cls}`} onClick={() => go(id)}
            disabled={!!busy} aria-busy={busy === id} aria-label={t.cta(name)}>
            <Logo />
            <span>{t.cta(name)}</span>
          </button>
        ))}
      </div>
      <div className="divider" role="separator">{t.or}</div>
    </>
  );
}
