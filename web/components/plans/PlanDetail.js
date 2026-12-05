"use client";
// /plans/<slug> — one destination: covered countries, selectable plans, filters, buy link, purchase info.
import { useEffect, useMemo, useState } from "react";
import Flag from "../Flag";
import { OTHER_REGION, regionInfo } from "../../lib/regions";
import { DEFAULT_FAIR_USE_GB, buildDetail, defaultPlan, formatData, resolveSlug } from "../../lib/plans";
import { Chevron, FlagStack, Notice, RegionIcon, useCatalogueIndex, usePlansText } from "./shared";

const TYPE_KEY = { local: "typeLocal", regional: "typeRegional", global: "typeGlobal" };
const TAB_KEY = { local: "tabLocal", regional: "tabRegional", global: "tabGlobal" };
const LEAD_KEY = { local: "leadLocal", regional: "leadRegional", global: "leadGlobal" };
const COLLAPSED = 12;

const INFO = [
  ["Install", "M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 7v7M9 11.5l3 3 3-3", [["/help/install-iphone", "infoInstallLinkIphone"], ["/help/install-android", "infoInstallLinkAndroid"]]],
  ["Activation", "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3 2", [["/help/plan-validity-fup", "infoActivationLink"]]],
  ["Refund", "M4 8h11a5 5 0 0 1 0 10H9M4 8l3.5-3.5M4 8l3.5 3.5", [["/refund", "infoRefundLink"]]],
  ["Device", "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6zM9 12l2.2 2.2L15.5 10", [["/help/device-compatibility", "infoDeviceLink"]]],
];

export default function PlanDetail({ slug, initial }) {
  const tx = usePlansText();
  const { t } = tx;
  const { status, index, retry } = useCatalogueIndex(!initial);

  const detail = useMemo(() => {
    if (initial) return initial;
    if (!index) return null;
    const hit = resolveSlug(index, slug);
    return hit ? buildDetail(index, hit.slug) : false;
  }, [initial, index, slug]);

  // Reached through another spelling (/plans/tr) while the server had no data: move to the canonical address.
  useEffect(() => {
    if (!initial && detail && detail.destination.slug !== slug) window.location.replace(`/plans/${detail.destination.slug}`);
  }, [initial, detail, slug]);

  const d = detail ? detail.destination : null;
  const name = tx.name(d);

  if (!detail) {
    return (
      <main className="plans plans-detail" lang={tx.htmlLang} dir={tx.dir}>
        <div className="plans-wrap plans-body">
          {detail === false ? (
            <Notice title={t("notFoundTitle")} hint={t("notFoundHint")}><a className="plans-btn" href="/plans">{t("browseAll")}</a></Notice>
          ) : status === "error" ? (
            <Notice title={t("errorTitle")} hint={t("errorHint")}><button type="button" className="plans-btn" onClick={retry}>{t("retry")}</button></Notice>
          ) : (
            <div className="plans-skel-page" aria-hidden="true"><i /><i /><i /><i /></div>
          )}
          <p className="plans-sr" role="status">{detail === null && status !== "error" ? t("loading") : ""}</p>
        </div>
      </main>
    );
  }
  return <Detail key={d.slug} detail={detail} tx={tx} name={name} />;
}

