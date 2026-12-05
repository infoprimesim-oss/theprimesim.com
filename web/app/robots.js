import { SITE_URL } from "../lib/i18n-core";

// Account pages (orders, eSIMs, wallet, calls, checkout) carry <meta name="robots" content="noindex">;
// they stay crawlable so that tag is seen. All 12 language versions are listed in the sitemap.
export default function robots() {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
