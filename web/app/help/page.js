import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import HelpIndex from "./HelpIndex";
import { HELP_ARTICLES, HELP_CATEGORIES, blockText } from "../../lib/help-content";
import { getLang, getT, pageMetadata } from "../../lib/i18n-server";
import { localeInfo } from "../../lib/i18n-core";

export async function generateMetadata() {
  const t = await getT("help");
  return pageMetadata({ path: "/help", title: t("ui.title"), description: t("ui.metaDesc") });
}

export default async function HelpPage() {
  const lang = await getLang();
  const t = await getT("help", lang);
  const articles = HELP_ARTICLES.map((a) => {
    const d = t.raw(`articles.${a.slug}`) || {};
    return { slug: a.slug, category: a.category, title: d.title, summary: d.summary, text: blockText(d.body) };
  });
  const categories = HELP_CATEGORIES.map((c) => ({ ...c, title: t(`categories.${c.id}.title`), desc: t(`categories.${c.id}.desc`) }));
  const faq = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: localeInfo(lang).hreflang,
    mainEntity: articles.map((a) => ({
      "@type": "Question",
      name: a.title,
      acceptedAnswer: { "@type": "Answer", text: a.summary },
    })),
  };
  return (
    <>
      <SiteHeader />
      {/* Our own static data, serialised and "<"-escaped — not user content. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, "\\u003c") }} />
      <HelpIndex ui={t.raw("ui")} categories={categories} articles={articles} />
      <SiteFooter />
    </>
  );
}
