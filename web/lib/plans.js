// Plans catalogue logic for /plans and /plans/[slug]: turns rows of the public `catalogue` view
// into destinations ("Turkey", "Europe", "Global One"), each with a type (local | regional | global),
// a region, a URL slug and its plans. Pure functions — used by server components and in the browser.
//
// Catalogue row: id, name ("Turkey · 5 GB · 30 days"), coverage ('country'|'region'|'global'),
// countries (ISO alpha-2[]), data_mb (null = unlimited), validity_days, network_speed, retail_price_usd.
// Optional columns, used when the view has them: plan_type, region_key, image_url, is_featured,
// sort_order, description, fair_use_gb.
import { COUNTRY_NAMES } from "./countries";
import { destinationOf, destinationToCode, hasFlag } from "./flags";
import { OTHER_REGION, foldName, regionFromName, regionNameKey, regionRank, resolveRegion } from "./regions";

export const PLAN_TYPES = ["local", "regional", "global"];

/** Curated "popular" destinations, used when the catalogue marks nothing as featured. */
export const POPULAR_CODES = ["TR", "US", "GB", "DE", "FR", "IT", "ES", "AE", "SA", "EG", "JP", "TH", "RS", "XK", "AL", "BA", "MK", "GR"];

/** Fair-use allowance of unlimited plans when the row does not carry its own (CLAUDE.md: FUP 50 GB). */
export const DEFAULT_FAIR_USE_GB = 50;

const TYPE_FROM_COVERAGE = { country: "local", region: "regional", global: "global" };

// Destinations that are places inside a country, or have no ISO code of their own. They keep the
// catalogue name in every language instead of the country name of the flag they are shown with.
const PLACE_NAMES = new Set([
  "canary islands", "balearic islands", "madeira", "azores", "hawaii", "alaska", "sardinia", "sicily", "corsica", "crete",
  "zanzibar", "bali", "phuket", "dubai", "abu dhabi", "england", "scotland", "wales", "northern ireland", "tenerife",
  "mallorca", "ibiza", "okinawa", "jeju", "tibet", "galapagos", "easter island", "tahiti", "bora bora", "saipan",
]);
// Names without an ISO code that have their own translation key in the plans dictionary.
const NAME_KEYS = {
  "northern cyprus": "name_northern_cyprus", "north cyprus": "name_northern_cyprus", "trnc": "name_northern_cyprus",
  "turkish republic of northern cyprus": "name_northern_cyprus", "kktc": "name_northern_cyprus",
};

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const isCode = (c) => typeof c === "string" && /^[A-Z]{2}$/.test(c);
const cleanCodes = (list) => (Array.isArray(list) ? list : []).map((c) => String(c || "").trim().toUpperCase()).filter(isCode);
const firstText = (rows, field) => {
  for (const r of rows) { const v = typeof r[field] === "string" ? r[field].trim() : ""; if (v) return v; }
  return null;
};
const mostCommon = (values) => {
  const counts = new Map();
  for (const v of values) if (v != null && v !== "") counts.set(v, (counts.get(v) || 0) + 1);
  let best = null, n = 0;
  for (const [v, c] of counts) if (c > n) { best = v; n = c; }
  return best;
};

/** "Côte d'Ivoire" → "cote-d-ivoire", "United States (USA)" → "united-states", "Bosnia & Herzegovina" → "bosnia-and-herzegovina". */
export function slugify(name) {
  return String(name || "")
    .replace(/\s*\([A-Z]{2,5}\)\s*/g, " ")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i").replace(/İ/g, "I").replace(/ß/g, "ss").replace(/[øØ]/g, "o").replace(/[đĐ]/g, "d").replace(/[łŁ]/g, "l").replace(/[æÆ]/g, "ae")
    .toLowerCase().replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");
}

/** Only well-formed slugs are looked up; anything else is a 404 without touching the catalogue. */
export const isSlug = (s) => typeof s === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s.length <= 80;

