"use client";
import { useEffect, useId, useState } from "react";
import { supabase } from "../lib/supabase";
import { formatDate, formatNumber, regionName, useLang, useT } from "../lib/i18n";
import { destinationLabel } from "../lib/plan-names";
import Flag from "./Flag";
import Marquee from "./Marquee";

// Owner rule: only real, published, verified-buyer reviews. Below these thresholds nothing is shown —
// no placeholders, no sample data.
export const MIN_REVIEWS_SHOWN = 3;
export const MIN_REVIEWS_JSONLD = 5;

/** Star row. `value` 0–5 (decimals rounded to the nearest half for display). */
export function Stars({ value = 0, label, size = 16 }) {
  const v = Math.round(Number(value) * 2) / 2;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <span className="review-stars" role="img" aria-label={label} title={label}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = v >= i ? 1 : v >= i - 0.5 ? 0.5 : 0;
        return (
          <svg key={i} viewBox="0 0 20 20" width={size} height={size} aria-hidden="true" focusable="false" className="review-star">
            <defs>
              <linearGradient id={`rs${uid}-${i}`}><stop offset="50%" stopColor="currentColor" /><stop offset="50%" stopColor="transparent" /></linearGradient>
            </defs>
            <path d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.7L10 14.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8z"
              fill={fill === 1 ? "currentColor" : fill === 0.5 ? `url(#rs${uid}-${i})` : "none"}
              stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
          </svg>
        );
      })}
    </span>
  );
}

// Server returns "Anonymous traveler" as display_name for anonymous reviews; show it in the page language.
export const reviewerName = (r, t) => (r?.anonymous ? t("card.anonymous") : r?.display_name || t("card.anonymous"));

/** One review card (used in the home marquee). */
export function ReviewCard({ review: r }) {
  const { lang } = useLang();
  const t = useT("reviews");
  const tc = useT("common");
  const plan = r.product_name || r.destination || "";
  const dest = destinationLabel(plan, lang, tc) || r.destination;
  const from = r.country_iso2 ? regionName(r.country_iso2, lang) : null;
  const day = String(r.reviewed_on || "").slice(0, 10);
  return (
    <article className="review-card">
      <header className="review-card-head">
        <Stars value={r.rating} label={t("card.stars", { n: r.rating })} />
        <span className="review-verified">
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false"><path d="M8 1.5l1.7 1.3 2.1-.1.7 2 1.7 1.2-.6 2 .6 2.1-1.7 1.2-.7 2-2.1-.1L8 14.5l-1.7-1.3-2.1.1-.7-2L1.8 10l.6-2.1-.6-2L3.5 4.7l.7-2 2.1.1z" fill="currentColor" /><path d="M5.4 8.2l1.8 1.8 3.5-3.6" fill="none" stroke="var(--card)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {t("card.verified")}
        </span>
      </header>
      {r.title && <h3 className="review-title" lang={r.language || undefined}>{r.title}</h3>}
      {r.body && <p className="review-body" lang={r.language || undefined}>{r.body}</p>}
      <footer className="review-meta">
        <span className="review-dest">
          <Flag name={plan} size="sm" label={dest} />
          <span>{dest}</span>
        </span>
        <span className="review-who">
          {reviewerName(r, t)}{from ? ` · ${from}` : ""} · <time dateTime={day} suppressHydrationWarning>{formatDate(day, lang)}</time>
        </span>
      </footer>
    </article>
  );
}

/** Home page "Reviews" section. Renders nothing until at least MIN_REVIEWS_SHOWN reviews are published. */
export default function HomeReviews() {
  const { lang, href } = useLang();
  const t = useT("reviews");
  const [stats, setStats] = useState(null);
  const [list, setList] = useState([]);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [s, l] = await Promise.all([supabase.rpc("review_stats"), supabase.rpc("public_reviews", { p_limit: 20 })]);
        if (!live || s.error || l.error) return;   // e.g. migration not applied yet: show nothing
        setStats(s.data || null);
        setList(Array.isArray(l.data) ? l.data : []);
      } catch {}
    })();
    return () => { live = false; };
  }, []);

  const count = Number(stats?.count || 0);
  const avg = Number(stats?.average || 0);
  if (count < MIN_REVIEWS_SHOWN || list.length < MIN_REVIEWS_SHOWN || !avg) return null;

  const avgText = formatNumber(avg, lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const items = list.map((r, i) => ({ ...r, id: `rv${i}` }));
  const jsonLd = count >= MIN_REVIEWS_JSONLD ? {
    "@context": "https://schema.org",
    "@type": "Product",
    name: "PrimeSIM travel eSIM",
    brand: { "@type": "Brand", name: "PrimeSIM" },
    url: `https://theprimesim.com${href("/")}`,
    aggregateRating: { "@type": "AggregateRating", ratingValue: Number(avg.toFixed(2)), reviewCount: count, bestRating: 5, worstRating: 1 },
  } : null;

  return (
    <section id="reviews" className="review-section" aria-labelledby="reviews-title">
      <div className="review-section-head">
        <div>
          <h2 id="reviews-title">{t("home.title")}</h2>
          <p className="note">{t("home.intro")}</p>
        </div>
        <div className="review-summary">
          <strong className="review-avg">{avgText}</strong>
          <div>
            <Stars value={avg} label={`${avgText} ${t("home.outOf")}`} size={18} />
            <span className="review-count">{t("home.count", { count })}</span>
          </div>
        </div>
      </div>
      <Marquee variant="reviews" items={items} label={t("home.label")} pauseLabel={t("home.pause")} playLabel={t("home.play")}
        speed={Math.max(70, items.length * 14)} renderItem={(r) => <ReviewCard review={r} />} />
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />}
    </section>
  );
}
