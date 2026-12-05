"use client";
import { useMemo, useState } from "react";
import { HELP_ARTICLES, HELP_CATEGORIES, HELP_UI, blockText, foldText } from "../../lib/help-content";
import { HelpIcon, LangToggle, useHelpLang, withLang } from "../../components/HelpLang";

export default function HelpIndex({ initialLang, fromQuery }) {
  const [lang, setLang] = useHelpLang(initialLang, fromQuery);
  const [query, setQuery] = useState("");
  const t = HELP_UI[lang];

  const index = useMemo(() => HELP_ARTICLES.map((a) => ({
    a,
    title: foldText(a.title[lang]),
    text: foldText(`${a.summary[lang]} ${blockText(a.body[lang])}`),
  })), [lang]);

  const words = foldText(query).split(/\s+/).filter(Boolean);
  const results = words.length
    ? index
        .filter((x) => words.every((w) => x.title.includes(w) || x.text.includes(w)))
        .sort((x, y) => words.filter((w) => y.title.includes(w)).length - words.filter((w) => x.title.includes(w)).length)
        .map((x) => x.a)
    : null;

  return (
    <main className="help" lang={lang}>
      <section className="help-hero">
        <div className="help-hero-in">
          <div className="help-top">
            <h1>{t.title}</h1>
            <LangToggle lang={lang} setLang={setLang} />
          </div>
          <p>{t.intro}</p>
          <form className="help-search" role="search" onSubmit={(e) => e.preventDefault()}>
            <label htmlFor="help-q" className="help-sr">{t.search}</label>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10 2a8 8 0 0 1 6.32 12.9l5.39 5.4-1.41 1.4-5.4-5.38A8 8 0 1 1 10 2zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12z" /></svg>
            <input id="help-q" type="search" className="input" value={query} autoComplete="off"
              placeholder={t.searchPlaceholder} onChange={(e) => setQuery(e.target.value)} />
          </form>
        </div>
      </section>

      <div className="help-wrap">
        {results ? (
          <section aria-live="polite">
            <h2 className="help-h2">{t.results(results.length)}</h2>
            {results.length ? (
              <ul className="help-results">
                {results.map((a) => (
                  <li key={a.slug}>
                    <a href={withLang(`/help/${a.slug}`, lang)}>
                      <b>{a.title[lang]}</b>
                      <span>{a.summary[lang]}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : <p className="note">{t.noResults}</p>}
          </section>
        ) : (
          <div className="help-cats">
            {HELP_CATEGORIES.map((c) => {
              const list = HELP_ARTICLES.filter((a) => a.category === c.id);
              return (
                <section key={c.id} className="card help-cat" aria-labelledby={`cat-${c.id}`}>
                  <div className="help-cat-head">
                    <HelpIcon name={c.icon} />
                    <div>
                      <h2 id={`cat-${c.id}`}>{c.title[lang]}</h2>
                      <p className="note">{c.desc[lang]} · {t.articles(list.length)}</p>
                    </div>
                  </div>
                  <ul>
                    {list.map((a) => <li key={a.slug}><a href={withLang(`/help/${a.slug}`, lang)}>{a.title[lang]}</a></li>)}
                  </ul>
                </section>
              );
            })}
          </div>
        )}

        <StillNeedHelp t={t} />
      </div>
    </main>
  );
}

export function StillNeedHelp({ t }) {
  return (
    <aside className="help-cta" aria-labelledby="help-cta-h">
      <div>
        <h2 id="help-cta-h">{t.stillNeed}</h2>
        <p>{t.stillNeedText}</p>
      </div>
      <div className="help-cta-actions">
        <a className="btn" href="/support">{t.contact}</a>
        <a className="btn secondary" href="mailto:support@primesimobile.com">{t.emailUs}</a>
      </div>
    </aside>
  );
}
