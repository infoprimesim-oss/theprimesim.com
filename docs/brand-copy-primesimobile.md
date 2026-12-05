# Marka metinleri — primesimobile.com kaynağı (sahibin incelemesi için)

Tarih: 5 Ara 2026 · Hazırlayan: frontend-ui ajanı · Kullanıldığı yer: `web/lib/home-copy.js` (EN + TR), `web/lib/campaigns.js`, `web/app/layout.js`

## ÖNEMLİ: primesimobile.com bu ortamdan okunamadı

`https://primesimobile.com/` isteği ajanın çıkış (egress) proxy'sinde politika gereği reddedildi (HTTP 403, CONNECT tunnel failed).
Bu yüzden sitedeki metin **birebir kopyalanamadı**. Sayfa adresleri (ana sayfa, hakkımızda, nasıl çalışır, SSS) bu nedenle aşağıda doğrulanmış olarak listelenemiyor.

Yerine, ana sayfa metinleri **depoda zaten bulunan kendi metinlerimizden** derlendi (hepsi PrimeSIM'e ait):

| Kaynak (depo içi) | Alınan metin |
| --- | --- |
| `web/app/page.js` (önceki vitrin) | Slogan "The future of connection", başlık "Stay connected in 190+ destinations. No roaming, no contracts.", alt başlık, arama ipucu, "PrimeSIM for Business" 4 kartı |
| `web/app/layout.js` (önceki meta) | "Global eSIM data plans for travellers, partners and businesses. Instant activation in 190+ destinations." |
| `legal/terms.md` (primesimobile.com sözleşmesi) | Şirket adı Prime Telekom & Teknoloji A.S.; hizmet tanımı "mobile eSIM connectivity services provided to travelers around the globe"; Mobil veri tanımı (LTE/5G) |
| `functions/support-ai/index.ts` | Kurulum adımı "turn the PrimeSIM line on, set it as the line for mobile data and turn data roaming ON"; cashback ve davet kuralı; insan destek adresi |
| `docs/wallet-v2.md` | Silver %5 / Gold %7 / Platinum %10 cashback, promosyon kodları |
| `CLAUDE.md` | Sınırsız paketlerde 50 GB FUP, davet bonusu $3, destek / iletişim e-postaları |

## Sahibinden istenen

primesimobile.com'daki metinleri (başlık, alt başlık, değer önerileri, "nasıl çalışır" adımları, avantajlar, hakkımızda, iletişim) aşağıdaki boş bölümlere yapıştırın veya orkestratör kendi WebFetch aracıyla çekip buraya eklesin. Sonra `web/lib/home-copy.js` içinde ilgili alanlar değiştirilir — sayfa kodu değişmez.

### Ana sayfa — https://primesimobile.com/
- Başlık:
- Alt başlık:
- Değer önerileri:

### Hakkımızda — (URL)
-

### Nasıl çalışır — (URL)
-

### SSS / Avantajlar — (URL)
-

### İletişim
- Destek: support@primesimobile.com
- İletişim / iş ortaklığı: cakpinar@primesimobile.com
- Adres / telefon: (sitedeki bilgi eklenecek)

## Şu an yayında olacak metinler (özet, EN)

- **Hero:** "The future of connection" / "Stay connected in 190+ destinations. No roaming, no contracts." / "Instant eSIM data plans for travellers — and a connectivity platform that airlines, banks and travel brands can sell under their own name."
- **Nasıl çalışır (4 adım):** Choose your destination → Pay securely (Stripe, wallet, promo code) → Install your eSIM (instant QR, one-tap iOS) → Connect on arrival (turn on line, enable data roaming)
- **Avantajlar (6):** 190+ destinations · Instant delivery · Cashback wallet (5–10%) · Unlimited plans (50 GB fair use) · 24/7 AI support · No roaming surprises (prepaid, no contracts)
- **Kurumsal:** "Connectivity for airlines, banks and travel brands" + Referral links / Embedded widget / White-label store / API & SDK + "Talk to our partnerships team" (cakpinar@)
- **Güven şeridi:** Secure payment by Stripe · 24/7 AI support · Instant QR delivery
- **Kampanya bandı:** `web/lib/campaigns.js` (kripto ödeme maddesi `hidden: true`, gösterilmez)

## Bilerek kullanılmayan iddialar

- "En ucuz", puan/yorum, basın logoları, müşteri sayısı — kanıtı yok.
- "Davet et, ikiniz de kazanın": veritabanında $3 bonus yalnızca **davet edene** veriliyor (`010_wallet_v2.sql`, referral bonus). Metin buna göre "Invite a friend — get a $3 wallet bonus on their first purchase" yapıldı.
- "E-posta ile teslim": e-posta altyapısı (BACKLOG #6) henüz yok; "hesabınızda hazır" denildi.
