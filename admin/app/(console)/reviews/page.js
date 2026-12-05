"use client";
import { supabase } from "../../../lib/supabase";
import { Gate, PageHead } from "../../../components/Console";
import ReviewsModeration from "../../../components/ReviewsModeration";

export default function Page() {
  return (
    <Gate perms={["reviews.moderate"]}>
      <PageHead title="Müşteri yorumları" sub="Doğrulanmış alıcı yorumlarını onaylayın veya reddedin. AI yalnızca öneri verir; karar sizindir." />
      <ReviewsModeration supabase={supabase} lang="tr" />
    </Gate>
  );
}
