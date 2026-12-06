import { COUNTRIES } from "./countries-data";

export { COUNTRIES };
export const COUNTRY_CODES = Object.keys(COUNTRIES);

let tr = null;
try { tr = new Intl.DisplayNames(["tr"], { type: "region" }); } catch {}

export const countryEn = (code) => COUNTRIES[code]?.[0] || code;
export const countryRegion = (code) => COUNTRIES[code]?.[1] || null;
// Turkish name for the console; falls back to English, then to the code.
export function countryTr(code) {
  try { const n = tr?.of(code); if (n && n !== code) return n; } catch {}
  return countryEn(code);
}
// Names of a country in the storefront languages (used by "Adları otomatik doldur").
export function countryNames(code, langs) {
  const out = {};
  for (const l of langs) {
    if (l === "en") { out.en = countryEn(code); continue; }
    try {
      const n = new Intl.DisplayNames([l], { type: "region", style: ["HK", "MO", "PS"].includes(code) ? "short" : "long" }).of(code);
      if (n && n !== code) out[l] = n;
    } catch {}
  }
  return out;
}
const fold = (s) => String(s || "").toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i");
export const countryMatches = (code, q) => {
  const s = fold(q).trim();
  return !s || code.toLowerCase() === s || fold(countryTr(code)).includes(s) || fold(countryEn(code)).includes(s);
};
