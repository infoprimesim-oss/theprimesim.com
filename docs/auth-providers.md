# Sosyal giriş sağlayıcıları — sahibinin yapacağı ayarlar

Kod tarafı hazır: müşteri girişi (`/account`) ve yönetim paneli girişi (`/login`) sayfalarında **Google**, **Apple** ve **LinkedIn** ile devam et butonları var (`web/components/SocialButtons.js`). Bir sağlayıcı Supabase'de etkin değilse butona basan kişi ham hata yerine "Bu giriş seçeneği etkinleştiriliyor — şimdilik lütfen e-posta ile giriş yapın" mesajını görür. Yani sağlayıcıları **istediğiniz sırayla, birer birer** açabilirsiniz; kodda değişiklik gerekmez.

> **Güvenlik kuralı:** İstemci kimliği (Client ID) ve özellikle **Client Secret / Secret Key / .p8 dosyası** hiçbir zaman koda, sohbete, e-postaya veya bu dokümana yazılmaz. Yalnızca Supabase panelindeki ilgili alana siz yapıştırırsınız.

Ortak bilgiler:

| Alan | Değer |
| --- | --- |
| Supabase projesi | `lqcoqzqagdejxwnywaxq` (primesim-connectivity-os) |
| **Callback (dönüş) URL'si** — tüm sağlayıcılarda aynı | `https://lqcoqzqagdejxwnywaxq.supabase.co/auth/v1/callback` |
| Supabase sağlayıcı ekranı | Supabase Dashboard → Authentication → Sign In / Providers |
| Koddaki sağlayıcı adları | `google`, `apple`, `linkedin_oidc` |

---

## 0. Önce: URL yapılandırması (bir kez)

Supabase Dashboard → **Authentication → URL Configuration**:

1. **Site URL:** `https://theprimesim.com`
2. **Redirect URLs** (Add URL ile tek tek ekleyin):
   - `https://theprimesim.com/**`
   - `https://www.theprimesim.com/**`
   - `https://primesim-os.vercel.app/**`
3. Kaydedin.

Neden `**`: Supabase'de `*` yalnızca tek bir yol parçasını, `**` ise her şeyi (alt yollar ve `?next=/buy/...` gibi sorgu parametreleri dahil) eşler. Kod, dönüş adresi olarak `https://<alan>/account?next=...` (müşteri) ve `https://<alan>/admin` (yönetim) gönderir; bu adresler listede yoksa Supabase kullanıcıyı Site URL'ye düşürür.
Kaynak: https://supabase.com/docs/guides/auth/redirect-urls

Bu liste dışındaki alanlara (ör. Vercel önizleme adresleri) yönlendirme yapılmaz — bilerek böyle.

---

## 1. Google

Kaynak: https://supabase.com/docs/guides/auth/social-login/auth-google

