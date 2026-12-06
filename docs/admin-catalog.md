# Katalog yönetimi (admin.theprimesim.com → Paket kataloğu, Destinasyonlar ve bölgeler)

Sahibin talebi: eSIM paketi ekleme / kaldırma, fiyat düzenleme, görsel yükleme ve benzeri tüm işlemler yönetim konsolundan eksiksiz yapılabilmeli. Bu belge o ekranları, veritabanı tarafını ve yayın adımlarını anlatır.

| Parça | Yer |
| --- | --- |
| Migration | `supabase/migrations-pending/050_catalog_admin.sql` (030'dan sonra; tekrar çalıştırılabilir; drop / delete yok) |
| Test | `supabase/tests/050_catalog_admin_test.sql` → temiz çalışma `CATALOG TESTS PASSED` hatasıyla biter (bilerek; işlem geri alınır) |
| Ekranlar | `admin/app/(console)/catalog`, `admin/app/(console)/destinations`, bileşenler `admin/components/catalog/*` |
| Dışa aktarma | `admin/lib/export.js` → `exportTable({ filename, title, columns, rows, format })`. Bu daldaki dosya geçici (CSV + yazdır); admin-ops dalındaki gerçek dosya birleştirmede bunun yerine geçer |
| Bayraklar | `flag-icons@7.6.0` (müşteri sitesiyle aynı sürüm, paket içinde; CDN yok) |

## 1. Yetkiler

Yeni yetki anahtarı yok; 030'daki üç yetki kullanılır. Asıl kontrol veritabanındadır (her RPC'nin ilk satırı), ekran yalnızca buna göre düğme gösterir.

| İşlem | Gerekli yetki |
| --- | --- |
| Listeyi, istatistikleri, destinasyonları, fiyat geçmişini görme | `catalog.view` veya `catalog.edit` veya `pricing.edit` |
| Paket ekleme / düzenleme, kopyalama, aktif / pasif, arşivleme, destinasyon ve bölge düzenleme, görsel yükleme | `catalog.edit` |
| Satış fiyatı, maliyet, "maliyet tahmini" alanı, satır içi fiyat, toplu fiyat | `pricing.edit` |
| Maliyet ve marj sütunlarını görme, maliyete / marja göre sıralama, "düşük marj" sayacı ve filtresi | `pricing.edit` (yoksa bu alanlar veritabanından hiç dönmez) |

`catalog.edit` olup `pricing.edit` olmayan biri paketi fiyatsız taslak olarak oluşturabilir; taslak, fiyat girilene kadar aktifleştirilemez. Sistem rollerinden yalnızca **Katalog** ve **Owner** her iki yetkiye sahiptir; **İçerik**, **Operasyon** ve **API / Entegrasyon** salt okur.

## 2. Paket kataloğu ekranı (`/catalog`)

- **Liste**: arama (ad, SKU, 2 harfli ülke kodu, etiket), filtreler (durum, tür, bölge, tedarikçi, öne çıkan, kontrol: düşük marj / görselsiz / fiyatsız), sütun başlığından sıralama, sayfalama (25–200). Arşivdeki paketler yalnızca "Arşiv" ya da "Tümü" seçilince görünür.
- **Satır içi fiyat** (`pricing.edit`): fiyata tıklayın, yazın, Enter. Yeni fiyat maliyet + %20'nin altındaysa onay sorulur.
- **Çoklu seçim**: sayfadaki ya da filtredeki tüm paketleri (en çok 5.000) seçip aktifleştirme, pasifleştirme, arşivleme, toplu fiyat. Atlanan satırlar nedeniyle birlikte bildirilir (fiyatı yok, arşivde, değişmiyor).
- **Toplu fiyat**: yüzde değişim, sabit fiyat ya da hedef marj; yuvarlama (kuruş, …,99, 0,50, tam dolar). Önce **Önizle** (sunucuda kuru çalıştırma: uygulanacak hesabın aynısı, hiçbir şey değişmez), sonra neden yazıp **Uygula**. Düşük marjlı / zararına satır varsa ayrıca onay kutusu istenir.
- **Yeni / Düzenle çekmecesi**: plan türü (yerel / bölgesel / global), ülke(ler) (bayraklı, aranabilir çoklu seçim; bölgesel pakette "bu bölgedeki mevcut paketin ülkelerini doldur"), bölge, ad (otomatik: `Destinasyon · 5 GB · 30 days`), tedarikçi, SKU (boşsa `PS-TR-5GB-30D` biçiminde üretilir), veri (GB / MB / sınırsız + FUP), geçerlilik, ağ türleri, hız notu, maliyet / fiyat (canlı marj hesabı), görsel, dil sekmeli açıklama (TR, EN, AR, DE, RU, ES), etiketler, öne çıkan, sıra, aktif.
- **Kopyala**: pasif bir kopya (`… (copy)`, SKU `…-COPY`) oluşturur ve düzenleme için açar.
- **Arşivle**: kaldırma = arşiv. Kayıt silinmez, vitrinden kalkar, neden zorunludur. "Geri al" paketi pasif olarak döndürür. Arşivdeki paket hiçbir yoldan (veri aktarımı dahil) aktif hale gelemez.
- **Fiyat geçmişi**: paketin tüm fiyat / maliyet değişiklikleri (kim, ne zaman, neden, hangi yoldan).
- **Excel / PDF**: geçerli filtredeki tüm satırlar.

