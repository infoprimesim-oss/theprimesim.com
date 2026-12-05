"use client";
import { useEffect, useState } from "react";
import { supabase, money } from "../../../lib/supabase";
import { callFn } from "../../../lib/session";

const KIND = { topup: "Yükleme", purchase: "Satın alma", cashback: "Cashback", refund: "İade", referral: "Davet bonusu", adjustment: "Düzeltme", expiry: "Süresi doldu" };
const TIER = { silver: "Silver", gold: "Gold", platinum: "Platinum" };
const PTYPE = { percent_off: "% indirim", fixed_off: "$ indirim", bonus_cashback: "+% cashback" };
const SETTINGS = [
  ["cashback_pct", "Silver cashback (%)"], ["cashback_gold_pct", "Gold cashback (%)"], ["cashback_platinum_pct", "Platinum cashback (%)"],
  ["tier_gold_min_spend_usd", "Gold eşiği (USD, 12 ay)"], ["tier_platinum_min_spend_usd", "Platinum eşiği (USD, 12 ay)"],
  ["tier_window_months", "Kademe penceresi (ay)"], ["cashback_expiry_days", "Cashback geçerlilik (gün, 0 = süresiz)"],
  ["referral_bonus_usd", "Davet bonusu (USD)"], ["promo_reservation_minutes", "Ödenmemiş siparişte kod rezervi (dk)"],
  ["admin_adjust_max_usd", "Tek düzeltme üst sınırı (USD)"],
];
const EMPTY_PROMO = { id: "", code: "", type: "percent_off", value: "", min_order_usd: "", max_uses: "", per_customer_limit: "1", starts_at: "", ends_at: "", active: true, tenant_id: "", note: "" };
const dt = (v) => (v ? new Date(v).toLocaleString("tr-TR") : "—");
const d = (v) => (v ? new Date(v).toLocaleDateString("tr-TR") : "—");
const local = (v) => (v ? new Date(v).toISOString().slice(0, 16) : "");
const err = (e) => [e.message, e.details].filter(Boolean).join(" — ");

function Msg({ m }) { return m ? <p className={`pill ${m.t} block`} style={{ marginTop: 10 }}>{m.m}</p> : null; }

