"use client";
// /plans — destination catalogue: search + Local | Regional | Global tabs. State lives in the URL (?tab=&region=&q=).
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Flag from "../Flag";
import { OTHER_REGION, regionInfo } from "../../lib/regions";
import { PLAN_TYPES, arrangeLocal, arrangePackages, buildListing, regionsOf } from "../../lib/plans";
import { searchListing } from "../../lib/plans-search";
import { Chevron, FlagStack, Notice, RegionIcon, useCatalogueIndex, usePlansText } from "./shared";

const TAB_KEY = { local: "tabLocal", regional: "tabRegional", global: "tabGlobal" };
const INTRO_KEY = { local: "localIntro", regional: "regionalIntro", global: "globalIntro" };

function readUrl() {
  const p = new URLSearchParams(window.location.search);
  const tab = p.get("tab");
  const region = (p.get("region") || "").toLowerCase();
  return {
    tab: PLAN_TYPES.includes(tab) ? tab : "local",
    region: /^[a-z][a-z0-9_]{1,31}$/.test(region) ? region : "all",
    q: (p.get("q") || "").slice(0, 60),
  };
}

export default function PlansBrowser({ initial }) {
  const tx = usePlansText();
  const { t } = tx;
  const { status, index, retry } = useCatalogueIndex(!initial);
  const listing = useMemo(() => initial || (index ? buildListing(index) : null), [initial, index]);

  const [view, setView] = useState({ tab: "local", region: "all", q: "" });
  const [synced, setSynced] = useState(false);
  const tabRefs = useRef({});
  const set = (patch) => setView((v) => ({ ...v, ...patch }));

  // URL → state on load and on back/forward; state → URL (replace, debounced) afterwards.
  useEffect(() => {
    const pull = () => setView(readUrl());
    pull(); setSynced(true);
    window.addEventListener("popstate", pull);
    return () => window.removeEventListener("popstate", pull);
  }, []);
  useEffect(() => {
    if (!synced) return undefined;
    const timer = setTimeout(() => {
      try {
        const url = new URL(window.location.href);
        const put = (k, v, skip) => (v && v !== skip ? url.searchParams.set(k, v) : url.searchParams.delete(k));
        put("tab", view.tab, "local"); put("region", view.tab === "regional" ? view.region : "", "all"); put("q", view.q.trim(), "");
        const next = url.pathname + url.search + url.hash;
        if (next !== window.location.pathname + window.location.search + window.location.hash) window.history.replaceState(window.history.state, "", next);
      } catch { /* history not available */ }
    }, 250);
    return () => clearTimeout(timer);
  }, [view, synced]);

  const q = useDeferredValue(view.q).trim();
  const found = useMemo(() => (listing && q ? searchListing(listing, q) : null), [listing, q]);
  const lists = found || listing;

  // Typing a query that only matches another tab moves there, instead of showing an empty one.
  const tabRef = useRef(view.tab);
  tabRef.current = view.tab;
  useEffect(() => {
    if (!found || found[tabRef.current].length) return;
    const other = PLAN_TYPES.find((k) => found[k].length);
    if (other) set({ tab: other });
  }, [found]);

  const local = useMemo(() => (listing ? arrangeLocal(listing.local, tx.name, tx.collator) : null), [listing, tx.lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const regional = useMemo(() => (lists ? (found ? lists.regional : arrangePackages(lists.regional, tx.name, tx.collator)) : []), [lists, found, tx.lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const regions = useMemo(() => (listing ? regionsOf(listing.regional) : []), [listing]);
  const region = regions.includes(view.region) ? view.region : "all";
  const regionalShown = region === "all" ? regional : regional.filter((d) => (d.regionKey || OTHER_REGION) === region);

  const onTabKey = (e) => {
    const step = { ArrowRight: tx.dir === "rtl" ? -1 : 1, ArrowLeft: tx.dir === "rtl" ? 1 : -1 }[e.key];
    const i = PLAN_TYPES.indexOf(view.tab);
    const next = e.key === "Home" ? 0 : e.key === "End" ? PLAN_TYPES.length - 1 : step ? (i + step + PLAN_TYPES.length) % PLAN_TYPES.length : -1;
    if (next < 0) return;
    e.preventDefault();
    set({ tab: PLAN_TYPES[next] });
    tabRefs.current[PLAN_TYPES[next]]?.focus();
  };

  const emptySearch = (tab) => (
    <Notice title={t("emptySearchTitle", { q })} hint={t("emptySearchHint")}>
      {PLAN_TYPES.filter((k) => k !== tab && found?.[k].length).map((k) => (
        <button key={k} type="button" className="plans-btn" onClick={() => set({ tab: k })}>{t("showInTab", { tab: t(TAB_KEY[k]) })}</button>
      ))}
      <button type="button" className="plans-btn ghost" onClick={() => set({ q: "" })}>{t("searchClear")}</button>
    </Notice>
  );
  const emptyTab = <Notice title={t("emptyTabTitle")} hint={t("emptyTabHint")} />;

  const card = (d) => <DestinationCard key={d.slug} d={d} tx={tx} />;
  const pkg = (d) => <PackageCard key={d.slug} d={d} tx={tx} />;

  return (
    <main className="plans" lang={tx.htmlLang} dir={tx.dir}>
      <header className="plans-hero">
        <div className="plans-wrap">
          <h1>{t("heroTitle")}</h1>
          <p>{t("heroSubtitle")}</p>
          <form className="plans-search" role="search" onSubmit={(e) => e.preventDefault()}>
            <label className="plans-sr" htmlFor="plans-q">{t("searchLabel")}</label>
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="m13.5 13.5 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
            <input id="plans-q" type="search" autoComplete="off" spellCheck="false" enterKeyHint="search" maxLength={60}
              placeholder={t("searchPlaceholder")} value={view.q} onChange={(e) => set({ q: e.target.value })} />
            {view.q && <button type="button" className="plans-search-clear" aria-label={t("searchClear")} onClick={() => set({ q: "" })}>×</button>}
          </form>
          <div className="plans-tabs" role="tablist" aria-label={t("tabsLabel")} onKeyDown={onTabKey}>
            {PLAN_TYPES.map((k) => (
              <button key={k} ref={(el) => { tabRefs.current[k] = el; }} type="button" role="tab" id={`plans-tab-${k}`}
                aria-selected={view.tab === k} aria-controls={`plans-panel-${k}`} tabIndex={view.tab === k ? 0 : -1} onClick={() => set({ tab: k })}>
                <span>{t(TAB_KEY[k])}</span>
                {lists && <span className="plans-tab-count">{lists[k].length}</span>}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="plans-wrap plans-body">
        <p className="plans-sr" role="status" aria-live="polite">
          {!listing ? (status === "loading" ? t("loading") : "") : found ? tx.plural("resultsCount", found[view.tab].length) : ""}
        </p>
        {!listing && status === "error" && (
          <Notice title={t("errorTitle")} hint={t("errorHint")}><button type="button" className="plans-btn" onClick={retry}>{t("retry")}</button></Notice>
        )}
        {!listing && status !== "error" && <Skeleton />}

        {listing && PLAN_TYPES.map((k) => (
          <section key={k} role="tabpanel" id={`plans-panel-${k}`} aria-labelledby={`plans-tab-${k}`} hidden={view.tab !== k} tabIndex={-1}>
            <p className="plans-intro">{t(INTRO_KEY[k])}</p>

            {k === "local" && (found ? (
              found.local.length ? (<><h2 className="plans-h2">{t("resultsTitle", { q })}</h2><ul className="plans-grid">{found.local.map(card)}</ul></>) : emptySearch(k)
            ) : !listing.local.length ? emptyTab : (
              <>
                {local.popular.length > 0 && (<><h2 className="plans-h2">{t("popularTitle")}</h2><ul className="plans-grid">{local.popular.map(card)}</ul></>)}
                {local.rest.length > 0 && (<><h2 className="plans-h2">{t("allTitle")}</h2><ul className="plans-grid">{local.rest.map(card)}</ul></>)}
              </>
            ))}

            {k === "regional" && (!listing.regional.length ? emptyTab : (
              <>
                {regions.length > 1 && (
                  <div className="plans-chips" role="group" aria-label={t("regionsLabel")}>
                    <button type="button" aria-pressed={region === "all"} onClick={() => set({ region: "all" })}>{t("regionAll")}</button>
                    {regions.map((r) => (
                      <button key={r} type="button" aria-pressed={region === r} onClick={() => set({ region: r })}>
                        <RegionIcon regionKey={r} />{tx.region(r)}
                      </button>
                    ))}
                  </div>
                )}
                {regionalShown.length ? <ul className="plans-grid packages">{regionalShown.map(pkg)}</ul>
                  : found && !regional.length ? emptySearch(k)
                  : (<Notice title={found ? t("emptySearchTitle", { q }) : t("emptyTabTitle")} hint={found ? undefined : t("emptyTabHint")}>
                      <button type="button" className="plans-btn" onClick={() => set({ region: "all" })}>{found ? t("showAllRegions") : t("regionAll")}</button>
                    </Notice>)}
              </>
            ))}

            {k === "global" && (!listing.global.length ? emptyTab : !lists.global.length ? emptySearch(k) : lists.global.map((d) => (
              <article key={d.slug} className="plans-global">
                <div className="plans-global-head">
                  <span className="plans-badge-icon"><RegionIcon regionKey="global" /></span>
                  <div>
                    <h2>{tx.name(d)}</h2>
                    <p>
                      {d.countries.length > 0 && <span>{tx.plural("countriesCount", d.countries.length)}</span>}
                      <span>{tx.plural("plansCount", d.planCount)}</span>
                      {d.via && <span>{t("includesCountry", { country: tx.country(d.via) })}</span>}
                    </p>
                  </div>
                  <FlagStack codes={d.countries} sample={regionInfo("global").sample} />
                  <a className="plans-btn light" href={`/plans/${d.slug}`}>{t("detailsCoverage")}<Chevron /></a>
                </div>
                <ul className="plans-grid offers">
                  {(d.plans || []).map((p) => (
                    <li key={p.id} className="plans-offer">
                      <strong>{tx.data(p.mb)}</strong>
                      <span>{[p.days ? tx.days(p.days) : null, p.speed].filter(Boolean).join(", ")}</span>
                      <span className="plans-offer-foot">
                        <b>{tx.money(p.price)}</b>
                        <a className="plans-btn small" href={`/buy?p=${encodeURIComponent(p.id)}`} aria-label={t("buyPlanLabel", { plan: p.name, price: tx.money(p.price) })}>{t("buy")}</a>
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            )))}
          </section>
        ))}
      </div>
    </main>
  );
}

function Price({ d, tx }) {
  return <span className="plans-from">{tx.rich("fromPrice", { price: <strong>{tx.money(d.fromPrice)}</strong> })}</span>;
}

function DestinationCard({ d, tx }) {
  const name = tx.name(d);
  return (
    <li>
      <a className="plans-card" href={`/plans/${d.slug}`}>
        <Flag name={d.name} coverage="country" countries={d.code ? [d.code] : []} size="md" />
        <span className="plans-card-main">
          <span className="plans-card-name" suppressHydrationWarning>{name}</span>
          <span className="plans-card-meta">
            <span>{tx.plural("plansCount", d.planCount)}</span>
            {d.hasUnlimited && <span className="plans-pill">{tx.t("unlimitedBadge")}</span>}
          </span>
        </span>
        <Price d={d} tx={tx} />
      </a>
    </li>
  );
}

function PackageCard({ d, tx }) {
  const key = d.regionKey || OTHER_REGION;
  return (
    <li>
      <a className="plans-pack" href={`/plans/${d.slug}`}>
        {d.imageUrl && <img className="plans-pack-img" src={d.imageUrl} alt="" loading="lazy" decoding="async" />}
        <span className="plans-pack-head">
          <span className="plans-badge-icon"><RegionIcon regionKey={key} /></span>
          <span className="plans-card-main">
            <span className="plans-card-name">{tx.name(d)}</span>
            <span className="plans-card-meta">
              {d.countries.length > 0 && <span>{tx.plural("countriesCount", d.countries.length)}</span>}
              <span>{tx.plural("plansCount", d.planCount)}</span>
            </span>
          </span>
        </span>
        <FlagStack codes={d.countries} sample={regionInfo(key).sample} />
        {d.via && <span className="plans-via">{tx.t("includesCountry", { country: tx.country(d.via) })}</span>}
        <span className="plans-pack-foot">
          <Price d={d} tx={tx} />
          {d.hasUnlimited && <span className="plans-pill">{tx.t("unlimitedBadge")}</span>}
          <span className="plans-pack-cta">{tx.t("viewPlans")}<Chevron /></span>
        </span>
      </a>
    </li>
  );
}

function Skeleton() {
  return (
    <ul className="plans-grid" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => <li key={i}><span className="plans-card plans-skel"><i /><i /><i /></span></li>)}
    </ul>
  );
}
