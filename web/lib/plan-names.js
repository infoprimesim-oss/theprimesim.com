// Localised names for catalogue plans. The database stores English names such as
// "Turkey · 5 GB · 30 days"; these helpers render them in the visitor's language.
import { COUNTRY_NAMES } from "./countries";
import { REGIONS, destinationOf, destinationToCode, isRegionCode } from "./flags";
import { DEFAULT_LOCALE, formatData, formatDays, regionName } from "./i18n-core";

const REGION_KEY = {
  europe: "europe", asia: "asia", balkans: "balkans", "middle east": "middleEast", caribbean: "caribbean",
  "north america": "northAmerica", "south america": "southAmerica", oceania: "oceania", africa: "africa",
};

/** Country name in the language; English keeps the catalogue spelling ("Turkey"). */
export function countryLabel(code, lang) {
  const c = String(code || "").toUpperCase();
  const en = COUNTRY_NAMES[c] || c;
  return lang === DEFAULT_LOCALE ? en : regionName(c, lang, en);
}

/**
 * Destination of a plan / eSIM name in the language. `tc` is the translator of the "common"
 * namespace (useT("common") or await getT("common")); `countries` the plan's ISO codes if known.
 */
export function destinationLabel(name, lang, tc, countries) {
  const dest = destinationOf(name);
  if (!dest || lang === DEFAULT_LOCALE) return dest;
  const code = destinationToCode(name);
  if (!code || code === "global") return dest;                       // "Global One" is a product name
  if (isRegionCode(code)) {
    const id = code.slice(7), key = REGION_KEY[id];
    const translated = key && tc ? tc(`regions.${key}`) : null;
    if (!translated || translated === `regions.${key}`) return dest;
    return dest.replace(new RegExp(`^${REGIONS[id].label}`, "i"), translated);
  }
  if (Array.isArray(countries) && countries.length === 1) return countryLabel(countries[0], lang);
  return countryLabel(code, lang);
}

/** "Türkei · 5 GB · 30 Tage" from a catalogue row ({ name, data_mb, validity_days, countries }). */
export function planTitle(plan, lang, tc) {
  if (!plan) return "";
  if (lang === DEFAULT_LOCALE && plan.name) return plan.name;
  const parts = [destinationLabel(plan.name, lang, tc, plan.countries)];
  if (plan.data_mb !== undefined) parts.push(formatData(plan.data_mb, lang));
  if (plan.validity_days != null) parts.push(formatDays(plan.validity_days, lang));
  return parts.filter(Boolean).join(" · ");
}

/** Same, when only the stored English name is available (eSIM and order rows). */
export function localizePlanName(name, lang, tc) {
  const s = String(name || "");
  if (!s || lang === DEFAULT_LOCALE) return s;
  const m = s.match(/^(.*?) · (Unlimited|(\d+(?:\.\d+)?)\s*(GB|MB)) · (\d+) days?$/i);
  if (!m) return s.replace(destinationOf(s), destinationLabel(s, lang, tc));
  const mb = /^unlimited$/i.test(m[2]) ? null : Number(m[3]) * (m[4].toUpperCase() === "GB" ? 1024 : 1);
  return [destinationLabel(s, lang, tc), formatData(mb, lang), formatDays(Number(m[5]), lang)].join(" · ");
}

/** English catalogue name for a search term typed in the visitor's language ("Türkei" → "Turkey"). */
export function resolveDestinationSearch(term, lang, tc) {
  const fold = (v) => String(v || "").toLocaleLowerCase(lang).normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  const q = fold(term);
  if (!q || lang === DEFAULT_LOCALE) return null;
  let prefix = null;
  const test = (local, en) => {
    const f = fold(local);
    if (f === q) return en;
    if (!prefix && q.length >= 3 && f.startsWith(q)) prefix = en;
    return null;
  };
  for (const [id, key] of Object.entries(REGION_KEY)) {
    const hit = tc && test(tc(`regions.${key}`), REGIONS[id].label);
    if (hit) return hit;
  }
  for (const code of Object.keys(COUNTRY_NAMES)) {
    const hit = test(regionName(code, lang, ""), COUNTRY_NAMES[code]);
    if (hit) return hit;
  }
  return prefix;
}
