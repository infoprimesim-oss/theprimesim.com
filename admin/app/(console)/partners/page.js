"use client";
import { useState } from "react";
import { Gate, PageHead, useCan } from "../../../components/Console";
import ExportButtons from "../../../components/ExportButtons";
import { DataState, DateRange, Modal, Pill, Tabs, label, money, num, pct, d, presetRange, useRpc, useConfirm, act } from "../../../components/ui";

const EMPTY = { name: "", slug: "", type: "reseller", market: "balkans", country: "", share: 25, email: "" };
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const month = (v) => `${MONTHS[Number(String(v).slice(5, 7)) - 1]} ${String(v).slice(0, 4)}`;
const slugify = (s) => s.toLowerCase().replace(/ç/g, "c").replace(/ğ/g, "g").replace(/[ıi̇]/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const P_COLS = [{ key: "name", label: "Partner" }, { key: "slug", label: "Kod" }, { key: "type_tr", label: "Tür" }, { key: "market", label: "Pazar" }, { key: "country", label: "Ülke" },
  { key: "partner_share_pct", label: "Pay oranı", format: "percent" }, { key: "units", label: "Adet", format: "number" }, { key: "gross_usd", label: "Gelir", format: "money" },
  { key: "net_profit_usd", label: "Net kâr", format: "money" }, { key: "payout_usd", label: "Hak ediş", format: "money" }, { key: "contact_email", label: "İletişim" }];
const S_COLS = [{ key: "month_tr", label: "Ay" }, { key: "tenant", label: "Partner" }, { key: "transactions", label: "İşlem", format: "number" }, { key: "units", label: "Adet", format: "number" },
  { key: "gross_usd", label: "Gelir", format: "money" }, { key: "cost_usd", label: "Maliyet", format: "money" }, { key: "fees_usd", label: "Ücretler", format: "money" },
  { key: "net_profit_usd", label: "Net kâr", format: "money" }, { key: "partner_payout_usd", label: "Partner hak edişi", format: "money" }, { key: "primesim_profit_usd", label: "PrimeSIM kârı", format: "money" },
  { key: "net_margin_pct", label: "Net marj", format: "percent" }];

export default function Page() { return <Gate perms={["partners.view", "partners.edit", "settlement.view"]}><Partners /></Gate>; }

function Partners() {
  const can = useCan(); const confirm = useConfirm();
  const [tab, setTab] = useState("list");
  const [archived, setArchived] = useState(false);
  const [edit, setEdit] = useState(null);
  const list = useRpc("admin_partners_list", { p_include_archived: archived });
  const rows = (list.data || []).map((t) => ({ ...t, type_tr: label("tenant", t.type) }));
  const money_ = rows.some((r) => r.gross_usd != null);

  async function archive(t) {
    const on = !t.archived_at;
    if (!(await confirm({ title: on ? `${t.name} arşivlensin mi?` : `${t.name} geri alınsın mı?`, danger: on, confirmLabel: on ? "Arşivle" : "Geri al",
      body: on ? "Partner listelerden ve seçicilerden kalkar. Satış geçmişi ve hak ediş kayıtları silinmez; istediğiniz zaman geri alabilirsiniz." : "Partner yeniden listelerde görünür." }))) return;
    if (await act("admin_partner_set_archived", { p_tenant: t.id, p_archived: on }, on ? "Partner arşivlendi." : "Partner geri alındı.")) list.reload();
  }
  return (
    <>
      <PageHead title="Partnerler ve hak ediş" sub="Varsayılan anlaşma: net kârın %75'i PrimeSIM, %25'i partner. Oran partner bazında değiştirilebilir."
        actions={tab === "list" && <>
          <ExportButtons filename="partnerler" title="Partnerler" columns={money_ ? P_COLS : P_COLS.filter((c) => !["units", "gross_usd", "net_profit_usd", "payout_usd"].includes(c.key))} rows={rows} report="partners" disabled={!rows.length} />
          {can("partners.edit") && <button className="btn" onClick={() => setEdit({ ...EMPTY })}>Partner ekle</button>}</>} />
      <Tabs tabs={[["list", "Partnerler"], can("settlement.view") && ["settlement", "Aylık hak ediş"]].filter(Boolean)} value={tab} onChange={setTab} />
      {tab === "list" ? (
        <div className="card flush">
          <div className="card-head"><h3>{num(rows.length)} partner</h3><label className="check" style={{ margin: 0 }}><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />Arşivlenenleri göster</label></div>
          <DataState loading={list.loading} error={list.error} empty={!rows.length} onRetry={list.reload} emptyTitle="Henüz partner yok">
            <div className="table-scroll"><table>
              <thead><tr><th>Partner</th><th>Kod</th><th>Tür / pazar</th><th className="r">Pay</th>{money_ && <><th className="r">Adet</th><th className="r">Net kâr</th><th className="r">Hak ediş</th></>}<th>Son satış</th><th></th></tr></thead>
              <tbody>{rows.map((t) => (
                <tr key={t.id} style={{ opacity: t.archived_at ? 0.55 : 1 }}>
                  <td><b>{t.name}</b>{t.archived_at && <span className="pill muted" style={{ marginLeft: 6 }}>arşiv</span>}<span className="sub">{t.contact_email}{t.users > 0 ? ` · ${t.users} portal kullanıcısı` : ""}</span></td>
                  <td><code>{t.slug}</code></td><td>{t.type_tr}<span className="sub">{t.market}{t.country ? ` · ${t.country}` : ""}</span></td>
                  <td className="r">{t.type === "house" ? "—" : pct(t.partner_share_pct)}</td>
                  {money_ && <><td className="r">{num(t.units)}</td><td className="r">{money(t.net_profit_usd)}</td><td className="r">{money(t.payout_usd)}</td></>}
                  <td className="nowrap">{d(t.last_sale)}</td>
                  <td className="nowrap">{can("partners.edit") && t.type !== "house" && <span className="btnrow">
                    <button className="btn small secondary" onClick={() => setEdit({ name: t.name, slug: t.slug, type: t.type, market: t.market || "global", country: t.country || "", share: Number(t.partner_share_pct), email: t.contact_email || "", existing: true })}>Düzenle</button>
                    <button className="btn small secondary" onClick={() => archive(t)}>{t.archived_at ? "Geri al" : "Arşivle"}</button></span>}</td>
                </tr>))}</tbody>
            </table></div>
          </DataState>
        </div>
      ) : <Settlement partners={rows} />}
      {edit && <PartnerForm value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); list.reload(); }} />}
    </>
  );
}

