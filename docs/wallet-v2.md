# Cüzdan ve cashback v2

Kod: `supabase/migrations-pending/009_wallet_enum.sql` + `010_wallet_v2.sql` (önce 009, sonra 010 uygulanır), test: `supabase/tests/010_wallet_v2_test.sql`. Tüm para kuralları veritabanında; bakiye yalnızca `private.wallet_post` ile değişir ve sıfırın altına inemez.

## Kurallar

**Kademeler.** Son 12 ayda tamamlanan harcamaya göre (ödenen tutar − iadeler): Silver %5 (varsayılan), Gold %7 (≥ $100), Platinum %10 (≥ $300). Cashback yalnız kartla ödenen kısım üzerinden verilir ve siparişten **önceki** kademeye göre hesaplanır. Müşteri kademesini ve bir sonraki kademeye kalan tutarı /account ve /wallet'ta görür.

**Promosyon kodları.** Türler: yüzde indirim, sabit indirim (USD), ek cashback (%). Büyük/küçük harf fark etmez. İndirim sunucuda, cüzdan/kart paylaşımından **önce** uygulanır. `orders.gross_usd` liste fiyatı olarak kalır, indirim `orders.discount_usd`'de tutulur. Bir siparişe tek kod; aynı ödeme anahtarıyla tekrar istek aynı siparişi döner (kod iki kez sayılmaz). Ödenmemiş bir sipariş kodu 30 dk boyunca rezerve eder. Hata kodları: `promo_invalid`, `promo_inactive`, `promo_not_started`, `promo_expired`, `promo_min_order`, `promo_exhausted`, `promo_already_used`, `promo_unavailable`. Partner/influencer seçilen kodların kullanımı `promo_redemptions.tenant_id` ile izlenir.

**Son kullanma.** Cashback ve davet bonusu kazanıldıktan 365 gün sonra sona erer; yükleme, iade ve düzeltmeler hiç sona ermez. Harcamada önce süresi en yakın kredi kullanılır (FIFO). Her gece `private.expire_cashback()` kullanılmamış kalanı `expiry` kaydıyla düşer. Müşteri /wallet'ta "X USD … tarihinde sona eriyor" uyarısını görür.

**İadeler.** Cüzdana iade anında yapılır. Karta iade önce "beklemede" kaydı açar, ardından Stripe iadesi yapılır ve onaylanınca kesinleşir. İki yolda da siparişten kazanılan cashback orantılı geri alınır (tam iade = tamamı). Bakiye yetmezse alınamayan kısım iade kaydında görünür, bakiye eksiye düşmez. Tam iade edilen siparişin durumu `refunded` olur ve eSIM iptal edilir.

## Ayarlar (`settings`)

| Anahtar | Varsayılan | Anlamı |
| --- | --- | --- |
| `cashback_pct` | 5 | Silver cashback % |
| `cashback_gold_pct` / `cashback_platinum_pct` | 7 / 10 | Gold / Platinum cashback % |
| `tier_gold_min_spend_usd` / `tier_platinum_min_spend_usd` | 100 / 300 | Kademe eşikleri (USD) |
| `tier_window_months` | 12 | Harcama penceresi (ay) |
| `cashback_expiry_days` | 365 | Cashback/davet kredisi ömrü (0 = süresiz) |
| `referral_bonus_usd` | 3 | Davet bonusu |
| `promo_reservation_minutes` | 30 | Ödenmemiş siparişin kodu tutma süresi |
| `admin_adjust_max_usd` | 500 | Tek manuel düzeltme üst sınırı |

Hepsi yönetim panelinden değiştirilebilir.

## Yönetim paneli: Cüzdan ve kampanya (`/admin/wallet`)

1. **Müşteri bul:** e-postayı yazıp *Ara*. Bakiye, kademe, süresi dolacak kredi, siparişler ve hareketler görünür.
2. **Manuel düzeltme:** tutar (+ ekle / − düş) ve gerekçe (zorunlu) girip *Kaydet*. Kayıt `agent_actions`'a düşer.
3. **İade:** sipariş satırında *İade* → yöntem (cüzdan/kart), tutar (boş = kalanın tamamı), gerekçe. Karta iade Stripe'a hata verirse kayıt beklemede kalır; *Stripe'a tekrar gönder* ile yeniden denenir (Stripe'ta çift iade olmaz).
4. **Kampanyalar:** sağdaki formla oluştur/düzenle; *Durdur/Aç*, *Sil* (kullanılmış kod silinmez, pasife alınır). Kod ve tür ilk kullanımdan sonra değiştirilemez.
5. **Aylık rapor:** verilen, geri alınan, harcanan ve süresi dolan cashback; davet bonusları; promosyon indirimleri.
6. **Ayarlar:** yukarıdaki tablo. *Süresi dolan cashback'i şimdi işle* gece işini elle çalıştırır.

## Yayın notu (orkestratör)

1. 009'u uygula (ayrı işlem), sonra 010'u. 010 başta varsayımları kontrol eder, uymazsa açık mesajla durur.
2. Testi `execute_sql` ile çalıştır: sonda `W2 TESTS PASSED`.
3. 010 sonundaki yorum satırındaki `cron.schedule` ile gece işini aç.
4. `payments` edge function'ı yeniden yayınla (yeni `refund` action'ı).
5. `get_advisors(security)`.
