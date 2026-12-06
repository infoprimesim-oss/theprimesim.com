import { supabase, errText } from "../../lib/supabase";

export const BUCKET = "catalog-images";
export const LANGS = [
  { code: "tr", label: "Türkçe" }, { code: "en", label: "English" }, { code: "ar", label: "العربية", rtl: true },
  { code: "de", label: "Deutsch" }, { code: "ru", label: "Русский" }, { code: "es", label: "Español" },
];
export const TYPE_LABEL = { local: "Yerel", regional: "Bölgesel", global: "Global" };
export const TYPE_COVERAGE = { local: "country", regional: "region", global: "global" };
export const NETWORKS = ["2G", "3G", "4G", "LTE", "5G"];
export const STATUS = { active: ["Aktif", "good"], inactive: ["Pasif", "muted"], archived: ["Arşiv", "bad"] };

export const gb = (mb) => (mb == null ? "Sınırsız" : mb < 1024 ? `${mb} MB` : `${+(mb / 1024).toFixed(2)} GB`);
export const pct = (v) => (v == null ? "—" : `%${Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`);
export const nameOf = (names, fallback = "") => names?.tr || names?.en || Object.values(names || {})[0] || fallback;
// Owner rule: warn when the sale price is below cost + 20 %.
export const lowMargin = (retail, cost) => retail != null && retail !== "" && Number(cost) > 0 && Number(retail) < Number(cost) * 1.2;
export const marginPct = (retail, cost) => (Number(retail) > 0 && cost != null && cost !== "" ? (100 * (Number(retail) - Number(cost))) / Number(retail) : null);

// Error codes raised by migration 050 -> Turkish.
const ERR = {
  forbidden: "Bu işlem için yetkiniz yok.", mfa_required: "İki adımlı doğrulama gerekli. Lütfen yeniden doğrulayın.",
  invalid_payload: "Geçersiz istek.", invalid_id: "Geçersiz kayıt kimliği.", invalid_number: "Sayı alanı geçersiz.",
  invalid_boolean: "Evet/hayır alanı geçersiz.", invalid_text: "Metin alanı geçersiz.", text_too_long: "Metin çok uzun.",
  invalid_url: "Görsel adresi geçersiz (https:// ile başlamalı).", invalid_translations: "Dil alanları geçersiz.",
  invalid_language: "Dil kodu geçersiz.", invalid_countries: "Ülke seçimi geçersiz.", invalid_tags: "Etiketler geçersiz.",
  invalid_network_types: "Ağ türü geçersiz.", invalid_seo: "SEO alanı geçersiz.", invalid_name: "Paket adı geçersiz.",
  invalid_sku: "SKU geçersiz.", invalid_coverage: "Plan türü geçersiz.", invalid_data: "Veri miktarı geçersiz.",
  invalid_validity: "Geçerlilik süresi 1–730 gün olmalı.", invalid_fair_use: "Adil kullanım (FUP) değeri geçersiz.",
  invalid_price: "Satış fiyatı 0,01–9.999,99 USD olmalı.", invalid_cost: "Maliyet 0–9.999,99 USD olmalı.",
  invalid_value: "Değer geçersiz.", invalid_mode: "Fiyat modu geçersiz.", invalid_rounding: "Yuvarlama seçeneği geçersiz.",
  invalid_status: "Durum filtresi geçersiz.", invalid_slug: "Kısa ad (slug) geçersiz: küçük harf, rakam ve tire.",
  invalid_plan_type: "Plan türü geçersiz.", invalid_region_key: "Bölge anahtarı geçersiz: küçük harf, rakam ve alt çizgi.",
  supplier_required: "Tedarikçi seçin.", supplier_not_found: "Tedarikçi bulunamadı.", region_not_found: "Bölge bulunamadı.",
  region_required: "Bölgesel paket / destinasyon için bölge seçin.", product_not_found: "Paket bulunamadı.",
  product_archived: "Paket arşivde. Önce arşivden geri alın.", price_required: "Aktif paket için satış fiyatı gerekli.",
  stale_product: "Bu paket siz düzenlerken başka biri tarafından değiştirildi. Yeniden açıp tekrar deneyin.",
  sku_exists: "Bu tedarikçide aynı SKU ile başka bir paket var.", duplicate_value: "Aynı değere sahip başka bir kayıt var.",
  no_products_selected: "Paket seçilmedi.", too_many_products: "Tek seferde en çok 5.000 paket işlenebilir.",
  reason_required: "Neden yazın (en az 3 karakter).", name_required: "En az Türkçe veya İngilizce ad girin.",
  iso2_required: "Yerel destinasyon için ülke seçin.", destination_exists: "Bu ülke / bölge için zaten bir destinasyon var.",
};
export function catErr(e) {
  if (!e) return "";
  const base = ERR[e.message];
  if (!base) return errText(e);
  return e.details && !["forbidden", "mfa_required"].includes(e.message) ? `${base} (${e.details})` : base;
}
// rpc that throws a translated Error
export async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(catErr(error));
  return data;
}
// All rows of the current filter (for export / "select everything").
export async function listAll(filters, pageSize = 500) {
  const rows = [];
  for (let page = 1; page <= 40; page++) {
    const d = await rpc("admin_catalog_list", { p_filters: { ...filters, page, page_size: pageSize } });
    rows.push(...d.rows);
    if (page >= d.pages) break;
  }
  return rows;
}
