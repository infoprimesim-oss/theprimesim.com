import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import HelpIndex from "./HelpIndex";
import { HELP_ARTICLES, HELP_UI, normLang } from "../../lib/help-content";

export async function generateMetadata({ searchParams }) {
  const lang = normLang((await searchParams)?.lang) || "en";
  const t = HELP_UI[lang];
  return {
    title: t.metaTitle,
    description: t.metaDesc,
    metadataBase: new URL("https://theprimesim.com"),
    alternates: { canonical: `/help?lang=${lang}`, languages: { tr: "/help?lang=tr", en: "/help?lang=en" } },
    openGraph: { title: t.metaTitle, description: t.metaDesc, type: "website", locale: lang === "tr" ? "tr_TR" : "en_US" },
  };
}

export default async function HelpPage({ searchParams }) {
  const q = normLang((await searchParams)?.lang);
  const lang = q || "en";
  const faq = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: lang,
    mainEntity: HELP_ARTICLES.map((a) => ({
      "@type": "Question",
      name: a.title[lang],
      acceptedAnswer: { "@type": "Answer", text: a.summary[lang] },
    })),
  };
  return (
    <>
      <SiteHeader />
      {/* Our own static data, serialised and "<"-escaped — not user content. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, "\\u003c") }} />
      <HelpIndex initialLang={lang} fromQuery={!!q} />
      <SiteFooter />
    </>
  );
}
