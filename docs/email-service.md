# E-posta servisi (BACKLOG #6) — öneri, kurulum ve sahibinin yapacağı adımlar

Durum: kod hazır (`feat/email`), **henüz uygulanmadı / yayınlanmadı**. Veritabanı ve yayın adımlarını orkestratör, şifre ve DNS adımlarını sahibi yapar.

> **Güvenlik kuralı:** Posta kutusu şifresi, `EMAIL_CRON_SECRET` ve diğer gizli değerler hiçbir zaman koda, sohbete, e-postaya veya bu dokümana yazılmaz. Yalnızca Supabase panelindeki ilgili alana sahibi yazar.

## 1. Özet ve öneri

**Öneri: her iki iş için de alan adının kendi posta servisi — ProMail (hosting.com.tr kurumsal e-posta) SMTP'si.**
Gönderici `PrimeSIM <noreply@primesimobile.com>`, yanıt adresi (Reply-To) `support@primesimobile.com`.

Sahibinden gelen bilgi (6 Ara 2026, ProMail / hosting.com.tr dokümanlarına göre; buradan ayrıca doğrulanmadı): SMTP sunucusu paneldeki **"ProMail DNS Bilgileri"** ekranında yazan sunucudur — bu hesap için büyük olasılıkla `mega.promail.com.tr` (webmail adresi de bu; `mail.primesimobile.com` da genelde çalışır), port **465 SSL/TLS** (yedek: 587 STARTTLS), kullanıcı adı tam e-posta adresi, şifreyle giriş (OAuth yok).

| İş | Ne gönderir | Nasıl | Port |
| --- | --- | --- | --- |
| Giriş e-postaları (e-posta linki, davet, şifre sıfırlama) | Supabase Auth | Supabase → Authentication → Emails → SMTP Settings (özel SMTP) | 465 (SSL) veya 587 (STARTTLS) |
| İşlem e-postaları (eSIM hazır, iade, hoş geldiniz) | `send-email` edge function | `email_outbox` kuyruğu → SMTP | **yalnız 465 (SSL)** |

Neden:

1. **Supabase'in yerleşik e-posta servisi canlı kullanım için değil.** Yalnızca proje ekibindeki adreslere gönderir, saatte 2 e-posta ile sınırlıdır ve hizmet garantisi yoktur. Özel SMTP açılınca sınır saatte 30'dan başlar ve Authentication → Rate Limits ekranından yükseltilir.
   Kaynak: https://supabase.com/docs/guides/auth/auth-smtp · https://supabase.com/docs/guides/auth/rate-limits
2. **Supabase özel SMTP yalnızca kullanıcı adı + şifre ile çalışır** (alanlar: host, port, kullanıcı adı, şifre, gönderici adresi/adı). ProMail SMTP'si tam olarak budur.
3. **Edge Function'lar 25 ve 587 numaralı portlara bağlanamaz** (Supabase resmî sınırı). Bu yüzden işlem e-postaları **465 (SSL/TLS)** üzerinden gider. 465'in çalıştığı Supabase'in kendi kayıtlarında da doğrulanmış.
   Kaynak: https://supabase.com/docs/guides/functions/limits · https://github.com/supabase/supabase/issues/21977
4. **Marka ve teslim edilebilirlik:** gönderici adresi kendi alan adımızda (`@primesimobile.com`) olduğu için SPF / DKIM / DMARC'ı biz yönetiriz (§5). Gmail veya Outlook kutusundan gönderimde alan adı bizim olmaz.

### `primesimobile@outlook.com.tr` neden şimdi kullanılmıyor

- Outlook.com (bireysel Microsoft hesapları) için **Basic Authentication 16 Eylül 2024'te tamamen kapatıldı**; o tarihten sonra kullanıcı adı + şifreyle bağlanan uygulamalar bağlanamıyor.
  Kaynak: https://support.microsoft.com/en-us/topic/c5d65390-9676-4763-b41f-d7986499a90d
- Microsoft'un resmî Outlook.com ayarları: SMTP `smtp-mail.outlook.com`, port **587**, STARTTLS, kimlik doğrulama **OAuth2/Modern Auth** — sahibinin ekranda gördüğü ile aynı.
  Kaynak: https://support.microsoft.com/en-us/office/d088b986-291d-42b8-9564-9c414e2aa040
