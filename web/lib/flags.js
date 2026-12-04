import { COUNTRY_NAMES } from "./countries";

// Region plans. `sample` = representative member flags, used when the row carries no
// country list (e.g. eSIM rows, or the "Europe" plan whose countries array is empty).
export const REGIONS = {
  europe: { label: "Europe", sample: ["FR", "DE", "IT"] },
  asia: { label: "Asia", sample: ["JP", "TH", "SG"] },
  balkans: { label: "Balkans", sample: ["AL", "BA", "ME"] },
  "middle east": { label: "Middle East", sample: ["AE", "SA", "QA"] },
  caribbean: { label: "Caribbean", sample: ["JM", "BS", "DO"] },
  "north america": { label: "North America", sample: ["US", "CA", "MX"] },
  "south america": { label: "South America", sample: ["BR", "AR", "CL"] },
  oceania: { label: "Oceania", sample: ["AU", "NZ", "FJ"] },
  africa: { label: "Africa", sample: ["ZA", "EG", "KE"] },
};
const GLOBAL_NAMES = ["global one", "global", "world", "worldwide"];

// Destinations without a flag of their own (no ISO code / no flag in flag-icons).
const NO_FLAG = new Set(["northern cyprus", "trnc", "turkish republic of northern cyprus"]);

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/&/g, " and ").replace(/[’'`.]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const ALIASES = {
  "turkey": "TR", "turkiye": "TR", "usa": "US", "us": "US", "united states": "US", "united states of america": "US", "america": "US",
  "uk": "GB", "united kingdom": "GB", "great britain": "GB", "britain": "GB", "england": "GB", "scotland": "GB", "wales": "GB",
  "uae": "AE", "dubai": "AE", "kosovo": "XK", "ivory coast": "CI", "cote divoire": "CI",
  "democratic republic of the congo": "CD", "dr congo": "CD", "drc": "CD", "congo kinshasa": "CD", "congo the democratic republic of the": "CD",
  "republic of the congo": "CG", "congo": "CG", "congo brazzaville": "CG",
  "south korea": "KR", "korea": "KR", "korea republic of": "KR", "north korea": "KP", "korea democratic peoples republic of": "KP",
  "russia": "RU", "russian federation": "RU", "vietnam": "VN", "viet nam": "VN", "laos": "LA", "lao peoples democratic republic": "LA",
  "iran": "IR", "iran islamic republic of": "IR", "syria": "SY", "syrian arab republic": "SY",
  "moldova": "MD", "moldova republic of": "MD", "tanzania": "TZ", "tanzania united republic of": "TZ",
  "bolivia": "BO", "bolivia plurinational state of": "BO", "venezuela": "VE", "venezuela bolivarian republic of": "VE",
  "taiwan": "TW", "taiwan province of china": "TW", "macau": "MO", "macao": "MO", "hong kong": "HK",
  "czech republic": "CZ", "czechia": "CZ", "macedonia": "MK", "north macedonia": "MK", "palestine": "PS", "palestine state of": "PS",
  "brunei": "BN", "cape verde": "CV", "cabo verde": "CV", "swaziland": "SZ", "eswatini": "SZ", "east timor": "TL", "timor leste": "TL",
  "vatican": "VA", "vatican city": "VA", "holy see": "VA", "micronesia": "FM", "micronesia federated states of": "FM",
  "reunion": "RE", "reunion islands": "RE", "reunion island": "RE", "curacao": "CW", "aland islands": "AX", "saint martin": "MF",
  "st martin": "MF", "sint maarten": "SX", "st lucia": "LC", "st kitts and nevis": "KN", "st vincent and the grenadines": "VC",
  "bonaire": "BQ", "the bahamas": "BS", "the gambia": "GM", "the netherlands": "NL", "holland": "NL", "burma": "MM",
  "us virgin islands": "VI", "british virgin islands": "VG", "virgin islands british": "VG", "virgin islands us": "VI",
  "falkland islands malvinas": "FK", "canary islands": "ES", "sri lanka": "LK",
};

const NAME_TO_CODE = (() => {
  const m = {};
  for (const [code, name] of Object.entries(COUNTRY_NAMES)) m[norm(name)] = code;
  for (const [k, v] of Object.entries(ALIASES)) m[norm(k)] = v;
  return m;
})();

/** "Turkey · 5 GB · 30 days" -> "Turkey". Also copes with legacy names like "Turkey 5 GB / 30 gün". */
export function destinationOf(planName) {
  const s = String(planName || "").trim();
  if (s.includes(" · ")) return s.split(" · ")[0].trim();
  return s.replace(/\s+(\d+(\.\d+)?\s*(GB|MB)|Unlimited)\b.*$/i, "").trim();
}

/**
 * Destination name -> ISO alpha-2 code ("TR", "XK"…), a region marker ("region:europe"),
 * "global" for worldwide plans, or null when there is no flag (e.g. "Northern Cyprus", unknown).
 */
export function destinationToCode(name) {
  const n = norm(destinationOf(name));
  if (!n || NO_FLAG.has(n)) return null;
  if (GLOBAL_NAMES.includes(n)) return "global";
  for (const key of Object.keys(REGIONS)) if (n === key || n.startsWith(key + " ")) return `region:${key}`;
  if (NAME_TO_CODE[n]) return NAME_TO_CODE[n];
  const noParen = norm(destinationOf(name).replace(/\(.*?\)/g, ""));
  if (NAME_TO_CODE[noParen]) return NAME_TO_CODE[noParen];
  if (/^[a-z]{2}$/.test(n) && COUNTRY_NAMES[n.toUpperCase()]) return n.toUpperCase();
  return null;
}

export const isRegionCode = (c) => typeof c === "string" && c.startsWith("region:");
export const regionOf = (c) => (isRegionCode(c) ? REGIONS[c.slice(7)] : null);
export const hasFlag = (code) => typeof code === "string" && /^[A-Z]{2}$/.test(code) && code in COUNTRY_NAMES;
export const countryName = (code) => COUNTRY_NAMES[String(code || "").toUpperCase()] || code;
