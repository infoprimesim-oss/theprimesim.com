"use client";
import { HELP_ARTICLES, HELP_CATEGORIES, HELP_UI, getArticle } from "../../../lib/help-content";
import { LangToggle, useHelpLang, withLang } from "../../../components/HelpLang";
import { StillNeedHelp } from "../HelpIndex";

function Block({ b, lang, t }) {
  switch (b.type) {
    case "h": return <h2>{b.text}</h2>;
    case "p": return <p>{b.text}</p>;
    case "steps": return <ol className="help-steps" aria-label={t.stepsLabel}>{b.items.map((s, i) => <li key={i}>{s}</li>)}</ol>;
    case "list": return <ul className="help-list">{b.items.map((s, i) => <li key={i}>{s}</li>)}</ul>;
    case "tip": return <div className="help-note tip" role="note"><b>{t.tip}</b><p>{b.text}</p></div>;
    case "warn": return <div className="help-note warn" role="note"><b>{t.warn}</b><p>{b.text}</p></div>;
    case "links": return (
      <ul className="help-links">
        {b.items.map((l) => <li key={l.href}><a href={withLang(l.href, lang)}>{l.label}</a></li>)}
      </ul>
    );
    default: return null;
  }
}

export default function HelpArticle({ slug, initialLang, fromQuery }) {
  const [lang, setLang] = useHelpLang(initialLang, fromQuery);
  const t = HELP_UI[lang];
  const a = getArticle(slug);
  const cat = HELP_CATEGORIES.find((c) => c.id === a.category);
  const related = HELP_ARTICLES.filter((x) => x.category === a.category && x.slug !== a.slug);

  return (
    <main className="help help-article-page" lang={lang}>
      <div className="help-wrap narrow">
        <div className="help-top">
          <nav aria-label="Breadcrumb" className="help-crumbs">
            <a href={withLang("/help", lang)}>{t.back}</a>
            <span aria-hidden="true"> › </span>
            <span>{cat.title[lang]}</span>
          </nav>
          <LangToggle lang={lang} setLang={setLang} />
        </div>
        <article className="card help-article">
          <h1>{a.title[lang]}</h1>
          <p className="help-lead">{a.summary[lang]}</p>
          {a.body[lang].map((b, i) => <Block key={i} b={b} lang={lang} t={t} />)}
        </article>

        {related.length > 0 && (
          <section className="help-related" aria-labelledby="help-rel-h">
            <h2 id="help-rel-h" className="help-h2">{t.related}</h2>
            <ul>
              {related.map((r) => <li key={r.slug}><a href={withLang(`/help/${r.slug}`, lang)}>{r.title[lang]}</a></li>)}
            </ul>
          </section>
        )}

        <StillNeedHelp t={t} />
      </div>
    </main>
  );
}
