import { notFound, permanentRedirect } from "next/navigation";
import SiteHeader, { SiteFooter } from "../../../components/SiteHeader";
import PlanDetail from "../../../components/plans/PlanDetail";
import { getDetail } from "../../../lib/plans-server";
import { fill, formatPrice, isSlug } from "../../../lib/plans";
import en from "../../../locales/plans/en.json";

// Pages are rendered on first visit and cached; catalogue data is refreshed every five minutes.
// Per-request: the language comes from the x-ps-lang header (proxy.js); catalogue fetches stay cached for 5 min in plans-server.
export const dynamic = "force-dynamic";

const SITE = "https://theprimesim.com";
const titleCase = (slug) => slug.split("-").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const res = await getDetail(slug);
  if (res.status === "missing" || res.status === "redirect") return {};
  const canonical = `/plans/${slug}`;
  if (res.status !== "ok") {
    const title = fill(en.metaFallbackTitle, { name: titleCase(slug) });
    return { title, alternates: { canonical }, openGraph: { title, type: "website", url: canonical } };
  }
  const d = res.detail.destination;
  const vars = { name: d.name, price: formatPrice(d.fromPrice, "en"), count: d.planCount };
  const title = fill(en.metaDetailTitle, vars), description = fill(en.metaDetailDesc, vars);
  return { title, description, alternates: { canonical }, openGraph: { title, description, type: "website", url: canonical } };
}

export default async function PlanDetailPage({ params }) {
  const { slug } = await params;
  const res = await getDetail(slug);
  if (res.status === "redirect") permanentRedirect(`/plans/${res.to}`);
  if (res.status === "missing" || !isSlug(slug)) notFound();
  const detail = res.status === "ok" ? res.detail : null; // null → the browser loads the catalogue itself
  const d = detail?.destination;
  const url = `${SITE}/plans/${slug}`;
  const jsonLd = d && [
    {
      "@context": "https://schema.org",
      "@type": "Product",
      name: `${d.name} eSIM`,
      description: fill(en.metaDetailDesc, { name: d.name, price: formatPrice(d.fromPrice, "en"), count: d.planCount }),
      category: "eSIM data plan",
      brand: { "@type": "Brand", name: "PrimeSIM" },
      image: d.imageUrl ? new URL(d.imageUrl, SITE).href : `${SITE}/logo.png`,
      url,
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "USD",
        lowPrice: d.fromPrice.toFixed(2),
        highPrice: d.maxPrice.toFixed(2),
        offerCount: d.planCount,
        availability: "https://schema.org/InStock",
        url,
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: en.crumbPlans, item: `${SITE}/plans` },
        { "@type": "ListItem", position: 2, name: `${d.name} eSIM`, item: url },
      ],
    },
  ];
  return (
    <>
      <SiteHeader />
      {/* Catalogue data serialised by us; "<" escaped so a product name can never close the script tag. */}
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />}
      <PlanDetail slug={slug} initial={detail} />
      <SiteFooter />
    </>
  );
}