function PartnerForm({ value, onClose, onSaved }) {
  const [f, setF] = useState(value); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault(); setBusy(true);
    const ok = await act("admin_upsert_partner", { p_name: f.name.trim(), p_slug: f.slug || slugify(f.name), p_type: f.type, p_market: f.market,
      p_country: f.country ? f.country.toUpperCase() : null, p_share: Number(f.share), p_email: f.email || null }, "Partner kaydedildi.");
    setBusy(false); if (ok) onSaved();
  }
  return (
    <Modal title={f.existing ? `Partneri düzenle: ${value.name}` : "Partner ekle"} onClose={onClose} wide>
      <form onSubmit={save}>
        <div className="formgrid">
          <div><label htmlFor="p-name">Firma adı</label><input id="p-name" className="input" required minLength={2} value={f.name} onChange={set("name")} /></div>
          <div><label htmlFor="p-slug">Kod (toplu satış dosyasındaki partner_slug)</label><input id="p-slug" className="input" pattern="[a-z0-9][a-z0-9-]{1,48}" disabled={f.existing} value={f.slug} onChange={set("slug")} placeholder={slugify(f.name) || "ör. balkan-telecom"} /></div>
          <div><label htmlFor="p-type">Tür</label><select id="p-type" className="input" value={f.type} onChange={set("type")}>
            {["reseller", "white_label", "api", "affiliate", "enterprise"].map((t) => <option key={t} value={t}>{label("tenant", t)}</option>)}</select></div>
          <div><label htmlFor="p-market">Pazar</label><select id="p-market" className="input" value={f.market} onChange={set("market")}>
            <option value="balkans">Balkanlar</option><option value="uae">Dubai / BAE</option><option value="turkey">Türkiye</option><option value="mena">MENA</option><option value="global">Global</option></select></div>
          <div><label htmlFor="p-country">Ülke kodu (ISO, ör. RS, AE)</label><input id="p-country" className="input" maxLength={2} pattern="[A-Za-z]{2}" value={f.country} onChange={set("country")} /></div>
          <div><label htmlFor="p-share">Partner payı (net kârın %'si)</label><input id="p-share" className="input" type="number" min="0" max="100" step="0.5" required value={f.share} onChange={set("share")} /></div>
          <div><label htmlFor="p-email">İletişim e-postası</label><input id="p-email" className="input" type="email" value={f.email} onChange={set("email")} /></div>
        </div>
        {f.existing && <p className="note small" style={{ marginTop: 8 }}>Kod değiştirilemez: toplu satış dosyaları ve promosyon kodları bu koda bağlıdır.</p>}
        <div className="modal-foot"><button type="button" className="btn secondary" onClick={onClose}>Vazgeç</button><button className="btn" disabled={busy}>{busy ? "Kaydediliyor…" : "Partneri kaydet"}</button></div>
      </form>
    </Modal>
  );
}

