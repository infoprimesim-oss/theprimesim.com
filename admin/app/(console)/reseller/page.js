"use client";
import { Gate } from "../../../components/Console";
import Planned from "../../../components/Planned";

export default function Page() {
  return <Gate perms={["reseller.portal"]}><Planned title="Bayi portalı" sub="Bayi kullanıcıları yalnızca kendi partner kayıtlarını görecek (admin_users.tenant_id)."
    items={["Kendi satışları ve toplu (QR) dağıtımları, aylık hak ediş özeti.",
      "Toplu satış dosyası yükleme (yalnızca kendi partner kodu için).",
      "Owner bayi kullanıcısını davet ederken partner (tenant) seçecek; veri kapsamı veritabanında (RLS) uygulanacak."]} /></Gate>;
}
