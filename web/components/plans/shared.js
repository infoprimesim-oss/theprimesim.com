"use client";
// Shared pieces of the plans catalogue UI (/plans, /plans/[slug]).
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useT, useLang, formatMoney } from "../../lib/i18n";
import { supabase } from "../../lib/supabase";
import { hasFlag } from "../../lib/flags";
import { OTHER_REGION, humanizeRegionKey, regionInfo } from "../../lib/regions";
import {
  POPULAR_CODES, countryDisplayName, fill, formatCount, formatData, formatDays, formatPrice,
  indexCatalogue, intlLocale, loadCatalogueRows, pluralCategory,
} from "../../lib/plans";

/**
 * Texts and formatters for the current language.
 *   t(key, vars)        plain string
 *   plural(key, n)      picks key_one / key_few / … by the language's plural rule; {n} is the formatted number
 *   rich(key, nodes)    like t(), but placeholders are replaced with React nodes
 */
export function usePlansText() {
  const { lang, dir } = useLang();
  const translate = useT("plans");
  return useMemo(() => {
    const raw = (key, vars) => { const s = translate(key, vars); return typeof s === "string" && s && s !== key ? s : null; };
    const t = (key, vars) => fill(raw(key, vars) ?? key, vars);
    const plural = (key, n, vars) => {
      const all = { ...vars, n: formatCount(n, lang) };
      return fill(raw(`${key}_${pluralCategory(n, lang)}`, all) ?? raw(`${key}_other`, all) ?? key, all);
    };
    const rich = (key, nodes) => {
      const marks = Object.fromEntries(Object.keys(nodes).map((k) => [k, `\u0001${k}\u0001`]));
      return fill(raw(key, marks) ?? key, marks).split("\u0001").map((part, i) => (
        <Fragment key={i}>{i % 2 ? nodes[part] : part}</Fragment>
      ));
    };
    const money = (value) => {
      if (value == null) return "—";
      try { const s = formatMoney(Number(value), lang); if (typeof s === "string" && s.trim()) return s; } catch { /* fall through */ }
      return formatPrice(value, lang);
    };
    const country = (code) => countryDisplayName(code, lang);
    const region = (key) => raw(`region_${key || OTHER_REGION}`) ?? humanizeRegionKey(key);
    /** Display name of a destination: translated for countries and plain region names, otherwise the catalogue name. */
    const name = (d) => {
      if (!d) return "";
      if (d.nameKey) return raw(d.nameKey) ?? d.name;
      if (d.type === "local" && d.localized && d.code && lang !== "en") return country(d.code);
      return d.name;
    };
    const data = (mb) => (mb == null ? t("unlimited") : formatData(mb, lang) ?? t("unlimited"));
    const days = (n) => formatDays(n, lang) ?? "";
    const collator = (() => { try { return new Intl.Collator(intlLocale(lang), { sensitivity: "base" }); } catch { return null; } })();
    return { lang, dir, htmlLang: intlLocale(lang), t, plural, rich, money, country, region, name, data, days, collator };
  }, [lang, dir, translate]);
}

/**
 * Catalogue index for pages the server could not pre-render with data: one load, grouped once.
 * status: "idle" (server data in use) | "loading" | "ready" | "error"
 */
export function useCatalogueIndex(enabled) {
  const [state, setState] = useState({ status: enabled ? "loading" : "idle", rows: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    setState({ status: "loading", rows: null });
    loadCatalogueRows(supabase)
      .then((rows) => { if (live) setState({ status: "ready", rows }); })
      .catch(() => { if (live) setState({ status: "error", rows: null }); });
    return () => { live = false; };
  }, [enabled, attempt]);
  const index = useMemo(() => (state.rows ? indexCatalogue(state.rows) : null), [state.rows]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { status: state.status, index, retry };
}

export function RegionIcon({ regionKey, className = "" }) {
  const { icon } = regionInfo(regionKey);
  return (
    <svg className={`plans-ricon ${className}`.trim()} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {(icon.stroke || []).map((d) => <path key={d} d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />)}
      {(icon.fill || []).map((d) => <path key={d} d={d} fill="currentColor" />)}
    </svg>
  );
}

/** Best-known flags first, so a stack of five says "Europe" at a glance. */
export function orderFlags(codes) {
  const rank = (c) => { const i = POPULAR_CODES.indexOf(c); return i === -1 ? 99 : i; };
  return (codes || []).filter(hasFlag).map((c, i) => [c, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([c]) => c);
}

export function FlagStack({ codes, sample = [], max = 5 }) {
  const all = orderFlags(codes);
  const shown = (all.length ? all : sample.filter(hasFlag)).slice(0, max);
  if (!shown.length) return null;
  const extra = all.length - shown.length;
  return (
    <span className="plans-stack" aria-hidden="true">
      {shown.map((c) => <span key={c} className={`plans-stack-flag fi fis fi-${c.toLowerCase()}`} />)}
      {extra > 0 && <span className="plans-stack-more">+{extra}</span>}
    </span>
  );
}

export function Chevron() {
  return (
    <svg className="plans-chev" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Notice({ title, hint, children }) {
  return (
    <div className="plans-notice" role="status">
      <h2>{title}</h2>
      {hint && <p>{hint}</p>}
      {children && <div className="plans-notice-actions">{children}</div>}
    </div>
  );
}
