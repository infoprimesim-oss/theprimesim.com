import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import LegalNote from "../../components/LegalNote";
import { getLang, getT, pageMetadata } from "../../lib/i18n-server";
import { formatDate, localePath } from "../../lib/i18n-core";

export const generateMetadata = () => pageMetadata({ ns: "legal", path: "/refund", titleKey: "meta.refund" });

const UPDATED = "2026-12-05";
const bold = (text, i) => <b key={i}>{text}</b>;

export default async function Refund() {
  const lang = await getLang();
  const t = await getT("legal", lang);
  // Body: English (binding) or Turkish; other languages show the English body with translated headings.
  const own = t.has("refundBody.intro");
  const body = own ? {} : { lang: "en", dir: "ltr" };
  const B = (key, tags) => t.rich(`refundBody.${key}`, null, tags);
  return (
    <>
      <SiteHeader />
      <main className="page legal">
        <h1>{t("refund.title")}</h1>
        <p className="note">{t("refund.updated", { date: formatDate(UPDATED, lang, { style: "long" }) })} · {t.rich("refund.partOf", null, { a: (text, i) => <a key={i} href={localePath("/terms", lang)}>{text}</a> })}</p>
        <LegalNote t={t} lang={lang} translated={own} />
        <p {...body}>{B("intro", { b: bold })}</p>
        <h2>{t("refundH.when")}</h2>
        <ul {...body}>{["r1", "r2", "r3", "r4"].map((k) => <li key={k}>{B(k, { b: bold })}</li>)}</ul>
        <h2>{t("refundH.not")}</h2>
        <ul {...body}>{["n1", "n2", "n3"].map((k) => <li key={k}>{B(k)}</li>)}</ul>
        <h2>{t("refundH.how")}</h2>
        <p {...body}>{B("how", {
          a: (text, i) => <a key={i} href={localePath("/support", lang)}>{text}</a>,
          m: (text, i) => <a key={i} href="mailto:support@primesimobile.com">{text}</a>,
        })}</p>
      </main>
      <SiteFooter />
    </>
  );
}
