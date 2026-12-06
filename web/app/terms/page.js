import html from "./content";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import LegalNote from "../../components/LegalNote";
import { getLang, getT, pageMetadata } from "../../lib/i18n-server";

export const generateMetadata = () => pageMetadata({ ns: "legal", path: "/terms", titleKey: "meta.terms" });

export default async function Terms() {
  const lang = await getLang();
  const t = await getT("legal", lang);
  return (
    <>
      <SiteHeader />
      <main className="page legal">
        <h1>{t("terms.title")}</h1>
        <LegalNote t={t} lang={lang} />
        {/* Binding contract text, verbatim English (see app/terms/content.js). */}
        <div lang="en" dir="ltr" className="i18n-legal-body" dangerouslySetInnerHTML={{ __html: html }} />
      </main>
      <SiteFooter />
    </>
  );
}
