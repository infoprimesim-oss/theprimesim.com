"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import Flag from "./Flag";
import { useLang, useT } from "../lib/i18n";
import { localizePlanName } from "../lib/plan-names";

const bold = (text, i) => <b key={i}>{text}</b>;

export default function EsimCard({ esim }) {
  const { lang } = useLang();
  const t = useT("esims");
  const tc = useT("common");
  const [qr, setQr] = useState(null);
  const [show, setShow] = useState(false);
  useEffect(() => { if (esim.activation_code) QRCode.toDataURL(esim.activation_code, { margin: 1, width: 220 }).then(setQr); }, [esim.activation_code]);
  const isTest = (esim.smdp_address || "").includes(".test.");
  const name = esim.plan || esim.products?.name;
  const title = localizePlanName(name, lang, tc);
  const status = t.raw(`status.${esim.status}`) ? t(`status.${esim.status}`) : esim.status;
  return (
    <div className="card esim">
      <div className="esim-head">
        <div>
          <div className="note">{t("card.iccid", { iccid: esim.iccid })}</div>
          <div className="esim-title"><Flag name={name} coverage={esim.products?.coverage} countries={esim.products?.countries} label={title} /><h3>{title}</h3></div>
        </div>
        <span className={`pill ${esim.status === "active" ? "good" : esim.status === "cancelled" ? "bad" : ""}`}>{status}</span>
      </div>
      {isTest && <p className="pill warn block">{t("card.test")}</p>}
      {esim.status !== "cancelled" && (
        <div className="esim-body">
          {qr && <img src={qr} alt={t("card.qrAlt")} width={180} height={180} />}
          <div>
            <a className="btn" href={esim.ios_install_url} target="_blank" rel="noreferrer">{t("card.installIos")}</a>
            <ol className="note steps">
              <li>{t("card.step1")}</li>
              <li>{t.rich("card.step2", null, { b: bold })}</li>
              <li>{t.rich("card.step3", null, { b: bold })}</li>
              <li>{t.rich("card.step4", null, { b: bold })}</li>
            </ol>
            <button className="btn secondary small" onClick={() => setShow(!show)} aria-expanded={show}>{show ? t("card.hideManual") : t("card.showManual")}</button>
            {show && <div className="manual"><div><span>{t("card.smdp")}</span><code dir="ltr">{esim.smdp_address}</code></div><div><span>{t("card.activation")}</span><code dir="ltr">{esim.matching_id}</code></div></div>}
          </div>
        </div>
      )}
    </div>
  );
}