/** local | regional | global for one catalogue row: `plan_type` when present, otherwise from `coverage`. */
export function planTypeOf(row) {
  const explicit = String(row?.plan_type || "").trim().toLowerCase();
  if (PLAN_TYPES.includes(explicit)) return explicit;
  const byCoverage = TYPE_FROM_COVERAGE[String(row?.coverage || "").trim().toLowerCase()];
  const dest = destinationOf(row?.name);
  // A package called "Global …" that was filed as a region still belongs on the Global tab.
  if (byCoverage === "regional" && regionFromName(dest) === "global") return "global";
  if (byCoverage) return byCoverage;
  const code = destinationToCode(dest);
  if (code === "global") return "global";
  if (typeof code === "string" && code.startsWith("region:")) return "regional";
  if (hasFlag(code)) return "local";
  if (regionFromName(dest) === "global") return "global";
  return cleanCodes(row?.countries).length > 1 ? "regional" : "local";
}

function toPlan(row) {
  if (!row || row.id == null || !row.name) return null;
  const price = num(row.retail_price_usd);
  if (price == null || price < 0) return null; // a plan without a price cannot be sold
  const mb = num(row.data_mb), days = num(row.validity_days), fup = num(row.fair_use_gb);
  return {
    id: String(row.id),
    name: String(row.name),
    mb: mb != null && mb > 0 ? mb : null, // null = unlimited
    days: days != null && days > 0 ? days : null,
    speed: row.network_speed ? String(row.network_speed).trim() : null,
    price,
    featured: row.is_featured === true,
    fup: fup != null && fup > 0 ? fup : null,
  };
}

/** Metered plans by data, then validity, then price; unlimited plans after them. */
export function comparePlans(a, b) {
  const ua = a.mb == null, ub = b.mb == null;
  if (ua !== ub) return ua ? 1 : -1;
  return (a.mb || 0) - (b.mb || 0) || (a.days || 0) - (b.days || 0) || a.price - b.price || (a.id < b.id ? -1 : 1);
}

const byOrder = (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity);
const curatedRank = (f) => { const i = f.code ? POPULAR_CODES.indexOf(f.code) : -1; return i === -1 ? 999 : i; };

function makeDestination(name, rows, plans) {
  const type = (() => {
    const votes = { local: 0, regional: 0, global: 0 };
    for (const r of rows) votes[planTypeOf(r)] += 1;
    return PLAN_TYPES.slice().reverse().reduce((best, t) => (votes[t] > votes[best] ? t : best), "local");
  })();
  const covered = [...new Set(rows.flatMap((r) => cleanCodes(r.countries)))];
  const folded = foldName(name);
  const fromName = destinationToCode(name);
  const nameCode = hasFlag(fromName) ? fromName : null;

  let code = null, localized = false, countries = [];
  if (type === "local") {
    code = covered.length === 1 ? covered[0] : nameCode || covered[0] || null;
    // Translate the name only when the catalogue name *is* the country ("Turkey"), not a place in it ("Canary Islands").
    localized = !!code && nameCode === code && !PLACE_NAMES.has(folded);
    countries = code ? [code] : [];
  } else {
    countries = covered;
  }

  const region = type === "local"
    ? { key: mostCommon(rows.map((r) => (typeof r.region_key === "string" ? r.region_key.trim().toLowerCase() : null))), via: "column" }
    : resolveRegion({ regionKey: mostCommon(rows.map((r) => r.region_key)), type, name, countries });
  const orders = rows.map((r) => num(r.sort_order)).filter((v) => v != null);
  const prices = plans.map((p) => p.price);

  return {
    slug: "",
    name,
    type,
    code,
    localized,
    nameKey: type === "local" ? NAME_KEYS[folded] || null : regionNameKey(name),
    regionKey: type === "local" ? region.key || null : region.key || OTHER_REGION,
    regionVia: type === "local" ? null : region.via,
    countries,
    planCount: plans.length,
    fromPrice: Math.min(...prices),
    maxPrice: Math.max(...prices),
    hasUnlimited: plans.some((p) => p.mb == null),
    speeds: [...new Set(plans.map((p) => p.speed).filter(Boolean))],
    featured: rows.some((r) => r.is_featured === true),
    order: orders.length ? Math.min(...orders) : null,
    imageUrl: safeImageUrl(firstText(rows, "image_url")),
    description: firstText(rows, "description"),
    plans: plans.slice().sort(comparePlans),
  };
}