### Marj tanımı ve uyarı
- Marj = brüt marj, satış fiyatı üzerinden: `(fiyat − maliyet) / fiyat`. Toplu fiyatın "hedef marj" modu: `fiyat = maliyet ÷ (1 − marj / 100)`.
- Uyarı kuralı (sahibin kuralı): `fiyat < maliyet × 1,2` → "düşük marj"; `fiyat < maliyet` → "zararına". Bunlar uyarıdır, engel değildir: ekran açık onay ister, işlem denetim kaydına yazılır.

### Görseller
- Sürükle bırak ya da seç. Tarayıcıda en uzun kenar 1600 px'e küçültülür, WebP'ye sıkıştırılır (WebP üretemeyen tarayıcıda JPEG), sonra `catalog-images` kovasına yüklenir: `products/<paket>/…`, `destinations/<slug>/…`, `regions/<anahtar>/…`.
- Kova herkese açık okunur (görseller vitrinde genel adresle gösterilir); yükleme yalnızca `catalog.edit`. 3 MB ve yalnızca webp / jpeg / png / avif. Dosya silme yok: "Kaldır" yalnızca kayıttaki bağlantıyı boşaltır.
- Konsolun CSP'si `img-src 'self' data: blob:` olduğu için konsol, kovadaki görseli `fetch` ile alıp `blob:` adresiyle gösterir. `admin/next.config.mjs` içindeki `img-src`'ye Supabase adresi eklenirse buna gerek kalmaz (isteğe bağlı).

## 3. Destinasyonlar ve bölgeler ekranı (`/destinations`)

- **Destinasyonlar**: her ISO ülkesi için bir yerel destinasyon hazır gelir (adlar 6 dilde, vitrin bölgesi atanmış); bölgesel / global destinasyonlar mevcut paketlerden üretilir. Düzenlenebilenler: adlar (dil bazında; "boş dilleri otomatik doldur"), bölge, kart ve kapak görseli, dil sekmeli açıklama, SEO başlığı / açıklaması, popüler, sıra, aktif. Slug oluşturulduktan sonra değişmez.
- Bir destinasyon, **aktifse ve en az bir aktif paketi varsa** vitrinde listelenir (`destinations_public`). Varsayılan filtre "Paketi olanlar"dır.
- **Bölgeler**: 13 hazır bölge (europe, asia, mena, balkans, africa, latin_america, north_america, south_america, caribbean, oceania, gcc, central_asia, global) + tedarikçinin tanınmayan bölgesel paketleri için otomatik açılanlar. Adlar, sıra, ikon (ikon adı ya da yüklenen görsel), aktif.
- Paket ↔ destinasyon bağı: yerel = `destinations.iso2 = products.countries[1]`; bölgesel / global = aynı `plan_type` + `region_key`. Her bölge için tek bölgesel destinasyon vardır.

## 4. Veritabanı (050)

**Yeni sütunlar** `products`: `plan_type`, `region_key`, `image_url`, `description` (jsonb, dil bazında), `tags`, `is_featured`, `sort_order`, `network_types`, `speed_note`, `archived_at`, `updated_at`, `updated_by`.

**Yeni tablolar**: `regions`, `destinations` (aktif satırlar herkese okunur; yazma yalnız RPC), `price_history` (yalnız RPC).

**Tetikleyiciler** `products` üzerinde (kim yazarsa yazsın çalışır):
- `products_catalog_biu`: `plan_type` her zaman `coverage`'ı izler; boş `region_key` doldurulur; arşivdeki paket aktif olamaz; `updated_at` / `updated_by`.
- `products_catalog_price_audit`: `retail_price_usd` / `cost_usd` değişince `price_history` satırı (konsol, veri aktarımı, SQL fark etmez).

**Görünümler**: `catalogue` — eski 8 sütun aynı sırada, sonuna `plan_type, region_key, image_url, is_featured, sort_order, description, network_types` eklendi (mevcut tanım, `security_invoker` seçeneği ve yetkiler korunur). Yeni: `destinations_public` (+ `plan_count`, `from_price_usd`, `region_names`), `regions_public`.

**RPC'ler** (hepsi `security definer`, `search_path = ''`, ilk satır yetki kontrolü, yazmalar `agent_actions`'a):

