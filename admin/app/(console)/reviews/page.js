"use client";
import { supabase, errText } from "../../../lib/supabase";
import { Gate, PageHead, usePii } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";
import ReviewsModeration from "../../../components/ReviewsModeration";

const STATUS = { pending: "Bekliyor", published: "Yayında", rejected: "Reddedildi" };
const COLUMNS = [{ key: "created_at", label: "Tarih", format: "date" }, { key: "status_tr", label: "Durum" }, { key: "rating", label: "Puan", format: "number" }, { key: "destination", label: "Destinasyon" },
  { key: "product_name", label: "Paket" }, { key: "title", label: "Başlık" }, { key: "body", label: "Yorum" }, { key: "display_name", label: "Görünen ad" }, { key: "customer_email", label: "Müşteri" },
  { key: "order_no", label: "Sipariş" }, { key: "language", label: "Dil" }, { key: "ai", label: "AI önerisi" }, { key: "rejection_reason", label: "Ret gerekçesi" }, { key: "published_at", label: "Yayın", format: "date" }];

export default function Page() {
  return <Gate perms={["reviews.moderate"]}><Reviews /></Gate>;
}
function Reviews() {
  const mask = usePii();
  async function rows() {
    const { data, error } = await supabase.rpc("admin_list_reviews", { p_status: null });
    if (error) throw new Error(errText(error));
    return (data || []).map((r) => ({ ...r, status_tr: STATUS[r.status] || r.status, customer_email: mask(r.customer_email), ai: r.moderation?.suggest || "" }));
  }
  return (
    <>
      <PageHead title="Müşteri yorumları" sub="Yalnızca doğrulanmış alıcıların yorumları. Metin asla düzenlenmez; olumsuz yorumlar da kurallara uyduğu sürece yayımlanır. AI yalnızca öneri verir, karar sizindir."
        actions={<ExportButtons filename="musteri-yorumlari" title="Müşteri yorumları" columns={COLUMNS} rows={rows} report="reviews" />} />
      <ReviewsModeration supabase={supabase} lang="tr" showHeader={false} />
    </>
  );
}
