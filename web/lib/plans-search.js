// Destination search for /plans (browser only): by name in any site language, ISO code, or a
// familiar alias such as a city ("dubai" → United Arab Emirates) or abbreviation ("abd" → United States).
import { COUNTRY_NAMES } from "./countries";
import { REGIONS } from "./regions";
import { intlLocale } from "./plans";

const LANGS = ["en", "tr", "ar", "es", "it", "de", "fr", "ru", "ja", "zh", "sr", "sq"];

// Cities, abbreviations and everyday names that country-name data does not contain. "|"-separated.
const PLACE_ALIASES = {
  TR: "turkey|turkiye|istanbul|antalya|ankara|izmir|bodrum|kapadokya|cappadocia|стамбул|анталья|اسطنبول|伊斯坦布尔",
  US: "usa|us|america|states|abd|amerika|new york|los angeles|miami|las vegas|hawaii|сша|америка|أمريكا|امريكا|eeuu",
  GB: "uk|great britain|britain|england|scotland|wales|london|ingiltere|britanya|londra|англия|лондон|بريطانيا|انجلترا|لندن|inglaterra|angleterre|inghilterra|engleska|angli",
  AE: "uae|emirates|dubai|abu dhabi|sharjah|bae|дубай|оаэ|الامارات|دبي|ابوظبي|迪拜|ドバイ",
  SA: "ksa|saudi|mecca|makkah|mekke|medina|medine|jeddah|cidde|riyadh|riyad|umrah|umre|hajj|hac|مكة|المدينة|جدة|الرياض|عمرة|حج|мекка",
  EG: "cairo|kahire|sharm el sheikh|sharm|hurghada|misir|каир|хургада|шарм|القاهرة|شرم الشيخ|الغردقة",
  DE: "deutschland|berlin|munich|munchen|frankfurt|берлин",
  FR: "paris|nice|lyon|париж|باريس|巴黎|パリ",
  IT: "rome|roma|milan|milano|venice|venezia|florence|рим|روما",
  ES: "madrid|barcelona|ibiza|mallorca|canary islands|tenerife|барселона",
  JP: "tokyo|osaka|kyoto|nippon|токио|طوكيو|东京|東京",
  TH: "bangkok|phuket|pattaya|chiang mai|бангкок|пхукет|بانكوك|曼谷",
  RS: "belgrade|beograd|novi sad|белград",
  XK: "kosova|kosove|pristina|prishtina|prizren",
  AL: "tirana|tirane|durres|sarande|shqiperi|shqiperia",
  BA: "bosnia|bosna|sarajevo|saraybosna|mostar|bih",
  MK: "macedonia|makedonya|makedonija|skopje|uskup|ohrid",
  GR: "athens|atina|santorini|mykonos|crete|thessaloniki|selanik|hellas|афины",
  ME: "podgorica|budva|kotor|crna gora", HR: "zagreb|dubrovnik|split|hrvatska", BG: "sofia|sofya", RO: "bucharest|bukres",
  NL: "holland|amsterdam|hollanda|голландия|амстердам", BE: "brussels|bruksel", CH: "zurich|geneva|cenevre|schweiz|suisse",
  AT: "vienna|wien|viyana|вена", PT: "lisbon|lisboa|lizbon|porto", CZ: "prague|prag|praha|czechia|czech republic|прага",
  HU: "budapest|budapeste", PL: "warsaw|varsova|krakow|polska", IE: "dublin", SE: "stockholm", NO: "oslo", DK: "copenhagen|kopenhag", FI: "helsinki",
  RU: "moscow|moskova|st petersburg|москва|موسكو", UA: "kyiv|kiev|киев", GE: "tbilisi|tiflis|batumi|batum|тбилиси", AZ: "baku|баку|باكو",
  CY: "larnaca|limassol|paphos|kibris", MT: "valletta", IL: "tel aviv|jerusalem", JO: "amman|petra|urdun", QA: "doha|الدوحة", KW: "kuveyt",
  BH: "manama|bahreyn", OM: "muscat|maskat|umman", IQ: "baghdad|bagdat|erbil", IR: "tehran|tahran", LB: "beirut|beyrut",
  MA: "marrakech|marakes|casablanca|kazablanka|fas|maroc|مراكش", TN: "tunis|tunus", DZ: "algiers|cezayir",
  CN: "beijing|shanghai|pekin|пекин|шанхай|北京|上海", HK: "hong kong|hongkong|гонконг", MO: "macau|macao|makao", TW: "taipei|tayvan",
  KR: "korea|south korea|seoul|kore|сеул|首尔|ソウル", SG: "singapur", ID: "bali|jakarta|бали|بالي|巴厘岛", MY: "kuala lumpur|كوالالمبور",
  VN: "vietnam|hanoi|ho chi minh|saigon|da nang", IN: "delhi|mumbai|goa", PH: "manila|cebu", LK: "colombo", MV: "male|maldivler",
  PK: "karachi|lahore|islamabad", BD: "dhaka", UZ: "tashkent|taskent|samarkand|semerkant", KZ: "almaty|astana", KG: "bishkek|biskek",
  CA: "toronto|vancouver|montreal", MX: "cancun|mexico city", BR: "rio|rio de janeiro|sao paulo|brasil", AR: "buenos aires",
  AU: "sydney|melbourne", NZ: "auckland", ZA: "cape town|johannesburg", KE: "nairobi", TZ: "zanzibar", DO: "punta cana", CU: "havana",
  CI: "ivory coast", MM: "burma", LA: "laos", MD: "moldova", SY: "syria", VE: "venezuela", BO: "bolivia",
};

