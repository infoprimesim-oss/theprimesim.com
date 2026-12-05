# PrimeSIM Backlog

Durumlar: `yapılacak` · `devam` · `engelli (neden)` · `test` · `bitti`. Sahibi: ilgili ajan. En üst = en öncelikli.

## Dalga 1 — Tedarikçi demosundan önce (sahibinin talepleri, 5 Ara 2026)

| # | İş | Ajan | Durum | Not / kabul kriteri |
| --- | --- | --- | --- | --- |
| 1 | Tüm destinasyonlara bayrak görseli | frontend-ui | test (main, yayın bekliyor) | 187 ülke SVG bayrak (yerel paket, harici CDN yok); bölge paketleri (Europe, Asia, Balkans, Middle East, Caribbean, North/South America, Oceania, Global One) için özel ikon. Vitrin kartı, paket sayfası, eSIM kartı, arama sonuçları. |
| 2 | Sosyal giriş: Google, Apple, LinkedIn + e-posta | auth-identity | test (kod hazır, feat/social-login) / engelli (sağlayıcı hesapları) | Kod: giriş ekranında butonlar, `signInWithOAuth`, dönüş sayfası, hesap bağlama. Sahibi: Google Cloud OAuth istemcisi, Apple Developer (Services ID + key), LinkedIn OIDC uygulaması oluşturup Supabase → Auth → Providers'a girer. Adım adım: `docs/auth-providers.md`. Etkin olmayan sağlayıcıda kullanıcı "etkinleştiriliyor, e-posta kullanın" mesajı görür. |
| 3 | Instagram ile giriş → Facebook ile giriş | auth-identity | test (Facebook kodda hazır, feat/help) / engelli (Meta uygulaması) | Instagram kurulmadı: Supabase listesinde yok, Meta Basic Display API 4 Ara 2024'te kapandı, Instagram Login yalnız profesyonel hesaplar, e-posta yok (bkz. `docs/auth-providers.md` §6). Sahibi Facebook'u onayladı (5 Ara 2026): giriş ekranlarında "Facebook ile devam et" butonu (`facebook`), etkin değilse "etkinleştiriliyor" mesajı. Sahibi: Meta for Developers uygulaması + App ID/Secret → Supabase (adımlar `docs/auth-providers.md` §5). |
| 4 | Cüzdan ve cashback v2 | payments-wallet | test (main; 009 uygulandı, 010+011 onay bekliyor) | Kademeler (Silver/Gold/Platinum), promosyon kodları, cashback son kullanma (FIFO, gece işi), karta/cüzdana iade + cashback geri alma, /admin/wallet. Bkz. docs/wallet-v2.md. |
| 5 | Logo ve metin değişiklikleri | frontend-ui | engelli (yeni logo / metin bekleniyor) | Logo dosyaları (SVG tercih), marka renkleri, slogan, sayfa metinleri. |
| 5b | Ana sayfa metinleri (primesimobile.com) + kampanya yürüyen bandı | frontend-ui | test (feat/brand, yayın bekliyor) | Logo korundu. primesimobile.com/tr metni (hero, istatistikler, 3 adım, Neden PrimeSIM, İşletmeler İçin, uygulama "yakında") TR + EN çeviri `web/lib/home-copy.js`; kaynak `docs/brand-copy-primesimobile.md`. Kampanya bandı (`web/lib/campaigns.js`, kripto gizli) + popüler destinasyon bayrak bandı. Dil: ?lang=tr\|en > localStorage `ps_lang` > tarayıcı dili; başlıkta TR/EN anahtarı (diğer sayfalar henüz yalnız EN). Yorumlar sahibin onayına kadar eklenmedi. |
| 6 | E-posta altyapısı (eSIM teslim, giriş, fatura) | auth-identity | yapılacak | support@primesimobile.com gönderici, SPF/DKIM; Supabase özel SMTP. |
| 7 | Çoklu dil (TR, EN, AR, DE, RU, ES) | frontend-ui | yapılacak | Arapça RTL. |
| 8b | BAE (Dubai) için uygulama içi arama: e&/du ortaklığı veya TDRA onayı — ileride değerlendirilecek (sahibi 5 Ara 2026) | sahibi | ajanda | Arama BAE’de kapalı (calling_blocked_countries = {AE}) |
| 8a | Uygulama içi arama (PrimeSIM kullanıcıları arası ücretsiz sesli/görüntülü, ileride ücretli dış arama ve sanal numara) | frontend-ui + ai-ops | tasarım | Roamless R2R benzeri. Bkz. docs/in-app-calling.md |
| 8b | Yardım merkezi TR/EN | frontend-ui | test (feat/help, yayın bekliyor) | `/help` (arama + 6 kategori, FAQPage JSON-LD, "Hâlâ yardım?" → /support) ve `/help/[slug]` (16 makale, TR/EN, makale başına başlık/açıklama). Dil: ?lang= → localStorage `ps_lang` → tarayıcı dili. İçerik `web/lib/help-content.js` (yapısal bloklar, ham HTML yok). Üst menüde "Help" → /help; altbilgide Yardım merkezi + Destek. |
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
- Yönetim paneli: genel bakış, veri aktarımı, partner hak edişi
- Yasal sayfalar (Koşullar, Gizlilik taslak, İade taslak)
