// Turkish text for database / edge-function error codes (the code itself stays visible in the audit log).
const MAP = {
  forbidden: "Bu işlem için yetkiniz yok.",
  mfa_required: "İki adımlı doğrulama gerekli. Lütfen yeniden doğrulayın.",
  reason_required: "Gerekçe yazın (en az 5 karakter).",
  order_not_found: "Sipariş bulunamadı.",
  order_not_cancellable: "Yalnızca ödenmemiş (bekleyen) siparişler iptal edilebilir.",
  order_has_card_payment: "Bu sipariş için kart tahsilatı yapılmış; iptal yerine iade kullanın.",
  payment_in_progress: "Müşteri son 24 saatte Stripe ödeme sayfasını açmış ve hâlâ ödeyebilir.",
  order_not_paid: "Sipariş ödenmemiş.",
  order_not_refundable: "Bu sipariş iade edilemez.",
  nothing_to_refund: "İade edilecek tutar kalmadı.",
  amount_exceeds_refundable: "Tutar iade edilebilir tutarı aşıyor.",
  no_card_payment: "Bu siparişte karta iade edilebilecek Stripe ödemesi yok.",
  no_esims: "Bu siparişte henüz eSIM yok.",
  customer_not_found: "Müşteri bulunamadı.",
  customer_has_no_email: "Müşterinin e-posta adresi yok.",
  customer_email_ambiguous: "Aynı e-posta birden fazla müşteri kaydında var.",
  esim_not_found: "eSIM bulunamadı.",
  ticket_not_found: "Talep bulunamadı.",
  assignee_not_allowed: "Seçilen kişi destek taleplerine yanıt veremiyor.",
  invalid_status: "Geçersiz durum.",
  invalid_body: "Yanıt 1–4000 karakter olmalı.",
  partner_not_found: "Partner bulunamadı.",
  house_tenant_protected: "PrimeSIM ana hesabı arşivlenemez.",
  range_too_long: "Tarih aralığı çok uzun.",
  invalid_base_url: "Adres https:// ile başlamalı; kullanıcı adı, şifre veya sorgu içermemeli.",
  invalid_secret_name: "Buraya anahtarın değerini değil, Supabase secret ADINI yazın (BÜYÜK_HARF_VE_ALT_ÇİZGİ).",
  live_needs_url_and_key: "Canlı mod için API adresi ve API anahtarı secret adı gerekir.",
  invalid_timeout: "Zaman aşımı 1000–120000 ms olmalı.",
  invalid_mode: "Geçersiz mod.",
  notes_too_long: "Not en fazla 500 karakter olabilir.",
  invalid_link: "Bağlantı / veya # veya https:// ile başlamalı.",
  content_too_long: "Metin çok uzun.",
  content_text_required: "Metin zorunlu.",
  content_title_required: "Başlık zorunlu.",
  content_not_found: "İçerik bulunamadı.",
  invalid_locale: "Dil kodu iki harf olmalı (tr, en…).",
  invalid_window: "Bitiş, başlangıçtan sonra olmalı.",
  no_tenant_assigned: "Hesabınız henüz bir partnere bağlanmamış. Owner, Kullanıcılar ekranından partner seçmeli.",
  tenant_required: "Önizleme için bir partner seçin.",
  cannot_change_self: "Kendi hesabınızı değiştiremezsiniz.",
  invalid_country: "İki harfli ülke kodu kullanın (ör. AE).",
  invalid_value: "Geçersiz değer.",
  invalid_timezone: "Geçersiz saat dilimi (ör. Europe/Istanbul).",
  setting_not_allowed: "Bu ayar buradan değiştirilemez.",
  amount_over_limit: "Tutar tek düzeltme üst sınırını aşıyor.",
  insufficient_balance: "Bakiye yetersiz.",
};
export const errText = (e) => {
  if (!e) return "";
  if (typeof e === "string") return MAP[e] || e;
  const code = e.message || "";
  if (/Could not find the function|PGRST202/.test(`${code} ${e.code || ""}`)) return "Bu işlev veritabanında henüz yok (051 uygulanmamış olabilir).";
  const known = MAP[code];
  return known ? known : [code, e.details].filter(Boolean).join(" — ");
};
