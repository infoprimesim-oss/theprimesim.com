import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import LegalNote from "../../components/LegalNote";
import { getLang, getT, pageMetadata } from "../../lib/i18n-server";
import { formatDate } from "../../lib/i18n-core";

export const generateMetadata = () => pageMetadata({ ns: "legal", path: "/privacy", titleKey: "meta.privacy" });

const UPDATED = "2026-12-05";
const bold = (text, i) => <b key={i}>{text}</b>;
const mail = (text, i) => <a key={i} href="mailto:support@primesimobile.com">{text}</a>;

export default async function Privacy() {
  const lang = await getLang();
  const t = await getT("legal", lang);
  // Body: English (binding) or Turkish; other languages show the English body with translated headings.
  const own = t.has("privacyBody.intro");
  const body = own ? {} : { lang: "en", dir: "ltr" };
  const B = (key, tags) => t.rich(`privacyBody.${key}`, null, tags);
  return (
    <>
      <SiteHeader />
      <main className="page legal">
        <h1>{t("privacy.title")}</h1>
        <p className="note">{t("privacy.updated", { date: formatDate(UPDATED, lang, { style: "long" }) })}</p>
        <LegalNote t={t} lang={lang} translated={own} />
        <p {...body}>{B("intro")}</p>
        <h2>{t("privacyH.collect")}</h2>
        <ul {...body}>{["c1", "c2", "c3", "c4", "c5"].map((k) => <li key={k}>{B(k, { b: bold })}</li>)}</ul>
        <h2>{t("privacyH.why")}</h2>
        <ul {...body}>{["w1", "w2", "w3", "w4"].map((k) => <li key={k}>{B(k)}</li>)}</ul>
        <h2>{t("privacyH.ai")}</h2>
        <p {...body}>{B("ai")}</p>
        <h2>{t("privacyH.share")}</h2>
        <p {...body}>{B("share")}</p>
        <h2>{t("privacyH.keep")}</h2>
        <p {...body}>{B("keep")}</p>
        <h2>{t("privacyH.rights")}</h2>
        <p {...body}>{B("rights", { a: mail })}</p>
        <h2>{t("privacyH.contact")}</h2>
        <p dir="ltr" className="i18n-legal-contact">Prime Telekom &amp; Teknoloji A.S., Türkiye · <a href="mailto:support@primesimobile.com">support@primesimobile.com</a> · <a href="mailto:infoprimesim@gmail.com">infoprimesim@gmail.com</a></p>
      </main>
      <SiteFooter />
    </>
  );
}