**Google Cloud Console** (https://console.cloud.google.com), infoprimesim@gmail.com ile:

1. Üstten bir proje seçin veya **Yeni proje** oluşturun (ör. "PrimeSIM").
2. **Google Auth Platform** (APIs & Services → OAuth consent screen) bölümüne gidin ve sihirbazı tamamlayın:
   - **Branding:** Uygulama adı `PrimeSIM`, destek e-postası `support@primesimobile.com` (veya infoprimesim@gmail.com), logo (isteğe bağlı), uygulama ana sayfası `https://theprimesim.com`, gizlilik politikası `https://theprimesim.com/privacy`, koşullar `https://theprimesim.com/terms`. **Authorized domains:** `theprimesim.com` ve `supabase.co`. Marka doğrulaması otomatik değildir, birkaç iş günü sürebilir.
   - **Audience:** User type = **External**. Doğrulama bitene kadar uygulama "Testing" modundaysa yalnızca test kullanıcıları girebilir; canlıya almak için **Publish app**.
   - **Data Access (Scopes):** `openid` kapsamını elle ekleyin; `.../auth/userinfo.email` ve `.../auth/userinfo.profile` varsayılan olarak gelir. Başka (hassas) kapsam eklemeyin — uzun doğrulama gerektirir.
3. **Clients → Create client:**
   - Application type: **Web application**, Name: `PrimeSIM Web`
   - **Authorized JavaScript origins:** `https://theprimesim.com`, `https://www.theprimesim.com`, `https://primesim-os.vercel.app`
   - **Authorized redirect URIs:** `https://lqcoqzqagdejxwnywaxq.supabase.co/auth/v1/callback`
   - **Create** → çıkan **Client ID** ve **Client Secret**'ı kaydedin (Secret'ı yalnızca Supabase'e yapıştıracaksınız).
4. **Supabase → Authentication → Providers → Google:**
   - **Enable Sign in with Google:** açık
   - **Client IDs:** Google'ın verdiği Client ID (…`.apps.googleusercontent.com`)
   - **Client Secret (for OAuth):** Google'ın verdiği Client Secret
   - **Skip nonce check:** kapalı bırakın (yalnızca yerel/native ID token akışları için)
   - **Save**

---

## 2. Apple (Sign in with Apple)

Kaynak: https://supabase.com/docs/guides/auth/social-login/auth-apple

Gerekli: ücretli **Apple Developer Program** üyeliği (https://developer.apple.com/account). Apple Developer → **Certificates, Identifiers & Profiles**:

1. **Team ID'yi not edin:** sağ üstteki hesap menüsünde görünen 10 karakterlik kod.
2. **App ID** oluşturun: Identifiers → **+** → *App IDs* → *App* →
   - Description: `PrimeSIM`, Bundle ID (Explicit): ör. `com.theprimesim.app`
   - Capabilities listesinde **Sign in with Apple**'ı işaretleyin → Continue → Register.
   - Sunucudan sunucuya bildirim (Server-to-Server notification endpoint) alanını **boş** bırakın; Supabase bunu desteklemiyor.
3. **Services ID** oluşturun: Identifiers → **+** → *Services IDs* →
   - Description: `PrimeSIM Web`, Identifier: ör. `com.theprimesim.web` (bu değer Supabase'deki **Client ID** olacak)
   - Kaydettikten sonra Services ID'yi açın → **Sign in with Apple** işaretleyin → **Configure**:
     - Primary App ID: 2. adımdaki App ID
     - **Domains and Subdomains:** `lqcoqzqagdejxwnywaxq.supabase.co`
     - **Return URLs:** `https://lqcoqzqagdejxwnywaxq.supabase.co/auth/v1/callback`
   - Next → Done → Continue → **Save**.
4. **Anahtar (key) oluşturun:** Keys → **+** → Key name `PrimeSIM Sign in with Apple` → **Sign in with Apple** işaretle → Configure → Primary App ID seçin → Save → Continue → Register.
   - **AuthKey_XXXXXXXXXX.p8** dosyasını indirin (yalnızca **bir kez** indirilebilir; güvenli bir yerde saklayın, kimseyle paylaşmayın). **Key ID**'yi not edin.
5. **Secret Key (JWT) üretin:** Supabase Apple dokümanındaki (yukarıdaki bağlantı) tarayıcı içi araca Team ID, Key ID, Services ID ve .p8 dosyasını verin; anahtar tarayıcınızdan çıkmaz. Araç Safari'de çalışmaz — Chrome veya Firefox kullanın.
6. **Supabase → Authentication → Providers → Apple:**
   - **Enable Sign in with Apple:** açık
   - **Client IDs:** Services ID (ör. `com.theprimesim.web`). İleride iOS uygulaması da eklenirse Services ID **listede ilk sırada** kalmalı; aksi halde web girişi reddedilir.
   - **Secret Key (for OAuth):** 5. adımda üretilen JWT
   - **Save**
7. **Takvime hatırlatma koyun:** Apple bu secret'ı **her 6 ayda bir** yenilemenizi şart koşar; süresi dolarsa Apple ile giriş çalışmaz. Yenilemek için 5–6. adımları aynı .p8 ile tekrarlayın. .p8 kaybolur/sızarsa Apple Developer'da hemen iptal edip yenisini oluşturun.
8. (İsteğe bağlı) Kullanıcı "e-postamı gizle" seçerse Apple `@privaterelay.appleid.com` adresi verir. Bu adreslere eSIM/fatura e-postası gidebilmesi için Services → **Sign in with Apple for Email Communication** bölümüne gönderici alan adı/adresini (ör. `primesimobile.com`, `support@primesimobile.com`) kaydedin (SPF gerekir — BACKLOG #6 ile birlikte yapılacak).

Not: Web OAuth akışında Apple kullanıcının ad-soyadını göndermez; yalnızca e-posta gelir.

---

## 3. LinkedIn (OpenID Connect)

Kaynak: https://supabase.com/docs/guides/auth/social-login/auth-linkedin

1. https://www.linkedin.com/developers/apps → **Create app**:
   - App name: `PrimeSIM`
   - **LinkedIn Page:** şirketin LinkedIn sayfası (yoksa önce Prime Telekom & Teknoloji A.Ş. için bir şirket sayfası oluşturun; uygulama bir sayfaya bağlanmak zorunda)
   - Privacy policy URL: `https://theprimesim.com/privacy`, App logo yükleyin → koşulları kabul → **Create app**.
   - Şirket sayfası yöneticisinden **Verify** (uygulama doğrulama) onayı istenebilir; Settings sekmesinden doğrulama bağlantısını sayfa yöneticisine gönderin.
2. **Products** sekmesi → **Sign In with LinkedIn using OpenID Connect** → **Request access** (koşulları kabul edin; genellikle hemen onaylanır).
3. **Auth** sekmesi:
   - **Authorized redirect URLs for your app:** `https://lqcoqzqagdejxwnywaxq.supabase.co/auth/v1/callback` → Update
   - Sayfanın altındaki **OAuth 2.0 scopes** bölümünde `openid`, `profile`, `email` kapsamlarının göründüğünü kontrol edin.
   - Aynı ekrandaki **Client ID** ve **Primary Client Secret**'ı alın.
4. **Supabase → Authentication → Providers → LinkedIn (OIDC):**
   - **LinkedIn (OIDC) Enabled:** açık
   - **API Key / Client ID:** LinkedIn Client ID
   - **API Secret Key / Client Secret:** LinkedIn Primary Client Secret
   - **Save**

Not: Supabase'deki eski "LinkedIn" sağlayıcısı kullanımdan kaldırıldı; mutlaka **LinkedIn (OIDC)** kullanılmalı (kodda `linkedin_oidc`).

---

## 4. Hesap bağlama ve kontrol

- Hangi yolla girilirse girilsin müşteri kaydı e-posta üzerinden bağlanır (`private.my_customer()`); aynı e-postayla Google'dan veya e-posta linkiyle giren kişi aynı cüzdanı/eSIM'leri görür.
- Supabase varsayılan olarak aynı doğrulanmış e-postaya sahip kimlikleri aynı kullanıcıya bağlar. Apple "e-postamı gizle" kullanılırsa farklı (relay) e-posta geleceği için ayrı hesap oluşur — bu beklenen bir durumdur.
- Yönetim paneli: sosyal girişle gelen kişi `platform_admins` tablosunda değilse "Yetki bekleniyor" ekranını görür; yetki yine yalnızca elle verilir.
- Test: her sağlayıcıyı açtıktan sonra https://theprimesim.com/account adresinde ilgili butona basıp giriş yapın; ardından bir paket sayfasından "satın al" → giriş → aynı pakete geri dönüldüğünü kontrol edin.

---

## 5. Instagram ile giriş — bulgu ve öneri (BACKLOG #3)

**Bulgu:**

1. **Supabase'in hazır sağlayıcıları arasında Instagram yok.** Supabase sosyal giriş listesinde Apple, Azure, Bitbucket, Discord, **Facebook**, Figma, GitHub, GitLab, Google, Kakao, Keycloak, LinkedIn, Notion, Slack, Spotify, Twitter, Twitch, WorkOS, Zoom var; Instagram yok. Listede olmayanlar için "Custom OAuth/OIDC Providers" öneriliyor.
   Kaynak: https://supabase.com/docs/guides/auth/social-login · https://supabase.com/docs/guides/auth/custom-oauth-providers
2. **Meta, tüketici (kişisel hesap) için Instagram girişini kapattı.** Instagram Basic Display API 4 Aralık 2024'te kapatıldı; Meta'nın duyurusuna göre bu tarihten sonra "tüketici geliştirici uygulamaları için Instagram API seti kalmadı". Yerine önerilen "Instagram API with Instagram Login" (Business Login for Instagram) yalnızca **Instagram profesyonel (İşletme/İçerik üreticisi) hesapları** içindir; kapsamları `instagram_business_*` şeklindedir ve dokümanında e-posta veya OpenID Connect `id_token` yoktur.
   Kaynaklar: https://developers.facebook.com/blog/post/2024/09/04/update-on-instagram-basic-display-api · https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login/ · https://techcrunch.com/2024/12/06/instagram-locks-out-developers-of-third-party-consumer-apps
3. Sonuç: Custom OAuth ile teknik olarak bağlansa bile, müşterilerimizin çoğunun kişisel Instagram hesabı ile giriş yapamayacağı, e-posta da gelmediği için müşteri kaydının (`my_customer()` e-postaya göre bağlar) eşlenemeyeceği bir akış olur. **Instagram girişi kurulmadı.**

**Öneri:** Instagram yerine **Facebook ile giriş** (Supabase'in hazır sağlayıcısı, kodda `facebook`). Meta hesabı aynı ekosistemde; Instagram kullanıcılarının büyük kısmı Facebook/Meta hesabıyla da giriş yapabiliyor. Karar sizde; onay verirseniz butonu eklemek tek satırlık bir değişiklik.

Facebook için sahibinin adımları (onay verilirse) — kaynak: https://supabase.com/docs/guides/auth/social-login/auth-facebook

1. https://developers.facebook.com → My Apps → **Create App** → kullanım senaryosu olarak Facebook Login ile kimlik doğrulama ("Authenticate and request data from users with Facebook Login") → uygulama bilgileri.
2. Use Cases → **Authentication and Account Creation** → `public_profile` ve **`email`** izinlerinin ekli olduğunu doğrulayın (Supabase için zorunlu).
3. Facebook Login → Settings → **Valid OAuth Redirect URIs:** `https://lqcoqzqagdejxwnywaxq.supabase.co/auth/v1/callback`
4. Settings → Basic: gizlilik politikası URL'si `https://theprimesim.com/privacy`, veri silme talimatı URL'si; **App ID** ve **App Secret**'ı alın. Uygulamayı **Live** moda alın (yalnız `public_profile` + `email` isteyen uygulamalar genellikle ayrıntılı inceleme olmadan yayına alınabilir).
5. Supabase → Authentication → Providers → **Facebook**: Enabled açık, Client ID = App ID, Client Secret = App Secret → Save.

---

*Son doğrulama: 5 Aralık 2026, yukarıda bağlantısı verilen resmi Supabase ve Meta dokümanlarına göre. Panel menü adları zamanla değişebilir; alan adları (Client ID / Secret) aynı kalır.*
