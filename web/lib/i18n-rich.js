// t.rich for React (shared by client hooks and server helpers; no hooks here).
import { createElement, Fragment } from "react";

/**
 * Adds t.rich(key, vars, tags) to a translator from makeT():
 *   t.rich("agree", null, { a: (text, i) => <a key={i} href="/terms">{text}</a> })
 * renders "I agree to the <a>Terms</a>." with a real link. Unknown tags render as plain text.
 */
export function withRich(t) {
  t.rich = (key, vars, tags = {}) =>
    createElement(Fragment, null, ...t.parts(key, vars).map((p, i) =>
      p.tag && tags[p.tag] ? tags[p.tag](p.text, i) : createElement(Fragment, { key: i }, p.text)));
  return t;
}
