# PrimeSIM Backlog

Durumlar: `yapılacak` · `devam` · `engelli (neden)` · `test` · `bitti`. Sahibi: ilgili ajan. En üst = en öncelikli.

## Dalga 1 — Tedarikçi demosundan önce (sahibinin talepleri, 5 Ara 2026)

| # | İş | Ajan | Durum | Not / kabul kriteri |
| --- | --- | --- | --- | --- |
| 1 | Tüm destinasyonlara bayrak görseli | frontend-ui | test (main, yayın bekliyor) | 187 ülke SVG bayrak (yerel paket, harici CDN yok); bölge paketleri (Europe, Asia, Balkans, Middle East, Caribbean, North/South America, Oceania, Global One) için özel ikon. Vitrin kartı, paket sayfası, eSIM kartı, arama sonuçları. |
| 1b | Paket kataloğu sayfaları: Global / Bölgesel / Yerel (`/plans`, `/plans/<slug>`) | frontend-ui | test (kod hazır, feat/plans; birleştirme + yayın bekliyor) | primesimobile.com/plans benzeri: arama (ad, ISO kodu, takma ad, Türkçe adlar), Yerel \| Bölgesel \| Global sekmeleri (URL `?tab=&region=&q=`), bölge çipleri, destinasyon detay sayfası (kapsanan ülkeler, seçilebilir paketler, veri/süre filtresi, Satın al → `/buy?p=`), SEO (metadata, JSON-LD Product/AggregateOffer, canonical), 12 dil sözlüğü `web/locales/plans/`. Bölge eşlemesi `web/lib/regions.js` (`region_key` sütunu varsa o kullanılır). `web/lib/i18n.js` geçici stub — feat/i18n ile değişecek. Canlı katalogla eşlenmeyen bölge adı kontrolü yayın öncesi yapılmalı. |
| 2 | Sosyal giriş: Google, Apple, LinkedIn + e-posta | auth-identity | test (kod hazır, feat/social-login) / engelli (sağlayıcı hesapları) | Kod: giriş ekranında butonlar, `signInWithOAuth`, dönüş sayfası, hesap bağlama. Sahibi: Google Cloud OAuth istemcisi, Apple Developer (Services ID + key), LinkedIn OIDC uygulaması oluşturup Supabase → Auth → Providers'a girer. Adım adım: `docs/auth-providers.md`. Etkin olmayan sağlayıcıda kullanıcı "etkinleştiriliyor, e-posta kullanın" mesajı görür. |
| 3 | Instagram ile giriş → Facebook ile giriş | auth-identity | test (Facebook kodda hazır, feat/help) / engelli (Meta uygulaması) | Instagram kurulmadı: Supabase listesinde yok, Meta Basic Display API 4 Ara 2024'te kapandı, Instagram Login yalnız profesyonel hesaplar, e-posta yok (bkz. `docs/auth-providers.md` §6). Sahibi Facebook'u onayladı (5 Ara 2026): giriş ekranlarında "Facebook ile devam et" butonu (`facebook`), etkin değilse "etkinleştiriliyor" mesajı. Sahibi: Meta for Developers uygulaması + App ID/Secret → Supabase (adımlar `docs/auth-providers.md` §5). |
| 4 | Cüzdan ve cashback v2 | payments-wallet | bitti (canlı, testler geçti) | Kademeler (Silver/Gold/Platinum), promosyon kodları, cashback son kullanma (FIFO, gece işi), karta/cüzdana iade + cashback geri alma, /admin/wallet. Bkz. docs/wallet-v2.md. |
| 5 | Logo ve metin değişiklikleri | frontend-ui | engelli (yeni logo / metin bekleniyor) | Logo dosyaları (SVG tercih), marka renkleri, slogan, sayfa metinleri. |
| 5b | Ana sayfa metinleri (primesimobile.com) + kampanya yürüyen bandı | frontend-ui | test (feat/brand, yayın bekliyor) | Logo korundu. primesimobile.com/tr metni (hero, istatistikler, 3 adım, Neden PrimeSIM, İşletmeler İçin, uygulama "yakında") TR + EN çeviri `web/lib/home-copy.js`; kaynak `docs/brand-copy-primesimobile.md`. Kampanya bandı (`web/lib/campaigns.js`, kripto gizli) + popüler destinasyon bayrak bandı. Dil: ?lang=tr\|en > localStorage `ps_lang` > tarayıcı dili; başlıkta TR/EN anahtarı (diğer sayfalar henüz yalnız EN). Yorumlar sahibin onayına kadar eklenmedi. |
| 6 | E-posta altyapısı (eSIM teslim, giriş, fatura) | auth-identity | test (kod hazır, feat/email) / engelli (060 uygulanması, send-email yayını, sahibinin SMTP şifresi + DNS) | ProMail SMTP (mega.promail.com.tr:465), gönderici noreply@primesimobile.com, yanıt support@. Kuyruk `email_outbox` + `send-email` edge function (eSIM hazır QR'lı, iade, hoş geldiniz; 12 dil). Supabase Auth özel SMTP, SPF/DKIM/DMARC ve sahibinin adımları: `docs/email-service.md`. Fatura e-postası ve konsol ekranı sonraki aşama. |
| 7 | Çoklu dil (TR, EN, AR, DE, RU, ES) | frontend-ui | yapılacak | Arapça RTL. |
| 8a | Uygulama içi arama aşama 1 (PrimeSIM kullanıcıları arası ücretsiz sesli/görüntülü) | frontend-ui + ai-ops | test (canlı: 020 uygulandı, turn-credentials yayında, Cloudflare TURN anahtarı girildi) | Handle + davet/QR, 1:1 WebRTC, BAE kapalı. Bkz. docs/in-app-calling.md. Aşama 2 (ücretli dış arama/sanal numara) Neftürkgsm BTK lisansı sonrası. |
| 8b | BAE (Dubai) için uygulama içi arama: e&/du ortaklığı veya TDRA onayı | sahibi | ajanda (5 Ara 2026) | Arama BAE’de kapalı (calling_blocked_countries = ["AE"]) |
| 8c | Yardım merkezi TR/EN | frontend-ui | bitti (canlı) | /help + 16 makale |
| 8d | Kripto ile ödeme (USDT/USDC, yurt dışı şirket üzerinden, Türkiye hariç) | payments-wallet | ajanda (sahibi: acil değil) | TCMB 2021 yönetmeliği Türkiye'de kripto ile ödemeyi yasaklıyor; hukuki görüş + yurt dışı şirket ülkesi gerekli. Banttaki kripto öğesi gizli. |
| 8e | Neftürkgsm BTK lisans belgesi | sahibi | bekleniyor | Sahibi lisansı alınca paylaşacak; ücretli arama aşama 2 buna bağlı. |
| 8f | Gerçek müşteri yorumları sistemi (satın alma sonrası puan/yorum toplama, doğrulanmış alıcı) | frontend-ui + ai-ops | kod hazır (feat/reviews) — bekliyor: 040_reviews.sql uygulanması, review-moderator yayını, ReviewsModeration'ın yeni admin uygulamasına bağlanması (yetki reviews.moderate) | Uydurma yorum kullanılmaz (sahibi primesimobile.com'daki yorumların gerçek olmadığını bildirdi). Ana sayfa bölümü <3 yayımlanmış yorumda gizli; AI yalnız işaretler, insan yayımlar. Bkz. docs/reviews.md. |
| 8h | Apple ile giriş | sahibi + auth-identity | ajanda (sahibi 5 Ara 2026: şimdilik e-posta, Google, LinkedIn yeterli) | Apple Developer Program üyeliği gerekli; kod hazır. |
| 8g | İade politikası: kullanılmamış (profili yüklenmemiş/etkinleştirilmemiş) her paket iade edilebilir; karar yöneticide | frontend-ui | bitti (canlı) | /refund + yardım makalesi güncellendi; Koşullar (Terms) metni hukuki revizyonda uyumlanmalı |
| 8i | Yönetim paneli ayrı alan adı + RBAC + MFA | qa-security + auth-identity | test (kod hazır, feat/admin; 030 uygulanması + Vercel projesi `primesim-admin` + DNS bekliyor) | admin.theprimesim.com ayrı uygulama (`admin/`), yalnız davetli yönetici hesapları, e-posta+şifre + zorunlu TOTP MFA (aal2 veritabanında da şart), 30 dk hareketsizlik. Roller: Owner, Operasyon, Destek, Finans, Bayi, API/Entegrasyon, Katalog, İçerik + Owner'ın özel rolleri (32 yetki). Kullanıcılar, Roller (matris), Denetim kaydı, Ayarlar ekranları. Kart iadesi: Destek talep açar (`refunds.request`), Finans onaylar (`refunds.approve`). Müşteri sitesinden /admin ve /login kaldırıldı. Bkz. `docs/admin-console.md`. Sonra: `031_admin_rls_scoping.sql` (RLS okumayı role bağlar), içerik editörü, bayi portalı (tenant kapsamı). |
| 8j | Katalog yönetimi: paket ekleme / kaldırma (arşiv), fiyat düzenleme, görsel yükleme, destinasyon ve bölgeler | catalog-supply | test (kod hazır, feat/admin-catalog; bekliyor: 050_catalog_admin.sql uygulanması + test, `primesim-admin` yayını) | Konsolda `/catalog` (arama, filtre, sıralama, sayfalama, satır içi fiyat, çoklu seçimle aktif / pasif / arşiv, önizlemeli toplu fiyat: % / sabit / marj, yeni / düzenle çekmecesi, kopyala, fiyat geçmişi, Excel / PDF) ve `/destinations` (dil bazında adlar, kart / kapak görseli, SEO, popüler, sıra; bölgeler). Veritabanı: yeni ürün sütunları, `regions`, `destinations`, `price_history`, `catalogue` sonuna 7 sütun, `destinations_public`, `catalog-images` kovası, 12 admin RPC. Uyarı: fiyat < maliyet × 1,2. Yerel sahte şemada (iki şema varyantı) migration + test + tarayıcı duman testi geçti; canlıda henüz çalıştırılmadı. Sonra: vitrinin yeni alanları kullanması (frontend-ui), `price_overrides`. Bkz. `docs/admin-catalog.md`. |
| 8j | Yönetim konsolu: tüm sekmeler işlevsel + Excel/PDF raporlama | admin-ops | test (kod hazır, feat/admin-ops; 051_admin_ops.sql uygulanması + testi + primesim-admin yayını bekliyor) | Yeni ekranlar: Siparişler (ayrıntı çekmecesi, iptal, iade, eSIM e-postası), Müşteriler, eSIM'ler, Raporlar (9 rapor), Tedarikçi API ayarları, İçerik (kampanya bandı / duyuru, dil bazında), Bayi portalı (tenant kapsamı). Genel bakış tarih aralıklı KPI; Destek: ata / yanıtla / çöz / yükselt; kart iadesi onay kuyruğu; partner arşiv + aylık hak ediş; denetim filtreleri. Her listede Excel + PDF (kayıt altında). PII sunucuda maskelenir. Açık: vitrinin `public_site_content` okuması, kart iadesi talebini reddetme ve bekleyen siparişte Stripe oturumunu kapatma (payments edge function), bayi toplu satış yükleme. Bkz. `docs/admin-console.md` §6. |
| 8 | Tedarikçi demo paketi | qa-security | yapılacak | Uçtan uca senaryo, ekran görüntüleri, güvenlik taraması, tanıtım dokümanı. |

