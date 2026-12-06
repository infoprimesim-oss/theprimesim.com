# Yönetim Konsolu (admin.theprimesim.com) — RBAC + zorunlu MFA

Sahibin kararı (5 Ara 2026): yönetim paneli müşteri sitesinden çıkarıldı, kendi alan adında ayrı bir uygulama oldu. Konsola yalnızca davet edilen, **ayrı yönetici hesapları** girebilir; müşteri hesapları hiçbir koşulda yönetici yapılamaz. Her kullanıcı yalnızca rolünün izin verdiği ekranları görür ve işlemleri yapabilir.

## 1. Mimari

| Parça | Yer | Not |
| --- | --- | --- |
| Konsol uygulaması | `admin/` (Next.js 16, App Router, JS) | Vercel projesi `primesim-admin`, rootDirectory `admin`, alan adı `admin.theprimesim.com` |
| Müşteri sitesi | `web/` | `/admin/*` ve `/login` silindi; `admin.theprimesim.com/...` adresine yönlendirilir (geçici, 307) |
| Veritabanı | `supabase/migrations-pending/030_admin_rbac.sql` (+ isteğe bağlı `031_admin_rls_scoping.sql`) | Tablolar, yetki kataloğu, roller, yardımcı fonksiyonlar, eski admin RPC'lerine yetki kontrolü |
| Edge function | `functions/admin-users` (verify_jwt true) | Davet, daveti yeniden gönder, devre dışı bırak / etkinleştir |
| Edge function | `functions/payments` | `refund` artık `refunds.approve` yetkisi + aal2 ister (eskiden `platform_admins`) |
| Test | `supabase/tests/030_admin_rbac_test.sql` | `begin … rollback`, sahte JWT claim'leri; temiz çalışma "RBAC TESTS PASSED" |

**Güvenlik katmanları (dıştan içe):**
1. Konsol: e-posta + şifre (sosyal giriş ve kayıt yok) → zorunlu TOTP MFA (ilk girişte QR ile kurulum, sonra her girişte 6 haneli kod) → 30 dk hareketsizlikte oturum kapanır (sekmeler arası ortak sayaç).
2. Menü ve sayfalar yalnızca yetkiye göre görünür (`admin/lib/nav.js`, `Gate` bileşeni). Bu yalnızca kullanım kolaylığıdır; asıl kontrol veritabanındadır.
3. Veritabanı: her admin RPC'si `private.require_perm('…')` / `require_any_perm` ile başlar → aktif `admin_users` kaydı + rol yetkisi + JWT `aal = aal2`. `private.require_admin()` ve `private.is_platform_admin()` de artık aktif yönetici + aal2 ister (RLS okuma politikaları dahil).
4. Edge function'lar çağıranın JWT'sindeki `aal` değerini kontrol eder ve yetkiyi `svc_admin_has` (yalnız service_role) ile sorar.
5. Başlıklar (`admin/next.config.mjs`): CSP (self + Supabase), `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `X-Robots-Tag: noindex`, `Permissions-Policy: camera=(), microphone=()…`, HSTS, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`; `robots.txt` her şeyi engeller.
6. Denetim: tüm yönetici yazma işlemleri `agent_actions` tablosuna yazılır (kim, ne, girdi). Konsolda **Denetim kaydı** ekranı (`audit.view`).

### Veri modeli
- `admin_permissions(key, label_tr, label_en, area, sort)` — yetki kataloğu (32 yetki).
- `admin_roles(key, name, description, permissions text[], is_system)` — rol = yetki paketi. Sistem rolleri salt okunur; Owner kopyalayıp özel rol oluşturur.
- `admin_users(user_id → auth.users, role_key, full_name, active, mfa_required, tenant_id, invited_by, created_at, last_seen_at)`.
- Üç tabloya da yalnızca RPC ile erişilir (RLS açık, politika yok, anon/authenticated yetkisi yok).
- Eski `platform_admins` tablosu duruyor: mevcut satırlar `owner` olarak `admin_users`'a taşındı; ileride eklenen satırlar tetikleyiciyle otomatik `owner` olur. Bir kişinin `admin_users` satırı pasifse `platform_admins`'te olması ona erişim vermez.

