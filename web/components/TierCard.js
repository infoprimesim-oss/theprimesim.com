"use client";
import { formatDate, formatMoney, formatPercent, useLang, useT } from "../lib/i18n";

// Tier names are product names and stay as they are in every language.
const NAME = { silver: "Silver", gold: "Gold", platinum: "Platinum" };
const COLOR = { silver: "var(--tier-silver)", gold: "var(--tier-gold)", platinum: "var(--tier-platinum)" };
export const tierName = (tier) => NAME[tier] || (tier ? tier[0].toUpperCase() + tier.slice(1) : "");

// Cashback tier from my_account(): tier, cashback_pct, spend_12m_usd, next_tier, next_tier_pct,
// next_tier_min_usd, to_next_tier_usd, tier_window_months.
export default function TierCard({ acct }) {
  const { lang } = useLang();
  const t = useT("wallet");
  if (!acct?.tier) return null;
  const min = Number(acct.next_tier_min_usd || 0), spend = Number(acct.spend_12m_usd || 0);
  const pct = acct.next_tier ? Math.min(100, Math.round((100 * spend) / (min || 1))) : 100;
  return (
    <div className="card kpi">
      <div className="label">{t("tier.label")}</div>
      <div className="value" style={{ color: COLOR[acct.tier] }}>{tierName(acct.tier)} · {formatPercent(acct.cashback_pct, lang)}</div>
      <div className="i18n-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("tier.progress")}>
        <div style={{ width: `${pct}%`, background: COLOR[acct.next_tier || acct.tier] }} />
      </div>
      <div className="sub">
        {acct.next_tier
          ? t("tier.next", { amount: formatMoney(acct.to_next_tier_usd, lang), tier: tierName(acct.next_tier), pct: formatPercent(acct.next_tier_pct, lang) })
          : t("tier.top")}
        {" "}{t("tier.spent", { amount: formatMoney(spend, lang), count: Number(acct.tier_window_months || 12) })}
      </div>
    </div>
  );
}

// "X USD expires on DATE" lines from my_account().expiring
export function ExpiringNote({ acct }) {
  const { lang } = useLang();
  const t = useT("wallet");
  const list = acct?.expiring || [];
  if (!list.length) return null;
  return (
    <div className="note small i18n-expiring">
      {list.slice(0, 3).map((x) => (
        <div key={x.expires_at}>⏳ {t("expiring.line", { amount: formatMoney(x.amount_usd, lang), date: formatDate(String(x.expires_at).slice(0, 10), lang) })}</div>
      ))}
      <div>{t("expiring.note", { count: Number(acct.cashback_expiry_days || 365) })}</div>
    </div>
  );
}