- Sonuç 1 — **Supabase özel SMTP bu kutuyu kullanamaz:** Supabase yalnız kullanıcı adı/şifre gönderir, Outlook.com şifre kabul etmez.
- Sonuç 2 — **Edge function da SMTP ile kullanamaz:** tek SMTP portu 587'dir ve 587 Edge Function'lara kapalıdır; ayrıca XOAUTH2 gerekir.
- Ek sakıncalar: gönderici `@outlook.com.tr` olur (marka alan adı değil); Outlook.com günlük gönderim sınırı uygular ve yeni hesaplarda bu sınır daha düşüktür.
  Kaynak: https://support.microsoft.com/en-us/outlook/sending-limits-in-outlook-com
- Not (kurumsal Microsoft 365 / Exchange Online için, bizim kutumuz bu türden değil): SMTP AUTH'ta Basic Auth Aralık 2026 sonuna kadar değişmiyor; Aralık 2026 sonunda mevcut kiracılarda varsayılan olarak kapatılacak (yönetici yeniden açabilir), Aralık 2026'dan sonra açılan kiracılarda varsayılan olarak yok; kesin kaldırma tarihi 2027'nin ikinci yarısında duyurulacak. Yani o yol da kalıcı değil.
  Kaynak: https://techcommunity.microsoft.com/blog/exchange/updated-exchange-online-smtp-auth-basic-authentication-deprecation-timeline/4489835 (27 Oca 2026; Message Center MC786329)

### Aşama 2 (isteğe bağlı): Outlook kutusunu OAuth2 ile kullanmak

Yalnızca sahibi özellikle Outlook kutusundan gönderim isterse. Gerekenler:

1. **Microsoft Entra (Azure) uygulama kaydı**, hesap türü "kişisel Microsoft hesapları" dahil; izinler `offline_access` + SMTP için `https://outlook.office.com/SMTP.Send` (XOAUTH2) **veya** Graph için `Mail.Send`.
   Kaynak: https://learn.microsoft.com/en-us/exchange/client-developer/legacy-protocols/how-to-authenticate-an-imap-pop-smtp-application-by-using-oauth
2. Sahibinin bir kez tarayıcıda onay vermesi (authorization code akışı) → **refresh token**. Refresh token varsayılan 90 gün geçerlidir ve her kullanımda yenisiyle değişir; yani değişen token'ı güvenle saklayan (Vault / özel tablo) ve düzenli yenileyen kod gerekir. Şifre değişirse yeniden onay gerekir.
   Kaynak: https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens
3. 587 kapalı olduğu için edge function SMTP yerine **Microsoft Graph `POST /me/sendMail`** (HTTPS) kullanmalıdır; bu çağrı kişisel hesaplarda `Mail.Send` izniyle desteklenir.
   Kaynak: https://learn.microsoft.com/en-us/graph/api/user-sendmail
4. Supabase Auth e-postaları için ayrıca **Send Email Hook** gerekir (Auth, e-postayı SMTP yerine bizim fonksiyonumuza verir).
   Kaynak: https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook

Değerlendirme: fazla hareketli parça, marka dışı gönderici adresi → önerilmez. Kod tarafında yalnızca `functions/send-email/smtp.ts` yerine bir Graph göndericisi yazmak yeterli olur; kuyruk ve şablonlar aynen kalır.

### Gmail

Gmail SMTP uygulama şifresiyle (2 adımlı doğrulama şart) teknik olarak çalışır, ancak gönderici `@gmail.com` olur ve günlük gönderim sınırı vardır (Workspace için günde 2.000 ileti). Kalıcı çözüm olarak önerilmez; yalnızca hosting SMTP'si çalışmazsa geçici yedek.
Kaynak: https://support.google.com/a/answer/176600

### İleride: işlem e-postası sağlayıcısı

Hacim artınca (ya da hosting saatlik sınırı yetmezse) Resend, Postmark, AWS SES, Brevo gibi bir sağlayıcıya geçilmeli; Supabase de SMTP için bu tür sağlayıcıları listeler. O zaman gönderimi `theprimesim.com`'un bir alt alan adından (ör. `mail.theprimesim.com`) yapmak, site alan adı ile gönderici alan adını da eşitler. Geçişte yalnızca gönderici modülü değişir.