### Mevcut admin RPC'leri nasıl korundu
`public.<fn>` → `private.<fn>_core` (ALTER FUNCTION ile yeniden adlandırıldı, gövde değişmedi, API rollerinden EXECUTE alındı). Aynı imzayla yeni `public.<fn>` önce yetkiyi kontrol eder, sonra core'u çağırır. DROP yok.

| RPC | Gerekli yetki |
| --- | --- |
| `admin_import_orders`, `admin_import_bulk` | `import.run` |
| `admin_import_products` | `import.run` veya `catalog.edit` |
| `admin_upsert_partner` | `partners.edit` |
| `admin_refund_order` (cüzdana) / `admin_refund_to_wallet` | `refunds.approve` |
| `admin_refund_order` (karta) | `refunds.request` — talep "beklemede" açılır; Stripe'a gönderme (`payments` → `refund`) `refunds.approve` ister. Böylece Destek talep açar, Finans onaylar. |
| `admin_wallet_lookup` | `wallet.view` (her görüntüleme denetim kaydına yazılır) |
| `admin_adjust_wallet` | `wallet.adjust` |
| `admin_list_promos` | `promos.manage` / `wallet.view` / `reports.view` |
| `admin_upsert_promo`, `admin_delete_promo` | `promos.manage` |
| `admin_wallet_settings` | `settings.edit` / `wallet.view` / `promos.manage` / `reports.view` |
| `admin_set_wallet_setting`, `admin_run_cashback_expiry` | `settings.edit` |
| `admin_wallet_report` | `reports.view` / `wallet.view` / `finance.export` |
| `reply_ticket` (yönetici yolu) | `is_platform_admin()` (aktif yönetici + aal2). Rol ayrımı için `031` gerekir. |

Konsolun yeni RPC'leri: `admin_me`, `admin_list_users`, `admin_set_user_role`, `admin_set_user_active`, `admin_upsert_role` (yalnız Owner), `admin_list_roles`, `admin_list_permissions`, `admin_audit_log(p_limit, p_before, p_action)`. Sunucu (service_role): `svc_admin_has`, `svc_admin_can_grant`, `svc_admin_lookup_email`, `svc_admin_register`, `svc_admin_set_active`, `svc_admin_log`.

**Yetki yükseltme koruması:** Owner olmayan biri yalnızca kendi yetkilerinin alt kümesi olan ve `users.manage`/`roles.manage` içermeyen rolleri verebilir; Owner rolünü yalnızca Owner verir. Kimse kendi rolünü değiştiremez / kendini devre dışı bırakamaz. Son aktif Owner düşürülemez.

## 2. Roller ve yetki matrisi

Owner her zaman tüm yetkilere sahiptir (yeni eklenen yetkiler dahil). Diğer sistem rolleri değiştirilemez; farklı bir paket için **Roller ve yetkiler → Kopyala** ile özel rol oluşturulur.

