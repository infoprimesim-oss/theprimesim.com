"use client";
import { useEffect, useState } from "react";
import { Gate, PageHead } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";
import { DataState, DateRange, Pagination, dt, num, rangeText, presetRange, useRpc, useDebounced, fetchAll } from "../../../components/ui";

const LABEL = {
  admin_user_invited: "Yönetici davet edildi", admin_user_invite_resent: "Davet yeniden gönderildi", admin_user_role: "Rol değişti", admin_user_tenant: "Kullanıcı partnere bağlandı",
  admin_user_activate: "Yönetici etkinleştirildi", admin_user_deactivate: "Yönetici devre dışı", admin_role_upsert: "Rol kaydedildi",
  wallet_adjustment: "Cüzdan düzeltme", refund_to_wallet: "Cüzdana iade", refund_to_card_requested: "Kart iadesi talebi", refund_to_card_succeeded: "Kart iadesi tamamlandı",
  refund_to_card_failed: "Kart iadesi başarısız", refund_to_card_pending: "Kart iadesi işleniyor",
  promo_upsert: "Kampanya kaydedildi", promo_delete: "Kampanya silindi", promo_deactivate: "Kampanya durduruldu",
  wallet_setting: "Cüzdan ayarı", cashback_expiry_manual: "Cashback süre işi (elle)", admin_wallet_lookup: "Müşteri cüzdanı görüntülendi", admin_customer_view: "Müşteri profili görüntülendi",
  admin_import_orders: "Sipariş aktarımı", admin_import_products: "Paket aktarımı", admin_import_bulk: "Toplu satış aktarımı",
  admin_upsert_partner: "Partner kaydedildi", partner_archive: "Partner arşivlendi", partner_restore: "Partner geri alındı", admin_refund_to_wallet: "Cüzdana iade (eski)",
  order_cancel: "Sipariş iptal edildi", order_resend_esim: "eSIM e-postası yeniden gönderildi",
  ticket_assign: "Talep atandı", ticket_release: "Talep kuyruğa bırakıldı", ticket_reply: "Talebe yanıt verildi", ticket_status: "Talep durumu değişti",
  ticket_escalate: "Talep yükseltildi", ticket_deescalate: "Yükseltme kaldırıldı",
  supplier_config_set: "Tedarikçi API ayarı", site_content_upsert: "İçerik kaydedildi", site_content_activate: "İçerik yayına alındı", site_content_deactivate: "İçerik durduruldu",
  site_content_archive: "İçerik kaldırıldı", site_content_restore: "İçerik geri alındı", site_content_reorder: "İçerik sırası değişti",
  calling_setting: "Arama ayarı", platform_setting: "Platform ayarı", admin_export: "Dışa aktarma (Excel/PDF)", review_moderate: "Yorum moderasyonu", call_rate_limited: "Arama sınırı aşıldı",
};
const COLUMNS = [{ key: "at", label: "Zaman", format: "date" }, { key: "action_tr", label: "Eylem" }, { key: "action", label: "Kod" }, { key: "agent", label: "Ajan" }, { key: "actor", label: "Kim" },
  { key: "status", label: "Durum" }, { key: "rationale", label: "Gerekçe" }, { key: "input_text", label: "Girdi" }];
const flat = (r) => ({ ...r, action_tr: LABEL[r.action] || r.action, actor: r.actor || "sistem", input_text: r.input ? JSON.stringify(r.input).slice(0, 400) : "" });

export default function Page() { return <Gate perms={["audit.view"]}><Audit /></Gate>; }

function Audit() {
  const [range, setRange] = useState(presetRange("30d"));
  const [q, setQ] = useState(""); const dq = useDebounced(q);
  const [agent, setAgent] = useState(""); const [actor, setActor] = useState(""); const [offset, setOffset] = useState(0);
  const args = { p_from: range.from, p_to: range.to, p_q: dq || null, p_agent: agent || null, p_actor: actor || null };
  const { data, error, loading, reload } = useRpc("admin_audit_search", { ...args, p_limit: 100, p_offset: offset });
  useEffect(() => { setOffset(0); }, [range.from, range.to, dq, agent, actor]);
  const rows = data?.rows || [];
  return (
    <>
      <PageHead title="Denetim kaydı" sub="Yönetici işlemleri ile AI / sistem ajanlarının eylemleri. Kayıtlar silinemez; en yeni üstte."
        actions={<ExportButtons filename="denetim-kaydi" title="Denetim kaydı" columns={COLUMNS} report="audit" disabled={!rows.length}
          rows={async () => (await fetchAll("admin_audit_search", args, { page: 500, cap: 10000 })).map(flat)}
          meta={{ filters: { Dönem: rangeText(range), Arama: dq, Ajan: agent, Kim: (data?.actors || []).find((a) => a.id === actor)?.label } }} />} />
      <div className="filters">
        <div className="grow"><label htmlFor="a-q">Ara</label><input id="a-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="eylem, gerekçe veya girdi içinde (ör. refund, PS-100123)" /></div>
        <DateRange value={range} onChange={setRange} allowAll />
        <div><label htmlFor="a-ag">Ajan</label><select id="a-ag" className="input" value={agent} onChange={(e) => setAgent(e.target.value)}><option value="">Tümü</option>{(data?.agents || []).map((a) => <option key={a} value={a}>{a}</option>)}</select></div>
        <div><label htmlFor="a-ac">Kim</label><select id="a-ac" className="input" value={actor} onChange={(e) => setActor(e.target.value)}><option value="">Herkes</option>{(data?.actors || []).map((a) => <option key={a.id} value={a.id}>{a.label || a.id.slice(0, 8)}</option>)}</select></div>
      </div>
      <div className="card flush">
        <div className="card-head"><h3>{num(data?.total ?? 0)} kayıt</h3></div>
        <DataState loading={loading} error={error} empty={!rows.length} onRetry={reload} emptyTitle="Bu filtrede kayıt yok">
          <div className="table-scroll"><table>
            <thead><tr><th>Zaman</th><th>Eylem</th><th>Ajan</th><th>Kim</th><th>Durum</th><th>Ayrıntı</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={`${r.at}-${i}`}>
                <td className="nowrap">{dt(r.at)}</td>
                <td><b>{LABEL[r.action] || r.action}</b>{LABEL[r.action] && <span className="sub mono">{r.action}</span>}</td>
                <td><span className="pill muted">{r.agent}</span></td><td>{r.actor || <span className="note">sistem</span>}</td><td className="note">{r.status}</td>
                <td style={{ maxWidth: 420 }}>{r.rationale && <div className="note small">{r.rationale}</div>}
                  {r.input && Object.keys(r.input).length > 0 && <details><summary>Girdi</summary><pre className="json">{JSON.stringify(r.input, null, 2)}</pre></details>}</td>
              </tr>))}</tbody>
          </table></div>
        </DataState>
        <Pagination total={data?.total} limit={100} offset={offset} onChange={setOffset} />
      </div>
    </>
  );
}
