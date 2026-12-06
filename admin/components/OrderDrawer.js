"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useCan } from "./Console";
import RefundDialog from "./RefundDialog";
import { Drawer, Loading, ErrorBox, Pill, KV, Copy, money, num, dt, gb, label, useRpc, useConfirm, act } from "./ui";

const EVENT = {
  order_created: (e) => [`Sipariş oluşturuldu (${label("channel", e.channel)})`],
  payment_started: (e) => [`Ödeme başlatıldı: ${label("provider", e.provider)} ${money(e.amount_usd)}`, "muted"],
  payment_succeeded: (e) => [`Ödeme alındı: ${label("provider", e.provider)} ${money(e.amount_usd)}`, "good"],
  payment_failed: (e) => [`Ödeme başarısız / kapatıldı: ${label("provider", e.provider)} ${money(e.amount_usd)}`, "bad"],
  esim_created: (e) => [`eSIM oluşturuldu · ICCID ${e.iccid || "—"}`],
  esim_installed: (e) => [`eSIM cihaza kuruldu · ${e.iccid || ""}`, "good"],
  order_completed: () => ["Sipariş tamamlandı", "good"],
  wallet_cashback: (e) => [Number(e.amount_usd) < 0 ? `Cashback geri alındı ${money(e.amount_usd)}` : `Cashback verildi +${money(e.amount_usd)}`, Number(e.amount_usd) < 0 ? "bad" : "good"],
  wallet_purchase: (e) => [`Cüzdandan ödendi ${money(Math.abs(e.amount_usd))}`],
  wallet_refund: (e) => [`Cüzdana iade +${money(e.amount_usd)}`],
  wallet_referral: (e) => [`Davet bonusu +${money(e.amount_usd)}`, "good"],
  refund_requested: (e) => [`İade talebi: ${label("method", e.method)} ${money(e.amount_usd)}${e.actor ? ` · ${e.actor}` : ""}`, "muted", e.reason],
  refund_succeeded: (e) => [`İade tamamlandı: ${label("method", e.method)} ${money(e.amount_usd)}`, "good"],
  refund_processing: (e) => [`İade Stripe'ta işleniyor: ${money(e.amount_usd)}`],
  refund_failed: (e) => [`İade başarısız: ${money(e.amount_usd)}`, "bad", e.error],
};
const describe = (e) => {
  if (e.kind === "audit") return [e.action === "order_cancel" ? `Sipariş iptal edildi${e.actor ? ` · ${e.actor}` : ""}` : `eSIM e-postası yeniden gönderildi${e.actor ? ` · ${e.actor}` : ""}`, e.action === "order_cancel" ? "bad" : "", e.note];
  return (EVENT[e.kind] || (() => [e.kind]))(e);
};

function EsimQr({ code }) {
  const [src, setSrc] = useState(null);
  useEffect(() => { let on = true; QRCode.toDataURL(code, { margin: 1, width: 300 }).then((u) => on && setSrc(u)).catch(() => {}); return () => { on = false; }; }, [code]);
  return src ? <img src={src} alt="eSIM kurulum QR kodu" /> : null;
}

