// Customer review strings, TR + EN (same pattern as lib/home-copy.js; language from lib/lang.js).
// Rule (owner, 5 Dec 2026): only real, verified-buyer reviews. Never add sample or placeholder reviews here.

export const REVIEW_COPY = {
  en: {
    home: {
      title: "What travellers say",
      intro: "Real reviews from verified PrimeSIM customers — good and bad. Every review comes from a completed order.",
      outOf: "out of 5",
      count: (n) => `${n} verified review${n === 1 ? "" : "s"}`,
      label: "Customer reviews",
      pause: "Pause reviews ticker",
      play: "Play reviews ticker",
    },
    card: {
      verified: "Verified purchase",
      anonymous: "Anonymous traveler",
      stars: (n) => `${n} out of 5 stars`,
    },
    prompt: {
      title: "How was your trip connection?",
      intro: "Rate your eSIM. Your review is published after a quick check by our team — positive or negative.",
      order: (no) => `Order ${no}`,
      rating: "Your rating",
      star: (n) => `${n} star${n === 1 ? "" : "s"}`,
      titleLabel: "Title (optional)",
      titlePh: "e.g. Worked as soon as I landed",
      bodyLabel: "Your review (optional)",
      bodyPh: "Coverage, speed, setup, support… Please do not include phone numbers, e-mails or links.",
      anonymous: "Post as “Anonymous traveler”",
      shownAs: (name) => `Shown as “${name}”`,
      submit: "Send review",
      sending: "Sending…",
      later: "Not now",
      pickRating: "Please choose 1 to 5 stars.",
      thanks: "Thank you! Your review will appear after moderation.",
      pending: "Your review is waiting for moderation.",
      published: "Your review is published. Thank you!",
      rejected: "Your review was not published.",
      reason: "Reason",
      edit: "Edit",
      chars: (n, max) => `${n}/${max}`,
      error: "Could not send your review. Please try again.",
    },
  },
  tr: {
    home: {
      title: "Gezginler ne diyor?",
      intro: "Doğrulanmış PrimeSIM müşterilerinden gerçek yorumlar — olumlu ve olumsuz. Her yorum tamamlanmış bir siparişe aittir.",
      outOf: "/ 5",
      count: (n) => `${n} doğrulanmış yorum`,
      label: "Müşteri yorumları",
      pause: "Yorum bandını durdur",
      play: "Yorum bandını oynat",
    },
    card: {
      verified: "Doğrulanmış satın alma",
      anonymous: "Anonim gezgin",
      stars: (n) => `5 üzerinden ${n} yıldız`,
    },
    prompt: {
      title: "Seyahatinizdeki bağlantı nasıldı?",
      intro: "eSIM'inizi puanlayın. Yorumunuz ekibimizin kısa kontrolünden sonra yayımlanır — olumlu ya da olumsuz.",
      order: (no) => `Sipariş ${no}`,
      rating: "Puanınız",
      star: (n) => `${n} yıldız`,
      titleLabel: "Başlık (isteğe bağlı)",
      titlePh: "ör. İner inmez çalıştı",
      bodyLabel: "Yorumunuz (isteğe bağlı)",
      bodyPh: "Kapsama, hız, kurulum, destek… Lütfen telefon numarası, e-posta veya bağlantı eklemeyin.",
      anonymous: "“Anonim gezgin” olarak paylaş",
      shownAs: (name) => `“${name}” olarak görünür`,
      submit: "Yorumu gönder",
      sending: "Gönderiliyor…",
      later: "Şimdi değil",
      pickRating: "Lütfen 1–5 arası yıldız seçin.",
      thanks: "Teşekkürler! Yorumunuz kontrol edildikten sonra yayımlanacak.",
      pending: "Yorumunuz kontrol için bekliyor.",
      published: "Yorumunuz yayımlandı. Teşekkürler!",
      rejected: "Yorumunuz yayımlanmadı.",
      reason: "Gerekçe",
      edit: "Düzenle",
      chars: (n, max) => `${n}/${max}`,
      error: "Yorumunuz gönderilemedi. Lütfen tekrar deneyin.",
    },
  },
};

export const getReviewCopy = (lang = "en") => REVIEW_COPY[lang] || REVIEW_COPY.en;

// Server returns "Anonymous traveler" as display_name for anonymous reviews; show it in the page language.
export const reviewerName = (r, t) => (r?.anonymous ? t.card.anonymous : r?.display_name || t.card.anonymous);
