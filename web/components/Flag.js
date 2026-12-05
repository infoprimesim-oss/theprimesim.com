import { useId } from "react";
import { destinationOf, destinationToCode, isRegionCode, regionOf, hasFlag, countryName } from "../lib/flags";

export { destinationToCode, destinationOf } from "../lib/flags";

/**
 * Destination visual.
 *  - coverage "country": single SVG flag (flag-icons, bundled — no CDN)
 *  - coverage "region":  overlapping trio of the first 3 member flags + "+N" badge
 *  - coverage "global":  brand globe
 *  - unknown / no flag:  neutral globe
 * Props: name (plan or destination name), coverage, countries (ISO alpha-2 array), size ("sm" | "md" | "lg"),
 * label (optional accessible name in the page language, e.g. destinationLabel() from lib/plan-names.js).
 * When coverage/countries are missing (eSIM rows) they are derived from the name.
 */
export default function Flag({ name, coverage, countries, size = "md", className = "", label: labelProp }) {
  const dest = destinationOf(name) || "Destination";
  const codes = (Array.isArray(countries) ? countries : []).map((c) => String(c).toUpperCase()).filter(hasFlag);
  const derived = destinationToCode(name);

  let kind = coverage;
  if (!kind) kind = derived === "global" ? "global" : isRegionCode(derived) ? "region" : derived ? "country" : null;

  let content, label = dest;
  if (kind === "global") {
    content = <Globe brand />;
    label = `${dest} (worldwide)`;
  } else if (kind === "region") {
    const members = codes.length ? codes : regionOf(derived)?.sample || [];
    const extra = codes.length > 3 ? codes.length - 3 : 0;
    if (members.length) {
      content = (
        <span className="flag-trio">
          {members.slice(0, 3).map((c) => <span key={c} className={`flag-dot fi fis fi-${c.toLowerCase()}`} />)}
          {extra > 0 && <span className="flag-more">+{extra}</span>}
        </span>
      );
      label = codes.length ? `${dest}: ${codes.length} destinations` : `${dest} (regional)`;
    } else content = <Globe brand />;
  } else {
    const code = codes.length === 1 ? codes[0] : hasFlag(derived) ? derived : codes[0];
    if (code && (kind === "country" || !kind)) {
      content = <span className={`flag-rect fi fi-${code.toLowerCase()}`} />;
      if (dest === "Destination") label = countryName(code);
    } else content = <Globe />;
  }

  if (labelProp) label = labelProp;
  return (
    <span className={`flag flag-${size} ${className}`.trim()} role="img" aria-label={label} title={label}>
      {content}
    </span>
  );
}

function Globe({ brand = false }) {
  const id = useId().replace(/:/g, "");
  const [a, b, line] = brand ? ["#1fa8dc", "#262f5e", "rgba(255,255,255,.85)"] : ["#c9cfdf", "#8c94ae", "rgba(255,255,255,.9)"];
  return (
    <svg className={`flag-globe${brand ? " brand" : ""}`} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`g${id}`} cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </radialGradient>
      </defs>
      <circle cx="16" cy="16" r="15" fill={`url(#g${id})`} />
      <g fill="none" stroke={line} strokeWidth="1.3" strokeLinecap="round">
        <circle cx="16" cy="16" r="15" strokeOpacity=".35" />
        <ellipse cx="16" cy="16" rx="6.2" ry="15" />
        <line x1="16" y1="1" x2="16" y2="31" />
        <path d="M2.6 10.5h26.8M2.6 21.5h26.8" />
        <line x1="1" y1="16" x2="31" y2="16" />
      </g>
    </svg>
  );
}
