"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase, money } from "../lib/supabase";
import { SiteFooter, LangSwitch, useLang } from "../components/SiteHeader";
import Flag, { destinationOf } from "../components/Flag";
import Marquee, { Icon } from "../components/Marquee";
import { CAMPAIGNS, POPULAR_DESTINATIONS } from "../lib/campaigns";
import { getHomeCopy } from "../lib/home-copy";
import HomeReviews from "../components/Reviews";
import ViewAllPlans from "../components/plans/ViewAllPlans";

const FEATURED = ["Turkey · 5 GB · 30 days", "Europe · 10 GB · 30 days", "United Arab Emirates · 5 GB · 30 days", "Balkans · 5 GB · 30 days", "United States · 5 GB · 30 days", "Global One · 5 GB · 30 days", "Turkey · Unlimited · 7 days", "Saudi Arabia · 10 GB · 30 days"];
const ALIAS = { dubai: "United Arab Emirates", uae: "United Arab Emirates", usa: "United States", america: "United States", uk: "United Kingdom", england: "United Kingdom", "türkiye": "Turkey", turkiye: "Turkey", korea: "South Korea", global: "Global One", world: "Global One",
  // Turkish search terms
  avrupa: "Europe", balkanlar: "Balkans", asya: "Asia", "orta doğu": "Middle East", abd: "United States", amerika: "United States", ingiltere: "United Kingdom", "birleşik krallık": "United Kingdom", almanya: "Germany", fransa: "France", italya: "Italy", ispanya: "Spain", yunanistan: "Greece", japonya: "Japan", "mısır": "Egypt", "suudi arabistan": "Saudi Arabia", "birleşik arap emirlikleri": "United Arab Emirates", bae: "United Arab Emirates", "sırbistan": "Serbia", "küresel": "Global One" };