| RPC | Yetki | Not |
| --- | --- | --- |
| `admin_catalog_list(p_filters jsonb)` | görüntüleme | `q, coverage, region, active, supplier, featured, country, no_image, no_price, low_margin, ids, ids_only, sort, page, page_size` |
| `admin_catalog_stats()` | görüntüleme | sayaçlar + tedarikçi ve bölge listeleri |
| `admin_product_upsert(p jsonb)` | `catalog.edit` (+ fiyat alanları `pricing.edit`) | `id` yoksa oluşturur; varsa yalnızca gönderilen alanları değiştirir; `if_updated_at` ile çakışma kontrolü |
| `admin_product_set_active(id, active, reason)` | `catalog.edit` | tek paket |
| `admin_product_bulk_set_active(ids, active, reason)` | `catalog.edit` | çoklu |
| `admin_product_archive(ids, archive, reason)` | `catalog.edit` | arşivle / geri al |
| `admin_product_bulk_price(ids, mode, value, reason, dry_run, rounding)` | `pricing.edit` | `set` / `percent` / `margin`; `dry_run` = önizleme |
| `admin_product_duplicate(id)` | `catalog.edit` | |
| `admin_price_history(product_id, limit)` | görüntüleme | maliyet sütunları yalnız `pricing.edit` |
| `admin_destination_list()` | görüntüleme | pasifler dahil, paket sayılarıyla |
| `admin_destination_upsert(p jsonb)`, `admin_region_upsert(p jsonb)` | `catalog.edit` | |

Denetim kaydı eylemleri: `catalog_product_create|update|duplicate|activate|deactivate|archive|restore`, `catalog_bulk_price`, `catalog_destination_create|update`, `catalog_region_create|update`.

## 5. Orkestratör için yayın adımları

1. **Doğrula** (050 dosyasının başındaki A1–A9). Özellikle: `products` sütunları ve SKU sütununun adı (`sku` mi `supplier_sku` mi; ikisi de desteklenir), `catalogue` görünümünün ilk 8 sütunu ve tanımı (`select pg_get_viewdef('public.catalogue'::regclass, true)`): tek tablo `public.products` olmalı, yoksa 8. bölüm açık bir hatayla durur.
2. `apply_migration` → `050_catalog_admin.sql`. Son bildirim: `050 done: … products (… without region), … regions, … destinations, sku column = …`. "without region" sıfır değilse o paketler (tanınmayan kodlu ülkeler) konsolda bölge seçilerek düzeltilir.
3. `execute_sql` → `supabase/tests/050_catalog_admin_test.sql` → `CATALOG TESTS PASSED`. Test `set local role anon / authenticated` kullanır.
4. `get_advisors(security)`. Beklenen yalnızca bilgi: `price_history` için "RLS enabled, no policy" (bilinçli, yalnız RPC). `catalog-images` kovasında herkese açık SELECT politikası **yoktur** (bkz. aşağıdaki not).
5. Supabase → Storage: `catalog-images` kovası herkese açık, 3 MB sınırıyla görünmeli.
6. `cd admin && npm install && npx next build`, ardından `primesim-admin` yayını. Müşteri sitesinde kod değişikliği yok (`catalogue` yalnızca yeni alanlar döndürür).
7. Tarayıcı kontrolü (sahibi giriş yapmış): yeni paket oluştur → görsel yükle → vitrinde gör → fiyatı satır içi değiştir → fiyat geçmişi → arşivle / geri al; Destek rolüyle menüde katalogun görünmediğini doğrula.

### Bilinçli sapma: depolama okuma politikası
Görev tanımı kova için "herkese okuma" politikası istiyordu. Herkese açık kovada dosyalar `/storage/v1/object/public/…` adresinden **politika olmadan** okunur; `storage.objects` üzerinde herkese SELECT politikası yalnızca kovanın içeriğini **listelemeye** yarar ve Supabase danışmanında "public bucket allows listing" uyarısı üretir. Bu yüzden SELECT politikası yalnızca `catalog.edit` sahibi yöneticilere verildi. Vitrinin görselleri göstermesi bundan etkilenmez. Yine de herkese SELECT istenirse tek satır: `create policy catalog_images_public_read on storage.objects for select using (bucket_id = 'catalog-images');`

## 6. Açık konular

- `price_overrides` tablosunun şeması depoda yok; bu ekran yalnızca `products.retail_price_usd`'yi yönetir. Bayi / partnere özel fiyatlar ayrı bir iş.
- `destination_aliases` (veri aktarımının etiket → ülke eşlemesi) bu ekrandan yönetilmiyor.
- Vitrin (`web/`) yeni alanları henüz kullanmıyor: paket görseli, açıklama, öne çıkan / sıra, `destinations_public`, `regions_public` frontend-ui işidir. Vitrinin "popüler" listeleri hâlâ `web/app/page.js` ve `web/lib/campaigns.js` içinde sabit.
- Ülkelerin vitrin bölgesi bir varsayımdır (Türkiye / Kıbrıs / Kafkasya → Avrupa; Orta Amerika → Kuzey Amerika; MENA = Orta Doğu + Kuzey Afrika). Destinasyonlar ekranından değiştirilebilir.
- Destinasyon ve bölge düzenleme şimdilik `catalog.edit` ister; İçerik rolünün (`content.web.edit`) açıklama / görsel düzenleyebilmesi istenirse RPC'lerdeki yetki satırı genişletilir.
- Menü ikonu `globe` `admin/components/Icon.js` içinde tanımlı değil (ızgara ikonuna düşer); bir satırlık yol eklenebilir.