/** Catalogue images are admin-entered URLs: accept https or site-relative paths only. */
export function safeImageUrl(url) {
  const u = String(url || "").trim();
  if (!u || u.length > 500 || /[\s"'<>\\]/.test(u)) return null;
  return /^https:\/\/[^/]+\/.+/.test(u) || /^\/[^/]/.test(u) ? u : null;
}

const GLOBAL_PRIMARY_NAMES = ["global", "global one", "world", "worldwide"];

function assignSlugs(destinations) {
  const taken = new Map();
  const claim = (d, slug) => { d.slug = slug; taken.set(slug, d); };
  const ordered = destinations.slice().sort((a, b) =>
    PLAN_TYPES.indexOf(a.type) - PLAN_TYPES.indexOf(b.type) || b.planCount - a.planCount || (a.name < b.name ? -1 : 1));

  // The main worldwide package lives at /plans/global, whatever its product name ("Global One").
  const globals = ordered.filter((d) => d.type === "global");
  const mainGlobal = globals.slice().sort((a, b) => {
    const ra = GLOBAL_PRIMARY_NAMES.indexOf(foldName(a.name)), rb = GLOBAL_PRIMARY_NAMES.indexOf(foldName(b.name));
    return (ra === -1 ? 99 : ra) - (rb === -1 ? 99 : rb) || Number(b.featured) - Number(a.featured) || byOrder(a, b) || b.planCount - a.planCount;
  })[0];
  for (const d of ordered) {
    if (d === mainGlobal) continue;
    let slug = slugify(d.name) || `plan-${d.plans[0].id.replace(/[^a-z0-9]/gi, "").slice(0, 10).toLowerCase()}`;
    if (slug === "global" && mainGlobal) slug = `global-${d.type}`;
    if (taken.has(slug)) slug = `${slug}-${d.type}`;
    for (let i = 2; taken.has(slug); i += 1) slug = `${slug.replace(/-\d+$/, "")}-${i}`;
    claim(d, slug);
  }
  if (mainGlobal) claim(mainGlobal, "global");
  return taken;
}

/**
 * Groups catalogue rows into destinations.
 * Returns { destinations, bySlug, aliases } — `aliases` maps other spellings of a destination
 * (ISO code, English country name, product name, region key) to its canonical slug.
 */
export function indexCatalogue(rows) {
  const groups = new Map();
  for (const row of rows || []) {
    const plan = toPlan(row);
    if (!plan) continue;
    const name = destinationOf(row.name);
    if (!name) continue;
    const key = name.toLowerCase().replace(/\s+/g, " ");
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { name, rows: [], plans: [] }));
    g.rows.push(row);
    g.plans.push(plan);
  }
  const destinations = [...groups.values()].map((g) => makeDestination(g.name, g.rows, g.plans));
  const bySlug = assignSlugs(destinations);

  // When two local destinations share a flag ("Spain" and "Canary Islands"), the country itself is the main one.
  const mainByCode = new Map();
  for (const d of destinations) {
    if (d.type !== "local" || !d.code) continue;
    const cur = mainByCode.get(d.code);
    if (!cur || (d.localized && !cur.localized) || (d.localized === cur.localized && d.planCount > cur.planCount)) mainByCode.set(d.code, d);
  }
  for (const d of destinations) d.main = d.type !== "local" || !d.code || mainByCode.get(d.code) === d;

  const aliases = new Map();
  const alias = (key, d) => { const k = slugify(key); if (k && !bySlug.has(k) && !aliases.has(k)) aliases.set(k, d.slug); };
  for (const d of destinations) alias(d.name, d);
  for (const [code, d] of mainByCode) { alias(code, d); alias(COUNTRY_NAMES[code], d); }
  for (const [key, code] of Object.entries(SLUG_ALIASES)) { const d = mainByCode.get(code); if (d) alias(key, d); }
  const perRegion = new Map();
  for (const d of destinations) if (d.type !== "local") perRegion.set(d.regionKey, [...(perRegion.get(d.regionKey) || []), d]);
  for (const [key, list] of perRegion) if (list.length === 1 && key !== OTHER_REGION) { alias(key.replace(/_/g, "-"), list[0]); alias(key, list[0]); }

  return { destinations, bySlug, aliases, mainByCode };
}

