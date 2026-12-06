#!/usr/bin/env node
// i18n checks.  node scripts/i18n-check.mjs            → dictionaries only
//               node scripts/i18n-check.mjs http://localhost:3100   → also checks the running site
// 1. Every locales/<ns>/<lang>.json has the keys of en.json with the same {placeholders} / <tags>.
// 2. Server HTML: <html lang dir> per language, and no known English UI words left on /tr pages.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "locales");
const LANGS = ["en", "tr", "ar", "es", "it", "de", "fr", "ru", "ja", "zh", "sr", "sq"];
const HTML_LANG = { zh: "zh-Hans", sr: "sr-Latn" };
// Keys that are English-only by design (binding legal text) and plural forms a language may not need.
const OPTIONAL = [/^legal:(privacyBody|refundBody)\./, /_(zero|one|two|few|many)$/];
let errors = 0, warnings = 0;
const fail = (m) => { errors++; console.error("✗ " + m); };
const warn = (m) => { warnings++; console.warn("! " + m); };

const flatten = (o, p = "", out = {}) => {
  if (typeof o === "string") out[p] = o;
  else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) flatten(v, p ? `${p}.${k}` : k, out);
  return out;
};
const marks = (s) => [...String(s).matchAll(/\{(\w+)\}|<\/?(\w+)>/g)].map((m) => m[0]).sort().join(" ");

for (const ns of fs.readdirSync(ROOT).filter((d) => fs.statSync(path.join(ROOT, d)).isDirectory())) {
  const file = (l) => path.join(ROOT, ns, `${l}.json`);
  if (!fs.existsSync(file("en"))) { fail(`${ns}: en.json missing`); continue; }
  const en = flatten(JSON.parse(fs.readFileSync(file("en"), "utf8")));
  for (const l of LANGS.slice(1)) {
    if (!fs.existsSync(file(l))) { warn(`${ns}/${l}.json missing (falls back to English)`); continue; }
    const d = flatten(JSON.parse(fs.readFileSync(file(l), "utf8")));
    const missing = Object.keys(en).filter((k) => !(k in d) && !OPTIONAL.some((re) => re.test(`${ns}:${k}`)));
    if (missing.length) fail(`${ns}/${l}: ${missing.length} missing keys: ${missing.slice(0, 5).join(", ")}`);
    for (const k of Object.keys(d)) {
      const article = ns === "help" && k.startsWith("articles.");   // free text: "<SM-DP+ address>" is not a tag
      if (k in en && !article && marks(en[k]) !== marks(d[k])) fail(`${ns}/${l}: ${k} placeholders/tags differ from English`);
      if (!(k in en) && !/_(zero|one|two|few|many|other)$/.test(k)) warn(`${ns}/${l}: extra key ${k}`);
      if (d[k] === en[k] && en[k].length > 24 && !/^legal$/.test(ns) && !/\.(href|type)$/.test(k) && !en[k].includes("@")) warn(`${ns}/${l}: ${k} is identical to English`);
    }
  }
}

const base = process.argv[2];
if (base) {
  const get = async (p) => (await fetch(base + p, { headers: { "user-agent": "i18n-check (bot)" }, redirect: "manual" }));
  for (const [p, lang, dir] of [["/", "en", "ltr"], ["/tr", "tr", "ltr"], ["/ar", "ar", "rtl"], ["/de/help", "de", "ltr"], ["/ja/account", "ja", "ltr"],
    ...LANGS.slice(1).map((l) => [`/${l}/help/what-is-esim`, l, l === "ar" ? "rtl" : "ltr"])]) {
    const r = await get(p); const html = await r.text();
    const tag = html.match(/<html[^>]*>/)?.[0] || "";
    const want = HTML_LANG[lang] || lang;
    if (r.status !== 200 || !tag.includes(`lang="${want}"`) || !tag.includes(`dir="${dir}"`)) fail(`${p}: status ${r.status}, ${tag} (want lang=${want} dir=${dir})`);
  }
  // English UI words that must not survive on Turkish pages. Brand and product terms are fine.
  const WORDS = ["Sign in", "Sign up", "Sign out", "Plans", "Help", "Wallet", "Account", "My eSIMs", "Calls", "Loading", "Buy", "Search", "Language",
    "Terms", "Privacy", "Refund", "Support", "Unlimited", "days", "For business", "Top up", "Balance", "Send", "Apply", "Back", "Browse", "Home",
    "Learn more", "Contact", "Email us", "Related articles", "Page not found", "Popular", "Pause", "Play", "Last updated", "Data we collect", "Not covered"];
  const visible = (html) => html
    .replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<(\w+)[^>]*\slang="en"[^>]*>[\s\S]*?<\/\1>/g, " ")          // binding English legal text, native language names
    .replace(/<[^>]*?(?:aria-label|title|alt|placeholder|content)="([^"]*)"[^>]*>/g, " $1 ").replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&#x27;/g, "'");
  for (const p of ["/tr", "/tr/help", "/tr/help/install-iphone", "/tr/account", "/tr/buy", "/tr/order", "/tr/esims", "/tr/wallet", "/tr/support", "/tr/calls", "/tr/terms", "/tr/privacy", "/tr/refund", "/tr/nope"]) {
    const r = await get(p); const text = visible(await r.text());
    const left = WORDS.filter((w) => new RegExp(`(^|[^\\p{L}])${w}([^\\p{L}]|$)`, "u").test(text));
    if (left.length) fail(`${p}: English left in Turkish page: ${left.join(", ")}`);
    const title = (await (await get(p)).text()).match(/<title>([^<]*)<\/title>/)?.[1] || "";
    if (!title) fail(`${p}: no <title>`);
  }
  const red = async (p, h, want) => { const r = await fetch(base + p, { headers: h, redirect: "manual" }); const loc = (r.headers.get("location") || "").replace(/^https?:\/\/[^/]+/, ""); if (loc !== want) fail(`${p} → "${loc}" (${r.status}), expected "${want}"`); };
  const human = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/130", accept: "text/html" };
  await red("/help?lang=tr", {}, "/tr/help");
  await red("/en/help", {}, "/help");
  await red("/buy?p=1", { ...human, "accept-language": "de-DE,de;q=0.9,en;q=0.8" }, "/de/buy?p=1");
  await red("/", { ...human, cookie: "ps_lang=ar", "accept-language": "de" }, "/ar");
  await red("/", { ...human, cookie: "ps_lang=en", "accept-language": "de" }, "");
  await red("/", { "user-agent": "Googlebot/2.1", accept: "text/html", "accept-language": "de" }, "");
  const sm = await (await get("/sitemap.xml")).text();
  if (!sm.includes("https://theprimesim.com/ar/help") || !sm.includes('hreflang="zh-Hans"')) fail("sitemap.xml lacks locale URLs / hreflang");
  const home = await (await get("/de/help")).text();
  if (!/rel="canonical" href="https:\/\/theprimesim\.com\/de\/help"/.test(home) || !/hrefLang="tr" href="https:\/\/theprimesim\.com\/tr\/help"/i.test(home)) fail("/de/help lacks canonical / hreflang");
}
console.log(errors ? `\n${errors} error(s), ${warnings} warning(s)` : `OK (${warnings} warning(s))`);
process.exit(errors ? 1 : 0);
