import { notFound } from "next/navigation";
import SiteHeader, { SiteFooter } from "../../../components/SiteHeader";
import StillNeedHelp from "../StillNeedHelp";
import { HELP_ARTICLES, getArticle } from "../../../lib/help-content";
import { getLang, getT, pageMetadata } from "../../../lib/i18n-server";
import { localePath } from "../../../lib/i18n-core";

export async function generateMetadata({ params }) {
  const { slug } = await params;
  if (!getArticle(slug)) return {};
  const t = await getT("help");
  return pageMetadata({ path: `/help/${slug}`, title: `${t(`articles.${slug}.title`)} — ${t("ui.title")}`, description: t(`articles.${slug}.summary`), type: "article" });
}

function Block({ b, ui, lang }) {
  switch (b.type) {
    case "h": return <h2>{b.text}</h2>;
    case "p": return <p>{b.text}</p>;
    case "steps": return <ol className="help-steps" aria-label={ui.stepsLabel}>{b.items.map((s, i) => <li key={i}>{s}</li>)}</ol>;
    case "list": return <ul className="help-list">{b.items.map((s, i) => <li key={i}>{s}</li>)}</ul>;
    case "tip": return <div className="help-note tip" role="note"><b>{ui.tip}</b><p>{b.text}</p></div>;
    case "warn": return <div className="help-note warn" role="note"><b>{ui.warn}</b><p>{b.text}</p></div>;
    case "links": return (
      <ul className="help-links">
        {b.items.map((l) => <li key={l.href}><a href={localePath(l.href, lang)}>{l.label}</a></li>)}
      </ul>
    );
    default: return null;
  }
}

export default async function HelpArticlePage({ params }) {
  const { slug } = await params;
  const meta = getArticle(slug);
  if (!meta) notFound();
  const lang = await getLang();
  const t = await getT("help", lang);
  const ui = t.raw("ui");
  const a = t.raw(`articles.${slug}`);
  // An article that is not translated yet falls back to English: say so to browsers and screen readers.
  const fallback = !t.has(`articles.${slug}`);
  const related = HELP_ARTICLES.filter((x) => x.category === meta.category && x.slug !== slug);

  return (
    <>
      <SiteHeader />
      <main className="help help-article-page">
        <div className="help-wrap narrow">
          <div className="help-top">
            <nav aria-label={ui.back} className="help-crumbs">
              <a href={localePath("/help", lang)}>{ui.back}</a>
              <span aria-hidden="true" className="i18n-arrow"> › </span>
              <span>{t(`categories.${meta.category}.title`)}</span>
            </nav>
          </div>
          <article className="card help-article" lang={fallback ? "en" : undefined} dir={fallback ? "ltr" : undefined}>
            <h1>{a.title}</h1>
            <p className="help-lead">{a.summary}</p>
            {a.body.map((b, i) => <Block key={i} b={b} ui={ui} lang={lang} />)}
          </article>

          {related.length > 0 && (
            <section className="help-related" aria-labelledby="help-rel-h">
              <h2 id="help-rel-h" className="help-h2">{ui.related}</h2>
              <ul>
                {related.map((r) => <li key={r.slug}><a href={localePath(`/help/${r.slug}`, lang)}>{t(`articles.${r.slug}.title`)}</a></li>)}
              </ul>
            </section>
          )}

          <StillNeedHelp ui={ui} supportHref={localePath("/support", lang)} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
