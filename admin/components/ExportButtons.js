"use client";
import { useState } from "react";
import { exportTable, canExport } from "../lib/export";
import { useConsole } from "./Console";

// Excel + PDF buttons. Hidden when the user may not export (finance.export / reports.view; reseller.portal for
// "reseller…" reports), so there is never a dead button.
//   rows     array, or async () => array (e.g. fetch every page before exporting)
//   meta     { filters: {label: value}, totals: {key: value} } — report key is taken from `report` (default: filename)
export function ExportButtons({ filename, title, columns, rows, meta, report, disabled, small = true }) {
  const { perms, me } = useConsole();
  const [busy, setBusy] = useState(null);
  const key = report || filename;
  if (!canExport(perms, key)) return null;
  const run = async (format) => {
    setBusy(format);
    try {
      const data = typeof rows === "function" ? await rows() : rows;
      const m = typeof meta === "function" ? meta(data) : meta;
      await exportTable({ filename, title, columns, rows: data, format, meta: { user: me?.email, ...m, report: key } });
    } catch (e) {
      if (!String(e?.message || "").length) console.error(e);     // exportTable already showed a toast
      else if (typeof rows === "function" && !/Dışa aktar|satır yok|sütun yok/.test(e.message)) window.dispatchEvent(new CustomEvent("ps-toast", { detail: { t: "bad", m: e.message } }));
    }
    setBusy(null);
  };
  const off = disabled || !!busy;
  return (
    <span className="btnrow" role="group" aria-label="Dışa aktar">
      <button type="button" className={`btn secondary${small ? " small" : ""}`} disabled={off} onClick={() => run("xlsx")}>{busy === "xlsx" ? "Hazırlanıyor…" : "Excel indir"}</button>
      <button type="button" className={`btn secondary${small ? " small" : ""}`} disabled={off} onClick={() => run("pdf")}>{busy === "pdf" ? "Hazırlanıyor…" : "PDF indir"}</button>
    </span>
  );
}
export default ExportButtons;