// Common spellings people type into the address bar → ISO code of the destination.
const SLUG_ALIASES = {
  usa: "US", "united-states-of-america": "US", america: "US", uk: "GB", "great-britain": "GB", britain: "GB", england: "GB",
  uae: "AE", emirates: "AE", dubai: "AE", "abu-dhabi": "AE", turkiye: "TR", holland: "NL", ksa: "SA", "south-korea": "KR", korea: "KR",
  russia: "RU", vietnam: "VN", czechia: "CZ", "czech-republic": "CZ", macedonia: "MK", "north-macedonia": "MK", bosnia: "BA",
  "ivory-coast": "CI", macau: "MO", macao: "MO", "hong-kong": "HK", taiwan: "TW", laos: "LA", moldova: "MD", tanzania: "TZ",
};

/** Canonical slug for whatever was typed, or null. `exact` tells whether it already was canonical. */
export function resolveSlug(index, raw) {
  const slug = String(raw || "").toLowerCase();
  if (index.bySlug.has(slug)) return { slug, exact: true };
  const to = index.aliases.get(slug);
  return to ? { slug: to, exact: false } : null;
}

/** Destination without its plan list — what cards and headers need. */
export function summarize(d) {
  const { plans, description, regionVia, speeds, maxPrice, ...card } = d; // eslint-disable-line no-unused-vars
  return card;
}

/**
 * Local destinations as { popular, rest }: featured ones first (catalogue `is_featured` / `sort_order`,
 * otherwise the curated list), then everything else A–Z by `nameOf`.
 */
export function arrangeLocal(list, nameOf = (d) => d.name, collator) {
  const cmp = collator ? collator.compare : (a, b) => String(a).localeCompare(String(b), "en", { sensitivity: "base" });
  const byName = (a, b) => cmp(nameOf(a), nameOf(b)) || (a.slug < b.slug ? -1 : 1);
  const anyFeatured = list.some((d) => d.featured);
  const isPopular = (d) => (anyFeatured ? d.featured : d.main && !!d.code && POPULAR_CODES.includes(d.code));
  const popular = list.filter(isPopular).sort((a, b) => byOrder(a, b) || curatedRank(a) - curatedRank(b) || byName(a, b));
  const rest = list.filter((d) => !isPopular(d)).sort(byName);
  return { popular, rest };
}

/** Regional and global packages: by region (display order), featured first, then name. */
export function arrangePackages(list, nameOf = (d) => d.name, collator) {
  const cmp = collator ? collator.compare : (a, b) => String(a).localeCompare(String(b), "en", { sensitivity: "base" });
  return list.slice().sort((a, b) =>
    regionRank(a.regionKey) - regionRank(b.regionKey) || Number(b.featured) - Number(a.featured) || byOrder(a, b)
    || cmp(nameOf(a), nameOf(b)) || (a.slug < b.slug ? -1 : 1));
}

/** Everything the /plans page shows. Small enough to hand from the server to the browser. */
export function buildListing(index) {
  const of = (type) => index.destinations.filter((d) => d.type === type);
  const { popular, rest } = arrangeLocal(of("local"));
  const regional = arrangePackages(of("regional"));
  const global = arrangePackages(of("global"));
  return {
    local: [...popular, ...rest].map(summarize),
    regional: regional.map(summarize),
    global: global.map((d) => ({ ...summarize(d), plans: d.plans })),
    totals: { destinations: index.destinations.length, plans: index.destinations.reduce((n, d) => n + d.planCount, 0) },
  };
}

/** Region keys present among regional packages, in display order. */
export function regionsOf(packages) {
  return [...new Set(packages.map((d) => d.regionKey || OTHER_REGION))].sort((a, b) => regionRank(a) - regionRank(b) || (a < b ? -1 : 1));
}

