"use client";
import SiteHeader, { SiteFooter } from "../components/SiteHeader";
import { useLang, useT } from "../lib/i18n";

export default function ErrorPage({ reset }) {
  const t = useT("common");
  const { href } = useLang();
  return (
    <>
      <SiteHeader />
      <main className="page">
        <div className="card narrow" role="alert">
          <h1>{t("error.title")}</h1>
          <p className="note">{t("error.text")}</p>
          <div className="i18n-row">
            <button className="btn" onClick={() => reset()}>{t("error.retry")}</button>
            <a className="btn secondary" href={href("/support")}>{t("footer.support")}</a>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