| Yetki | Açıklama | Owner | Operasyon | Destek | Finans | Bayi | API/Entegr. | Katalog | İçerik |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `dashboard.view` | Genel bakış panosunu görme | ✓ | ✓ | ✓ | ✓ |  | ✓ | ✓ |  |
| `reports.view` | Raporları görme | ✓ | ✓ |  | ✓ |  |  |  |  |
| `finance.export` | Finans verisi dışa aktarma | ✓ |  |  | ✓ |  |  |  |  |
| `orders.view` | Siparişleri görme | ✓ | ✓ | ✓ | ✓ |  | ✓ |  |  |
| `orders.edit` | Sipariş düzenleme / iptal | ✓ | ✓ |  |  |  |  |  |  |
| `esims.view` | eSIM'leri görme | ✓ | ✓ | ✓ |  |  | ✓ | ✓ |  |
| `esims.manage` | eSIM yönetimi (yeniden gönder, askıya al) | ✓ | ✓ |  |  |  |  |  |  |
| `customers.view` | Müşterileri görme | ✓ | ✓ | ✓ | ✓ |  |  |  |  |
| `customers.pii` | Müşteri kişisel verisini açık görme | ✓ | ✓ | ✓ | ✓ |  |  |  |  |
| `support.view` | Destek taleplerini görme | ✓ | ✓ | ✓ |  |  |  |  |  |
| `support.reply` | Destek taleplerine yanıt verme | ✓ | ✓ | ✓ |  |  |  |  |  |
| `wallet.view` | Cüzdanları görme | ✓ | ✓ | ✓ | ✓ |  |  |  |  |
| `wallet.adjust` | Cüzdan manuel düzeltme | ✓ |  |  | ✓ |  |  |  |  |
| `refunds.request` | İade talebi açma (karta: onaya düşer) | ✓ | ✓ | ✓ | ✓ |  |  |  |  |
| `refunds.approve` | İade onaylama / yürütme | ✓ |  |  | ✓ |  |  |  |  |
| `promos.manage` | Kampanya ve promosyon kodları | ✓ |  |  | ✓ |  |  |  |  |
| `partners.view` | Partnerleri görme | ✓ | ✓ |  | ✓ |  |  |  |  |
| `partners.edit` | Partner ekleme / düzenleme | ✓ |  |  |  |  |  |  |  |
| `settlement.view` | Partner hak edişini görme | ✓ |  |  | ✓ |  |  |  |  |
| `reseller.portal` | Bayi portalı (kendi verisi) | ✓ |  |  |  | ✓ |  |  |  |
| `catalog.view` | eSIM paket kataloğunu görme | ✓ | ✓ |  |  |  | ✓ | ✓ | ✓ |
| `catalog.edit` | Paket ekleme / revizyon | ✓ |  |  |  |  |  | ✓ |  |
| `pricing.edit` | Fiyat değiştirme | ✓ |  |  |  |  |  | ✓ |  |
| `import.run` | Veri aktarımı (Excel/CSV) | ✓ | ✓ |  |  |  | ✓ | ✓ |  |
| `supplier_api.manage` | Tedarikçi API ayarları | ✓ |  |  |  |  | ✓ |  |  |
| `content.web.edit` | Web sitesi içeriği ekle / kaldır | ✓ |  |  |  |  |  |  | ✓ |
| `content.app.edit` | Uygulama içeriği ekle / kaldır | ✓ |  |  |  |  |  |  | ✓ |
| `calling.manage` | Uygulama içi arama ayarları | ✓ | ✓ |  |  |  |  |  |  |
| `settings.edit` | Platform ayarlarını değiştirme | ✓ |  |  |  |  |  |  |  |
| `users.manage` | Yönetici kullanıcıları yönetme | ✓ |  |  |  |  |  |  |  |
| `roles.manage` | Rolleri ve yetkileri düzenleme | ✓ |  |  |  |  |  |  |  |
| `audit.view` | Denetim kaydını görme | ✓ |  |  | ✓ |  |  |  |  |

Ekranlar: Genel bakış (`dashboard.view`), Destek kuyruğu (`support.view`; yanıt `support.reply`; müşteri e-postası `customers.pii` yoksa maskelenir), Veri aktar (`import.run`/`catalog.edit`), Paket kataloğu (`catalog.*`), Tedarikçi API (`supplier_api.manage`, Dalga 2), Cüzdan ve kampanya (cüzdan/iade/promosyon/rapor yetkileri, bölüm bölüm), Partnerler ve hak ediş (`partners.*`, `settlement.view`), Web ve uygulama içeriği (`content.*`, editör sonraki aşama), Bayi portalı (`reseller.portal`, aşama 2: `admin_users.tenant_id` ile kendi verisi), Kullanıcılar (`users.manage`), Roller ve yetkiler (`roles.manage`/`users.manage`; düzenleme yalnız Owner), Denetim kaydı (`audit.view`), Ayarlar (herkes: şifre, MFA, oturumlar; `settings.edit` ile cüzdan/cashback ayarları).

**Bilinen sınır (031 uygulanmadan):** Var olan RLS okuma politikaları `is_platform_admin()` kullanır; bu, rolü ne olursa olsun her aktif yönetici için (aal2 ile) doğrudur. Yani örneğin İçerik rolündeki biri API'yi doğrudan kullanarak müşteri tablolarını okuyabilir. `031_admin_rls_scoping.sql` ilgili tablolara RESTRICTIVE okuma politikaları ekleyerek bunu yetkiye bağlar (müşterileri etkilemez). Testten sonra uygulanması önerilir.

## 3. Owner yeni yöneticiyi nasıl ekler
1. **Kullanıcılar → Yönetici davet et**: ad soyad, (kurumsal) e-posta, rol → *Davet gönder*.
   - E-posta bir müşteri hesabına aitse davet reddedilir: yöneticiler için ayrı e-posta kullanılır.
