"use client";
import { Gate } from "../../../components/Console";
import Planned from "../../../components/Planned";

export default function Page() {
  return <Gate perms={["supplier_api.manage"]}><Planned title="Tedarikçi API" sub="Operatör (SM-DP+) entegrasyonu — Dalga 2, BACKLOG #9."
    items={["legacy-current: eski panel, yalnızca geçmiş veri (Veri aktar ekranından).",
      "new-operator: durum testing — API dokümanı bekleniyor; şimdilik test eSIM üretilir (rsp.test.primesim.io).",
      "Gelecek: API uç noktası ve anahtar durumu (anahtarın kendisi asla gösterilmez; Supabase Secrets), webhook sağlığı, katalog senkronu, hata kayıtları."]} /></Gate>;
}
