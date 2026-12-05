import { notFound } from "next/navigation";
import SiteHeader, { SiteFooter } from "../../../components/SiteHeader";
import HelpArticle from "./HelpArticle";
import { HELP_ARTICLES, getArticle, normLang } from "../../../lib/help-content";

export function generateStaticParams() {
  return HELP_ARTICLES.map((a) => ({ slug: a.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params, searchParams }) {
  const { slug } = await params;
  const a = getArticle(slug);
  if (!a) return {};
  const lang = normLang((await searchParams)?.lang) || "en";
  const title = `${a.title[lang]} — PrimeSIM ${lang === "tr" ? "Yardım" : "Help"}`;
  return {
    title,
    description: a.summary[lang],
    metadataBase: new URL("https://theprimesim.com"),
    alternates: {
      canonical: `/help/${slug}?lang=${lang}`,
      languages: { tr: `/help/${slug}?lang=tr`, en: `/help/${slug}?lang=en` },
    },
    openGraph: { title, description: a.summary[lang], type: "article", locale: lang === "tr" ? "tr_TR" : "en_US" },
  };
}

export default async function HelpArticlePage({ params, searchParams }) {
  const { slug } = await params;
  if (!getArticle(slug)) notFound();
  const q = normLang((await searchParams)?.lang);
  return (
    <>
      <SiteHeader />
      <HelpArticle slug={slug} initialLang={q || "en"} fromQuery={!!q} />
      <SiteFooter />
    </>
  );
}