## 2. Mimari

```
orders.status → 'completed'  ─┐
refunds.status → 'succeeded' ─┼─ trigger → private.enqueue_email → public.email_outbox (queued)
elle: private.enqueue_email  ─┘
pg_cron (her dakika) → private.email_kick() → (yalnız bekleyen varsa) pg_net → send-email edge function
send-email: SMTP'ye giriş → svc_email_claim(1) → şablon + QR → SMTP → svc_email_result → …
```

- **Migration:** `supabase/migrations-pending/060_email_outbox.sql` (idempotent, DROP/DELETE yok). Test: `supabase/tests/060_email_outbox_test.sql`.
- **Kuyruk yalnızca referans tutar** (`order_id`, `refund_id`). eSIM etkinleştirme kodu kuyruğa kopyalanmaz; içerik gönderim anında okunur. Sipariş o arada iade/iptal edildiyse kurulum e-postası gönderilmez (`failed`, `skipped: …`).
- **Tetikleyiciler hiçbir zaman satın almayı/iadeyi bozmaz** (hata olursa yalnızca uyarı yazılır).
- **Toplu gönderim sigortası:** 30 günden eski siparişler ve INSERT ile gelen (içe aktarılan) siparişler için e-posta kuyruğa girmez; `dedupe_key` aynı sipariş/iade için ikinci e-postayı engeller.
- **Yeniden deneme:** en çok 5 deneme; aralıklar 2 dk, 10 dk, 1 saat, 6 saat. Alıcı yok (RCPT 5xx) gibi kalıcı hatalar hemen `failed`. SMTP'ye giriş yapılamıyorsa hiçbir e-posta "denenmiş" sayılmaz.
- **Dil:** `customers.locale` (yoksa `en`). Diller: en, tr, es, it, de, fr, ru, ar (sağdan sola), ja, zh, sr (Latin), sq.
- **Şablonlar:** `esim_ready` (QR gömülü PNG, "iPhone'a kur" bağlantısı, elle kurulum için SM-DP+ adresi + etkinleştirme kodu), `refund_processed`, `welcome`, `generic`. QR kodu fonksiyonun içinde üretilir; hiçbir dış QR servisine veri gitmez.
- **`welcome` ve `generic` için tetikleyici yok.** Örnek: `select private.enqueue_email('a@b.com','welcome','tr','{}'::jsonb,'welcome:<müşteri id>');` Müşteri tablosuna hoş geldiniz tetikleyicisi **eklenmemeli** (veri aktarımı binlerce eski müşteriye e-posta atar).
- **Yönetim RPC'leri** (`settings.edit`): `admin_email_outbox(p_status, p_limit)` → `{counts, rows}`; `admin_email_retry(p_id)` (yalnız `failed`). Konsol ekranı henüz yok.

### SMTP istemcisi seçimi (denomailer / nodemailer)

- **denomailer 1.6.0:** Supabase Edge Runtime'da reddedilen bir komuttan sonra CPU'yu %100'e çıkarıp fonksiyonu düşürdüğü ve `BadResource` ile çöktüğü başka projelerce raporlanmış; README'si de Deno Deploy port engelini not eder. Kullanılmadı.
  Kaynak: https://github.com/EC-Nordbund/denomailer (ve aramada çıkan üçüncü taraf PR'lar; resmî kaynak değil)
- **nodemailer:** Supabase'in kendi örneği `npm:nodemailer@6.9.10` kullanır, yani çalışır. Ancak 5 Ara 2026 itibarıyla `npm audit`, **10.1.4 altındaki tüm sürümlerde** yayımlanmış güvenlik uyarıları gösteriyor (6.9.x'te 20'den fazla); temiz olan 10.6.x ise Node 20+ hedefler ve Supabase'in çalışma ortamında buradan doğrulanamadı.
  Kaynak: https://github.com/supabase/supabase/blob/master/examples/edge-functions/supabase/functions/send-email-smtp/index.ts