## Dalga 2 — Operatör API'si gelince

| # | İş | Ajan | Durum |
| --- | --- | --- | --- |
| 9 | Operatör adaptörü (sipariş, eSIM, kullanım, top-up, webhook) | catalog-supply | engelli (API dokümanı) |
| 10 | Katalog senkronu ve fiyat ajanı | catalog-supply + ai-ops | yapılacak |
| 11 | Kullanım takibi ve "veri bitiyor" bildirimleri | ai-ops | yapılacak |

## Dalga 3 — Satışı açmadan önce

| # | İş | Sahip | Durum |
| --- | --- | --- | --- |
| 12 | Stripe canlı anahtar + webhook | sahibi + payments-wallet | yapılacak |
| 13 | Vercel Pro | sahibi | yapılacak |
| 14 | Superapp (iOS/Android, Expo) | frontend-ui | yapılacak |
| 15 | Yasal metinlerin hukuki incelemesi (KVKK/GDPR) | sahibi | yapılacak |

## Bitti

- Vitrin, 198 destinasyon / 1.848 paket, bölge kapsamaları, FUP
- Müşteri hesabı (e-posta link), satın alma, Stripe test ödemesi, eSIM teslimi (QR + iOS), cüzdan, cashback %5, davet bonusu
- AI destek (7/24, çok dilli, hesap bağlamlı) + insana devir güvenlik ağı; yönetim paneli Destek kuyruğu
- Yönetim paneli: genel bakış, veri aktarımı, partner hak edişi (5 Ara 2026: ayrı konsola taşınıyor, bkz. 8i)
- Yasal sayfalar (Koşullar, Gizlilik taslak, İade taslak)
