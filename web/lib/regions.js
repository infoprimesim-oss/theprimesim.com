// Region taxonomy of the plans catalogue (/plans): keys, display order, icons, sample flags,
// search aliases and a tolerant mapping from a catalogue destination to a region key.
//
// The catalogue may carry an explicit `region_key` column; when it does, that value wins.
// Otherwise the key is derived here: first from the destination name (the text before " · "
// in the plan name, e.g. "Middle East" → mena), then from the countries the package covers.
// Pure data + functions, safe to import from server and client code.

/** Region keys the catalogue uses (same values as the `region_key` column). */
export const REGION_KEYS = [
  "europe", "asia", "mena", "balkans", "africa", "latin_america", "north_america",
  "south_america", "caribbean", "oceania", "gcc", "central_asia", "global",
];

/** Order of the region chips on the Regional tab. */
export const REGION_ORDER = REGION_KEYS;

/** Bucket for regional packages no rule could place. Shown as a chip only when it is not empty. */
export const OTHER_REGION = "other";

const ring = (n, R, r) => Array.from({ length: n }, (_, i) => {
  const a = (i * 2 * Math.PI) / n;
  const cx = +(12 + R * Math.sin(a)).toFixed(2), cy = +(12 - R * Math.cos(a)).toFixed(2);
  return `M${+(cx - r).toFixed(2)} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
}).join("");
const wave = (y) => `M2.5 ${y}q2.375-2.6 4.75 0t4.75 0 4.75 0 4.75 0`;

/**
 * key → { icon, sample, members, names, aliases }
 *  icon     line icon on a 24×24 grid: `stroke` paths are outlined, `fill` paths are filled
 *  sample   three well-known member flags, used when a package lists no countries
 *  members  ISO 3166-1 alpha-2 codes used only to *infer* a region from a package's country list
 *           (never shown as coverage — coverage always comes from the catalogue row)
 *  names    destination names that mean exactly this region (their display name is translated)
 *  aliases  extra search terms in the site's languages, "|"-separated
 */
export const REGIONS = {
  europe: {
    icon: { fill: [ring(12, 8.2, 1.15)] },
    sample: ["FR", "DE", "IT"],
    members: "AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM TR UA VA XK",
    names: ["europe"],
    aliases: "europe|europa|avrupa|evropa|европа|أوروبا|اوروبا|欧洲|ヨーロッパ|evrope|europë|eu|schengen",
  },
  asia: {
    icon: { stroke: ["M3 5.5c3 1.5 15 1.5 18 0", "M5 10h14", "M7.5 6.6V20.5", "M16.5 6.6V20.5", "M12 6.6V10"] },
    sample: ["JP", "TH", "SG"],
    members: "AF BD BN BT CN HK ID IN JP KG KH KP KR KZ LA LK MM MN MO MV MY NP PH PK SG TH TJ TL TM TW UZ VN",
    names: ["asia"],
    aliases: "asia|asya|asien|asie|азия|آسيا|اسيا|亚洲|アジア|azija|azi|apac|asean",
  },
  mena: {
    icon: { stroke: ["M17 3.8a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4z", "M2.5 19.5c2.4-4.6 5.2-6.4 8-4.4 1 .7 1.9 1.8 2.6 3", "M11.2 15.8c2.2-2.9 5.4-3.2 7.8-.3.8 1 1.5 2.2 2.5 4", "M2.5 19.5h19"] },
    sample: ["AE", "SA", "EG"],
    members: "AE BH DZ EG IL IQ IR JO KW LB LY MA OM PS QA SA SY TN TR YE",
    names: ["mena", "middle east and north africa", "middle east north africa"],
    aliases: "mena|middle east|north africa|orta doğu|ortadoğu|kuzey afrika|nahost|naher osten|moyen-orient|oriente medio|medio oriente|ближний восток|северная африка|الشرق الأوسط|شمال أفريقيا|中东|北非|中東|bliski istok|lindja e mesme",
  },
  balkans: {
    icon: { stroke: ["M2.5 19.5L9 7.5l4.2 7.2 2.3-3.4 6 8.2z", "M7.1 11l1.9 1.5 1.8-1.7"] },
    sample: ["RS", "AL", "BA"],
    members: "AL BA BG GR HR ME MK RO RS SI XK",
    names: ["balkans", "balkan", "the balkans", "western balkans"],
    aliases: "balkans|balkan|balkanlar|balcanes|balcani|balkane|балканы|балкан|البلقان|巴尔干|バルカン|ballkan|ballkani",
  },
  africa: {
    icon: { stroke: ["M2.5 9.4c2-2.9 5.5-4.4 9.5-4.4s7.5 1.5 9.5 4.4c-2.5 1.2-6 1.8-9.5 1.8s-7-.6-9.5-1.8z", "M12 20v-5.5", "M12 14.5l-4-3.5", "M12 14.5l4-3.5", "M12 14.5v-3.3", "M6.5 20h11"] },
    sample: ["ZA", "KE", "NG"],
    members: "AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW",
    names: ["africa"],
    aliases: "africa|afrika|afrique|áfrica|африка|أفريقيا|افريقيا|非洲|アフリカ|afrikë",
  },
  latin_america: {
    icon: { stroke: ["M2.5 20h19", "M4.5 20v-4h15v4", "M7 16v-4h10v4", "M9.5 12V8h5v4", "M11 8V5.8h2V8"] },
    sample: ["MX", "BR", "AR"],
    members: "AR BO BR BZ CL CO CR CU DO EC GF GT GY HN MX NI PA PE PR PY SR SV UY VE",
    names: ["latin america", "latam"],
    aliases: "latin america|latam|latin amerika|lateinamerika|amérique latine|américa latina|america latina|латинская америка|أمريكا اللاتينية|拉丁美洲|ラテンアメリカ|latinska amerika|amerika latine|central america|orta amerika",
  },
  north_america: {
    icon: { stroke: ["M2.5 20.5h19", "M4.5 20.5v-8h4v8", "M8.5 20.5V7.6L12 5l3.5 2.6v12.9", "M12 5V2.5", "M15.5 20.5v-10h4v10"] },
    sample: ["US", "CA", "MX"],
    members: "BM BZ CA CR GL GT HN MX NI PA PM SV US",
    names: ["north america", "northern america"],
    aliases: "north america|kuzey amerika|nordamerika|amérique du nord|norteamérica|américa del norte|nord america|северная америка|أمريكا الشمالية|北美|北美洲|北アメリカ|severna amerika|amerika e veriut",
  },
  south_america: {
    icon: { stroke: ["M5 19C5 10.7 10.7 5 19 5c0 8.3-5.7 14-14 14z", "M5 19l9-9", "M9.6 14.4V10.9", "M9.6 14.4h3.5"] },
    sample: ["BR", "AR", "CL"],
    members: "AR BO BR CL CO EC FK GF GY PE PY SR UY VE",
    names: ["south america"],
    aliases: "south america|güney amerika|südamerika|amérique du sud|sudamérica|américa del sur|sud america|южная америка|أمريكا الجنوبية|南美|南美洲|南アメリカ|južna amerika|amerika e jugut",
  },
  caribbean: {
    icon: { stroke: ["M10.5 20.5c.2-4.2 1.2-7.6 3-10.5", "M13.5 10c-1.8-2.6-4.6-3.2-7.5-2", "M13.5 10c.2-3 2-4.9 5-5.5", "M13.5 10c2.6-1.4 5.2-.9 7 1.2", "M13.5 10c-2.6.4-4.3 2-4.8 4.6", "M4 20.5h16"] },
    sample: ["JM", "BS", "DO"],
    members: "AG AI AW BB BL BM BQ BS CU CW DM DO GD GP HT JM KN KY LC MF MQ MS PR SX TC TT VC VG VI",
    names: ["caribbean", "the caribbean", "caribbean islands"],
    aliases: "caribbean|karayipler|karayip|karibik|caraïbes|caribe|caraibi|карибы|карибский|الكاريبي|加勒比|カリブ|karibi",
  },
  oceania: {
    icon: { stroke: [wave(8), wave(12.5), wave(17)] },
    sample: ["AU", "NZ", "FJ"],
    members: "AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PW SB TK TO TV VU WF WS",
    names: ["oceania"],
    aliases: "oceania|okyanusya|ozeanien|océanie|oceanía|океания|أوقيانوسيا|大洋洲|オセアニア|okeanija|oqeani|pacific",
  },
  gcc: {
    icon: { stroke: ["M12 2.5V6", "M10.2 20.5V9.5L12 6l1.8 3.5v11", "M6.5 20.5V14l3.7-2.5", "M17.5 20.5V14l-3.7-2.5", "M3.5 20.5h17"] },
    sample: ["AE", "SA", "QA"],
    members: "AE BH KW OM QA SA",
    names: ["gcc", "gulf", "the gulf", "gulf countries", "gulf states", "gulf gcc"],
    aliases: "gcc|gulf|körfez|kik|golfstaaten|golfe|golfo|персидский залив|залив|الخليج|دول الخليج|海湾|湾岸|zaliv|gjiri",
  },
  central_asia: {
    icon: { stroke: ["M3.5 20.5h17", "M5 20.5V14h14v6.5", "M4 14c1.2-4.2 4.3-6.5 8-6.5s6.8 2.3 8 6.5z", "M12 7.5v-2", "M10.3 20.5v-4h3.4v4"] },
    sample: ["KZ", "UZ", "KG"],
    members: "KG KZ TJ TM UZ",
    names: ["central asia"],
    aliases: "central asia|orta asya|zentralasien|asie centrale|asia central|asia centrale|центральная азия|средняя азия|آسيا الوسطى|中亚|中央アジア|centralna azija|azia qendrore",
  },
  global: {
    icon: { stroke: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M12 3c2.7 2.6 4 5.6 4 9s-1.3 6.4-4 9c-2.7-2.6-4-5.6-4-9s1.3-6.4 4-9z", "M3.6 9h16.8", "M3.6 15h16.8"] },
    sample: ["US", "GB", "TR"],
    members: "",
    names: ["global", "world", "worldwide"],
    aliases: "global|world|worldwide|küresel|dünya|weltweit|welt|mondial|monde|mundial|mundo|mondiale|mondo|весь мир|глобальный|عالمي|العالم|全球|世界|グローバル|svet|globalno|botë",
  },
  [OTHER_REGION]: {
    icon: { stroke: ["M12 21c-4-4.2-6-7.5-6-10.2a6 6 0 1 1 12 0c0 2.7-2 6-6 10.2z", "M12 13.2a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z"] },
    sample: [],
    members: "",
    names: [],
    aliases: "",
  },
};

/** Lower-case, accent-free, punctuation-free form used to compare destination names. */
export function foldName(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i").replace(/ß/g, "ss")
    .replace(/&/g, " and ").replace(/[’'`.]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

// Ordered: the first rule that matches wins, so narrower regions come before wider ones
// ("Central Asia" before "Asia", "Middle East and Africa" before "Africa", "Australasia" before "Asia").
const NAME_RULES = [
  ["global", /\b(global|world|worldwide|international)\b/],
  ["central_asia", /\b(central asia|orta asya|silk road)\b/],
  ["gcc", /\b(gcc|gulf|khaleej|korfez|arabian peninsula)\b/],
  ["mena", /\b(mena|middle east|mideast|north africa|orta dogu|ortadogu|kuzey afrika|levant|maghreb|arab world|arab countries)\b/],
  ["balkans", /\bbalkan/],
  ["latin_america", /\b(latin america|latam|latin amerika|central america|orta amerika|mesoamerica)\b/],
  ["caribbean", /\b(caribbean|karayip|antilles|west indies)/],
  ["north_america", /\b(north america|northern america|kuzey amerika|usa canada|us canada|usa and canada|us and canada|canada and usa|usa mexico|usa canada mexico|nafta|usmca)\b/],
  ["south_america", /\b(south america|guney amerika|andes|andean|mercosur)\b/],
  ["oceania", /\b(oceania|okyanusya|australasia|australia and new zealand|australia new zealand|anz|pacific islands|south pacific)\b/],
  ["africa", /\b(africa|afrika|sub saharan)\b/],
  ["europe", /\beurop|^euro|\b(eu|avrupa|eurozone|schengen|scandinavia|nordic|nordics|benelux|baltic|baltics|iberia|dach|british isles|uk and ireland|alps|mediterranean)\b/],
  ["asia", /asia|\b(asya|apac|asean|far east|uzak dogu|indochina|greater china)\b/],
  ["oceania", /\bpacific\b/],
];

/** Region key suggested by a destination name alone ("Balkans 5 Countries" → "balkans"), or null. */
export function regionFromName(name) {
  const n = foldName(name);
  if (!n) return null;
  for (const [key, rule] of NAME_RULES) if (rule.test(n)) return key;
  return null;
}

const MEMBERS = Object.fromEntries(
  Object.entries(REGIONS).map(([key, r]) => [key, new Set(r.members ? r.members.split(" ") : [])]),
);

/** Region key suggested by the countries a package covers, or null. */
export function regionFromCountries(countries) {
  const codes = [...new Set((countries || []).map((c) => String(c || "").toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))];
  if (codes.length < 2) return null;
  let best = null;
  for (const key of REGION_KEYS) {
    const set = MEMBERS[key];
    if (!set.size) continue;
    const share = codes.filter((c) => set.has(c)).length / codes.length;
    // Nearly all covered countries belong to the region; among several such regions the smallest
    // (most specific) wins: five Balkan countries are "balkans", not "europe".
    if (share >= 0.8 && (!best || best.share < 0.8 || set.size < best.size)) best = { key, share, size: set.size };
    else if (share >= 0.6 && (!best || (best.share < 0.8 && share > best.share))) best = { key, share, size: set.size };
  }
  if (best) return best.key;
  return codes.length >= 60 ? "global" : null;
}

const cleanKey = (v) => {
  const k = String(v || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return /^[a-z][a-z0-9_]{1,31}$/.test(k) ? k : null;
};

/**
 * Region key of a destination.
 *   regionKey  value of the optional `region_key` column (wins when present)
 *   type       "local" | "regional" | "global"
 *   name       destination name (text before " · ")
 *   countries  ISO alpha-2 codes the package covers
 * Returns { key, via } where via is "column" | "type" | "name" | "countries" | "none".
 */
export function resolveRegion({ regionKey, type, name, countries } = {}) {
  const explicit = cleanKey(regionKey);
  if (explicit) return { key: explicit, via: "column" };
  if (type === "global") return { key: "global", via: "type" };
  const byName = regionFromName(name);
  if (byName) return { key: byName, via: "name" };
  const byCountries = regionFromCountries(countries);
  if (byCountries) return { key: byCountries, via: "countries" };
  return { key: null, via: "none" };
}

const NAME_KEYS = (() => {
  const m = { "middle east": "name_middle_east", "the middle east": "name_middle_east" };
  for (const key of REGION_KEYS) for (const n of REGIONS[key].names) m[n] = `region_${key}`;
  return m;
})();

/**
 * Translation key (plans dictionary) for a destination whose name *is* a region name
 * ("Europe" → "region_europe", "Middle East" → "name_middle_east"). Brand names such as
 * "Global One" return null and are shown as they are.
 */
export function regionNameKey(name) {
  // "Europe+" or "Balkans 5" are product variants, not the plain region name: leave them as they are.
  if (/[0-9+]/.test(String(name || ""))) return null;
  return NAME_KEYS[foldName(name)] || null;
}

/** Sort position of a region key: known keys in REGION_ORDER, unknown column values next, "other" last. */
export function regionRank(key) {
  if (key === OTHER_REGION || !key) return 999;
  const i = REGION_ORDER.indexOf(key);
  return i === -1 ? 500 : i;
}

export const regionInfo = (key) => REGIONS[key] || REGIONS[OTHER_REGION];

/** "latin_america" → "Latin america": last-resort label for a column value this file does not know. */
export const humanizeRegionKey = (key) => {
  const s = String(key || "").replace(/_/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : "";
};
