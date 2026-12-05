// Locale routing (Next.js 16 "proxy", formerly middleware).
//
//   /plans            English (un-prefixed)
//   /tr/plans         Turkish — REWRITTEN to /plans, so page files stay where they are; the language
//                     travels in the x-ps-lang request header (read by app/layout.js via lib/i18n-server.js)
//   /en/plans         308 → /plans
//   /help?lang=tr     301 → /tr/help   (old links)
//
// First visit on an un-prefixed URL: humans are redirected (307) to their language — cookie ps_lang
// first, then Accept-Language. Bots, link previews and non-browser clients are never redirected, so
// every URL always returns the same language to crawlers (hreflang + sitemap list the alternatives).
import { NextResponse } from "next/server";
import {
  DEFAULT_LOCALE, LANG_COOKIE, LANG_HEADER, PATH_HEADER,
  isLocale, localeInfo, localePath, matchAcceptLanguage, stripLocale,
} from "./lib/i18n-core";

const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|facebot|whatsapp|telegram|twitter|linkedin|pinterest|discord|slack|embedly|quora|vkshare|skype|lighthouse|pagespeed|headless|gtmetrix|pingdom|uptime|monitor|scan|fetch|curl|wget|python|http-?client|axios|okhttp|go-http|java\/|ruby|perl|libwww|postman|insomnia/i;
const ONE_YEAR = 60 * 60 * 24 * 365;

function isHuman(request) {
  if (request.method !== "GET") return false;
  const ua = request.headers.get("user-agent") || "";
  if (!ua || BOT_RE.test(ua) || !/mozilla|opera/i.test(ua)) return false;
  return (request.headers.get("accept") || "").includes("text/html");
}

const remember = (res, lang) => {
  res.cookies.set(LANG_COOKIE, lang, { path: "/", maxAge: ONE_YEAR, sameSite: "lax" });
  return res;
};

function redirect(request, pathname, status, { dropLang = false } = {}) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  if (dropLang) url.searchParams.delete("lang");
  const res = NextResponse.redirect(url, status);
  res.headers.set("Cache-Control", "private, no-store");
  res.headers.set("Vary", "Cookie, Accept-Language, User-Agent");
  return res;
}

export function proxy(request) {
  const { pathname, searchParams } = request.nextUrl;
  const seg = pathname.split("/")[1] || "";
  const prefixed = isLocale(seg);
  const bare = stripLocale(pathname);
  const human = isHuman(request);
  const cookie = request.cookies.get(LANG_COOKIE)?.value;

  // Old ?lang= links (help centre, home page) → locale prefix.
  if (searchParams.has("lang")) {
    const q = String(searchParams.get("lang") || "").toLowerCase();
    const lang = isLocale(q) ? q : prefixed ? seg : DEFAULT_LOCALE;
    return remember(redirect(request, localePath(bare, lang), 301, { dropLang: true }), lang);
  }

  // English is un-prefixed: /en/... is only an alias.
  if (seg === DEFAULT_LOCALE) return remember(redirect(request, localePath(bare, DEFAULT_LOCALE), 308), DEFAULT_LOCALE);

  const lang = prefixed ? seg : DEFAULT_LOCALE;

  // First visit / un-prefixed link: send people to their language.
  if (!prefixed && human) {
    const wanted = isLocale(cookie) ? cookie : matchAcceptLanguage(request.headers.get("accept-language"));
    if (wanted && wanted !== DEFAULT_LOCALE) {
      const res = redirect(request, localePath(bare, wanted), 307);
      return isLocale(cookie) ? res : remember(res, wanted);
    }
  }

  const headers = new Headers(request.headers);
  headers.set(LANG_HEADER, lang);
  headers.set(PATH_HEADER, bare);

  let res;
  if (prefixed) {
    const url = request.nextUrl.clone();
    url.pathname = bare;
    res = NextResponse.rewrite(url, { request: { headers } });
  } else {
    res = NextResponse.next({ request: { headers } });
  }
  res.headers.set("Content-Language", localeInfo(lang).hreflang);
  // The URL is the source of truth: remember the language people are reading.
  if (human && cookie !== lang && (prefixed || !isLocale(cookie))) remember(res, lang);
  return res;
}

export const config = {
  // Pages only: skip API routes, Next internals and anything with a file extension (logo.png, robots.txt …).
  matcher: ["/((?!api/|_next/|.*\\.[a-zA-Z0-9]+$).*)"],
};