export default function Home() {
  const lang = useLang();
  const t = getHomeCopy(lang);
  const gb = (mb) => (mb == null ? t.plans.unlimited : mb < 1024 ? `${mb} MB` : `${Math.round(mb / 1024)} GB`);
  const [plans, setPlans] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const searchRef = useRef(null);

  useEffect(() => {
    const raw = q.trim(); const s = ALIAS[raw.toLowerCase()] || raw;
    const timer = setTimeout(async () => {
      setLoading(true);
      let query = supabase.from("catalogue").select("*");
      if (!s) query = query.in("name", FEATURED);
      else if (s === raw && /^[a-z]{2}$/i.test(s)) query = query.contains("countries", [s.toUpperCase()]);
      else query = query.ilike("name", `${s.replace(/[%_]/g, "")}%`);
      const { data } = await query.order("retail_price_usd").limit(60);
      setPlans(data || []); setLoading(false);
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  const shown = useMemo(() => plans.slice(0, 24), [plans]);
  const pickDestination = (code) => {
    setQ(code);
    document.getElementById("plans")?.scrollIntoView({ behavior: "smooth", block: "start" });
    searchRef.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <header className="hero home-hero">
        <div className="hero-inner">
          <div className="topbar">
            <a className="brand" href="/"><img src="/logo.png" alt="PrimeSIM" />primesim</a>
            <nav className="topnav" aria-label="Main">
              <a className="home-nav-extra" href="#business">{t.nav.business}</a>
              <a href="/esims">{t.nav.esims}</a>
              <a href="/support">{t.nav.help}</a>
              <LangSwitch className="on-dark" />
              <a className="btn secondary" href="/account">{t.nav.signIn}</a>
            </nav>
          </div>
          <div className="tagline">{t.hero.eyebrow}</div>
          <h1>{t.hero.title}</h1>
          <p>{t.hero.subtitle}</p>
          <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); document.getElementById("plans")?.scrollIntoView({ behavior: "smooth" }); }}>
            <label htmlFor="home-search" className="home-sr">{t.hero.searchLabel}</label>
            <input id="home-search" ref={searchRef} className="input" type="search" autoComplete="off"
              placeholder={t.hero.searchPlaceholder} value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <div className="home-hero-ctas">
            <a className="btn home-cta" href="#plans">{t.hero.ctaPlans}</a>
            <a className="btn home-ghost" href="/support">{t.hero.ctaCompat}</a>
          </div>
        </div>
      </header>

      <section className="home-stats" aria-label={t.stats.label}>
        <ul>
          {t.stats.items.map(([value, label]) => (
            <li key={label}>
              {value ? <strong>{value}</strong> : <span className="home-stats-icon"><Icon name="shield" /></span>}
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </section>

      <Marquee items={CAMPAIGNS} lang={lang} label={t.ticker.label} pauseLabel={t.ticker.pause} playLabel={t.ticker.play} />

      <main className="wrap home-main">
        <div className="card home-preview">
          <span className="pill warn">{t.preview.pill}</span>{" "}
          <span className="note">{t.preview.text}</span>
        </div>

        <section id="plans" className="home-section home-plans" aria-labelledby="plans-title">
          <div className="home-head">
            <h2 id="plans-title">{q.trim() ? t.plans.results(q.trim()) : t.plans.popular}</h2>
            {!q.trim() && <p className="note">{t.plans.popularIntro}</p>}
          </div>
          <div aria-live="polite" aria-busy={loading}>
            {loading ? <p className="note">{t.plans.loading}</p> : (
              <div className="grid">
                {shown.map((p) => (
                  <div className="card plan" key={p.id}>
                    <div className="plan-title">
                      <Flag name={p.name} coverage={p.coverage} countries={p.countries} />
                      <span className="dest-name">{destinationOf(p.name)}</span>
                    </div>
                    <div className="gb">{gb(p.data_mb)}</div>
                    <div className="note">{p.validity_days} {t.plans.days} · {p.network_speed}</div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14 }}>
                      <span className="price">{money(p.retail_price_usd)}</span>
                      <a className="btn" href={`/buy?p=${p.id}`} aria-label={t.plans.buyLabel(p.name)}>{t.plans.buy}</a>
                    </div>
                  </div>
                ))}
                {!shown.length && q.trim() && <p className="note">{t.plans.none(q)}</p>}
              </div>
            )}
          </div>
          <ViewAllPlans />
        </section>

        <section className="home-section" aria-labelledby="how-title">
          <div className="home-head">
            <h2 id="how-title">{t.how.title}</h2>
            <p className="note">{t.how.intro}</p>
          </div>
          <ol className="home-steps">
            {t.how.steps.map(([title, body], i) => (
              <li className="home-step" key={title}>
                <span className="home-step-num" aria-hidden="true">{i + 1}</span>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="why" className="home-section" aria-labelledby="benefits-title">
          <div className="home-head"><h2 id="benefits-title">{t.benefits.title}</h2></div>
          <ul className="home-benefits">
            {t.benefits.items.map(([icon, title, body]) => (
              <li className="home-benefit" key={title}>
                <span className="home-benefit-icon"><Icon name={icon} /></span>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <section className="home-flags" aria-labelledby="flags-title">
        <h2 id="flags-title" className="home-flags-title">{t.flags.title}</h2>
        <Marquee variant="flags" flags={POPULAR_DESTINATIONS} lang={lang} label={t.flags.label}
          pauseLabel={t.flags.pause} playLabel={t.flags.play} onFlag={pickDestination} />
      </section>

      <HomeReviews lang={lang} />

      <div className="wrap home-main home-after">
        <section id="business" className="home-business" aria-labelledby="business-title">
          <div className="home-business-copy">
            <div className="home-kicker">{t.business.kicker}</div>
            <h2 id="business-title">{t.business.title}</h2>
            <p>{t.business.intro}</p>
            <a className="btn home-cta" href={t.business.ctaHref}>{t.business.cta}</a>
          </div>
          <ul className="home-business-grid">
            {t.business.cards.map(([title, body]) => (
              <li key={title}><h3>{title}</h3><p>{body}</p></li>
            ))}
          </ul>
        </section>

        <section className="home-app" aria-labelledby="app-title">
          <div>
            <div className="home-kicker">{t.app.kicker}</div>
            <h2 id="app-title">{t.app.title}</h2>
            <p>{t.app.body}</p>
            <p className="home-app-soon"><span className="pill">{t.app.soon}</span></p>
            <a href="/esims">{t.app.web} →</a>
          </div>
          <div className="home-app-visual" aria-hidden="true">
            <div className="home-phone">
              <img src="/logo.png" alt="" />
              <div className="home-phone-bar"><span style={{ width: "62%" }} /></div>
              <div className="home-phone-line" /><div className="home-phone-line short" />
            </div>
          </div>
        </section>

        <section className="home-trust" aria-label={t.trust.label}>
          {t.trust.items.map(([icon, title, body]) => (
            <div className="home-trust-item" key={title}>
              <span className="home-trust-icon"><Icon name={icon} /></span>
              <div><strong>{title}</strong><span>{body}</span></div>
            </div>
          ))}
        </section>
      </div>
      <SiteFooter />
    </>
  );
}