/**
 * Everything /plans/<slug> shows for one destination, or null when the slug is unknown.
 *   destination  header data + description
 *   plans        its plans, sorted
 *   related      for a country: regional/global packages that also cover it (narrowest first);
 *                for a package: the other packages of its region and the worldwide ones
 *   localSlugs   { ISO code: slug } for covered countries that have their own page
 */
export function buildDetail(index, slug) {
  const d = index.bySlug.get(slug);
  if (!d) return null;
  const packages = index.destinations.filter((x) => x.type !== "local" && x !== d);
  let related;
  if (d.type === "local") {
    related = d.code
      ? packages.filter((x) => x.countries.includes(d.code)).sort((a, b) =>
        PLAN_TYPES.indexOf(a.type) - PLAN_TYPES.indexOf(b.type) || a.countries.length - b.countries.length || a.fromPrice - b.fromPrice)
      : [];
  } else {
    related = packages.filter((x) => (d.type === "regional" && x.type === "global") || (x.type === d.type && x.regionKey === d.regionKey))
      .sort((a, b) => PLAN_TYPES.indexOf(a.type) - PLAN_TYPES.indexOf(b.type) || a.fromPrice - b.fromPrice);
  }
  const localSlugs = {};
  if (d.type !== "local") for (const c of d.countries) { const l = index.mainByCode.get(c); if (l) localSlugs[c] = l.slug; }
  return {
    destination: { ...summarize(d), description: d.description, speeds: d.speeds, maxPrice: d.maxPrice },
    plans: d.plans,
    related: related.slice(0, 6).map(summarize),
    localSlugs,
  };
}

/** The plan a visitor most likely wants: a featured one, else 5 GB / 30 days, else the cheapest. */
export function defaultPlan(plans) {
  if (!plans?.length) return null;
  return plans.find((p) => p.featured)
    || plans.find((p) => p.mb === 5120 && p.days === 30)
    || plans.slice().sort((a, b) => a.price - b.price)[0];
}

/** Regional packages whose region could not be determined — for catalogue housekeeping. */
export function unmappedPackages(index) {
  return index.destinations.filter((d) => d.type === "regional" && d.regionKey === OTHER_REGION).map((d) => d.name);
}

/* ───────────── loading ───────────── */

const PAGE = 1000;

/**
 * Reads the whole `catalogue` view through a Supabase client. One logical query: the API caps a
 * response at the project's row limit (1000 by default), so the remaining pages are requested in
 * parallel once the first response has told us the total.
 */
export async function loadCatalogueRows(client, { timeoutMs = 12000 } = {}) {
  const page = (from, size, withCount) => {
    let q = client.from("catalogue").select("*", withCount ? { count: "exact" } : undefined).order("id").range(from, from + size - 1);
    if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) q = q.abortSignal(AbortSignal.timeout(timeoutMs));
    return q;
  };
  const first = await page(0, PAGE, true);
  if (first.error) throw new Error(first.error.message || "catalogue_unavailable");
  const rows = first.data || [];
  const step = rows.length;
  if (!step) return rows;
  if (typeof first.count === "number") {
    const pending = [];
    for (let from = step; from < first.count && pending.length < 50; from += step) pending.push(page(from, step, false));
    for (const res of await Promise.all(pending)) {
      if (res.error) throw new Error(res.error.message || "catalogue_unavailable");
      rows.push(...(res.data || []));
    }
  } else if (step === PAGE) {
    for (let from = step, n = 0; n < 50; n += 1) {
      const res = await page(from, PAGE, false);
      if (res.error) throw new Error(res.error.message || "catalogue_unavailable");
      rows.push(...(res.data || []));
      if ((res.data || []).length < PAGE) break;
      from += PAGE;
    }
  }
  return rows;
}

/* ───────────── formatting (Intl) ───────────── */

/** Site language code → BCP 47 tag for Intl ("sr" is Serbian in Latin script here). */
export const intlLocale = (lang) => ({ sr: "sr-Latn" }[lang] || lang || "en");

