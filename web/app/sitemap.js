import { HELP_ARTICLES } from "../lib/help-content";
import { LOCALES, SITE_URL, localePath } from "../lib/i18n-core";

// Public, indexable pages. Every path is listed once per language with its hreflang alternates.
// To add pages (for example destination pages under /plans/<slug>), append their un-prefixed paths.
export const PUBLIC_PATHS = ["/", "/plans", "/help", "/support", "/terms", "/privacy", "/refund"];

export default function sitemap() {
  const paths = [...PUBLIC_PATHS, ...HELP_ARTICLES.map((a) => `/help/${a.slug}`)];
  const lastModified = new Date();
  return paths.flatMap((path) => {
    const languages = Object.fromEntries(LOCALES.map((l) => [l.hreflang, SITE_URL + localePath(path, l.code)]));
    languages["x-default"] = SITE_URL + localePath(path, "en");
    return LOCALES.map((l) => ({
      url: SITE_URL + localePath(path, l.code),
      lastModified,
      changeFrequency: path === "/" || path === "/plans" ? "daily" : "weekly",
      priority: path === "/" ? 1 : path === "/plans" ? 0.9 : path.startsWith("/help") ? 0.6 : 0.4,
      alternates: { languages },
    }));
  });
}
