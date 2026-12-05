import SiteHeader, { SiteFooter } from "../components/SiteHeader";
import { getLang, getT } from "../lib/i18n-server";
import { localePath } from "../lib/i18n-core";

export default async function NotFound() {
  const lang = await getLang();
  const t = await getT("common", lang);
  return (
    <>
      <SiteHeader />
      <main className="page">
        <div className="card narrow">
          <h1>{t("notFound.title")}</h1>
          <p className="note">{t("notFound.text")}</p>
          <a className="btn" href={localePath("/", lang)}>{t("notFound.home")}</a>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
