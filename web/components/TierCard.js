import { money } from "../lib/supabase";

const NAME = { silver: "Silver", gold: "Gold", platinum: "Platinum" };
const COLOR = { silver: "var(--tier-silver)", gold: "var(--tier-gold)", platinum: "var(--tier-platinum)" };

// Cashback tier from my_account(): tier, cashback_pct, spend_12m_usd, next_tier, next_tier_pct,
// next_tier_min_usd, to_next_tier_usd, tier_window_months.
export default function TierCard({ acct }) {
  if (!acct?.tier) return null;
  const min = Number(acct.next_tier_min_usd || 0), spend = Number(acct.spend_12m_usd || 0);
  const pct = acct.next_tier ? Math.min(100, Math.round((100 * spend) / (min || 1))) : 100;
  return (
    <div className="card kpi">
      <div className="label">Cashback tier</div>
      <div className="value" style={{ color: COLOR[acct.tier] }}>{NAME[acct.tier]} · {Number(acct.cashback_pct)}%</div>
      <div style={{ background: "var(--track)", borderRadius: 6, height: 8, margin: "8px 0" }} role="progressbar"
        aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to next tier">
        <div style={{ width: `${pct}%`, background: COLOR[acct.next_tier || acct.tier], height: 8, borderRadius: 6 }} />
      </div>
      <div className="sub">
        {acct.next_tier
          ? <>Spend {money(acct.to_next_tier_usd)} more to reach {NAME[acct.next_tier]} ({Number(acct.next_tier_pct)}% cashback).</>
          : <>You are on our highest tier.</>}
        {" "}{money(spend)} spent in the last {acct.tier_window_months || 12} months.
      </div>
    </div>
  );
}

// "X USD expires on DATE" lines from my_account().expiring
export function ExpiringNote({ acct }) {
  const list = acct?.expiring || [];
  if (!list.length) return null;
  const fmt = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return (
    <div className="note small" style={{ marginTop: 6 }}>
      {list.slice(0, 3).map((x) => (
        <div key={x.expires_at}>⏳ {money(x.amount_usd)} cashback expires on {fmt(x.expires_at)}</div>
      ))}
      <div>Cashback and referral credit is used first and expires {acct.cashback_expiry_days || 365} days after it is earned. Top-ups never expire.</div>
    </div>
  );
}
