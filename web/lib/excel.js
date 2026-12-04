import { readSheet } from "read-excel-file/browser";

// Header names as exported by the current (rented) admin panel, plus the PrimeSIM bulk template.
const MAPS = {
  orders: {
    "Order Number": "order_no", "Customer Name": "customer_name", "Customer Email": "email",
    "Product Name": "product_name", "Total Amount": "amount", "Order Status": "order_status",
    "Payment Status": "payment_status", "ESIM Status": "esim_status", ICCID: "iccid",
    "Country/Region": "destination", "Order Date": "order_date",
  },
  products: {
    "Product Id": "product_id", "Product name": "name", validity_days: "validity_days",
    "Data(GB)": "data_gb", "Country/Region": "destination", "External Bundle Id": "external_id",
  },
  bulk: {
    partner_slug: "partner_slug", destination: "destination", data_gb: "data_gb",
    validity_days: "validity_days", quantity: "quantity", unit_price: "unit_price",
    unit_cost: "unit_cost", date: "date", name: "name", notes: "notes",
  },
};

const clean = (v) => {
  if (v == null) return null;
  if (v instanceof Date) return v.toISOString();
  const s = String(v).trim();
  return s === "" ? null : s;
};

function toObjects(rows, kind) {
  const map = MAPS[kind];
  const header = rows[0].map((h) => String(h ?? "").trim());
  const idx = Object.entries(map)
    .map(([col, key]) => [header.indexOf(col), key])
    .filter(([i]) => i >= 0);
  if (idx.length < Math.min(4, Object.keys(map).length)) {
    throw new Error(`Bu dosya "${kind}" biçimine uymuyor. Beklenen sütunlar: ${Object.keys(map).join(", ")}`);
  }
  return rows.slice(1)
    .filter((r) => r.some((c) => c != null && String(c).trim() !== ""))
    .map((r) => Object.fromEntries(idx.map(([i, key]) => [key, clean(r[i])])));
}

function parseCsv(text) {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  const sep = lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
  return lines.map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, "")));
}

export async function readRows(file, kind) {
  let rows;
  if (file.name.toLowerCase().endsWith(".csv")) rows = parseCsv(await file.text());
  else rows = await readSheet(file);
  if (!rows.length) throw new Error("Dosya boş.");
  return toObjects(rows, kind);
}

export function detectKind(fileName) {
  const n = fileName.toLowerCase();
  if (n.includes("order")) return "orders";
  if (n.includes("product")) return "products";
  return "bulk";
}
