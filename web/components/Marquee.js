"use client";
import { useState } from "react";
import Flag from "./Flag";
import { countryName } from "../lib/flags";

/**
 * Infinite horizontal ticker ("yürüyen bant").
 *  - Pure CSS animation; the track holds two identical groups and slides by -50% for a seamless loop.
 *  - Pauses on hover and keyboard focus; a visible pause/play button satisfies WCAG 2.2.2.
 *  - prefers-reduced-motion: no animation, the second group is hidden and the row scrolls manually.
 *
 * Props
 *  items    campaign items: { id, icon, badge?, text, href? } where badge/text may be strings or {en,tr}
 *  flags    alternatively, an array of ISO alpha-2 codes (flag strip variant)
 *  variant  "campaign" (default) | "flags"
 *  lang     "en" | "tr"
 *  label    accessible name of the region
 *  speed    seconds per loop (default 40 campaign / 70 flags)
 *  onFlag   optional (code) => void; makes flag items buttons
 *  renderItem optional (item, isCopy) => ReactNode — custom item content (e.g. review cards);
 *           items then need an `id`, and `variant` names the CSS modifier (marquee-<variant>)
 */
export default function Marquee({ items = [], flags, variant = "campaign", lang = "en", label, speed, onFlag, pauseLabel, playLabel, renderItem }) {
  const [paused, setPaused] = useState(false);
  const isFlags = variant === "flags" || Array.isArray(flags);
  const isCustom = !isFlags && typeof renderItem === "function";
  const list = isFlags ? (flags || []) : items.filter((i) => !i.hidden);
  if (!list.length) return null;
  const pick = (v) => (v && typeof v === "object" ? v[lang] ?? v.en : v);
  const duration = `${speed || (isFlags ? 70 : 40)}s`;
  let regionNames = null;
  try { regionNames = new Intl.DisplayNames([lang], { type: "region" }); } catch {}
  const nameOf = (code) => { try { return regionNames?.of(code) || countryName(code); } catch { return countryName(code); } };

  const renderGroup = (copy) => (
    <ul className="marquee-group" aria-hidden={copy ? "true" : undefined}>
      {list.map((it) => {
        const tab = copy ? -1 : undefined;
        if (isFlags) {
          const name = nameOf(it);
          const inner = (<><span aria-hidden="true" className="marquee-flag-icon"><Flag name={countryName(it)} coverage="country" countries={[it]} size="sm" /></span><span>{name}</span></>);
          return (
            <li key={it} className="marquee-item marquee-flag">
              {onFlag
                ? <button type="button" className="marquee-link" tabIndex={tab} onClick={() => onFlag(it)}>{inner}</button>
                : inner}
            </li>
          );
        }
        if (isCustom) return <li key={it.id} className="marquee-item">{renderItem(it, copy)}</li>;
        const inner = (
          <>
            <span className="marquee-icon"><Icon name={it.icon} /></span>
            {it.badge && <span className="marquee-badge">{pick(it.badge)}</span>}
            <span className="marquee-text">{pick(it.text)}</span>
          </>
        );
        return (
          <li key={it.id} className="marquee-item">
            {it.href ? <a className="marquee-link" href={it.href} tabIndex={tab}>{inner}</a> : inner}
          </li>
        );
      })}
    </ul>
  );

  return (
    <section className={`marquee marquee-${isFlags ? "flags" : isCustom ? variant : "campaign"}${paused ? " marquee-paused" : ""}`} aria-label={label}>
      <div className="marquee-viewport">
        <div className="marquee-track" style={{ "--marquee-duration": duration }}>
          {renderGroup(false)}
          {renderGroup(true)}
        </div>
      </div>
      <button type="button" className="marquee-toggle" aria-pressed={paused} onClick={() => setPaused((p) => !p)}
        aria-label={paused ? (playLabel || "Play ticker") : (pauseLabel || "Pause ticker")}>
        {paused
          ? <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M5 3.5v9l7-4.5z" fill="currentColor" /></svg>
          : <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4.5 3h2.5v10H4.5zM9 3h2.5v10H9z" fill="currentColor" /></svg>}
      </button>
    </section>
  );
}

const PATHS = {
  percent: <><path d="M5 19 19 5" /><circle cx="7" cy="7" r="2.5" /><circle cx="17" cy="17" r="2.5" /></>,
  gift: <><rect x="3.5" y="8" width="17" height="4" rx="1" /><path d="M5 12v8h14v-8M12 8v12M12 8c-1.5-3-5-3.5-5-1.2C7 8 9 8 12 8Zm0 0c1.5-3 5-3.5 5-1.2C17 8 15 8 12 8Z" /></>,
  tag: <><path d="M3.5 12.3V4.5a1 1 0 0 1 1-1h7.8l8.2 8.2a1 1 0 0 1 0 1.4l-7.4 7.4a1 1 0 0 1-1.4 0Z" /><circle cx="8" cy="8" r="1.5" /></>,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.3 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.3-3.8-8.5S9.4 5.9 12 3.5Z" /></>,
  infinity: <path d="M12 12c-2-2.6-3.6-4-5.5-4a4 4 0 0 0 0 8c1.9 0 3.5-1.4 5.5-4Zm0 0c2 2.6 3.6 4 5.5 4a4 4 0 0 0 0-8c-1.9 0-3.5 1.4-5.5 4Z" />,
  chat: <><path d="M4 5.5h16v10H9.5L5.5 19v-3.5H4Z" /><path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01" /></>,
  bolt: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6Z" />,
  shield: <><path d="M12 3.5 19 6v5.5c0 4.3-3 7.6-7 9-4-1.4-7-4.7-7-9V6Z" /><path d="m9 12 2.2 2.2L15.5 10" /></>,
  coin: <><circle cx="12" cy="12" r="8.5" /><path d="M14.5 9.2c-.5-.9-1.4-1.4-2.5-1.4-1.5 0-2.6.8-2.6 2s1 1.7 2.6 2.1c1.6.4 2.6.9 2.6 2.1s-1.1 2.1-2.6 2.1c-1.2 0-2.1-.5-2.6-1.4M12 6.3v1.5M12 16.2v1.5" /></>,
};

export function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name] || PATHS.bolt}
    </svg>
  );
}