function Settlement({ partners }) {
  const [range, setRange] = useState(presetRange("year"));
  const [tenant, setTenant] = useState("");
  const { data, error, loading, reload } = useRpc("admin_report_settlement", { p_from: range.from, p_to: range.to, p_tenant: tenant || null });
  const rows = (data?.rows || []).map((r) => ({ ...r, month_tr: month(r.month) })), t = data?.totals || {};
  const name = partners.find((p) => p.id === tenant)?.name;
  return (
    <>
      <div className="filters">
        <DateRange value={range} onChange={setRange} />
        <div><label htmlFor="s-tn">Partner</label><select id="s-tn" className="input" value={tenant} onChange={(e) => setTenant(e.target.value)}><option value="">Tümü</option>
          {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <ExportButtons filename={name ? `hak-edis-${name}` : "hak-edis"} title={name ? `Hak ediş ekstresi — ${name}` : "Partner hak edişi (aylık)"} columns={S_COLS} rows={rows} report="settlement" disabled={!rows.length}
          meta={{ filters: { Dönem: data ? `${d(data.from)} – ${d(data.to)}` : "", Partner: name }, totals: t, note: "Hak ediş = net kâr × partner pay oranı. Aylar tam ay olarak hesaplanır." }} />
      </div>
      <div className="kpis">
        <div className="card kpi"><div className="label">Gelir</div><div className="value">{money(t.gross_usd)}</div><div className="sub">{num(t.units)} adet</div></div>
        <div className="card kpi"><div className="label">Net kâr</div><div className="value">{money(t.net_profit_usd)}</div></div>
        <div className="card kpi"><div className="label">Partner hak edişi</div><div className="value">{money(t.partner_payout_usd)}</div></div>
        <div className="card kpi"><div className="label">PrimeSIM kârı</div><div className="value">{money(t.primesim_profit_usd)}</div></div>
      </div>
      <div className="card flush">
        <DataState loading={loading} error={error} empty={!rows.length} onRetry={reload} emptyTitle="Bu dönemde satış yok">
          <div className="table-scroll"><table>
            <thead><tr><th>Ay</th><th>Partner</th><th className="r">Adet</th><th className="r">Gelir</th><th className="r">Maliyet</th><th className="r">Ücretler</th><th className="r">Net kâr</th><th className="r">Partner</th><th className="r">PrimeSIM</th><th className="r">Marj</th></tr></thead>
            <tbody>{rows.map((r) => (<tr key={r.month + r.tenant_id}><td className="nowrap">{r.month_tr}</td><td>{r.tenant}<span className="sub">{label("tenant", r.tenant_type)}</span></td><td className="r">{num(r.units)}</td>
              <td className="r">{money(r.gross_usd)}</td><td className="r">{money(r.cost_usd)}</td><td className="r">{money(r.fees_usd)}</td><td className="r">{money(r.net_profit_usd)}</td>
              <td className="r"><b>{money(r.partner_payout_usd)}</b></td><td className="r">{money(r.primesim_profit_usd)}</td><td className="r">{pct(r.net_margin_pct)}</td></tr>))}</tbody>
            <tfoot><tr><td>Toplam</td><td></td><td className="r">{num(t.units)}</td><td className="r">{money(t.gross_usd)}</td><td className="r">{money(t.cost_usd)}</td><td className="r">{money(t.fees_usd)}</td>
              <td className="r">{money(t.net_profit_usd)}</td><td className="r">{money(t.partner_payout_usd)}</td><td className="r">{money(t.primesim_profit_usd)}</td><td></td></tr></tfoot>
          </table></div>
        </DataState>
      </div>
    </>
  );
}