/** Comparison form for search: lower case, no accents, any script. */
export function foldQuery(s) {
  return String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/ı/g, "i").replace(/ß/g, "ss").replace(/[’'`.]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const names = {};
function namesFor(lang, style) {
  const key = `${lang}|${style}`;
  if (!(key in names)) { try { names[key] = new Intl.DisplayNames([intlLocale(lang)], { type: "region", style }); } catch { names[key] = null; } }
  return names[key];
}
const cache = new Map();
/** Every searchable form of a country: its names in the 12 site languages (long and short) and its aliases. */
export function countryTokens(code) {
  if (cache.has(code)) return cache.get(code);
  const out = new Set([foldQuery(COUNTRY_NAMES[code])]);
  for (const lang of LANGS) for (const style of ["long", "short"]) {
    try { const n = namesFor(lang, style)?.of(code); if (n && n !== code) out.add(foldQuery(n)); } catch { /* unknown code */ }
  }
  for (const a of (PLACE_ALIASES[code] || "").split("|")) if (a) out.add(foldQuery(a));
  out.delete("");
  const list = [...out];
  cache.set(code, list);
  return list;
}

function score(tokens, q) {
  let best = 0;
  for (const t of tokens) {
    if (t === q) return 90;
    if (t.startsWith(q)) best = Math.max(best, 70);
    else if (q.length >= 2 && t.includes(` ${q}`)) best = Math.max(best, 60);
    else if (q.length >= 3 && t.includes(q)) best = Math.max(best, 40);
  }
  return best;
}

/**
 * Filters a listing ({ local, regional, global }) by a query.
 * Returns the same three lists, best match first. Packages that match only because they cover a
 * matching country carry `via` (that country's ISO code) so the card can say "includes Germany".
 */
export function searchListing(listing, query) {
  const q = foldQuery(query);
  if (!q) return null;
  const countryScore = new Map();
  const scoreOf = (code) => {
    if (!countryScore.has(code)) countryScore.set(code, (q.length === 2 && code.toLowerCase() === q ? 100 : 0) || score(countryTokens(code), q));
    return countryScore.get(code);
  };
  const rank = (list) => list.sort((a, b) => b.score - a.score || a.pos - b.pos).map(({ item, via }) => (via ? { ...item, via } : item));

  const local = [];
  listing.local.forEach((d, pos) => {
    const s = Math.max(score([foldQuery(d.name)], q), d.code ? scoreOf(d.code) : 0);
    if (s) local.push({ item: d, score: s, pos });
  });
  const packages = (list) => {
    const out = [];
    list.forEach((d, pos) => {
      const own = score([foldQuery(d.name), ...String(REGIONS[d.regionKey]?.aliases || "").split("|").map(foldQuery).filter(Boolean)], q);
      let via = null, cover = 0;
      if (!own) for (const c of d.countries || []) { const s = scoreOf(c); if (s >= 70 && s > cover) { cover = s; via = c; } }
      if (own || via) out.push({ item: d, score: own || 30, pos, via });
    });
    return rank(out);
  };
  return { local: rank(local), regional: packages(listing.regional), global: packages(listing.global) };
}
