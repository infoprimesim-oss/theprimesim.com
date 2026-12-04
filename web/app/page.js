"use client";
import { useEffect, useMemo, useState } from "react";
import { supabase, money } from "../lib/supabase";
import { SiteFooter } from "../components/SiteHeader";
import Flag, { destinationOf } from "../components/Flag";

const FEATURED = ["Turkey · 5 GB · 30 days", "Europe · 10 GB · 30 days", "United Arab Emirates · 5 GB · 30 days", "Balkans · 5 GB · 30 days", "United States · 5 GB · 30 days", "Global One · 5 GB · 30 days", "Turkey · Unlimited · 7 days", "Saudi Arabia · 10 GB · 30 days"];
const ALIAS = { dubai: "United Arab Emirates", uae: "United Arab Emirates", usa: "United States", america: "United States", uk: "United Kingdom", england: "United Kingdom", "türkiye": "Turkey", turkiye: "Turkey", korea: "South Korea", global: "Global One", world: "Global One" };
const gb = (mb) => (mb == null ? "Unlimited" : mb < 1024 ? `${mb} MB` : `${Math.round(mb / 1024)} GB`);

export default function Home() {
  const [plans, setPlans] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const raw = q.trim(); const s = ALIAS[raw.toLowerCase()] || raw;
    const t = setTimeout(async () => {
      setLoading(true);
      let query = supabase.from("catalogue").select("*");
      if (!s) query = query.in("name", FEATURED);
      else if (s === raw && /^[a-z]{2}$/i.test(s)) query = query.contains("countries", [s.toUpperCase()]);
      else query = query.ilike("name", `${s.replace(/[%_]/g, "")}%`);
      const { data } = await query.order("retail_price_usd").limit(60);
      setPlans(data || []); setLoading(false);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const shown = useMemo(() => plans.slice(0, 24), [plans]);

  return (
    <>
      <header className="hero">
        <div className="hero-inner">
          <div className="topbar">
            <div className="brand"><img src="/logo.png" alt="PrimeSIM" />primesim</div>
            <nav className="topnav"><a href="/esims">My eSIMs</a><a href="/support">Help</a><a className="btn secondary" href="/account">Sign in</a></nav>
          </div>
          <div className="tagline">The future of connection</div>
          <h1>Stay connected in 190+ destinations. No roaming, no contracts.</h1>
          <p>Instant eSIM data plans for travellers — and a connectivity platform that airlines, banks and travel brands can sell under their own name.</p>
          <div className="search">
            <input className="input" placeholder="Where are you going? e.g. Turkey, Europe, Dubai… or a country code like TR" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
      </header>

      <main className="wrap">
        <div className="card" style={{ marginBottom: 14 }}>
          <span className="pill warn">Preview</span>{" "}
          <span className="note">Test mode: payments use Stripe test cards (4242 4242 4242 4242) and eSIMs are test profiles that do not connect. Live sales open when our network partner is connected.</span>
        </div>

        {loading ? <p className="note">Loading plans…</p> : (
          <div className="grid">
            {shown.map((p) => (
              <div className="card plan" key={p.id}>
                <div className="plan-title">
                  <Flag name={p.name} coverage={p.coverage} countries={p.countries} />
                  <span className="dest-name">{destinationOf(p.name)}</span>
                </div>
                <div className="gb">{gb(p.data_mb)}</div>
                <div className="note">{p.validity_days} days · {p.network_speed}</div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14 }}>
                  <span className="price">{money(p.retail_price_usd)}</span>
                  <a className="btn" href={`/buy?p=${p.id}`}>Buy</a>
                </div>
              </div>
            ))}
            {!shown.length && q.trim() && <p className="note">No plans found for “{q}”.</p>}
          </div>
        )}

        <section className="section">
          <h2>PrimeSIM for Business</h2>
          <p className="note">One connectivity platform, four ways to sell it.</p>
          <div className="b2b">
            {[
              ["Referral links", "Earn on every traveller you send. Live in a day."],
              ["Embedded widget", "Add eSIM to your checkout or booking confirmation."],
              ["White-label store", "Your brand, your domain, our network and AI support."],
              ["API & SDK", "Provision eSIMs straight from your app or platform."],
            ].map(([t, d]) => (
              <div className="card" key={t}><h3>{t}</h3><p className="note">{d}</p></div>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
