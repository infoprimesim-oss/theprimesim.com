import "flag-icons/css/flag-icons.min.css";
import "./globals.css";
import "./theme.css";
import CallProvider from "../components/calls/CallProvider";
import AuthScript from "../components/AuthScript";
import ThemeToggle, { ThemeScript } from "../components/ThemeToggle"; // eslint-disable-line no-unused-vars -- <ThemeToggle /> is mounted in components/SiteHeader.js
import { I18nProvider, localeInfo, localePath } from "../lib/i18n";
import { getClientDictionaries, getRequestLocale, getT, languageAlternates } from "../lib/i18n-server";

// The language comes from the URL prefix (proxy.js → x-ps-lang header), so every page is rendered
// per request in the right language, with the right <html lang dir>, titles and hreflang links.
export async function generateMetadata() {
  const { lang, path } = await getRequestLocale();
  const t = await getT("common", lang);
  const title = t("meta.title");
  const description = t("meta.description");
  return {
    metadataBase: new URL("https://theprimesim.com"),
    title: { default: title, template: "%s — PrimeSIM" },
    description,
    applicationName: "PrimeSIM",
    keywords: ["eSIM", "PrimeSIM", "Prime Telekom", ...String(t("meta.keywords")).split(",").map((k) => k.trim()).filter(Boolean)],
    // Default for every page; private pages override with robots: noindex (see pageMetadata()).
    alternates: { canonical: localePath(path, lang), languages: languageAlternates(path) },
    openGraph: {
      type: "website",
      siteName: "PrimeSIM",
      locale: localeInfo(lang).og,
      url: localePath(path, lang),
      title: t("meta.ogTitle"),
      description: t("meta.ogDescription"),
      images: [{ url: "/logo.png", alt: "PrimeSIM" }],
    },
    twitter: { card: "summary", title: t("meta.ogTitle"), description: t("meta.ogDescription") },
    icons: { icon: "/logo.png" },
  };
}

export default async function RootLayout({ children }) {
  const { lang, dir, path } = await getRequestLocale();
  return (
    <html lang={localeInfo(lang).hreflang} dir={dir} suppressHydrationWarning>
      <head>
        <ThemeScript />
        <AuthScript />
      </head>
      <body className={dir === "rtl" ? "i18n-rtl" : undefined}>
        <I18nProvider lang={lang} path={path} dict={getClientDictionaries(lang)}>
          <CallProvider>{children}</CallProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