const formatters = new Map();
function numberFormat(lang, options) {
  const key = `${lang}|${JSON.stringify(options)}`;
  if (!formatters.has(key)) {
    let f = null;
    try { f = new Intl.NumberFormat(intlLocale(lang), options); } catch { try { f = new Intl.NumberFormat("en", options); } catch { f = null; } }
    formatters.set(key, f);
  }
  return formatters.get(key);
}

/** "$4.50" — USD price in the conventions of `lang`. */
export function formatPrice(value, lang = "en") {
  const v = num(value);
  if (v == null) return "—";
  const f = numberFormat(lang, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" })
    || numberFormat(lang, { style: "currency", currency: "USD" });
  return f ? f.format(v) : `$${v.toFixed(2)}`;
}

/** "5 GB", "1.5 GB", "500 MB" with the unit of `lang` ("5 Go", "5 ГБ"); null for unlimited. */
export function formatData(mb, lang = "en") {
  const v = num(mb);
  if (v == null || v <= 0) return null;
  const inGb = v >= 1000;
  const amount = inGb ? Math.round((v / 1024) * 10) / 10 : Math.round(v);
  const f = numberFormat(lang, { style: "unit", unit: inGb ? "gigabyte" : "megabyte", unitDisplay: "short", maximumFractionDigits: 1 });
  return f ? f.format(amount) : `${amount} ${inGb ? "GB" : "MB"}`;
}

/** "30 days", "1 day" — pluralised by Intl for `lang`; null when the plan has no validity. */
export function formatDays(days, lang = "en") {
  const v = num(days);
  if (v == null || v <= 0) return null;
  const f = numberFormat(lang, { style: "unit", unit: "day", unitDisplay: "long", maximumFractionDigits: 0 });
  return f ? f.format(v) : `${v} d`;
}

export function formatCount(n, lang = "en") {
  const f = numberFormat(lang, { maximumFractionDigits: 0 });
  return f ? f.format(n) : String(n);
}

// Kosovo has no official ISO code; some engines do not name the user-assigned "XK".
const KOSOVO = { en: "Kosovo", tr: "Kosova", ar: "كوسوفو", es: "Kosovo", it: "Kosovo", de: "Kosovo", fr: "Kosovo", ru: "Косово", ja: "コソボ", zh: "科索沃", sr: "Kosovo", sq: "Kosovë" };
// CLDR's long names for these read like legal text ("Hong Kong SAR China"); the short form is the usual one.
const SHORT_FORM = new Set(["HK", "MO", "PS"]);
const displayNames = new Map();
function regionNames(lang, style) {
  const key = `${lang}|${style}`;
  if (!displayNames.has(key)) {
    let f = null;
    try { f = new Intl.DisplayNames([intlLocale(lang)], { type: "region", style }); } catch { f = null; }
    displayNames.set(key, f);
  }
  return displayNames.get(key);
}

/** Country name for an ISO code in `lang`. English uses the site's own list so server and browser agree. */
export function countryDisplayName(code, lang = "en") {
  const c = String(code || "").toUpperCase();
  if (c === "XK") return KOSOVO[lang] || KOSOVO.en;
  if (lang === "en" || !lang) return COUNTRY_NAMES[c] || c;
  try {
    const name = regionNames(lang, SHORT_FORM.has(c) ? "short" : "long")?.of(c);
    if (name && name !== c) return name;
  } catch { /* unknown code for this engine */ }
  return COUNTRY_NAMES[c] || c;
}

/** Replaces {name} / {{name}} placeholders; unknown ones stay as they are. */
export function fill(template, vars) {
  const s = String(template ?? "");
  if (!vars) return s;
  return s.replace(/\{\{?\s*(\w+)\s*\}?\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
}

/** CLDR plural category of `n` in `lang` ("one", "few", "many", "other", …). */
export function pluralCategory(n, lang = "en") {
  try { return new Intl.PluralRules(intlLocale(lang)).select(Number(n)); } catch { return Number(n) === 1 ? "one" : "other"; }
}
