"use client";
import { useEffect, useState } from "react";
import { supabase, dt, errText } from "../../../lib/supabase";
import { Gate, PageHead, Msg } from "../../../components/Console";

const LABEL = {
  admin_user_invited: "Yönetici davet edildi", admin_user_invite_resent: "Davet yeniden gönderildi", admin_user_role: "Rol değişti",
  admin_user_activate: "Yönetici etkinleştirildi", admin_user_deactivate: "Yönetici devre dışı", admin_role_upsert: "Rol kaydedildi",
  wallet_adjustment: "Cüzdan düzeltme", refund_to_wallet: "Cüzdana iade", refund_to_card_requested: "Kart iadesi talebi",
  promo_upsert: "Kampanya kaydedildi", promo_delete: "Kampanya silindi", promo_deactivate: "Kampanya durduruldu",
  wallet_setting: "Cüzdan ayarı", cashback_expiry_manual: "Cashback süre işi (elle)", admin_wallet_lookup: "Müşteri cüzdanı görüntülendi",
  admin_import_orders: "Sipariş aktarımı", admin_import_products: "Paket aktarımı", admin_import_bulk: "Toplu satış aktarımı",
  admin_upsert_partner: "Partner kaydedildi", admin_refund_to_wallet: "Cüzdana iade (eski)",
};

export default function Page() { return <Gate perms={["audit.view"]}><Audit /></Gate>; }

function Audit() {
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState(null);
  const [more, setMore] = useState(true);

  async function load(reset) {
    const before = reset ? null : rows[rows.length - 1]?.at || null;
    const { data, error } = await supabase.rpc("admin_audit_log", { p_limit: 100, p_before: before, p_action: q.trim() || null });
    if (error) return setMsg({ t: "bad", m: errText(error) });
    setRows(reset ? data : [...rows, ...data]); setMore((data || []).length === 100);
  }
  useEffect(() => { load(true); }, []);

  return (
    <>
      <PageHead title="Denetim kaydı" sub="Yönetici işlemleri ve AI/sistem ajanlarının eylemleri (agent_actions). Kayıtlar silinemez; en yeni üstte." />
      <form className="card toolbar" onSubmit={(e) => { e.preventDefault(); load(true); }}>
        <div className="grow"><label style={{ marginTop: 0 }}>Eylem veya ajan ara</label><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ör. refund, admin_user, promo, support" /></div>
        <button className="btn">Filtrele</button>
      </form>
      <Msg m={msg} />
      <div className="card table-wrap" style={{ marginTop: 14 }}>
        <table><thead><tr><th>Zaman</th><th>Eylem</th><th>Ajan</th><th>Kim</th><th>Durum</th><th>Ayrıntı</th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={(r.id ?? i) + "-" + r.at}>
              <td className="note small" style={{ whiteSpace: "nowrap" }}>{dt(r.at)}</td>
              <td><b>{LABEL[r.action] || r.action}</b>{LABEL[r.action] && <div className="note small mono">{r.action}</div>}</td>
              <td><span className="pill muted">{r.agent}</span></td>
              <td className="note small">{r.actor_email || (r.approved_by ? r.approved_by.slice(0, 8) : "sistem")}</td>
              <td className="note small">{r.status}</td>
              <td style={{ maxWidth: 420 }}>{r.rationale && <div className="note small">{r.rationale}</div>}
                <details><summary>Girdi</summary><pre className="json">{JSON.stringify(r.input, null, 2)}</pre></details></td>
            </tr>
          ))}</tbody></table>
        {!rows.length && <p className="note" style={{ padding: 12 }}>Kayıt yok.</p>}
        {more && rows.length > 0 && <button className="btn secondary" style={{ marginTop: 12 }} onClick={() => load(false)}>Daha eski kayıtlar</button>}
      </div>
    </>
  );
}