- **Karar:** `functions/send-email/smtp.ts` — yalnızca Deno'nun kendi TLS soketlerini kullanan, bağımlılıksız küçük bir istemci (465 SSL ve STARTTLS, AUTH PLAIN/LOGIN, zaman aşımları, sınırlı yanıt boyutu). Yerel testte sahte bir SMTP sunucusuna 12 dilde 39 ileti gönderildi, iki ayrı MIME ayrıştırıcıyla ve QR çözücüyle doğrulandı. Ekip kütüphane tercih ederse yalnız bu dosya değişir.

## 3. Sahibinin adımları

### 3.1 ProMail panelinden SMTP bilgilerini doğrulayın

ProMail / hosting.com.tr panelinde **"ProMail DNS Bilgileri"** ekranını açın ve şunları doğrulayın:

| Bilgi | Beklenen |
| --- | --- |
| Giden sunucu (SMTP host) | `mega.promail.com.tr` (ekranda başka bir sunucu yazıyorsa onu kullanın) |
| Port | **465 (SSL/TLS)**; yedek 587 (STARTTLS) |
| Kullanıcı adı | tam adres (aşağıya bakın) |
| Şifre | posta kutusu şifresi (kimseyle paylaşmayın) |
| Saatlik / günlük gönderim sınırı | ProMail desteğine sorun |

**`noreply@primesimobile.com` kutusu:** gönderici bu adres olacağı için ProMail'de bu kutuyu (ya da `support@` kutusuna bağlı bir takma adı) oluşturun. En sağlam kurulum: `SMTP_USER = noreply@primesimobile.com` ve o kutunun şifresi. `support@` hesabıyla giriş yapıp `noreply@` adına göndermeyi sunucu reddedebilir ("sender address rejected"); o durumda ya kullanıcıyı `noreply@` yapın ya da `SMTP_FROM`'u `support@` olarak değiştirin. Müşteri yanıtları Reply-To sayesinde `support@primesimobile.com`'a gelir.

Önemli: sunucu adı, sunucunun **SSL sertifikasındaki adla aynı** olmalı. Bu yüzden varsayılan `mega.promail.com.tr`'dir; `mail.primesimobile.com` yalnızca sertifikası bu adı kapsıyorsa çalışır. Ad uyuşmazsa hem Supabase hem bizim fonksiyonumuz bağlantıyı reddeder (sertifika doğrulaması kapatılmaz).

### 3.2 Supabase Auth → özel SMTP

Supabase Dashboard → **Authentication → Emails → SMTP Settings** → *Enable custom SMTP*:

| Alan | Değer |
| --- | --- |
| Sender email address | `noreply@primesimobile.com` |
| Sender name | `PrimeSIM` |
| Host | `mega.promail.com.tr` |
| Port number | `465` (çalışmazsa `587`) |
| Username | `noreply@primesimobile.com` (gönderici kutusunun tam adresi) |
| Password | o kutunun şifresi — **yalnız siz yazın** |

Supabase Auth e-postalarına Reply-To eklenemez; müşteri yanıtlaması beklenmeyen giriş e-postaları için `noreply@` uygundur.

Kaydedin. Sonra **Authentication → Rate Limits**: "emails per hour" 30 ile başlar; hosting saatlik sınırının altında kalacak şekilde (ör. 60–100) ayarlayın.

### 3.3 Edge Function gizli değerleri

Supabase Dashboard → **Edge Functions → Secrets** → şu adlarla ekleyin:

| Ad | Değer |
| --- | --- |
| `SMTP_USER` | **zorunlu** — `noreply@primesimobile.com` |
| `SMTP_PASS` | **zorunlu** — o kutunun şifresi; yalnız siz girersiniz |
| `SMTP_HOST` | varsayılan `mega.promail.com.tr` (farklıysa girin) |
| `SMTP_PORT` | varsayılan `465` |
| `SMTP_SECURE` | varsayılan `true` (465 için SSL/TLS); `false` = STARTTLS |
| `SMTP_FROM` | varsayılan `PrimeSIM <noreply@primesimobile.com>` |
| `SMTP_REPLY_TO` | varsayılan `support@primesimobile.com` |
| `EMAIL_CRON_SECRET` | kendi ürettiğiniz en az 32 karakterlik rastgele dize (şifre yöneticisiyle üretin) |