export default function AdminWallet() {
  const [email, setEmail] = useState("");
  const [cust, setCust] = useState(null);
  const [msg, setMsg] = useState(null);
  const [adj, setAdj] = useState({ amount: "", reason: "" });
  const [refund, setRefund] = useState(null);       // { order, method, amount, reason }
  const [promos, setPromos] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [pf, setPf] = useState(EMPTY_PROMO);
  const [pmsg, setPmsg] = useState(null);
  const [settings, setSettings] = useState(null);
  const [smsg, setSmsg] = useState(null);
  const [report, setReport] = useState([]);

  async function loadPromos() {
    const { data } = await supabase.rpc("admin_list_promos"); setPromos(data || []);
  }
  useEffect(() => {
    loadPromos();
    supabase.from("tenants").select("id,name,type").order("name").then(({ data }) => setTenants(data || []));
    supabase.rpc("admin_wallet_settings").then(({ data }) => setSettings(data));
    supabase.rpc("admin_wallet_report", { p_months: 12 }).then(({ data }) => setReport(data || []));
  }, []);

  async function lookup(e, keepMsg) {
    e?.preventDefault(); if (!keepMsg) setMsg(null);
    if (!email.trim()) return;
    const { data, error } = await supabase.rpc("admin_wallet_lookup", { p_email: email.trim() });
    if (error) return setMsg({ t: "bad", m: err(error) });
    if (!data.found) { setCust(null); return setMsg({ t: "warn", m: "Bu e-posta ile müşteri bulunamadı." }); }
    setCust(data);
  }

  async function adjust(e) {
    e.preventDefault(); setMsg(null);
    const { data, error } = await supabase.rpc("admin_adjust_wallet", { p_customer: cust.customer.id, p_amount: Number(adj.amount), p_reason: adj.reason });
    if (error) return setMsg({ t: "bad", m: err(error) });
    setAdj({ amount: "", reason: "" }); setMsg({ t: "good", m: `Düzeltme kaydedildi. Yeni bakiye: ${money(data.balance_usd)}` });
    lookup(null, true);
  }

  async function doRefund(e) {
    e.preventDefault(); setMsg(null);
    const r = refund;
    if (!confirm(`${r.order.order_no || r.order.id} siparişi için ${r.amount ? money(r.amount) : "kalan tutarın tamamı"} ${r.method === "card" ? "karta" : "cüzdana"} iade edilsin mi?`)) return;
    const { data, error } = await supabase.rpc("admin_refund_order", { p_order: r.order.id, p_method: r.method, p_amount: r.amount ? Number(r.amount) : null, p_reason: r.reason });
    if (error) return setMsg({ t: "bad", m: err(error) });
    if (r.method === "card") {
      try {
        const res = await callFn("payments", { action: "refund", refund_id: data.refund_id });
        setMsg({ t: res.status === "failed" ? "bad" : "good", m: `Kart iadesi: ${res.status}${res.clawback_usd ? ` · geri alınan cashback ${money(res.clawback_usd)}` : ""}${Number(res.shortfall_usd) > 0 ? ` · bakiyede olmadığı için alınamayan ${money(res.shortfall_usd)}` : ""}` });
      } catch (x) {
        setMsg({ t: "bad", m: `İade kaydı açıldı (beklemede) ama Stripe çağrısı başarısız: ${x.message}. Tekrar denemek için “Stripe'a tekrar gönder”e basın.` });
      }
    } else {
      setMsg({ t: "good", m: `${money(data.amount_usd)} cüzdana iade edildi${Number(data.clawback_usd) > 0 ? `, ${money(data.clawback_usd)} cashback geri alındı` : ""}.` });
    }
    setRefund(null); lookup(null, true);
  }

  async function retryCard(refundId) {
    setMsg(null);
    try { const res = await callFn("payments", { action: "refund", refund_id: refundId }); setMsg({ t: "good", m: `Kart iadesi: ${res.status}` }); }
    catch (x) { setMsg({ t: "bad", m: x.message }); }
    lookup(null, true);
  }

  async function savePromo(e) {
    e.preventDefault(); setPmsg(null);
    const body = { ...pf, starts_at: pf.starts_at ? new Date(pf.starts_at).toISOString() : "", ends_at: pf.ends_at ? new Date(pf.ends_at).toISOString() : "" };
    const { error } = await supabase.rpc("admin_upsert_promo", { p_promo: body });
    if (error) return setPmsg({ t: "bad", m: err(error) });
    setPmsg({ t: "good", m: pf.id ? "Kampanya güncellendi." : "Kampanya oluşturuldu." }); setPf(EMPTY_PROMO); loadPromos();
  }
  async function toggle(p) {
    const { error } = await supabase.rpc("admin_upsert_promo", { p_promo: { ...p, active: !p.active } });
    if (error) setPmsg({ t: "bad", m: err(error) }); loadPromos();
  }
  async function remove(p) {
    if (!confirm(`${p.code} silinsin mi? (Kullanılmışsa yalnızca pasife alınır.)`)) return;
    const { data, error } = await supabase.rpc("admin_delete_promo", { p_id: p.id });
    setPmsg(error ? { t: "bad", m: err(error) } : { t: "good", m: data.deleted ? "Silindi." : "Kullanılmış olduğu için pasife alındı." }); loadPromos();
  }
  const edit = (p) => setPf({
    id: p.id, code: p.code, type: p.type, value: String(p.value), min_order_usd: String(p.min_order_usd ?? ""), max_uses: p.max_uses ?? "",
    per_customer_limit: p.per_customer_limit ?? "", starts_at: local(p.starts_at), ends_at: local(p.ends_at), active: p.active, tenant_id: p.tenant_id || "", note: p.note || "",
  });
  const setP = (k) => (e) => setPf({ ...pf, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  async function saveSetting(key, value) {
    setSmsg(null);
    const { data, error } = await supabase.rpc("admin_set_wallet_setting", { p_key: key, p_value: Number(value) });
    if (error) return setSmsg({ t: "bad", m: err(error) });
    setSettings(data); setSmsg({ t: "good", m: "Ayar kaydedildi." });
  }
  async function runExpiry() {
    const { data, error } = await supabase.rpc("admin_run_cashback_expiry");
    setSmsg(error ? { t: "bad", m: err(error) } : { t: "good", m: `${data.entries} süresi dolan kayıt işlendi.` });
  }

  const t = cust?.tier;
  return (
    <>
      <h1>Cüzdan ve kampanya</h1>
      <p className="note">Müşteri cüzdanı, cashback kademeleri, iadeler ve promosyon kodları. Tüm işlemler veritabanında kontrol edilir ve agent_actions'a kaydedilir.</p>

      <form className="card" onSubmit={lookup} style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
        <div style={{ flex: 1 }}><label>Müşteri e-postası</label><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <button className="btn">Ara</button>
      </form>
      <Msg m={msg} />

      {cust && (
        <>
          <div className="kpis" style={{ marginTop: 14 }}>
            <div className="card kpi"><div className="label">Bakiye</div><div className="value">{money(cust.balance_usd)}</div>
              <div className="sub">{cust.customer.email} · kod {cust.customer.referral_code}</div></div>
            <div className="card kpi"><div className="label">Kademe</div><div className="value">{TIER[t.tier]} · %{Number(t.cashback_pct)}</div>
              <div className="sub">12 ay harcama {money(t.spend_12m_usd)}{t.next_tier && ` · ${TIER[t.next_tier]} için ${money(t.to_next_tier_usd)}`}</div></div>
            <div className="card kpi"><div className="label">Süresi dolacak</div>
              <div className="value">{money((cust.expiring || []).reduce((a, x) => a + Number(x.amount_usd), 0))}</div>
              <div className="sub">{(cust.expiring || []).slice(0, 2).map((x) => `${money(x.amount_usd)} → ${d(x.expires_at)}`).join(" · ") || "—"}</div></div>
          </div>

          <div className="row2">
            <form className="card" onSubmit={adjust}>
              <h3>Manuel düzeltme</h3>
              <p className="note small">Pozitif = cüzdana ekle, negatif = düş. Bakiye sıfırın altına inemez. Gerekçe zorunlu ve kayda geçer.</p>
              <label>Tutar (USD)</label><input className="input" type="number" step="0.01" required value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} />
              <label>Gerekçe</label><input className="input" required minLength={5} value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} placeholder="ör. Destek #1234 — bağlantı sorunu telafisi" />
              <button className="btn" style={{ marginTop: 10 }}>Kaydet</button>
            </form>
            <div className="card">
              <h3>Siparişler</h3>
              <table><thead><tr><th>Sipariş</th><th>Durum</th><th className="r">Ödenen</th><th className="r">Kart</th><th className="r">İade</th><th></th></tr></thead>
                <tbody>{cust.orders.map((o) => (
                  <tr key={o.id}>
                    <td>{o.order_no || o.id.slice(0, 8)}<div className="note small">{d(o.created_at)}{Number(o.discount_usd) > 0 && ` · indirim ${money(o.discount_usd)}`}</div>
                      {o.refunds.map((r) => (
                        <div key={r.id} className="note small">{r.method === "card" ? "Kart" : "Cüzdan"} iadesi {money(r.amount_usd)} · {r.status}
                          {r.method === "card" && r.status === "pending" && <> · <a href="#" onClick={(e) => { e.preventDefault(); retryCard(r.id); }}>Stripe'a tekrar gönder</a></>}</div>
                      ))}</td>
                    <td>{o.status}</td><td className="r">{money(o.paid_usd)}</td><td className="r">{money(o.stripe_usd)}</td><td className="r">{money(o.refunded_usd)}</td>
                    <td>{["paid", "provisioning", "completed"].includes(o.status) && Number(o.paid_usd) > Number(o.refunded_usd) &&
                      <button className="btn small secondary" onClick={() => setRefund({ order: o, method: "wallet", amount: "", reason: "" })}>İade</button>}</td>
                  </tr>
                ))}</tbody></table>
              {refund && (
                <form onSubmit={doRefund} style={{ marginTop: 12, borderTop: "1px solid #e6e9f2", paddingTop: 10 }}>
                  <b>İade: {refund.order.order_no || refund.order.id.slice(0, 8)}</b>
                  <label>Yöntem</label>
                  <select className="input" value={refund.method} onChange={(e) => setRefund({ ...refund, method: e.target.value })}>
                    <option value="wallet">Cüzdana (anında)</option>
                    {Number(refund.order.stripe_usd) > 0 && <option value="card">Karta (Stripe)</option>}
                  </select>
                  <label>Tutar (boş = kalan tutarın tamamı)</label>
                  <input className="input" type="number" step="0.01" min="0.01" value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} />
                  <label>Gerekçe</label>
                  <input className="input" required minLength={5} value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} />
                  <p className="note small">Bu siparişten kazanılan cashback orantılı olarak geri alınır (bakiye yetmezse eksik kısım kaydedilir).</p>
                  <button className="btn">İadeyi yap</button> <button type="button" className="btn secondary" onClick={() => setRefund(null)}>Vazgeç</button>
                </form>
              )}
            </div>
          </div>

          <div className="card" style={{ marginTop: 14 }}>
            <h3>Cüzdan hareketleri</h3>
            <table><thead><tr><th>Tarih</th><th>Tür</th><th>Not</th><th>Son kullanma</th><th className="r">Tutar</th></tr></thead>
              <tbody>{cust.ledger.map((l) => (
                <tr key={l.id}><td>{dt(l.created_at)}</td><td>{l.kind === "cashback" && l.amount_usd < 0 ? "Cashback iptali" : KIND[l.kind] || l.kind}</td>
                  <td className="note small">{l.note}</td><td>{d(l.expires_at)}</td>
                  <td className="r" style={{ color: l.amount_usd > 0 ? "var(--good)" : "inherit" }}>{l.amount_usd > 0 ? "+" : ""}{money(l.amount_usd)}</td></tr>
              ))}</tbody></table>
          </div>
        </>
      )}

      <h2 style={{ marginTop: 28 }}>Promosyon kodları</h2>
      <div className="row2">
        <div className="card">
          <table><thead><tr><th>Kod</th><th>Tür</th><th>Geçerlilik</th><th>Partner</th><th className="r">Kullanım</th><th className="r">İndirim</th><th></th></tr></thead>
            <tbody>{promos.map((p) => (
              <tr key={p.id} style={{ opacity: p.active ? 1 : 0.55 }}>
                <td><code>{p.code}</code>{p.note && <div className="note small">{p.note}</div>}</td>
                <td>{p.type === "fixed_off" ? money(p.value) : `%${Number(p.value)}`} {PTYPE[p.type]}{Number(p.min_order_usd) > 0 && <div className="note small">min {money(p.min_order_usd)}</div>}</td>
                <td className="note small">{d(p.starts_at)} – {d(p.ends_at)}</td>
                <td>{p.tenant_name || "—"}</td>
                <td className="r">{p.uses}{p.max_uses ? ` / ${p.max_uses}` : ""}</td>
                <td className="r">{money(p.discount_total_usd)}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  <button className="btn small secondary" onClick={() => edit(p)}>Düzenle</button>{" "}
                  <button className="btn small secondary" onClick={() => toggle(p)}>{p.active ? "Durdur" : "Aç"}</button>{" "}
                  <button className="btn small secondary" onClick={() => remove(p)}>Sil</button>
                </td>
              </tr>
            ))}</tbody></table>
          {!promos.length && <p className="note">Henüz kampanya yok.</p>}
        </div>
        <form className="card" onSubmit={savePromo}>
          <h3>{pf.id ? `Düzenle: ${pf.code}` : "Yeni kampanya"}</h3>
          <label>Kod (harf, rakam, - _ ; büyük/küçük harf fark etmez)</label>
          <input className="input" required pattern="[A-Za-z0-9_\-]{3,32}" value={pf.code} onChange={(e) => setPf({ ...pf, code: e.target.value.toUpperCase() })} />
          <label>Tür</label>
          <select className="input" value={pf.type} onChange={setP("type")}>
            <option value="percent_off">Yüzde indirim</option><option value="fixed_off">Sabit indirim (USD)</option><option value="bonus_cashback">Ek cashback (%)</option>
          </select>
          <label>Değer {pf.type === "fixed_off" ? "(USD)" : "(%)"}</label>
          <input className="input" type="number" step="0.01" min="0.01" required value={pf.value} onChange={setP("value")} />
          <label>Minimum sepet (USD)</label><input className="input" type="number" step="0.01" min="0" value={pf.min_order_usd} onChange={setP("min_order_usd")} />
          <label>Toplam kullanım sınırı (boş = sınırsız)</label><input className="input" type="number" min="1" value={pf.max_uses} onChange={setP("max_uses")} />
          <label>Müşteri başına sınır (boş = sınırsız)</label><input className="input" type="number" min="1" value={pf.per_customer_limit} onChange={setP("per_customer_limit")} />
          <label>Başlangıç</label><input className="input" type="datetime-local" value={pf.starts_at} onChange={setP("starts_at")} />
          <label>Bitiş</label><input className="input" type="datetime-local" value={pf.ends_at} onChange={setP("ends_at")} />
          <label>Partner / influencer (atıf için)</label>
          <select className="input" value={pf.tenant_id} onChange={setP("tenant_id")}>
            <option value="">— Yok —</option>{tenants.filter((x) => x.type !== "house").map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <label>Not</label><input className="input" value={pf.note} onChange={setP("note")} />
          <label><input type="checkbox" checked={pf.active} onChange={setP("active")} /> Aktif</label>
          <button className="btn" style={{ marginTop: 10 }}>Kaydet</button>{" "}
          {pf.id && <button type="button" className="btn secondary" onClick={() => setPf(EMPTY_PROMO)}>Yeni</button>}
          <Msg m={pmsg} />
        </form>
      </div>

      <div className="row2" style={{ marginTop: 14 }}>
        <div className="card">
          <h3>Aylık rapor</h3>
          <table><thead><tr><th>Ay</th><th className="r">Cashback verilen</th><th className="r">Geri alınan</th><th className="r">Harcanan</th><th className="r">Süresi dolan</th><th className="r">Davet</th><th className="r">Promo indirimi</th></tr></thead>
            <tbody>{report.map((r) => (
              <tr key={r.month}><td>{r.month.slice(0, 7)}</td><td className="r">{money(r.cashback_issued_usd)}</td><td className="r">{money(r.cashback_clawed_usd)}</td>
                <td className="r">{money(r.redeemed_usd)}</td><td className="r">{money(r.expired_usd)}</td><td className="r">{money(r.referral_issued_usd)}</td>
                <td className="r">{money(r.promo_discount_usd)} <span className="note small">({r.promo_orders})</span></td></tr>
            ))}</tbody></table>
          <p className="note small">Harcanan: cashback ve davet kredisinin satın almalarda kullanılan kısmı (önce süresi en yakın kredi kullanılır).</p>
        </div>
        <div className="card">
          <h3>Ayarlar</h3>
          {settings && SETTINGS.map(([k, label]) => (
            <form key={k} onSubmit={(e) => { e.preventDefault(); saveSetting(k, e.target.v.value); }} style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
              <div style={{ flex: 1 }}><label>{label}</label><input className="input" name="v" type="number" step="0.01" min="0" defaultValue={settings[k]} /></div>
              <button className="btn small secondary">Kaydet</button>
            </form>
          ))}
          <button className="btn secondary" style={{ marginTop: 12 }} onClick={runExpiry}>Süresi dolan cashback'i şimdi işle</button>
          <Msg m={smsg} />
        </div>
      </div>
    </>
  );
}
