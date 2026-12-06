# PrimeSIM Backlog

Durumlar: `yapılacak` · `devam` · `engelli (neden)` · `test` · `bitti`. Sahibi: ilgili ajan. En üst = en öncelikli.

## Dalga 1 — Tedarikçi demosundan önce (sahibinin talepleri, 5 Ara 2026)

| # | İş | Ajan | Durum | Not / kabul kriteri |
| --- | --- | --- | --- | --- |
| 1 | Tüm destinasyonlara bayrak görseli | frontend-ui | test (main, yayın bekliyor) | 187 ülke SVG bayrak (yerel paket, harici CDN yok); bölge paketleri (Europe, Asia, Balkans, Middle East, Caribbean, North/South America, Oceania, Global One) için özel ikon. Vitrin kartı, paket sayfası, eSIM kartı, arama sonuçları. |
| 2 | Sosyal giriş: Google, Apple, LinkedIn + e-posta | auth-identity | test (kod hazır, feat/social-login) / engelli (sağlayıcı hesapları) | Kod: giriş ekranında butonlar, `signInWithOAuth`, dönüş sayfası, hesap bağlama. Sahibi: Google Cloud OAuth istemcisi, Apple Developer (Services ID + key), LinkedIn OIDC uygulaması oluşturup Supabase → Auth → Providers'a girer. Adım adım: `docs/auth-providers.md`. Etkin olmayan sağlayıcıda kullanıcı "etkinleştiriliyor, e-posta kullanın" mesajı görür. |
| 3 | Instagram ile giriş → Facebook ile giriş | auth-identity | test (Facebook kodda hazır, feat/help) / engelli (Meta uygulaması) | Instagram kurulmadı: Supabase listesinde yok, Meta Basic Display API 4 Ara 2024'te kapandı, Instagram Login yalnız profesyonel hesaplar, e-posta yok (bkz. `docs/auth-providers.md` §6). Sahibi Facebook'u onayladı (5 Ara 2026): giriş ekranlarında "Facebook ile devam et" butonu (`facebook`), etkin değilse "etkinleştiriliyor" mesajı. Sahibi: Meta for Developers uygulaması + App ID/Secret → Supabase (adımlar `docs/auth-providers.md` §5). |
| 4 | Cüzdan ve cashback v2 | payments-wallet | bitti (canlı, testler geçti) | Kademeler (Silver/Gold/Platinum), promosyon kodları, cashback son kullanma (FIFO, gece işi), karta/cüzdana iade + cashback geri alma, /admin/wallet. Bkz. docs/wallet-v2.md. |
| 5 | Logo ve metin değişiklikleri | frontend-ui | engelli (yeni logo / metin bekleniyor) | Logo dosyaları (SVG tercih), marka renkleri, slogan, sayfa metinleri. |
| 5b | Ana sayfa metinleri (primesimobile.com) + kampanya yürüyen bandı | frontend-ui | test (feat/brand, yayın bekliyor) | Logo korundu. primesimobile.com/tr metni (hero, istatistikler, 3 adım, Neden PrimeSIM, İşletmeler İçin, uygulama "yakında") TR + EN çeviri `web/lib/home-copy.js`; kaynak `docs/brand-copy-primesimobile.md`. Kampanya bandı (`web/lib/campaigns.js`, kripto gizli) + popüler destinasyon bayrak bandı. Dil: ?lang=tr\|en > localStorage `ps_lang` > tarayıcı dili; dil sistemi #7 ile değiştirildi (metinler `web/locales/home/`). Yorumlar sahibin onayına kadar eklenmedi. |
| 6 | E-posta altyapısı (eSIM teslim, giriş, fatura) | auth-identity | yapılacak | support@primesimobile.com gönderici, SPF/DKIM; Supabase özel SMTP. |
| 7 | Çoklu dil — 12 dil: EN, TR, AR (RTL), ES, IT, DE, FR, RU, JA, ZH, SR, SQ | frontend-ui | test (kod hazır, feat/i18n; yayın bekliyor) | URL öneki (`/tr/...`, EN öneksiz) Next 16 `proxy.js` rewrite ile; çerez `ps_lang` + Accept-Language ile ilk ziyaret yönlendirmesi (botlar hariç); eski `?lang=` → 301. Sözlükler `web/locales/<ns>/<dil>.json`, API `web/lib/i18n.js` (`useT`, `useLang`, `formatMoney/Date/Data`), sunucu `web/lib/i18n-server.js`. Tüm sayfalar, başlık/alt bilgi, hata/boş durumlar, sayfa başlıkları, 16 yardım makalesi 12 dilde; yasal metin gövdesi EN (+TR çeviri), diğer dillerde "bağlayıcı sürüm: İngilizce" notu. hreflang + canonical, `sitemap.xml`, `robots.txt`. Kontrol: `node web/scripts/i18n-check.mjs http://localhost:3100`. **Başlık hatası düzeltildi:** girişten sonra sağ üstte avatar + ad/e-posta ve açılır menü (eSIM'lerim, Cüzdan, Aramalar, Hesap, Çıkış); `onAuthStateChange` ile güncellenir, yenilemede titreme yok (`AuthScript`). Açık: çevirilerin ana dili konuşan biri tarafından gözden geçirilmesi; sunucu/DB hata mesajları İngilizce ayrıntı içerebilir; sayfalar artık istek başına render ediliyor. |
| 8a | Uygulama içi arama aşama 1 (PrimeSIM kullanıcıları arası ücretsiz sesli/görüntülü) | frontend-ui + ai-ops | test (canlı: 020 uygulandı, turn-credentials yayında, Cloudflare TURN anahtarı girildi) | Handle + davet/QR, 1:1 WebRTC, BAE kapalı. Bkz. docs/in-app-calling.md. Aşama 2 (ücretli dış arama/sanal numara) Neftürkgsm BTK lisansı sonrası. |
| 8b | BAE (Dubai) için uygulama içi arama: e&/du ortaklığı veya TDRA onayı | sahibi | ajanda (5 Ara 2026) | Arama BAE’de kapalı (calling_blocked_countries = ["AE"]) |
| 8c | Yardım merkezi TR/EN | frontend-ui | bitti (canlı) | /help + 16 makale |
| 8d | Kripto ile ödeme (USDT/USDC, yurt dışı şirket üzerinden, Türkiye hariç) | payments-wallet | ajanda (sahibi: acil değil) | TCMB 2021 yönetmeliği Türkiye'de kripto ile ödemeyi yasaklıyor; hukuki görüş + yurt dışı şirket ülkesi gerekli. Banttaki kripto öğesi gizli. |
| 8e | Neftürkgsm BTK lisans belgesi | sahibi | bekleniyor | Sahibi lisansı alınca paylaşacak; ücretli arama aşama 2 buna bağlı. |
| 8f | Gerçek müşteri yorumları sistemi (satın alma sonrası puan/yorum toplama, doğrulanmış alıcı) | frontend-ui + ai-ops | kod hazır (feat/reviews) — bekliyor: 040_reviews.sql uygulanması, review-moderator yayını, ReviewsModeration'ın yeni admin uygulamasına bağlanması (yetki reviews.moderate) | Uydurma yorum kullanılmaz (sahibi primesimobile.com'daki yorumların gerçek olmadığını bildirdi). Ana sayfa bölümü <3 yayımlanmış yorumda gizli; AI yalnız işaretler, insan yayımlar. Bkz. docs/reviews.md. |
| 8h | Apple ile giriş | sahibi + auth-identity | ajanda (sahibi 5 Ara 2026: şimdilik e-posta, Google, LinkedIn yeterli) | Apple Developer Program üyeliği gerekli; kod hazır. |
| 8g | İade politikası: kullanılmamış (profili yüklenmemiş/etkinleştirilmemiş) her paket iade edilebilir; karar yöneticide | frontend-ui | bitti (canlı) | /refund + yardım makalesi güncellendi; Koşullar (Terms) metni hukuki revizyonda uyumlanmalı |
| 8i | Yönetim paneli ayrı alan adı + RBAC + MFA | qa-security + auth-identity | test (kod hazır, feat/admin; 030 uygulanması + Vercel projesi `primesim-admin` + DNS bekliyor) | admin.theprimesim.com ayrı uygulama (`admin/`), yalnız davetli yönetici hesapları, e-posta+şifre + zorunlu TOTP MFA (aal2 veritabanında da şart), 30 dk hareketsizlik. Roller: Owner, Operasyon, Destek, Finans, Bayi, API/Entegrasyon, Katalog, İçerik + Owner'ın özel rolleri (32 yetki). Kullanıcılar, Roller (matris), Denetim kaydı, Ayarlar ekranları. Kart iadesi: Destek talep açar (`refunds.request`), Finans onaylar (`refunds.approve`). Müşteri sitesinden /admin ve /login kaldırıldı. Bkz. `docs/admin-console.md`. Sonra: `031_admin_rls_scoping.sql` (RLS okumayı role bağlar), içerik editörü, bayi portalı (tenant kapsamı). |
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
