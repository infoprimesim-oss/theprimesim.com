// Shared table export for console screens.
// STUB (catalogue branch): the real implementation comes from the admin-ops branch and replaces this file on merge.
// Contract: exportTable({ filename, title, columns: [{ key, label }], rows, format: 'xlsx' | 'pdf' })
//   xlsx -> here: UTF-8 CSV download that Excel opens directly (no spreadsheet library in the stub)
//   pdf  -> here: print view in a new window ("Save as PDF")
const cell = (v) => (v == null ? "" : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export async function exportTable({ filename = "export", title = "", columns = [], rows = [], format = "xlsx" }) {
  if (format === "pdf") {
    const w = window.open("", "_blank");
    if (!w) throw new Error("Açılır pencere engellendi. Bu site için açılır pencerelere izin verin.");
    w.document.write(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(title || filename)}</title>
<style>body{font:12px system-ui,sans-serif;margin:24px;color:#1b2140}h1{font-size:16px}table{border-collapse:collapse;width:100%}
th,td{border:1px solid #cfd6e8;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f3f5fa}</style></head><body>
<h1>${esc(title || filename)}</h1><p>${esc(new Date().toLocaleString("tr-TR"))} · ${rows.length} satır</p>
<table><thead><tr>${columns.map((c) => `<th>${esc(c.label)}</th>`).join("")}</tr></thead>
<tbody>${rows.map((r) => `<tr>${columns.map((c) => `<td>${esc(cell(r[c.key]))}</td>`).join("")}</tr>`).join("")}</tbody></table></body></html>`);
    w.document.close(); w.focus(); w.print();
    return;
  }
  const q = (s) => `"${cell(s).replace(/"/g, '""')}"`;
  const csv = [columns.map((c) => q(c.label)).join(";"), ...rows.map((r) => columns.map((c) => q(r[c.key])).join(";"))].join("\r\n");
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = `${filename}.csv`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