Aynı `EMAIL_CRON_SECRET` değerini **Integrations → Vault → Add new secret** ile `email_cron_secret` adıyla da kaydedin (zamanlayıcı buradan okur).

### 3.4 DNS (primesimobile.com): SPF, DKIM, DMARC

Kayıtların doğru değerleri **"ProMail DNS Bilgileri"** ekranında yazar (MX, SPF, DKIM). `primesimobile.com`'un DNS'i nerede yönetiliyorsa (hosting.com.tr paneli) orada şu üçünün bulunduğunu kontrol edin; eksik olanı ProMail'in verdiği değerle ekleyin ya da destekten isteyin.

| Kayıt | Ad | Değer |
| --- | --- | --- |
| SPF (TXT) | `primesimobile.com` | ProMail'in verdiği değer (`v=spf1 include:<ProMail SPF adı> ~all` biçiminde). Alan adında **tek** SPF kaydı olmalı; eski sistemden kalan kayıt varsa birleştirin. |
| DKIM (TXT) | `<seçici>._domainkey.primesimobile.com` (seçici adı ProMail ekranında yazar) | ProMail'in ürettiği açık anahtar; DKIM kapalıysa panelden/destekten açtırın, mümkünse 2048 bit |
| DMARC (TXT) | `_dmarc.primesimobile.com` | `v=DMARC1; p=none; rua=mailto:support@primesimobile.com` |

- DMARC'a `p=none` ile başlayın, 2–4 hafta raporları izleyin, SPF ve DKIM'in hizalı geçtiğini görünce `p=quarantine`, sonra `p=reject`.
- Gmail tüm göndericilerden SPF veya DKIM, TLS ve geçerli PTR ister; günde 5.000+ iletide SPF + DKIM + DMARC (en az `p=none`) ve From alan adı hizası zorunludur, DKIM anahtarı en az 1024 bit olmalı (2048 önerilir). Outlook.com da günde 5.000+ gönderen alan adlarından aynı üçlüyü ister.
  Kaynak: https://support.google.com/a/answer/81126 · https://techcommunity.microsoft.com/blog/exchange/strengthening-email-ecosystem-outlooks-new-requirements-for-high-volume-senders/4399730
- Edge function ve Supabase Auth, iletiyi ProMail'e kimlik doğrulayarak teslim eder; alıcıya giden ileti ProMail sunucularından çıkar. Bu yüzden SPF'e Supabase ya da Vercel eklenmez — yalnız ProMail yeterlidir.
- Site alan adı `theprimesim.com`, gönderici `primesimobile.com`: kimlik doğrulama gönderici alan adına göre yapılır, yani sorun değil; `theprimesim.com` için DNS değişikliği gerekmez. Yine de ileride ikisini eşitlemek (§1 "İleride") daha temizdir.
- E-postalar yalnızca işlem iletisidir (reklam içermez). Pazarlama e-postası göndermeden önce İYS / ticari elektronik ileti izni konusunda hukuki görüş alın.

### 3.5 Test (sahibi + orkestratör)

1. Supabase → Authentication → Users → kendinize "Send magic link": e-posta `noreply@primesimobile.com` adresinden gelmeli.
2. Gelen iletide (Gmail: ⋮ → "Orijinali göster") **SPF: PASS, DKIM: PASS, DMARC: PASS** görünmeli.
3. Orkestratör `send-email` fonksiyonunu `{"action":"verify"}` ve `{"action":"test","to":"<sizin adresiniz>","template":"esim_ready","locale":"tr"}` ile çağırır; test e-postasında QR kodu görünmeli.
4. Stripe test kartıyla bir paket alın (kartı siz girersiniz): 1–2 dakika içinde "eSIM'iniz hazır" e-postası gelmeli.

## 4. Orkestratör için yayın adımları

