// Shared Excel / PDF export of the admin console.
//
//   import { exportTable } from "../lib/export";
//   await exportTable({
//     filename: "siparisler",                       // without extension; date + extension are added
//     title: "Siparişler",
//     columns: [{ key: "order_no", label: "Sipariş" }, { key: "net_usd", label: "Tutar", format: "money" }],
//     rows,                                         // array of objects (values read by column key)
//     format: "xlsx" | "pdf",
//     meta: { filters: { Tarih: "01.11.2026 – 30.11.2026" }, user: "…", report: "orders", totals: { net_usd: 123 } },
//   });
//
// Column formats: money (USD, 2 decimals) · date (date or date-time) · number · percent (44.8 -> 44,8 %).
// meta (all optional): filters {label: value} · user · report (audit key, default = filename) · totals {key: value}
// (bold last row) · note (free text under the report information).
//
// Every export is first recorded with the RPC admin_log_export (permission finance.export or reports.view;
// reports named "reseller…" also accept reseller.portal). No log entry -> no file. The promise resolves with
// { ok, filename, rows } after the download started and rejects with an Error (Turkish message) otherwise;
// a toast is shown in both cases, so callers do not have to handle the message themselves.
// exceljs / jspdf / jspdf-autotable and the PDF fonts are loaded on demand (dynamic import / fetch).
import { supabase } from "./supabase";
import { errText } from "./errors";

export const EXPORT_PERMS = ["finance.export", "reports.view"];
// May this permission list export the given report? (same rule as the database)
export const canExport = (perms = [], report = "") =>
  EXPORT_PERMS.some((p) => perms.includes(p)) || (String(report).startsWith("reseller") && perms.includes("reseller.portal"));

const NAVY = "262F5E", LINE = "E3E7F1", ZEBRA = "F6F8FC";
const pad = (n) => String(n).padStart(2, "0");
const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const safeName = (s) => String(s || "rapor").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/İ/g, "I")
  .replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "rapor";
const isDateOnly = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const toDate = (v) => {
  if (v == null || v === "") return null;
  if (v instanceof Date) return isNaN(v) ? null : v;
  const d = isDateOnly(v) ? new Date(`${v}T00:00:00`) : new Date(v);
  return isNaN(d) ? null : d;
};
const toNum = (v) => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));
const trDate = (d, withTime) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}${withTime ? ` ${pad(d.getHours())}:${pad(d.getMinutes())}` : ""}`;
const trNum = (n, min = 0, max = 2) => n.toLocaleString("tr-TR", { minimumFractionDigits: min, maximumFractionDigits: max });

// Plain text of a cell (PDF, column widths)
export function cellText(v, format) {
  if (v == null || v === "") return "";
  if (format === "money") { const n = toNum(v); return n == null ? String(v) : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }
  if (format === "number") { const n = toNum(v); return n == null ? String(v) : trNum(n); }
  if (format === "percent") { const n = toNum(v); return n == null ? String(v) : `%${trNum(n, 0, 1)}`; }
  if (format === "date") { const d = toDate(v); return d ? trDate(d, !isDateOnly(v) && (d.getHours() + d.getMinutes() > 0 || typeof v !== "string" || v.length > 10)) : String(v); }
  if (typeof v === "boolean") return v ? "Evet" : "Hayır";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

const infoRows = ({ title, rows, meta, logged }) => {
  const when = logged?.at ? new Date(logged.at) : new Date();
  const out = [["Rapor", title], ["Oluşturulma zamanı", trDate(when, true) + (logged?.timezone ? ` (${logged.timezone})` : "")],
    ["Oluşturan", logged?.email || meta?.user || "—"], ["Satır sayısı", String(rows.length)]];
  for (const [k, v] of Object.entries(meta?.filters || {})) if (v != null && v !== "") out.push([`Filtre: ${k}`, String(v)]);
  if (meta?.note) out.push(["Not", String(meta.note)]);
  out.push(["Kaynak", "PrimeSIM Yönetim Konsolu — admin.theprimesim.com"]);
  out.push(["Gizlilik", "Şirket içi kullanım içindir. Kişisel veri içerebilir; KVKK/GDPR kapsamında paylaşmayın."]);
  return out;
};

// ───────── Excel ─────────
export async function buildXlsx({ title, columns, rows, meta, logged }) {
  const mod = await import("exceljs/dist/exceljs.min.js");
  const ExcelJS = mod.default?.Workbook ? mod.default : mod;
  const wb = new ExcelJS.Workbook();
  wb.creator = "PrimeSIM Yönetim Konsolu"; wb.created = new Date();
  const ws = wb.addWorksheet(String(title || "Rapor").replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Rapor", { views: [{ state: "frozen", ySplit: 1 }] });
  const numFmt = { money: '"$"#,##0.00', number: "#,##0.##", percent: '0.0"%"' };
  ws.columns = columns.map((c) => {
    const longest = Math.max(String(c.label).length, ...rows.slice(0, 500).map((r) => cellText(r[c.key], c.format).length));
    return { header: c.label, key: c.key, width: Math.min(Math.max(longest + 3, 9), 60) };
  });
  const value = (v, c) => {
    if (v == null || v === "") return null;
    if (c.format === "money" || c.format === "number" || c.format === "percent") { const n = toNum(v); return n == null ? String(v) : n; }
    if (c.format === "date") { const d = toDate(v); return d ? new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds())) : String(v); }
    if (typeof v === "boolean") return v ? "Evet" : "Hayır";
    if (typeof v === "object") return JSON.stringify(v);
    return v;
  };
  for (const r of rows) ws.addRow(columns.map((c) => value(r[c.key], c)));
  if (meta?.totals) {
    const tr = ws.addRow(columns.map((c, i) => (meta.totals[c.key] != null ? value(meta.totals[c.key], c) : i === 0 ? "Toplam" : null)));
    tr.font = { bold: true }; tr.eachCell({ includeEmpty: true }, (cell) => { cell.border = { top: { style: "thin", color: { argb: `FF${NAVY}` } } }; });
  }
  columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (numFmt[c.format]) { col.numFmt = numFmt[c.format]; col.alignment = { horizontal: "right" }; }
    if (c.format === "date") col.numFmt = rows.some((r) => r[c.key] && !isDateOnly(r[c.key])) ? "dd.mm.yyyy hh:mm" : "dd.mm.yyyy";
  });
  const head = ws.getRow(1);
  head.height = 22;
  head.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${NAVY}` } };
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    cell.border = { bottom: { style: "thin", color: { argb: `FF${LINE}` } } };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };

  const info = wb.addWorksheet("Rapor bilgisi");
  info.columns = [{ width: 26 }, { width: 90 }];
  for (const r of infoRows({ title, rows, meta, logged })) info.addRow(r);
  info.getColumn(1).font = { bold: true, color: { argb: `FF${NAVY}` } };
  info.getColumn(2).alignment = { wrapText: true, vertical: "top" };
  return wb.xlsx.writeBuffer();
}

