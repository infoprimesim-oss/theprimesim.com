import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import PlansBrowser from "../../components/plans/PlansBrowser";
import { getListing } from "../../lib/plans-server";
import en from "../../locales/plans/en.json";

// Catalogue is read on the server with the publishable key and refreshed every five minutes.
// Per-request: the language comes from the x-ps-lang header (proxy.js); catalogue fetches stay cached for 5 min in plans-server.
export const dynamic = "force-dynamic";

export const metadata = {
  title: en.metaPlansTitle,
  description: en.metaPlansDesc,
  alternates: { canonical: "/plans" },
  openGraph: { title: en.metaPlansTitle, description: en.metaPlansDesc, type: "website", url: "/plans" },
};

export default async function PlansPage() {
  const listing = await getListing(); // null → the browser loads the catalogue itself
  const jsonLd = listing && {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: en.metaPlansTitle,
    numberOfItems: listing.totals.destinations,
    itemListElement: [...listing.global, ...listing.regional, ...listing.local].slice(0, 40).map((d, i) => ({
      "@type": "ListItem", position: i + 1, name: `${d.name} eSIM`, url: `https://theprimesim.com/plans/${d.slug}`,
    })),
  };
  return (
    <>
      <SiteHeader />
      {/* Catalogue data serialised by us; "<" escaped so a product name can never close the script tag. */}
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />}
      <PlansBrowser initial={listing} />
      <SiteFooter />
    </>
  );
}
