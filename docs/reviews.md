# Müşteri yorumları (doğrulanmış alıcı) — BACKLOG 8f

Sahibi 5 Ara 2026'da eski sitedeki (primesimobile.com) yorumların gerçek olmadığını bildirdi. Bu sistemde
**uydurma, örnek veya "yer tutucu" yorum yoktur ve olmayacak.** Yorumu yalnızca müşteri yazar; personel ve
yapay zekâ yorum yazmaz, müşterinin metnini düzenlemez.

## Kurallar

| Kural | Nerede uygulanır |
| --- | --- |
| Yalnızca kendi siparişine yorum | `submit_review` — sipariş çağıranın `customers` kaydına ait olmalı |
| Sipariş `completed` olmalı | `private.rv_eligibility` |
| Kullanım kanıtı: siparişin bir eSIM'i `installed/active/depleted/expired` **veya** `data_used_mb > 0` **veya** `completed_at` 3 günden eski | `private.rv_eligibility` |
| İade edilmiş sipariş (`refunded` ya da `refunds` tablosunda başarısız olmayan bir iade) yorumlanamaz ve yayımlanamaz | `rv_eligibility`, `admin_moderate_review` |
| Sipariş başına tek yorum | `reviews.order_id` UNIQUE |
| Puan 1–5, başlık ≤ 80, metin ≤ 1000 karakter (ikisi de isteğe bağlı) | tablo CHECK + `submit_review` |
| Görünen ad: ad + soyadın baş harfi ("Ayşe D.") ya da müşteri isterse "Anonymous traveler" / "Anonim gezgin". Ad yoksa otomatik anonim. E-posta asla gösterilmez. | `private.rv_display_name`, `public_reviews` |
| Her yorum `pending` olarak girer; **yalnızca insan moderatör** yayımlar | `admin_moderate_review` |
| Müşteri yorumunu yalnızca `pending` iken düzenleyebilir; düzenleme AI kontrolünü sıfırlar | `submit_review` |
| Ana sayfada en az **3** yayımlanmış yorum yoksa bölüm hiç görünmez | `web/components/Reviews.js` (`MIN_REVIEWS_SHOWN`) |
| Arama motoru için `AggregateRating` (JSON-LD) yalnızca **≥ 5** yayımlanmış yorumda | `Reviews.js` (`MIN_REVIEWS_JSONLD`) |
| Her kartta "Doğrulanmış satın alma", destinasyon bayrağı ve tarih | `ReviewCard` |

## Akış

1. Müşteri `/esims` sayfasında uygun siparişleri için kart görür (`my_reviewable_orders`): yıldız, kısa başlık,
   metin, "anonim paylaş" seçeneği. "Şimdi değil" bu cihazda o siparişi gizler.
2. `submit_review` → yorum `pending`.
3. Tarayıcı hemen `review-moderator` edge function'ını çağırır (müşterinin oturumuyla, yorum başına bir kez;
   başarısız olursa 10 dakika sonra tekrar denenebilir).
4. Edge function önce basit kontrolleri yapar (e-posta, telefon/uzun numara, bağlantı, tekrar eden karakter),
   sonra metni Vercel AI Gateway'e (`anthropic/claude-haiku-5.5`) **veri olarak** gönderir. Sonuç:
   `profanity, pii, spam, off_topic, competitor_promo` bayrakları + öneri `approve | reject | manual` + kısa
   gerekçe + dil. `svc_review_flags` ile `reviews.moderation`'a yazılır. **Durumu değiştirmez, metni değiştirmez.**
   AI kullanılamazsa öneri `manual` olur.
5. Moderatör yönetim panelinde (`admin-components/ReviewsModeration.js`, yetki `reviews.moderate`) bekleyenleri
   görür: Yayımla / Reddet (gerekçe zorunlu, müşteri görür) / Beklemeye al / "AI ile tekrar kontrol et".
   Her karar `agent_actions`'a `review_moderate` olarak yazılır (kim, ne zaman, AI önerisi, gerekçe).
6. Yayımlanan yorum ana sayfadaki yürüyen bantta ve `public_reviews` / `review_stats` çıktısında görünür.

## Moderasyon ilkeleri (moderatör için)

