"use client";
import { Gate } from "../../../components/Console";
import Planned from "../../../components/Planned";

export default function Page() {
  return <Gate perms={["content.web.edit", "content.app.edit"]}><Planned title="Web ve uygulama içeriği" sub="İçerik yönetimi (CMS) — yetkiler hazır, editör sonraki aşamada."
    items={["Şu an ana sayfa metinleri (web/lib/home-copy.js), kampanya bandı (web/lib/campaigns.js) ve yardım makaleleri (web/lib/help-content.js) kodda tutuluyor ve yayınla güncelleniyor.",
      "Gelecek: kampanya bandı öğesi ekle / kaldır, yardım makalesi TR/EN düzenleme, uygulama (superapp) duyuruları — yayın öncesi önizleme ve denetim kaydı ile.",
      "content.web.edit → web sitesi, content.app.edit → mobil uygulama içeriği."]} /></Gate>;
}