// ───────── PDF ─────────
let fontCache = null;
const b64 = (buf) => { let s = ""; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
async function loadPdfAssets() {
  if (fontCache) return fontCache;
  const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`Dosya yüklenemedi: ${url}`); return r.arrayBuffer(); };
  const [regular, bold, logo] = await Promise.all([get("/fonts/DejaVuSans.ttf"), get("/fonts/DejaVuSans-Bold.ttf"), get("/logo.png").catch(() => null)]);
  fontCache = { regular: b64(regular), bold: b64(bold), logo: logo ? `data:image/png;base64,${b64(logo)}` : null };
  return fontCache;
}

// assets: { regular, bold } base64 TTF (Latin Extended: ğ ş ı İ ç ö ü), logo data URL (optional)
export async function buildPdf({ title, columns, rows, meta, logged, assets }) {
  const { jsPDF } = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const wide = columns.length > 6;
  const doc = new jsPDF({ orientation: wide ? "landscape" : "portrait", unit: "pt", format: "a4", compress: true });
  doc.addFileToVFS("DejaVuSans.ttf", assets.regular); doc.addFont("DejaVuSans.ttf", "DejaVuSans", "normal");
  doc.addFileToVFS("DejaVuSans-Bold.ttf", assets.bold); doc.addFont("DejaVuSans-Bold.ttf", "DejaVuSans", "bold");
  doc.setFont("DejaVuSans", "normal");
  doc.setProperties({ title: String(title), creator: "PrimeSIM Yönetim Konsolu" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 36;
  const when = logged?.at ? new Date(logged.at) : new Date();
  const filters = Object.entries(meta?.filters || {}).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}: ${v}`).join("   ·   ");
  const sub = `${trDate(when, true)}   ·   ${logged?.email || meta?.user || ""}   ·   ${rows.length} satır`;

  const header = () => {
    doc.setFillColor(38, 47, 94); doc.rect(0, 0, W, 4, "F");
    let x = M;
    if (assets.logo) { try { doc.addImage(assets.logo, "PNG", M, 16, 30, 30); x = M + 40; } catch { /* logo is optional */ } }
    doc.setFont("DejaVuSans", "bold"); doc.setFontSize(13); doc.setTextColor(27, 33, 64);
    doc.text(String(title), x, 29);
    doc.setFont("DejaVuSans", "normal"); doc.setFontSize(8); doc.setTextColor(93, 101, 133);
    doc.text(sub, x, 42);
    doc.setFont("DejaVuSans", "bold"); doc.setFontSize(9); doc.setTextColor(38, 47, 94);
    doc.text("PrimeSIM", W - M, 29, { align: "right" });
    doc.setFont("DejaVuSans", "normal"); doc.setFontSize(7); doc.setTextColor(93, 101, 133);
    doc.text("Yönetim Konsolu", W - M, 40, { align: "right" });
    doc.setDrawColor(227, 231, 241); doc.line(M, 54, W - M, 54);
  };
  let startY = 66;
  if (filters) {
    doc.setFont("DejaVuSans", "normal"); doc.setFontSize(8); doc.setTextColor(93, 101, 133);
    const lines = doc.splitTextToSize(`Filtreler — ${filters}`, W - 2 * M);
    doc.text(lines, M, startY + 2); startY += lines.length * 10 + 6;
  }
  const right = (c) => ["money", "number", "percent"].includes(c.format);
  autoTable(doc, {
    head: [columns.map((c) => c.label)],
    body: rows.map((r) => columns.map((c) => cellText(r[c.key], c.format))),
    foot: meta?.totals ? [columns.map((c, i) => (meta.totals[c.key] != null ? cellText(meta.totals[c.key], c.format) : i === 0 ? "Toplam" : ""))] : undefined,
    showFoot: "lastPage",
    startY, margin: { top: 66, left: M, right: M, bottom: 40 },
    styles: { font: "DejaVuSans", fontStyle: "normal", fontSize: wide ? 7 : 8, cellPadding: 4, textColor: [27, 33, 64], lineColor: [227, 231, 241], lineWidth: 0.5, overflow: "linebreak" },
    headStyles: { font: "DejaVuSans", fontStyle: "bold", fillColor: [38, 47, 94], textColor: 255, halign: "left" },
    footStyles: { font: "DejaVuSans", fontStyle: "bold", fillColor: [238, 241, 248], textColor: [27, 33, 64] },
    alternateRowStyles: { fillColor: [246, 248, 252] },
    columnStyles: Object.fromEntries(columns.map((c, i) => [i, right(c) ? { halign: "right" } : {}])),
    didParseCell: (d) => { if (d.section !== "body" && right(columns[d.column.index])) d.cell.styles.halign = "right"; },
    didDrawPage: header,
  });
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); doc.setFont("DejaVuSans", "normal"); doc.setFontSize(7); doc.setTextColor(93, 101, 133);
    doc.text("PrimeSIM · Şirket içi kullanım içindir, kişisel veri içerebilir.", M, H - 20);
    doc.text(`Sayfa ${p} / ${pages}`, W - M, H - 20, { align: "right" });
  }
  return doc.output("arraybuffer");
}

const toast = (t, m) => { try { window.dispatchEvent(new CustomEvent("ps-toast", { detail: { t, m } })); } catch { /* no window */ } };
function download(buffer, name, type) {
  const url = URL.createObjectURL(new Blob([buffer], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function exportTable({ filename, title, columns, rows, format, meta } = {}) {
  try {
    if (!["xlsx", "pdf"].includes(format)) throw new Error("Geçersiz dışa aktarma biçimi.");
    if (!Array.isArray(columns) || !columns.length) throw new Error("Dışa aktarılacak sütun yok.");
    const data = Array.isArray(rows) ? rows : [];
    if (!data.length) throw new Error("Dışa aktarılacak satır yok.");
    const base = safeName(filename || title);
    const { data: logged, error } = await supabase.rpc("admin_log_export", {
      p_report: String(meta?.report || base).slice(0, 120), p_format: format, p_rows: data.length,
      p_meta: meta?.filters && Object.keys(meta.filters).length ? meta.filters : null,
    });
    if (error) {
      throw new Error(error.message === "forbidden"
        ? "Dışa aktarma için “Finans verisi dışa aktarma” veya “Raporları görme” yetkisi gerekir."
        : `Dışa aktarma kaydı yazılamadığı için dosya oluşturulmadı: ${errText(error)}`);
    }
    const args = { title: title || base, columns, rows: data, meta, logged };
    const name = `${base}-${stamp()}.${format}`;
    if (format === "xlsx") download(await buildXlsx(args), name, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    else download(await buildPdf({ ...args, assets: await loadPdfAssets() }), name, "application/pdf");
    toast("good", `${format === "xlsx" ? "Excel" : "PDF"} indirildi: ${name} (${data.length} satır)`);
    return { ok: true, filename: name, rows: data.length };
  } catch (e) {
    toast("bad", e?.message || "Dışa aktarma başarısız.");
    throw e;
  }
}