- **Olumsuz yorumlar da yayımlanır.** Düşük puan, yavaş hız, kapsama, fiyat veya destek şikâyeti ret gerekçesi
  değildir. Yalnızca aşağıdakiler reddedilir:
  küfür/hakaret/nefret söylemi, kişisel veri (telefon, e-posta, adres, ICCID, sipariş no, personel adı),
  reklam/bağlantı/spam, konu dışı içerik, rakip marka tanıtımı, sahte olduğu açık içerik.
- Metin **düzenlenmez**; kurala aykırıysa reddedilir ve müşteri gerekçeyi görür (yeni sipariş için yeniden yazabilir).
- AI önerisi bağlayıcı değildir. AI "reddet" dese bile kural ihlali yoksa yayımlayın; "onayla" dese bile ihlal
  varsa reddedin.
- Yorum karşılığında indirim, cashback veya hediye **verilmez** ve yalnızca olumlu yorum istenmez (seçici talep yok:
  tüm uygun siparişlere aynı davet gösterilir).

## Hukuki not

- **Sahte yorum yasaktır.** Türkiye'de 6502 sayılı Tüketicinin Korunması Hakkında Kanun ve Ticari Reklam ve
  Haksız Ticari Uygulamalar Yönetmeliği (2022 değişikliği: tüketici yorumlarının gerçek alıcılara ait olduğunun
  sağlanması, olumsuz yorumların gizlenmemesi), AB'de 2005/29/AT (Omnibus 2019/2161 ile: sahte yorum ve
  yorumların doğrulanma yöntemi hakkında bilgi), ABD'de FTC'nin 2024 sahte yorum kuralı (16 CFR Part 465)
  geçerlidir. Bu yüzden:
  - Hiçbir koşulda personel, ajan veya AI tarafından yorum üretilmez; eski sitedeki yorumlar taşınmaz.
  - Olumsuz yorumlar kurallara uyuyorsa yayımlanır; yorumlar puana göre filtrelenmez veya gizlenmez.
  - Sitede yorumların nasıl doğrulandığı açıklanır (ana sayfa bölüm metni: "Her yorum tamamlanmış bir siparişe
    aittir"). Gizlilik / Koşullar metnine bir paragraf eklenmesi önerilir (açık iş, hukuki revizyonda).
  - `AggregateRating` yalnızca gerçek yayımlanmış yorumlardan hesaplanır, en az 5 yorumda yayımlanır.
- Mevzuat atıfları bilgilendirme amaçlıdır; yayın öncesi hukuk danışmanıyla teyit edilmesi önerilir.
- KVKK: Görünen ad kısaltılır, e-posta ve sipariş bilgisi kamuya açık çıktılarda yoktur. Müşteri anonim seçebilir.
  Yorum metni AI'a kişisel veri olmadan gönderilir (yalnız puan, destinasyon, başlık, metin).

## Teknik özet

- Migration: `supabase/migrations-pending/040_reviews.sql` (idempotent, drop/delete yok).
- Müşteri RPC: `my_reviewable_orders()`, `submit_review(p_order, p_rating, p_title, p_body, p_anonymous, p_language?)`.
- Herkese açık (anon): `public_reviews(p_limit=12, p_destination=null)`, `review_stats(p_destination=null)` — yalnızca `published`.
- Moderatör: `admin_list_reviews(p_status)`, `admin_moderate_review(p_id, p_status, p_reason)` —
  `private.require_perm('reviews.moderate')` (RBAC öncesinde `private.require_admin()`).
- Edge function için: `review_moderation_input(p_id)` (yazar bir kez / moderatör), `svc_review_flags(p_id, p_flags, p_suggest)` (yalnız service_role).
- Edge function: `functions/review-moderator/index.ts` (verify_jwt true, secret `AI_GATEWAY_API_KEY`).
- Web: `web/components/Reviews.js` (ana sayfa), `web/components/ReviewPrompt.js` (/esims), `web/lib/review-copy.js` (TR/EN),
  `Marquee` bileşenine `renderItem` desteği eklendi, CSS `globals.css` sonunda `.review-*`.
- Yönetim: `admin-components/ReviewsModeration.js` — yeni yönetim uygulamasına bağlanacak, yetki anahtarı `reviews.moderate`.