1. **Doğrula:** `060` dosyasının başındaki A1–A9 (özellikle `esims` sütun adları, `customers.locale`, `refunds`).
2. `apply_migration` → `060_email_outbox.sql`; NOTICE satırlarını oku. `execute_sql` → `supabase/tests/060_email_outbox_test.sql` → "EMAIL TESTS PASSED".
3. `get_advisors(security)` → beklenen yalnızca `email_outbox` için "RLS enabled, no policy" (bilinçli).
4. `deploy_edge_function` → `send-email`, **verify_jwt = false**, dosyalar: `index.ts`, `templates.ts`, `smtp.ts`, `qr.ts`.
5. Sahibi §3.1–3.3'ü tamamlayınca: `verify` → `test` (yukarıda). Çağrı başlığı: `x-cron-secret` (değeri sahibi girer) ya da service-role anahtarı (`Authorization: Bearer`) / secret key (`apikey`).
6. Zamanlama (§5). Sonra `CLAUDE.md` "Sunucu fonksiyonları" satırına `send-email`, RPC listesine `svc_email_claim|result`, `admin_email_outbox|retry` eklenmeli.

Yanıt örnekleri: `{"ok":true,"claimed":3,"sent":3,"retry":0,"failed":0}`; SMTP'ye girilemezse `503 {"error":"smtp_unavailable","smtp":{"stage":"auth","code":535,…}}` (kuyruk dokunulmadan kalır); gizli değer eksikse `503 not_configured`.

## 5. Zamanlama

**Önerilen: pg_cron + pg_net, dakikada bir** (SQL, `060` dosyasının 8. bölümünde yorum olarak duruyor):

```sql
select vault.create_secret('https://lqcoqzqagdejxwnywaxq.supabase.co', 'project_url');
-- email_cron_secret: sahibi Vault ekranından girer (§3.3)
select cron.schedule('primesim-send-email', '* * * * *', $$select private.email_kick()$$);
```

`private.email_kick()` yalnızca bekleyen e-posta varsa fonksiyonu çağırır; kuyruk boşken çağrı yapılmaz. Daha hızlı teslim için zamanlama `'30 seconds'` yapılabilir. Dikkat: pg_net, istek gönderilene kadar başlıktaki gizli değeri `net.http_request_queue` tablosunda tutar; veritabanına giriş yapabilen roller o an görebilir.
Kaynak: https://supabase.com/docs/guides/functions/schedule-functions · https://supabase.com/docs/guides/database/extensions/pg_net

**Alternatif:** Dashboard → Integrations → Cron → *Create job* → tür "Supabase Edge Function", `send-email`, POST, başlık `x-cron-secret`, gövde `{"action":"run"}`, dakikada bir (kuyruk boşken de çağırır). Ya da dış bir zamanlayıcı aynı başlıkla fonksiyon adresine POST atar.

## 6. Sorun giderme

| Belirti | Olası neden |
| --- | --- |
| `smtp_unavailable`, stage `connect` | Sunucu adı/port yanlış; 465 hosting'de kapalı; port 587/25 seçilmiş (fonksiyon reddeder) |
| stage `connect`, sertifika hatası | Sunucu adı sertifikadaki adla aynı değil → `mega.promail.com.tr` kullanın (§3.1) |
| stage `mail`, "sender rejected" | `SMTP_USER` kutusu `SMTP_FROM` adresi adına gönderemiyor (§3.1) |
| stage `auth`, kod 535 | Kullanıcı adı tam adres değil ya da şifre değişmiş → gizli değeri güncelleyin |
| `rcpt … exceeded` | Hosting saatlik sınırı; e-posta kendiliğinden yeniden denenir |
| `failed`, `skipped: order_refunded` | Sipariş gönderimden önce iade edildi; beklenen davranış |
| E-posta spam'e düşüyor | SPF/DKIM/DMARC (§3.4) eksik ya da hizasız |

Kuyruğu görmek: `select public.admin_email_outbox('failed', 50);` (yönetici oturumu) ya da SQL editöründe `select status, count(*) from email_outbox group by 1;`.

---

*Son doğrulama: 5 Aralık 2026, yukarıda bağlantısı verilen resmî Supabase, Microsoft ve Google sayfalarına göre. Microsoft'un 27 Oca 2026 tarihli blog yazısının gövdesi doğrudan okunamadı; takvim, aynı duyurunun Message Center kaydından (MC786329) alındı. ProMail değerleri (sunucu, port) sahibinin 6 Aralık 2026'da ilettiği bilgidir; SPF/DKIM değerleri ve gönderim sınırları ProMail panelinden/desteğinden alınacak.*