2. Kişiye Supabase davet e-postası gider → bağlantı `https://admin.theprimesim.com/accept-invite` → şifre belirler (en az 12 karakter, büyük/küçük harf + rakam) → MFA kurulum ekranı (QR'ı Google/Microsoft Authenticator, 1Password vb. ile tarar, 6 haneli kodu girer) → konsol.
3. Rol değiştirme: Kullanıcılar tablosundaki rol seçici (bir sonraki işlemden itibaren geçerli).
4. Ayrılan personel: **Devre dışı** → `admin_users.active = false` (tüm RPC'ler anında reddeder) + auth kullanıcısı süresiz yasaklanır (oturum yenilenemez). Geri almak için **Etkinleştir**.
5. Davet bağlantısının süresi dolduysa: **Yeniden gönder** (yalnız kabul edilmemiş davetler).
6. Telefonunu kaybeden yönetici: Owner, Supabase → Authentication → Users → kişi → MFA faktörünü siler; kişi bir sonraki girişte yeniden kurar. (`mfa_required` yalnızca SQL ile değiştirilebilir ve kapatılması önerilmez.)

Not: Supabase'in yerleşik e-posta servisi saatlik birkaç e-postayla sınırlıdır; çok sayıda davet için BACKLOG #6 (özel SMTP, support@primesimobile.com) gerekir.

## 4. MFA ayrıntısı
- Supabase Auth MFA (TOTP). Konsol `mfa.enroll` → QR (`totp.qr_code`) → `mfa.challengeAndVerify`; sonraki girişlerde `listFactors` → doğrulanmış faktör varsa yalnızca kod sorulur. Yarım kalmış (doğrulanmamış) faktörler yeni kurulumdan önce temizlenir.
- Oturum aal2 olmadan hiçbir konsol sayfası açılmaz (`admin_me().aal_ok`), veritabanı da aal2 ister (`private.require_aal2`).
- Şifremi unuttum: `/accept-invite` sayfası şifre sıfırlamayı da karşılar; MFA'sı olan yönetici önce kodu girer, sonra yeni şifre belirler.

## 5. Orkestratör için yayın adımları
Sıra önemlidir: 030 uygulandığı an mevcut admin RPC'leri MFA ister; konsol aynı gün yayında olmalı.

1. **Doğrula** (030 dosyasının başındaki V1–V6): `private.require_admin()` / `is_platform_admin()` imzaları, admin RPC imzaları (`select oid::regprocedure, pg_get_function_result(oid) from pg_proc where proname like 'admin\_%' and pronamespace='public'::regnamespace`), özellikle `admin_upsert_partner(text,text,tenant_type,text,character,numeric,text)` ve `admin_import_orders(jsonb,uuid)`.
2. `apply_migration` → `030_admin_rbac.sql`. Çıktıdaki `030 wrappers: wrapped=… skipped=…` bildirimini kontrol et; `skipped` boş olmalı.
3. `execute_sql` → `supabase/tests/030_admin_rbac_test.sql` → "RBAC TESTS PASSED". (Not: `010_wallet_v2_test.sql` artık admin claim'inde `"aal":"aal2"` ister.)
4. `get_advisors(security)` → beklenen: admin_* tablolarında "RLS enabled, no policy" (bilgi; bilinçli). Yeni uyarı varsa açıkla/düzelt.
5. `deploy_edge_function` → `admin-users` (verify_jwt true) ve güncellenmiş `payments`.
6. **Supabase → Authentication → URL Configuration → Redirect URLs**: `https://admin.theprimesim.com/**` ekle (ve önizleme için `https://primesim-admin.vercel.app/**`). Auth → MFA: TOTP etkin (varsayılan). İsteğe bağlı (Pro): Auth → Sessions → inactivity timeout 30 dk (sunucu tarafı ek güvence).
7. **Vercel**: yeni proje `primesim-admin` (team `team_fRRAAZUgUjYjSkxP3yexXyRT`), Git: `infoprimesim-oss/theprimesim.com`, `rootDirectory: "admin"`, framework `nextjs`. `create_deployment` örneği:
   `{"name":"primesim-admin","project":"<yeni proje id>","target":"production","gitSource":{"type":"github","org":"infoprimesim-oss","repo":"theprimesim.com","ref":"main"},"projectSettings":{"rootDirectory":"admin","framework":"nextjs"}}`
   İsteğe bağlı ortam değişkeni: `NEXT_PUBLIC_ENV_BADGE=TEST ÖDEME` (üst çubukta uyarı rozeti).
8. **Alan adı**: `add_project_domain` → `admin.theprimesim.com` projeye; DNS: `admin` için `CNAME cname.vercel-dns.com` (theprimesim.com Vercel DNS'teyse kayıt otomatik). `get_domain_config` ile doğrula.
9. Müşteri sitesini (`primesim-os`) yeniden yayınla: `/admin` ve `/login` yönlendirmeleri.
10. Sahibi `https://admin.theprimesim.com/login` → mevcut şifresiyle giriş → MFA kurulumu (sahibi yapar; ajan şifre/kod girmez) → Kullanıcılar ekranında kendini Owner olarak görür.
11. Tarayıcı kontrolü: menü yetkiye göre; Destek rolünde bir test kullanıcısıyla yalnızca Destek ekranlarının göründüğünü doğrula. Sonra (isteğe bağlı) `031_admin_rls_scoping.sql`.


## 6. Operasyon ekranları ve dışa aktarma (051 — feat/admin-ops)

Tüm sekmeler canlı RPC'lere bağlandı; yeni ekranlar: **Siparişler, Müşteriler, eSIM'ler, Raporlar**; "Planlandı" olan **Tedarikçi API, Web ve uygulama içeriği, Bayi portalı** artık çalışır. Veritabanı: `supabase/migrations-pending/051_admin_ops.sql` (idempotent, DROP/DELETE yok), test: `supabase/tests/051_admin_ops_test.sql` (başarıda hata metni `ADMIN OPS TESTS PASSED`).

| Ekran | RPC'ler | Yetki |
| --- | --- | --- |
| Genel bakış | `admin_dashboard_kpis(p_from,p_to)` — dönem + önceki dönem + bugün/7g/30g KPI, günlük seri, aylık özet (`v_monthly_overview`), kanal, destinasyon, partner payı, destek sağlığı, bekleyen işler | `dashboard.view` (partner payı: `settlement.view`/`partners.view`/`reports.view`; destek: `support.view`/`reports.view`) |
| Raporlar | `admin_report_sales_daily`, `_sales_by_destination`, `_sales_by_channel`, `_sales_by_partner`, `_margin`, `_cashback_liability`, `_refunds`, `_promos`, `_calling` | `reports.view` |
| Siparişler | `admin_orders_search`, `admin_order_detail` (ürün, ödeme, eSIM + QR, iade, zaman çizelgesi), `admin_order_cancel`, `admin_order_resend_esim`, iade: mevcut `admin_refund_order` + `payments` → `refund` | `orders.view`; iptal `orders.edit`; yeniden gönder + QR/etkinleştirme kodu `esims.manage`; iade `refunds.request` / `refunds.approve` |
| Müşteriler | `admin_customers_search`, `admin_customer_detail`, `admin_customer_wallet` | `customers.view` (+`wallet.view`, `support.view`, `esims.view` bölümleri) |
| eSIM'ler | `admin_esims_search`, `admin_esim_detail` | `esims.view` |
| Destek kuyruğu | `admin_tickets_search` (görünümler: insan gerekli / sahipsiz / bende / yükseltilen / müşteri bekleniyor / açık / çözülen / tümü), `admin_ticket_detail`, `admin_ticket_assign`, `admin_ticket_reply`, `admin_ticket_set_status`, `admin_ticket_escalate` | `support.view`; yazma `support.reply` |
| Cüzdan ve kampanya | mevcut RPC'ler + `admin_refunds_queue` (kart iadesi onay kuyruğu → `payments` edge function `refund`) | bölüm bölüm (bkz. §1) |
| Partnerler ve hak ediş | `admin_partners_list`, `admin_upsert_partner`, `admin_partner_set_archived`, `admin_report_settlement` | `partners.view/edit`, `settlement.view` |
| Tedarikçi API | `admin_supplier_config_get/set` → `settings.supplier_api` (adres, mod, **secret adları**; değer asla saklanmaz, `sk_live…` gibi değerler reddedilir) | `supplier_api.manage` |
| İçerik | `admin_site_content_list/upsert/set_state/reorder`, herkese açık okuma `public_site_content(p_locale)` | `content.web.edit` (marquee, home_banner), `content.app.edit` (app_announcement) |
| Bayi portalı | `admin_reseller_overview/sales/esims/settlement` — kapsam `admin_users.tenant_id`; müşteri kişisel verisi dönmez | `reseller.portal` (bağlı olmayan personel `settlement.view` ile partner önizler) |
| Kullanıcılar | + `admin_user_tenants`, `admin_set_user_tenant` (bayi kullanıcısını partnere bağlar; davet formunda partner seçimi) | `users.manage` |
| Denetim kaydı | `admin_audit_search` (tarih, metin, ajan, kişi) | `audit.view` |
| Ayarlar | + `admin_platform_settings`, `admin_set_calling_setting` (calling_enabled / calling_blocked_countries / calling_max_starts_per_hour), `admin_set_platform_setting` (report_timezone); ödeme modu yalnız gösterilir | `calling.manage`, `settings.edit` |
| Ortak | `admin_ops_meta` (filtre seçenekleri), `admin_log_export` | aktif yönetici |

**Kişisel veri.** `customers.pii` yoksa e-posta/ad/telefon **sunucuda** maskelenir (`a***@alan.com`, `A*** Y***`) ve yalnızca tam e-posta, davet kodu, sipariş no veya kimlik ile arama yapılabilir (kısmi e-posta/ad araması kapalı). Müşteri profili görüntülemeleri denetim kaydına yazılır. eSIM QR / LPA / etkinleştirme kodu yalnızca `esims.manage` ile döner.

**Dışa aktarma (Excel / PDF).** `admin/lib/export.js` → `exportTable({ filename, title, columns:[{key,label,format?:'money'|'date'|'number'|'percent'}], rows, format:'xlsx'|'pdf', meta? })`; `meta = { filters, totals, note, report, user }`. Bileşen: `components/ExportButtons` (yetki yoksa hiç görünmez). Excel: `exceljs` (biçimli başlık, donmuş satır, otomatik filtre, sayı/tarih biçimleri, "Rapor bilgisi" sayfası). PDF: `jspdf` + `jspdf-autotable`, gömülü DejaVu Sans (Türkçe/Kiril/Yunan), logo, sayfa numarası, 6'dan fazla sütunda yatay. Kütüphaneler ve yazı tipi (`public/fonts`) yalnızca tıklanınca yüklenir. **Her dışa aktarma önce `admin_log_export` ile kaydedilir; kayıt yazılamazsa dosya üretilmez.** Yetki: `finance.export` veya `reports.view` (adı `reseller…` ile başlayan raporlar için `reseller.portal` da yeterli). Sayfalı listelerde dışa aktarma tüm sayfaları çeker (en çok 5.000 satır; denetim 10.000).

**Saat dilimi.** Rapor RPC'leri gün/ay sınırlarını `settings.report_timezone` (varsayılan `Europe/Istanbul`) ile hesaplar.

**Storefront bağlantısı (açık iş).** İçerik ekranı kaydeder; vitrinin okuması için `web/` tarafında `supabase.rpc("public_site_content", { p_locale: lang })` çağrılıp `marquee` öğeleri `CAMPAIGNS` yerine/yanında, `home_banner` öğeleri ana sayfada gösterilmelidir (alanlar: marquee `{id,text,badge,icon,href}`, banner `{id,title,body,cta_label,cta_href,tone}`).

**Orkestratör için sıra:** 1) 051 başlığındaki A1–A8 varsayımlarını doğrula → `apply_migration` 051 (önkoşul eksikse tek mesajla durur) → 2) `execute_sql` test → `ADMIN OPS TESTS PASSED` → 3) `get_advisors(security)` (beklenen: `site_content`, `ticket_ops` için "RLS enabled, no policy") → 4) `cd admin && npm install && npx next build` → yayın. E-posta kuyruğu (`email_outbox`) kurulunca "eSIM e-postasını yeniden gönder" düğmesi kendiliğinden görünür; şablon anahtarı `settings.email_template_esim_resend` (varsayılan `esim_delivery`).