function Detail({ detail, tx, name }) {
  const { t } = tx;
  const { destination: d, plans, related, localSlugs } = detail;
  const [dataPick, setDataPick] = useState("all");
  const [daysPick, setDaysPick] = useState("all");
  const [picked, setPicked] = useState(() => defaultPlan(plans)?.id || null);
  const [open, setOpen] = useState(false);

  const dataOptions = useMemo(() => [...new Set(plans.map((p) => (p.mb == null ? "unlimited" : String(p.mb))))], [plans]);
  const dayOptions = useMemo(() => [...new Set(plans.map((p) => p.days).filter(Boolean))].sort((a, b) => a - b).map(String), [plans]);
  const shown = useMemo(() => plans.filter((p) =>
    (dataPick === "all" || (p.mb == null ? "unlimited" : String(p.mb)) === dataPick) && (daysPick === "all" || String(p.days) === daysPick)),
  [plans, dataPick, daysPick]);
  const plan = shown.find((p) => p.id === picked) || shown[0] || null;

  const fairUse = (p) => formatData((p.fup || DEFAULT_FAIR_USE_GB) * 1024, tx.lang);
  const planLabel = (p) => [tx.data(p.mb), p.days ? tx.days(p.days) : null].filter(Boolean).join(", ");
  const countries = useMemo(() => d.countries.map((c) => ({ c, n: tx.country(c) })).sort((a, b) => (tx.collator ? tx.collator.compare(a.n, b.n) : a.n < b.n ? -1 : 1)), [d, tx.lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const isPackage = d.type !== "local";
  const regionKey = d.type === "global" ? "global" : d.regionKey || OTHER_REGION;
  const chips = (label, options, value, onPick, render) => options.length > 1 && (
    <div className="plans-filter" role="group" aria-label={label}>
      <span className="plans-filter-label">{label}</span>
      <div className="plans-chips">
        <button type="button" aria-pressed={value === "all"} onClick={() => onPick("all")}>{t("filterAll")}</button>
        {options.map((o) => <button key={o} type="button" aria-pressed={value === o} onClick={() => onPick(o)}>{render(o)}</button>)}
      </div>
    </div>
  );

  return (
    <main className="plans plans-detail" lang={tx.htmlLang} dir={tx.dir}>
      <header className="plans-hero plans-dhero">
        {d.imageUrl && <img className="plans-dhero-img" src={d.imageUrl} alt="" decoding="async" />}
        <div className="plans-wrap">
          <nav className="plans-crumbs" aria-label={t("breadcrumb")}>
            <a href="/plans">{t("crumbPlans")}</a><Chevron />
            <a href={`/plans?tab=${d.type}`}>{t(TAB_KEY[d.type])}</a><Chevron />
            <span aria-current="page" suppressHydrationWarning>{name}</span>
          </nav>
          <div className="plans-dhead">
            {isPackage
              ? <span className="plans-badge-icon big"><RegionIcon regionKey={regionKey} /></span>
              : <Flag name={d.name} coverage="country" countries={d.code ? [d.code] : []} size="lg" />}
            <div>
              <h1 suppressHydrationWarning>{t("detailTitle", { name })}</h1>
              <p className="plans-dfacts">
                <span>{t(TYPE_KEY[d.type])}</span>
                {isPackage && d.countries.length > 0 && <span>{tx.plural("countriesCount", d.countries.length)}</span>}
                <span>{tx.plural("plansCount", d.planCount)}</span>
                {d.speeds.length > 0 && <span>{d.speeds.join(" / ")}</span>}
              </p>
            </div>
          </div>
          <p className="plans-dlead" suppressHydrationWarning>{t(LEAD_KEY[d.type], { name })}</p>
          {d.description && <p className="plans-dlead">{d.description}</p>}
        </div>
      </header>

      <div className="plans-wrap plans-body plans-cols">
        <div className="plans-col">
          <section aria-labelledby="plans-choose">
            <h2 className="plans-h2" id="plans-choose">{t("choosePlan")}</h2>
            {chips(t("filterData"), dataOptions, dataPick, setDataPick, (o) => (o === "unlimited" ? t("unlimited") : tx.data(Number(o))))}
            {chips(t("filterValidity"), dayOptions, daysPick, setDaysPick, (o) => tx.days(Number(o)))}
            {shown.length ? (
              <fieldset className="plans-options">
                <legend className="plans-sr">{t("choosePlan")}</legend>
                {shown.map((p) => (
                  <label key={p.id} className={`plans-plan${plan?.id === p.id ? " is-on" : ""}`}>
                    <input className="plans-sr" type="radio" name="plan" value={p.id} checked={plan?.id === p.id} onChange={() => setPicked(p.id)} />
                    {p.featured && <span className="plans-pill">{t("badgePopular")}</span>}
                    <strong className="plans-plan-data">{tx.data(p.mb)}</strong>
                    {p.days && <span className="plans-plan-line">{t("planValidity", { days: tx.days(p.days) })}</span>}
                    {p.mb == null && <span className="plans-plan-line">{t("unlimitedFup", { amount: fairUse(p) })}</span>}
                    {p.speed && <span className="plans-plan-line">{p.speed}</span>}
                    <span className="plans-plan-price">{tx.money(p.price)}</span>
                  </label>
                ))}
              </fieldset>
            ) : (
              <Notice title={t("noPlansMatch")}>
                <button type="button" className="plans-btn" onClick={() => { setDataPick("all"); setDaysPick("all"); }}>{t("filterReset")}</button>
              </Notice>
            )}
            {d.hasUnlimited && <p className="plans-note">{t("fupNote", { amount: formatData(DEFAULT_FAIR_USE_GB * 1024, tx.lang) })}</p>}
          </section>

          {isPackage && (
            <section aria-labelledby="plans-cover">
              <h2 className="plans-h2" id="plans-cover">{t("coverageTitle")}</h2>
              {countries.length ? (
                <>
                  <p className="plans-cover-sum"><FlagStack codes={d.countries} max={6} /><span>{tx.plural("countriesCount", countries.length)}</span></p>
                  <ul className={`plans-countries${open ? " is-open" : ""}`} id="plans-countries">
                    {countries.map(({ c, n }, i) => {
                      const inner = (<><Flag name={n} coverage="country" countries={[c]} size="sm" /><span>{n}</span></>);
                      return (
                        <li key={c} className={i >= COLLAPSED ? "extra" : undefined}>
                          {localSlugs[c] ? <a href={`/plans/${localSlugs[c]}`}>{inner}</a> : <span>{inner}</span>}
                        </li>
                      );
                    })}
                  </ul>
                  {countries.length > COLLAPSED && (
                    <button type="button" className="plans-btn ghost" aria-expanded={open} aria-controls="plans-countries" onClick={() => setOpen((v) => !v)}>
                      {open ? t("showFewerCountries") : t("showAllCountries", { n: countries.length })}
                    </button>
                  )}
                </>
              ) : (
                <Notice title={t("coverageUnknown")}><a className="plans-btn" href="/support">{t("contactSupport")}</a></Notice>
              )}
            </section>
          )}

          <section aria-labelledby="plans-info">
            <h2 className="plans-h2" id="plans-info">{t("infoTitle")}</h2>
            <ul className="plans-info">
              {INFO.map(([key, icon, links]) => (
                <li key={key}>
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={icon} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  <h3>{t(`info${key}Title`)}</h3>
                  <p>{t(`info${key}Body`)}</p>
                  <p className="plans-info-links">{links.map(([href, label]) => <a key={href} href={href}>{t(label)}</a>)}</p>
                </li>
              ))}
            </ul>
          </section>

          {related.length > 0 && (
            <section aria-labelledby="plans-related">
              <h2 className="plans-h2" id="plans-related">{t(isPackage ? "relatedPackagesTitle" : "relatedLocalTitle")}</h2>
              {!isPackage && <p className="plans-note" suppressHydrationWarning>{t("relatedLocalHint", { name })}</p>}
              <ul className="plans-grid">
                {related.map((r) => (
                  <li key={r.slug}>
                    <a className="plans-card" href={`/plans/${r.slug}`}>
                      <span className="plans-badge-icon"><RegionIcon regionKey={r.type === "global" ? "global" : r.regionKey || OTHER_REGION} /></span>
                      <span className="plans-card-main">
                        <span className="plans-card-name">{tx.name(r)}</span>
                        <span className="plans-card-meta">
                          {r.countries.length > 0 ? <span>{tx.plural("countriesCount", r.countries.length)}</span> : <FlagStack codes={[]} sample={regionInfo(r.regionKey).sample} max={3} />}
                        </span>
                      </span>
                      <span className="plans-from">{tx.rich("fromPrice", { price: <strong>{tx.money(r.fromPrice)}</strong> })}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="plans-order" aria-label={t("selectedPlan")}>
          {plan ? (
            <>
              <h2>{t("selectedPlan")}</h2>
              <p className="plans-order-name" suppressHydrationWarning>{name}</p>
              <dl>
                <div><dt>{t("summaryData")}</dt><dd>{tx.data(plan.mb)}</dd></div>
                {plan.days && <div><dt>{t("summaryValidity")}</dt><dd>{tx.days(plan.days)}</dd></div>}
                {plan.speed && <div><dt>{t("summaryNetwork")}</dt><dd>{plan.speed}</dd></div>}
                <div className="total"><dt>{t("summaryTotal")}</dt><dd aria-live="polite">{tx.money(plan.price)}</dd></div>
              </dl>
              <a className="plans-btn buy" href={`/buy?p=${encodeURIComponent(plan.id)}`}
                aria-label={t("buyPlanLabel", { plan: `${name}, ${planLabel(plan)}`, price: tx.money(plan.price) })}>{t("buyPlan")}</a>
              <p className="plans-order-note">{t("payNote")}</p>
            </>
          ) : <p className="plans-order-note">{t("noPlansMatch")}</p>}
        </aside>
      </div>
    </main>
  );
}
