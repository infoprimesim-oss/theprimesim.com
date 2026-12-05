# Uygulama İçi Arama: Tasarım ve Öneri

Durum: tasarım (BACKLOG #8a). Hazırlanma tarihi 5 Aralık 2026. Fiyatlar ve kurallar bu tarihte kontrol edildi. Sağlayıcılar fiyatlarını sık değiştirir, hesap açmadan önce bir kez daha bakılmalı.

Sahibinin isteği: "PrimeSIM müşterileri uygulama içinden, gömülü yazılımla birbirini telefonla arayabilsin. Roamless bunu yapıyor."

---

## 1. Kısa özet (sahibi için)

**Roamless ne yapıyor?** Üç ayrı hizmet sunuyor ([roamless.com/calls](https://roamless.com/calls), [yardım sayfası](https://help.roamless.com/en/articles/14346859-roamless-numbers)):
1. **Roamless kullanıcıları arasında ücretsiz, şifreli arama ve mesaj (R2R).** Bunun için iki tarafın da ya bir Roamless Numarası ya da doğrulanmış kendi numarası olması gerekiyor.
2. **Gerçek telefon numaralarına ücretli arama.** 200+ ülkeye, dakika başı ücretle, cüzdandaki bakiyeden düşülüyor.
3. **Ücretli sanal numara.** Gelen arama ve SMS bu numaraya düşüyor. Abonelik yaklaşık $4,95/ay ya da $59,95/yıl ([alertify.eu](https://alertify.eu/roamless-calls-sms-local-numbers/)).

Hepsi internet üzerinden çalışıyor. eSIM yalnızca veri taşıyor.

**Önerimiz: iki aşama.**

| Aşama | Ne? | Teknoloji | Aylık sabit maliyet |
| --- | --- | --- | --- |
| **1: Ücretsiz PrimeSIM-PrimeSIM arama** | Sesli arama, isteğe bağlı görüntülü arama. Önce web, sonra mobil uygulamada uygulama kapalıyken de çalan arama. | Kendi geliştirdiğimiz uçtan uca (peer-to-peer) WebRTC + Supabase Realtime + Cloudflare TURN | **~$0** (bütçe sınırı ≤ $50) |
| **2: Ücretli dış arama + sanal numara** | Gerçek numaralara cüzdandan ödenen arama, gelen aramalar için numara | Twilio Voice (fiyat karşılaştırması için Telnyx'ten teklif alınacak) | Yalnızca numara kirası (~$1–2/numara). Dakika ücretini müşteri kâr payıyla öder. |

**Neden bu yol?**
- **Maliyet.** Cloudflare TURN ayda ilk 1.000 GB'ı ücretsiz veriyor, sonrası $0,05/GB ([Cloudflare](https://developers.cloudflare.com/realtime/pricing/)). 50.000 dakika sesli konuşma, kötü senaryoda bile yaklaşık 40 GB tutar. Yani ücret çıkmaz.
- **Gizlilik (KVKK/GDPR).** İki kişilik aramada ses doğrudan iki telefon arasında şifreli akar. Sinyal verisi Frankfurt'taki kendi Supabase sunucumuzda kalır. Ses verisini okuyabilen üçüncü bir taraf yoktur.
- **Bağımsızlık.** Kod bizde kalır. İleride grup araması gerekirse LiveKit'e (açık kaynak) geçiş kolaydır.

**Dikkat: BAE (Dubai).** BAE'de yalnızca lisanslı ya da düzenleyici kurumun (TDRA) onayladığı uygulamalarla internet araması yapılabiliyor. WhatsApp ve FaceTime aramaları hâlâ engelli (ayrıntılar 3. bölümde). Bu nedenle **arama özelliği BAE'de kapalı olacak**. Ücretli dış arama da orada sunulmayacak.

**Toplam iş yükü:** 1. aşamanın web sürümü yaklaşık 2 hafta. Mobil uygulamada uygulama kapalıyken çalan arama, superapp (#14) ile birlikte +1–2 hafta. 2. aşama hukuki onaydan sonra 2–3 hafta.

---

## 2. Aşama 1: Ücretsiz uygulama içi arama, seçeneklerin karşılaştırması

Hesap varsayımı: "çağrı dakikası" iki kişilik bir aramanın bir dakikasıdır, yani 2 katılımcı dakikası eder. Ses (Opus codec) yaklaşık 50 kbit/sn, yön başına dakikada yaklaşık 0,4 MB tutar. HD görüntü dakikada yaklaşık 11 MB tutar.

| Seçenek | Ücretsiz kota | 1k / 10k / 50k çağrı-dk (yalnız ses) | Görüntülü (50k) | Uçtan uca şifreleme | Mobil + kapalıyken çalma | Veri yeri |
| --- | --- | --- | --- | --- | --- | --- |
| **(a) Kendi WebRTC + Supabase Realtime + Cloudflare TURN** | Ayda 1.000 GB TURN ([CF](https://developers.cloudflare.com/realtime/turn/faq/)) | **$0 / $0 / $0** | ~$0 (TURN'den geçen pay ~%20–30) | Var. Doğrudan bağlantı DTLS-SRTP ile uçtan uca şifreli, TURN yalnızca şifreli paketi aktarır. | react-native-webrtc + [expo-callkit-telecom](https://mfairley.github.io/expo-callkit-telecom/vs-callkeep) (CallKit/PushKit, Android Core-Telecom). Kapalı uygulamadan arama alabiliyor. | Sinyal Frankfurt'ta (Supabase). TURN Cloudflare'de (DPA + AB-ABD Veri Gizliliği Çerçevesi, [CF GDPR](https://www.cloudflare.com/trust-hub/gdpr/)) |
| (b) LiveKit Cloud | Build: 5.000 WebRTC dk, 50 GB ([fiyat](https://livekit.com/pricing.md)) | $0 / $50 / $50 (Ship planı, 150k dk dahil) | ~$150 (250 GB'tan sonrası $0,12/GB) | Tüm planlarda var | RN SDK var, zil için expo-callkit-telecom | Bölge sabitleme yalnızca Scale planında ($500) |
| (c) Agora | Ayda 10.000 dk ([fiyat](https://agora.io/en/pricing/voice-calling)) | $0 / ~$10 / ~$89 ($0,99/1000 dk) | ~$359 (HD $3,99/1000) | Var (yerleşik medya şifreleme) | RN SDK var, zil ayrıca kurulur | Küresel ağ, bölge kontrolü sınırlı |
| (d) Daily | Ayda 10.000 katılımcı dk | $0 / ~$10 / ~$89 (yalnız ses $0,00099/dk) | ~$360 ($0,004/dk) ([fiyat](https://www.daily.co/pricing/video-sdk/)) | Var | RN SDK var, zil ayrıca kurulur | ABD merkezli |
| (e) Stream Video | Her ay ilk $100 kullanım ücretsiz, yaklaşık 333.000 ses dk ([fiyat](https://getstream.io/video/pricing/)) | $0 / $0 / $0 | ~$50 (HD $1,50/1000, kredi düşüldükten sonra) | Var, anahtarı biz veriyoruz ([E2EE](https://getstream.io/video/docs/react-native/guides/end-to-end-encryption/)) | **En hazır seçenek**: CallKit/Telecom içinde, kendi paketi ([1.32](https://getstream.io/video/docs/react-native/migration-guides/1.32.0/)) | Belirli bölge yalnızca ücretli "Dedicated Region" eklentisiyle |

Karşılaştırma için diğer TURN sağlayıcıları: Metered'in ücretsiz planı ayda 500 MB, sonraki plan $99/150 GB ([Metered](https://metered.ca/pricing)). Twilio TURN Avrupa'da $0,40/GB ([Twilio](https://www.twilio.com/voice/pricing/tr)). Cloudflare bunların 8 katı ucuz ve 1 TB'a kadar ücretsiz.

**Sonuç.** Hepsi bütçeye sığıyor. (a) seçeneğini öneriyoruz çünkü maliyeti sıfır, veri bizde kalıyor ve bir sağlayıcıya bağımlı olmuyoruz. **Stream** güçlü bir yedek: mobilde zil kurulumu en kolay olan o, kısa sürede çıkmak gerekirse tercih edilebilir. Sakıncası, kullanıcı kimliklerinin ve arama kayıtlarının ABD merkezli bir sağlayıcıda durması ve ileride ücretli plana bağımlı kalmamız.

---

## 3. Mevzuat kontrolü (önemli)

> Bu bölüm hukuki görüş değildir. Kaynaklara dayalı bir risk taramasıdır. Ücretli aramaya (2. aşama) başlamadan önce telekom hukukçusundan yazılı görüş alınmalı.

### BAE (Dubai): ⛔ Yüksek risk, özellik kapalı olacak
- BAE yasası (Telekom Kanunu, 3/2003) telekom hizmeti için lisans istiyor. İnternet araması yalnızca lisanslı operatörler (e&, du), onların ortakları ve **TDRA'nın onayladığı uygulamalar** ile yapılabiliyor. WhatsApp araması onaylı listede değil ([green-api, Kasım 2026](https://green-api.com/articles/en/whatsapp-calls-in-dubai-and-the-uae-2026-guide/)). Aralık 2026 itibarıyla TDRA bir değişiklik duyurmadı ([Gizmodo](https://gizmodo.com/best-vpn/unblock-whatsapp-calls-uae)).
- Onaylı uygulamalara örnekler: BOTIM, C'Me, HiU, Totok, Zoom, Microsoft Teams, Webex, Slack. TDRA'ya göre izinsiz VoIP kullanımı "suç teşkil edebilir". e& ve du bu uygulamaları "yasadışı iletişim hizmeti" sayıp engellemek zorunda ([Khaleej Times](https://www.khaleejtimes.com/tech/internet-calls-in-uae-17-voip-apps-that-are-legally-allowed?amp=1)).
- TRA/TDRA'nın tutumu: VoIP sunmak isteyen şirketler lisanslı operatörlerle (e&/du) anlaşmalı ([Gulf News](https://gulfnews.com/business/no-issue-with-licensed-voip-services-in-uae-tra-1.1541608223212), [TelecomTalk](https://telecomtalk.info/tra-free-whatsapp-voice-calls-across-uae/133671/)).
- **Bizim için anlamı:** BAE'de bulunan kullanıcıya arama ekranı kapatılır ve "BAE mevzuatı gereği bu ülkede kullanılamaz" mesajı gösterilir. Ülke, IP adresi ve ileride operatör API'sinden gelen ağ bilgisi (MCC) ile belirlenir. Engeli aşma yöntemi (VPN vb.) önerilmez ve pazarlamada BAE'de arama vaadi verilmez. BAE'de açılış yalnızca e&/du ile ortaklık ya da TDRA onayıyla mümkün. Bu uzun vadeli bir karardır.

### Türkiye: ✅ Ücretsiz uygulama-içi arama düşük risk · ⚠️ Ücretli dış arama lisans ya da ortak gerektirebilir
- **Uygulama içi (OTT) arama.** "Şebekeler üstü hizmet" kavramı 2022'de Elektronik Haberleşme Kanunu'na girdi. BTK'nın 7 Mart 2025 kararı ve taslak yönetmelikleri, sesli, yazılı ve görüntülü kişiler arası iletişim uygulamaları için yetkilendirme öngörüyor. Ancak **eşik ayda tekil 1.000.000 kullanıcı**. Bunun altındaki hizmetler ve iletişimin ana işlev olmadığı uygulamalar kapsam dışı ([Legal500/Mondaq](https://www.legal500.com/intelligence/turkey/media-telecoms-it-entertainment/traditional-communications-vs-ott-turkish-regulator-opens-draft-ot-secondary-legislation-for-public-consultation), [BTK taslak metni](https://www.btk.gov.tr/s3/web-btk-site/7708c26c-5161-4919-8b3d-daa31d4ac8fb/2026/05/fd14d887-2d68-4423-895a-c4d868b4b651.pdf), [CCIA](https://ccianet.org/wp-content/uploads/2025/06/CCIA-Turkiyes-Draft-Digital-Communications-Regulations-Would-Harm-U.S.-Services.pdf)). Eşiği geçen ve yetki almayan şirketlere 1–30 milyon TL ceza ve bant daraltma uygulanabilir. PrimeSIM eşiğin çok altında ve arama ek bir özellik. **Sonuç: şimdilik izin gerekmez.** Yönetmeliğin son hali Resmî Gazete'de yayımlandı mı, kesin doğrulayamadık. Hukukçu kontrol etmeli.
- **Gerçek numaralara ücretli arama ve TR numarası.** Kamuya açık telefon hizmeti BTK yetkilendirmesine tabi (Sabit Telefon Hizmeti, STH; [BTK yetkilendirme](https://www.btk.gov.tr/en/yetkilendirme-icin-basvuru-adimlari)). Türk müşteriye Türkiye'de dakika satmak büyük olasılıkla ya **kendi BTK yetkimizi** ya da **yetkili bir STH/VoIP işletmecisiyle ortaklığı** gerektirir. Twilio'nun +90850 "ulusal VoIP" numaraları kimlik/şirket belgesi ve yetki mektubu (LOA) istiyor ([Twilio TR kuralları](https://www.twilio.com/en-us/guidelines/tr/regulatory)). **Prime Telekom & Teknoloji A.Ş.'nin hâlihazırda bir BTK yetkisi var mı? Sahibi kontrol etmeli.** Varsa en temiz yol bu.

### Balkanlar (kısa): ✅ Düşük risk
- Sırbistan'ın 2023 Elektronik Haberleşme Kanunu AB'nin Avrupa Elektronik Haberleşme Kodu (EECC) ile uyumlu ([RATEL](https://ratel.rs/en/blog/new-law-on-electronic-communications-comes-into-force)). Hizmet, RATEL'e bildirimle başlayan genel yetkilendirme rejimiyle sunuluyor ([RATEL kural kitabı](https://www.ratel.rs/uploads/documents/pdf_documents/documents/Regulativa/Pravilnici/Telekomunikacije/Rulebook_on_general_terms_and_conditions_for_performing_EC%20activities_under_the_general_authorization_regime.pdf)). Uygulama içi arama serbest. Yerel numara ve dakika satışı lisanslı taşıyıcı (Twilio/Telnyx) üzerinden yapılır. Kosova, Bosna-Hersek, Kuzey Makedonya ve Arnavutluk tek tek incelenmedi. Hepsi AB uyum sürecinde, uygulama içi aramaya engel bilinmiyor.

---

## 4. Aşama 2: Ücretli dış arama ve sanal numara

Dakika başı liste fiyatları, Aralık 2026 (USD):

| Hedef | Twilio sabit / mobil | Plivo sabit / mobil | Not |
| --- | --- | --- | --- |
| Türkiye | 0,0701 / 0,2875 ([TR](https://www.twilio.com/en-us/voice/pricing/tr)) | 0,053–0,060 / 0,39 ([TR](https://www.plivo.com/voice/pricing/tr/)) | Twilio'da +90850 VoIP numarası, LOA ile |
| BAE | 0,3635 / 0,2995 ([AE](https://www.twilio.com/en-us/voice/pricing/ae)) | 0,229 / 0,266 ([AE](https://www.plivo.com/voice/pricing/ae/)) | BAE içinden arama sunulmaz. BAE'ye arama yapılabilir. |
| Sırbistan | 0,597 / 0,8211 ([RS](https://www.twilio.com/en-us/voice/pricing/rs)) | 0,24–0,63 / 0,6082 ([RS](https://www.plivo.com/voice/pricing/rs/)) | Pahalı hedef |
| Kosova | 0,3193 / 1,1714 ([XK](https://www.twilio.com/en-us/voice/pricing/xk)) | n/a | Mobil çok pahalı |
| Almanya | 0,0283 / 0,042 (AEA kaynaklı), diğer 0,3763 ([DE](https://www.twilio.com/en-us/voice/pricing/de)) | n/a | DE numarası $1,35/ay |
| ABD | 0,014 ([US](https://www.twilio.com/en-us/voice/pricing/us)) | n/a | Numara $1,15/ay, gelen $0,0085/dk |
| Uygulama bacağı | $0,004/dk (Twilio) | $0,0033/dk | Her aramaya eklenir |

- **Telnyx:** Voice API $0,002/dk + hedefe göre SIP ücreti, numara $1/ay ([Telnyx](https://telnyx.com/pricing/voice-api)). Ülke fiyat tablosu indirilebilir CSV olarak veriliyor, burada doğrulanamadı. Genelde daha ucuz, teklif alınmalı. **Vonage** fiyatları 4 saatte bir güncelleniyor, ağa göre değişiyor ([Vonage](https://www.vonage.com/communications-apis/voice/pricing/)). **Sinch** fiyatları yalnızca satış ekibinden alınabiliyor.
- **Öneri:** Twilio ile başla. Fiyatlar açık, React Native SDK'sı CallKit destekliyor, numara envanteri geniş, coğrafi izin kontrolü (dolandırıcılığa karşı) hazır. Açılıştan önce Telnyx teklifini karşılaştır ve ucuzsa hat Telnyx'e taşınsın.
- **Kimlik doğrulama (KYC):** Numaraların çoğu ülkede şirket ya da kullanıcı kimliği ve adres belgesi istiyor ([Twilio FAQ](https://www.twilio.com/docs/phone-numbers/regulatory/faq)). Sanal numarayı yalnızca kimliği doğrulanmış müşteri alabilir.
- **Kâr payı (cüzdan üzerinden):** Satış fiyatı = maliyet × (1 + `settings.call_markup_pct`, öneri %35) yukarı yuvarlanır, en az $0,02/dk. Arama başlamadan fiyat gösterilir ("dakikası $0,39"). Arama süresi, bakiye ÷ dakika fiyatı ile sınırlanır, bakiye bitince arama kendiliğinden kapanır. Örnek: ayda 1.000 dk TR mobil arama, maliyet ~$0,29/dk, satış $0,39/dk, aylık brüt kâr yaklaşık $100. Sanal numara: maliyet ~$1–2, satış $4,95/ay (Roamless seviyesi).

---

## 5. Kimlik: Kullanıcılar birbirini nasıl bulur?

| Yöntem | Artı | Eksi | Öneri |
| --- | --- | --- | --- |
| **PrimeSIM ID** (ör. `@ayse`) + davet linki / QR | Ücretsiz, telefon numarası paylaşılmaz | Kullanıcı ID'yi paylaşmak zorunda | **Aşama 1'de varsayılan** |
| **Doğrulanmış telefon numarası (SMS kodu)** | Roamless gibi, tanıdık | SMS başına maliyet: Twilio Verify $0,05 + SMS ücreti ([Twilio](https://twilio.com/verify/pricing)), 1.000 doğrulama yaklaşık $80 | Aşama 1'de isteğe bağlı. Aşama 2'de arayan numara (Caller ID) için zorunlu. |
| **Rehber eşleştirme** | En kolay keşif | KVKK açık rıza gerekir, numaralar tahmin yoluyla çözülebilir | Yalnızca açık rızayla, sunucuda eşleştirme, hız sınırıyla. Sonraya bırakılsın. |

**Gizlilik ve kötüye kullanım önlemleri:** Arama yalnızca karşılıklı rehberde olanlar arasında ya da "herkes beni arayabilir" ayarı açıksa yapılabilir. Engelleme ve şikâyet butonu olur. Bir kullanıcı günde en fazla 50 farklı kişiyi, dakikada 5 kez arayabilir. Yeni hesaplara ilk 24 saat sınır uygulanır. Sohbet ya da ses kaydı tutulmaz. Saklanan tek şey arama özeti (kim, kimi, ne zaman, ne kadar süre), 12 ay boyunca.

**Ücretli aramada dolandırıcılık (toll fraud) önlemleri:** Ülke beyaz listesi (yalnızca hizmet verilen ülkeler), premium ve özel numara aralıkları kapalı, Twilio coğrafi izinleri açık. Kişi başı günlük harcama tavanı (öneri $20), aynı anda tek arama, ilk karttan yüklemeden önce dış arama yok. Ani artışta ai-ops uyarı verir ve yönetim panelinden hesap dondurulabilir. Aramalar yalnızca karttan yüklenmiş bakiyeyle mi yapılsın, cashback ile de olabilir mi? Bu karar sahibinde.

---

## 6. Maliyet tablosu (aylık, USD)

| Kalem | Açılış (1k çağrı-dk) | 10k çağrı-dk | 50k çağrı-dk |
| --- | --- | --- | --- |
| Cloudflare TURN | 0 | 0 | 0 (1 TB altında) |
| Supabase Realtime (sinyal) | 0 (kota içinde) | 0 | 0 (~600k mesaj, Pro kotası 5M) ([Supabase](https://supabase.com/docs/guides/realtime/pricing)) |
| Push bildirim (FCM/APNs) | 0 | 0 | 0 |
| SMS doğrulama (isteğe bağlı) | ~10 | ~30 | ~80 |
| Apple Developer | (zaten gerekli, $99/yıl) | n/a | n/a |
| **Aşama 1 toplam** | **≤ $10** | **≤ $30** | **≤ $80** |
| Aşama 2 numara kirası (ör. 20 numara) | ~$30 | n/a | n/a |
| Aşama 2 dakika maliyeti | Müşteriden kâr payıyla tahsil edilir (net pozitif) | n/a | n/a |

Not: Supabase Pro planında Realtime için 500 eşzamanlı bağlantı sınırı var. Harcama tavanı kaldırılırsa sınır 10.000 olur ([limitler](https://supabase.com/docs/guides/realtime/limits)). Mobilde uygulama kapalıyken push kullanıldığı için bu sınır uzun süre yeterli.

---

## 7. Aşamalı plan

| Adım | İçerik | Süre (ajan iş günü) |
| --- | --- | --- |
| 1a | Web: PrimeSIM ID, kişiler, 1:1 sesli arama, arama geçmişi, BAE kapatması | 8–10 |
| 1b | Web: görüntülü arama düğmesi, bağlantı kalitesi göstergesi | 2–3 |
| 1c | Superapp (#14): CallKit/Android zil, VoIP push, kapalı uygulamadan arama | 6–8 |
| 2a | Hukuki görüş + Twilio hesabı/KYC (sahibi) | takvime bağlı |
| 2b | Fiyat tablosu, cüzdandan arama ücreti, dış arama ekranı, dolandırıcılık kuralları | 8–10 |
| 2c | Sanal numara: satın alma, aylık yenileme, gelen arama/SMS | 6–8 |

## 8. Sahibinin karar vermesi / açması gerekenler

1. **Onay:** Aşama 1 için (a) yolu: kendi WebRTC + Cloudflare. Alternatif Stream.
2. **Cloudflare hesabı** (ücretsiz) → Realtime → TURN anahtarı oluşturulur. Anahtar Supabase Secrets'a sahibi tarafından girilir (`CF_TURN_KEY_ID`, `CF_TURN_KEY_TOKEN`).
3. **Görüntülü arama** ilk sürümde olsun mu? (Öneri: evet, düğme olarak.)
4. **Kimlik:** PrimeSIM ID yeterli mi, telefon doğrulaması da açılsın mı? Açılacaksa Supabase Phone Auth için SMS sağlayıcısı seçilmeli.
5. **BAE politikası:** Kapatma onayı. İleride e&/du ortaklığı araştırılsın mı?
6. **Aşama 2 için:** Prime Telekom'un BTK yetkisi var mı? Telekom hukukçusundan görüş. Twilio hesabı + şirket KYC belgeleri. Telnyx teklifi.
7. **Fiyat politikası:** Kâr payı %, minimum dakika ücreti, günlük tavan, cashback ile ödeme olsun mu.
8. **Apple Developer ve Firebase** projeleri (superapp ile ortak).

## 9. Riskler

| Risk | Etki | Önlem |
| --- | --- | --- |
| BAE'de izinsiz VoIP | Kullanıcı için cezai risk, uygulama engeli | Ülke tespitiyle kapatma, pazarlamada vaat yok |
| TR'de ücretli arama için yetki eksikliği | İdari ceza | Yetki ya da yetkili ortak sağlanana kadar 2. aşama TR'de kapalı |
| Toll fraud (çalınan kartla pahalı hedef araması) | Twilio faturası | Beyaz liste, tavan, coğrafi izin, tek arama sınırı |
| Kötü ağda bağlantı kurulamaması | Kalite şikâyeti | TURN (TCP/TLS 443), ICE yeniden başlatma, gerekirse LiveKit'e geçiş |
| iOS VoIP push kuralı (push gelince CallKit'e bildirilmezse uygulama kapatılır) | Mobilde zil çalmaz | Push'u doğal (native) katmanda işleyen expo-callkit-telecom |
| Spam/taciz araması | Şikâyet, itibar | Karşılıklı kişi kuralı, engelleme, hız sınırı |
| KVKK yurt dışı aktarım (Cloudflare/Twilio ABD) | Uyum | Ses uçtan uca şifreli. Standart sözleşme + aydınlatma metni güncellemesi (#15 ile birlikte) |

---

# Teknik Ek

## A. Mimari (Aşama 1)

```
Arayan (web/RN)                 Supabase (Frankfurt)                 Aranan (web/RN)
  | rpc start_call(callee) ----> call_sessions(ringing)                    |
  |                              Edge fn `calls`: push gönder (FCM/APNs VoIP) ---> zil (CallKit/Telecom)
  | <-- call_id + TURN kimliği (Edge fn -> Cloudflare API, TTL 1 saat)     |
  | join private channel `call:<id>`  (Realtime Broadcast, RLS ile korumalı) <-- join
  | -- SDP offer ------------------------------------------------------>   |
  | <------------------------------------------------------- SDP answer -- | rpc answer_call
  | <== ICE adayları (iki yönlü) ==>                                       |
  | ====== SRTP medya: önce doğrudan P2P, olmazsa Cloudflare TURN ======== |
  | rpc end_call(id, reason)  -> call_sessions(ended, süre, relay_used)    |
```
- 45 saniye cevap gelmezse `missed` olur (istemci zamanlayıcısı + pg_cron temizliği).
- ICE sunucuları: `stun:stun.cloudflare.com` (ücretsiz) + Cloudflare TURN UDP/TCP/TLS-443.
- Realtime Authorization: `realtime.messages` üzerinde RLS. Yalnızca `call_sessions` içinde caller ya da callee olan kullanıcı `call:<id>` kanalına katılabilir.
- Mobil: `react-native-webrtc` (ya da `@livekit/react-native-webrtc`) + `expo-callkit-telecom`. iOS'ta PushKit VoIP token, Android'de FCM data mesajı.
- Ülke kapatması: `start_call` ve `answer_call` öncesinde Edge Function, isteğin geldiği ülkeyi kontrol eder (`cf-ipcountry` / Vercel `x-vercel-ip-country`). Ülke `settings.calling_blocked_countries` (varsayılan `{AE}`) içindeyse `calling_unavailable_region` döner.

## B. Tablolar

Hepsi RLS açık. Yazma işlemleri yalnızca `security definer` fonksiyonlarla yapılır, kimlik kontrolü ilk satırda.

| Tablo | Alanlar (özet) |
| --- | --- |
| `user_handles` | `customer_id` PK, `handle` unique (küçük harf), `discoverable` bool, `allow_calls_from` enum(`contacts`,`everyone`) |
| `verified_numbers` | `customer_id`, `e164` (şifreli), `e164_hash` (HMAC, eşleştirme için), `verified_at`, `method` |
| `contacts` | `owner_id`, `contact_id`, `alias`, `blocked` bool, `created_at`; unique(owner, contact) |
| `push_tokens` | `customer_id`, `platform` (ios/android/web), `voip_token`, `fcm_token`, `updated_at` |
| `call_sessions` | `id`, `caller_id`, `callee_id`, `media` (audio/video), `status` (ringing/accepted/rejected/missed/ended/failed), `created_at`, `answered_at`, `ended_at`, `end_reason`, `relay_used`, `quality` jsonb, `caller_country` |
| *Aşama 2* `call_rates` | `prefix`, `country`, `kind` (fixed/mobile/premium), `cost_usd_min`, `price_usd_min`, `allowed` bool, `provider` |
| *Aşama 2* `pstn_calls` | `id`, `customer_id`, `to_e164`, `rate_prefix`, `price_usd_min`, `max_seconds`, `provider_sid`, `billed_seconds`, `cost_usd`, `price_usd`, `ledger_id`, `status` |
| *Aşama 2* `virtual_numbers` | `id`, `customer_id`, `e164`, `country`, `provider_sid`, `kyc_status`, `price_usd_month`, `renews_at`, `status` |

Fonksiyonlar. Müşteri tarafı: `set_handle`, `add_contact`, `block_contact`, `start_call`, `answer_call`, `end_call`, `my_calls`. Sunucu tarafı: `svc_register_push`, `svc_pstn_authorize`, `svc_pstn_settle`, `svc_number_renew`. Yönetim paneli: `admin_call_stats`, `admin_freeze_calling`.

## C. Cüzdan üzerinden arama ücreti (Aşama 2)

- `wallet_entry_kind` türüne iki yeni değer eklenir: `call_charge` ve `number_rental`. Bu değerler, 009'daki gibi ayrı bir migration'da önceden eklenmeli (enum değeri, eklendiği işlemde kullanılamaz).
- **Yetkilendirme:** `svc_pstn_authorize(customer, to)` şu adımları izler: ülke beyaz listesi ve premium kontrolü, aktif başka arama var mı, günlük tavan. Ardından `max_seconds = floor(bakiye / price_per_sec)` hesaplanır, en az 60 sn gerekir. Bu değer Twilio'ya `timeLimit` olarak verilir. Bakiye hiçbir koşulda eksiye düşmez, ayrıca bloke (hold) tablosu gerekmez.
- **Kapanış:** Twilio status callback → Edge Function → `svc_pstn_settle(call_sid, duration)`. Ücret `ceil(sn/60) × dakika fiyatı` (ya da saniye bazlı, karar sahibinde). `private.wallet_post(kind => 'call_charge')` ile düşülür. İşlem idempotent: aynı `provider_sid` ikinci kez düşülmez.
- Arama ücretinden cashback verilmez. Partner kâr payı raporu (`v_partner_settlement_monthly`) için arama kârı ayrı bir satır olarak eklenir.

## D. Hangi ajan neyi yapar?

| Ajan | İş |
| --- | --- |
| `auth-identity` | `user_handles`, `contacts`, `verified_numbers`, telefon doğrulama (Supabase Phone Auth), rehber eşleştirme (sonra) |
| `frontend-ui` | Web arama ekranları (arama, gelen arama, arama sırasında, geçmiş), WebRTC istemcisi; superapp'te CallKit/Telecom + VoIP push |
| `ai-ops` | Edge Function `calls` (push gönderimi, TURN kimliği, ülke kontrolü), kalite metrikleri, kötüye kullanım ve dolandırıcılık uyarıları |
| `payments-wallet` | Aşama 2: enum migration, `svc_pstn_authorize/settle`, numara yenileme, `/admin` raporları |
| `catalog-supply` | Aşama 2: Twilio/Telnyx fiyat tablosu içe aktarma ve `call_rates` güncellemesi (mevcut fiyat ajanı mantığıyla) |
| `qa-security` | RLS testleri (başkasının arama kanalına katılamama), hız sınırları, dolandırıcılık senaryoları, `get_advisors(security)`, BAE kapatma testi |
| Orkestratör | Birleştirme, migration uygulama, yayın (ajanlar kendi başına yayın yapmaz) |

---

## Uygulama durumu (Aşama 1, 5 Aralık 2026, dal `feat/calls`)

Sahibinin kararları: Aşama 1 onaylandı, görüntülü arama dahil (varsayılan sesli, kamera düğmesi), BAE kapalı, kimlik = PrimeSIM handle (`@isim`) + davet linki/QR, SMS doğrulaması sonra.

### Yapılanlar
| Parça | Dosya | Not |
| --- | --- | --- |
| Veritabanı | `supabase/migrations-pending/020_calling.sql` | `user_handles`, `contacts`, `call_sessions`, `private.call_geo`; RPC'ler `my_call_profile`, `set_my_handle`, `find_user`, `add_contact`, `remove_contact`, `block_contact`, `my_contacts`, `start_call`, `answer_call`, `end_call`, `call_status`, `my_recent_calls`; sunucu `svc_calling_check` (yalnız service_role); `private.sweep_calls()`. `realtime.messages` üzerinde RLS: `call:<id>` kanalına yalnız arayan ve aranan (çalarken/görüşmedeyken), `user:<auth_uid>` gelen kutusunu yalnız sahibi okur; gelen kutusuna istemci yazamaz, zil veritabanından `realtime.send` ile gider. Ayarlar: `calling_enabled`, `calling_blocked_countries` `["AE"]`, `calling_max_starts_per_hour` 20, `calling_ring_seconds` 45. |
| Testler | `supabase/tests/020_calling_test.sql` | handle kuralları, `find_user` gizliliği, engelleme, BAE, hız sınırı (agent_actions kaydı), durum geçişleri, tablo + Realtime RLS izolasyonu, yetkiler. Yerel Postgres 16 üzerinde Supabase taklidiyle geçti (`CALL TESTS PASSED`). |
| Edge function | `functions/turn-credentials/index.ts` | Giriş zorunlu. İstek ülkesini (`cf-ipcountry` / `x-vercel-ip-country`) `svc_calling_check` ile kaydeder ve engeli kontrol eder. Cloudflare anahtarı varsa `generate-ice-servers` (TTL 3600, port 53 URL'leri ayıklanır), yoksa yalnız STUN `stun:stun.cloudflare.com:3478`. |
| Web | `web/app/calls/page.js`, `web/components/calls/CallProvider.js`, `web/lib/calls.js`, `web/app/api/geo/route.js` | /calls: handle seçimi, kimlik kartı + davet linki (`https://theprimesim.com/calls?add=<handle>`) + QR, handle ile kişi ekleme, kişiler (Sesli/Görüntülü, engelle, kaldır), son aramalar. Her sayfada gelen arama penceresi (WebAudio zil, Kabul/Reddet) ve arama ekranı (sessiz, kamera aç/kapa, kapat, süre, bağlantı durumu). WebRTC perfect-negotiation, ICE yeniden başlatma, 45 sn zil süresi, sayfa kapanınca `end_call`. Üst menüde "Calls". |
| Ayar | `web/next.config.mjs` | `Permissions-Policy` `camera=(self), microphone=(self)` yapıldı (eskisi mikrofonu tamamen engelliyordu). |

### Ülke kontrolü (en iyi çaba)
Engel, şu üçünden **herhangi biri** listede ise uygulanır: (1) `turn-credentials` fonksiyonunun gördüğü IP ülkesi (1 saat geçerli), (2) tarayıcının gönderdiği ülke (`/api/geo` → Vercel `x-vercel-ip-country`, yoksa saat dilimi), (3) `customers.country_iso2` (yalnız ilk ikisi bilinmiyorsa). VPN ile aşılabilir; BAE'de arama vaadi verilmez. Arayan ve **aranan** (kabul ederken) ayrı ayrı kontrol edilir.

### İki tarayıcıyla test
1. Orkestratör: 020'yi uygula, testi `execute_sql` ile çalıştır (`CALL TESTS PASSED` hatası = başarı), `turn-credentials`'ı `verify_jwt: true` ile yayınla, `get_advisors(security)` çalıştır, isteğe bağlı cron'u aç (dosyada yorum satırı).
2. İki ayrı tarayıcı profili (ör. Chrome + Chrome gizli pencere veya Safari) ile iki farklı hesapla giriş yap.
3. Her ikisinde /calls → handle seç. A, B'nin handle'ını ekler (veya B'nin davet linkini/QR'ını açar) → "Voice". B'nin ekranında (hangi sayfada olursa olsun) gelen arama çıkar → Kabul. Ses, süre, sessiz, "Camera on", kapat denenir. "Video" ile görüntülü arama ve reddetme/cevapsız (45 sn) senaryoları denenir.
4. Veritabanından: `select status, end_reason, answered_at, ended_at from call_sessions order by created_at desc limit 5;`
5. BAE: `update settings set value='["AE","TR"]' where key='calling_blocked_countries'` ile TR'den deneyip uyarıyı gör, sonra geri al.

### Sahibinin yapması gerekenler (TURN)
1. Cloudflare panosu → Realtime → TURN Server → "Create" (ücretsiz; ayda 1.000 GB).
2. Çıkan **Token ID** ve **API Token**'ı Supabase → Edge Functions → Secrets'a `CF_TURN_KEY_ID` ve `CF_TURN_KEY_TOKEN` adlarıyla gir. Kod değişikliği gerekmez; fonksiyon bir sonraki istekte TURN'ü kullanır ve /calls sayfasındaki "relay not enabled" notu kaybolur.
3. Anahtarlar olmadan da arama çalışır (yalnız STUN); sıkı otel/şirket ağlarında bağlantı kurulamayabilir.

### Açık işler
- Supabase Realtime ayarlarında "Allow public access" kapatılmalı mı: diğer özellikler herkese açık kanal kullanmıyorsa kapatılması önerilir (özel kanal politikası her durumda geçerli).
- Mobil (superapp #14): CallKit/Telecom + VoIP push; uygulama kapalıyken çalma.
- Arama kalitesi metrikleri (`relay_used`, `quality`), admin istatistiği, şikâyet düğmesi, "yalnız kişilerim arayabilir" ayarı.
- Telefon numarası doğrulaması (SMS) sahibinin kararıyla sonra.
