"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import Flag from "./Flag";

export default function EsimCard({ esim }) {
  const [qr, setQr] = useState(null);
  const [show, setShow] = useState(false);
  useEffect(() => { if (esim.activation_code) QRCode.toDataURL(esim.activation_code, { margin: 1, width: 220 }).then(setQr); }, [esim.activation_code]);
  const isTest = (esim.smdp_address || "").includes(".test.");
  return (
    <div className="card esim">
      <div className="esim-head">
        <div><div className="note">eSIM · ICCID {esim.iccid}</div><div className="esim-title"><Flag name={esim.plan || esim.products?.name} coverage={esim.products?.coverage} countries={esim.products?.countries} /><h3>{esim.plan || esim.products?.name}</h3></div></div>
        <span className={`pill ${esim.status === "active" ? "good" : esim.status === "cancelled" ? "bad" : ""}`}>{esim.status}</span>
      </div>
      {isTest && <p className="pill warn block">Test eSIM — issued in test mode, it will not connect to a network.</p>}
      {esim.status !== "cancelled" && (
        <div className="esim-body">
          {qr && <img src={qr} alt="eSIM QR code" width={180} height={180} />}
          <div>
            <a className="btn" href={esim.ios_install_url} target="_blank" rel="noreferrer">Install on iPhone (one tap)</a>
            <ol className="note steps">
              <li>Connect to Wi-Fi.</li>
              <li><b>iPhone:</b> tap the button above, or Settings › Cellular › Add eSIM › Use QR Code.</li>
              <li><b>Android:</b> Settings › Network &amp; internet › SIMs › Add eSIM, then scan the QR code.</li>
              <li>On arrival: turn this line on for mobile data and enable <b>Data Roaming</b> for it.</li>
            </ol>
            <button className="btn secondary small" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"} manual install details</button>
            {show && <div className="manual"><div><span>SM-DP+ address</span><code>{esim.smdp_address}</code></div><div><span>Activation code</span><code>{esim.matching_id}</code></div></div>}
          </div>
        </div>
      )}
    </div>
  );
}