export function EsimCard({ e, secrets }) {
  const usage = e.data_total_mb ? Math.min(100, (100 * Number(e.data_used_mb || 0)) / e.data_total_mb) : null;
  return (
    <div className="card">
      <div className="card-head"><h3 className="mono">ICCID <Copy text={e.iccid} /></h3><Pill kind="esim" value={e.status} /></div>
      <div className="qrbox">
        {secrets && e.activation_code && <EsimQr code={e.activation_code} />}
        <div style={{ flex: 1, minWidth: 220 }}>
          <KV rows={[
            ["Paket", e.product],
            ["Kullanım", <span key="u">{gb(e.data_used_mb ?? 0)} / {gb(e.data_total_mb)}{usage != null && <span className={`meter${usage > 85 ? " warn" : ""}`} style={{ marginTop: 4 }}><i style={{ width: `${usage}%` }} /></span>}</span>],
            ["Kurulum", dt(e.installed_at)], ["Bitiş", dt(e.expires_at)], ["SM-DP+", e.smdp_address],
            secrets && e.matching_id && ["Etkinleştirme kodu", <Copy key="m" text={e.matching_id} />],
            secrets && e.activation_code && ["LPA", <Copy key="l" text={e.activation_code}><span className="mono" style={{ wordBreak: "break-all" }}>{e.activation_code}</span></Copy>],
          ]} />
          {(e.smdp_address || "").includes(".test.") && <p className="pill warn" style={{ marginTop: 8 }}>Test eSIM — ağa bağlanmaz</p>}
          {!secrets && <p className="note small" style={{ marginTop: 8 }}>QR ve etkinleştirme kodu yalnızca “eSIM yönetimi” yetkisiyle görünür. Müşteri QR kodunu hesabındaki “eSIM'lerim” sayfasında bulur.</p>}
        </div>
      </div>
    </div>
  );
}

export default function OrderDrawer({ id, onClose, onChanged }) {
  const can = useCan(); const confirm = useConfirm();
  const { data, error, loading, reload } = useRpc("admin_order_detail", { p_order: id });
  const [refund, setRefund] = useState(false);
  const changed = () => { reload(); onChanged?.(); };
  const o = data?.order, a = data?.actions || {};

  async function cancel() {
    const r = await confirm({
      title: `${o.order_no} iptal edilsin mi?`, danger: true, confirmLabel: "Siparişi iptal et", reason: true,
      body: <><p>Sipariş “İptal” olur, bekleyen ödeme kapatılır{Number(o.wallet_usd) > 0 ? ` ve cüzdandan alınan ${money(o.wallet_usd)} müşteriye geri yüklenir` : ""}.</p>
        {a.payment_in_progress && <p className="pill warn block">Müşteri son 24 saatte Stripe ödeme sayfasını açmış. Bu arada öderse tahsilat Stripe'ta kalır ve Stripe panelinden iade etmeniz gerekir.</p>}</>,
      check: a.payment_in_progress ? "Riski anladım, yine de iptal et" : undefined,
    });
    if (!r) return;
    if (a.payment_in_progress && !r.checked) return;
    if (await act("admin_order_cancel", { p_order: id, p_reason: r.reason, p_force: !!a.payment_in_progress }, "Sipariş iptal edildi.")) changed();
  }
  async function resend() {
    if (!(await confirm({ title: "eSIM e-postası yeniden gönderilsin mi?", body: "Kurulum bilgileri müşterinin kayıtlı e-posta adresine yeniden gönderilir.", confirmLabel: "E-postayı gönder" }))) return;
    const res = await act("admin_order_resend_esim", { p_order: id });
    if (!res) return;
    window.dispatchEvent(new CustomEvent("ps-toast", { detail: res.queued ? { t: "good", m: "E-posta gönderim kuyruğuna eklendi." } : { t: "bad", m: `E-posta kuyruğa eklenemedi (${res.reason}${res.detail ? `: ${res.detail}` : ""}).` } }));
    reload();
  }

  return (
    <Drawer title={o ? `Sipariş ${o.order_no}` : "Sipariş"} sub={o ? `${dt(o.created_at)} · ${label("channel", o.channel)} · ${o.tenant || ""}` : null} onClose={onClose}
      actions={o && <>
        {a.can_resend && <button className="btn small secondary" onClick={resend}>eSIM e-postasını yeniden gönder</button>}
        {a.can_refund && <button className="btn small secondary" onClick={() => setRefund(true)}>İade et</button>}
        {a.can_cancel && <button className="btn small danger" onClick={cancel}>Siparişi iptal et</button>}
      </>}>
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <div className={loading ? "stale" : ""}>
          <div className="card">
            <div className="card-head"><h3>Özet</h3><Pill kind="order" value={o.status} /></div>
            <KV rows={[
              ["Müşteri", data.customer ? <span key="c"><a href={`/customers?id=${data.customer.id}`}>{data.customer.email || "—"}</a>{data.customer.full_name ? ` · ${data.customer.full_name}` : ""}{data.customer.masked && <span className="pill muted" style={{ marginLeft: 6 }}>maskeli</span>}</span> : "—"],
              ["Liste fiyatı", money(o.gross_usd)],
              Number(o.discount_usd) > 0 && ["İndirim", `−${money(o.discount_usd)}${o.promo_code ? ` (${o.promo_code})` : ""}`],
              ["Ödenecek / ödenen", `${money(o.net_usd)} / ${money(o.paid_usd)}`],
              Number(o.paid_usd) > 0 && ["Ödeme dağılımı", `Kart ${money(o.stripe_usd)} · Cüzdan ${money(o.wallet_usd)}`],
              Number(o.refunded_usd) > 0 && ["İade edilen", money(o.refunded_usd)],
              o.cost_usd != null && ["Maliyet / net kâr", `${money(o.cost_usd)} / ${o.net_profit_usd == null ? "—" : money(o.net_profit_usd)}`],
              ["Ödeme zamanı", dt(o.paid_at)], ["Tamamlanma", dt(o.completed_at)],
              o.legacy_source && ["Kaynak", o.legacy_source],
            ]} />
            {!a.email_outbox && can("esims.manage") && <p className="note small" style={{ marginTop: 8 }}>E-posta altyapısı henüz etkin değil; “yeniden gönder” e-posta kuyruğu (email_outbox) kurulunca görünür.</p>}
          </div>

          <div className="section-title">Ürünler</div>
          <div className="card flush"><div className="table-scroll short"><table>
            <thead><tr><th>Paket</th><th className="r">Veri</th><th className="r">Gün</th><th className="r">Adet</th><th className="r">Birim fiyat</th>{o.cost_usd != null && <th className="r">Birim maliyet</th>}</tr></thead>
            <tbody>{data.items.map((i) => (<tr key={i.id}><td>{i.product || "—"}<span className="sub">{i.destination}</span></td><td className="r">{gb(i.data_mb)}</td><td className="r">{num(i.validity_days)}</td>
              <td className="r">{num(i.quantity)}</td><td className="r">{money(i.unit_price_usd)}</td>{o.cost_usd != null && <td className="r">{money(i.unit_cost_usd)}</td>}</tr>))}</tbody>
          </table></div></div>

          <div className="section-title">Ödemeler</div>
          {data.payments.length ? <div className="card flush"><div className="table-scroll short"><table>
            <thead><tr><th>Zaman</th><th>Yöntem</th><th>Durum</th><th className="r">Tutar</th><th className="r">İade</th><th>Referans</th></tr></thead>
            <tbody>{data.payments.map((p) => (<tr key={p.id}><td className="nowrap">{dt(p.created_at)}</td><td>{label("provider", p.provider)}{p.livemode === "false" && <span className="sub">Stripe test modu</span>}</td>
              <td><Pill kind="payment" value={p.status} /></td><td className="r">{money(p.amount_usd)}</td><td className="r">{Number(p.refunded_usd) > 0 ? money(p.refunded_usd) : "—"}</td>
              <td className="mono">{p.provider_ref ? <Copy text={p.provider_ref}>{p.provider_ref.slice(0, 18)}…</Copy> : "—"}</td></tr>))}</tbody>
          </table></div></div> : <p className="note">Ödeme kaydı yok.</p>}

          <div className="section-title">eSIM</div>
          {data.esims.length ? data.esims.map((e, i) => <EsimCard key={e.iccid || i} e={e} secrets={data.secrets_visible} />) : <p className="note">Bu sipariş için eSIM üretilmedi.</p>}

          {data.refunds.length > 0 && <>
            <div className="section-title">İadeler</div>
            <div className="card flush"><div className="table-scroll short"><table>
              <thead><tr><th>Zaman</th><th>Yöntem</th><th>Durum</th><th className="r">Tutar</th><th>Gerekçe</th></tr></thead>
              <tbody>{data.refunds.map((r) => (<tr key={r.id}><td className="nowrap">{dt(r.created_at)}<span className="sub">{r.requested_by}</span></td><td>{label("method", r.method)}</td>
                <td><Pill kind="refund" value={r.status} tone={r.status === "pending" ? "warn" : undefined} />{r.error && <span className="sub">{r.error}</span>}</td>
                <td className="r">{money(r.amount_usd)}{Number(r.clawback_usd) > 0 && <span className="sub">cashback −{money(r.clawback_usd)}</span>}</td><td className="note">{r.reason}</td></tr>))}</tbody>
            </table></div></div></>}

          <div className="section-title">Zaman çizelgesi</div>
          <div className="card"><ol className="timeline">{data.timeline.map((e, i) => { const [text, tone, extra] = describe(e);
            return <li key={i} className={tone || ""}><time>{dt(e.at)}</time>{text}{extra && <span className="sub" style={{ display: "block", color: "var(--muted)", fontSize: 12 }}>{extra}</span>}</li>; })}</ol></div>
        </div>
      )}
      {refund && o && <RefundDialog order={{ id, order_no: o.order_no, refundable_usd: a.refundable_usd, card_refundable_usd: a.card_refundable_usd }} onClose={() => setRefund(false)} onDone={changed} />}
    </Drawer>
  );
}
