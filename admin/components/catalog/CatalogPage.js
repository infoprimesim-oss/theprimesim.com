"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { money, num, dt } from "../../lib/supabase";
import { exportTable } from "../../lib/export";
import { PageHead, Msg, useCan } from "../Console";
import { rpc, listAll, gb, pct, nameOf, lowMargin, TYPE_LABEL, STATUS } from "./api";
import { countryTr } from "./countries";
import { PlanFlags, Thumb, SortTh } from "./ui";
import ProductDrawer from "./ProductDrawer";
import { BulkPriceModal, PriceHistoryModal, ReasonModal, skipText } from "./Modals";

const EMPTY = { q: "", active: "", coverage: "", region: "", supplier: "", featured: "", flag: "" };
const SORT_KEYS = { name: "name", data: "data", validity: "validity", cost: "cost", price: "price", margin: "margin", status: "status", updated: "updated" };

export default function CatalogPage() {
  const can = useCan();
  const canEdit = can("catalog.edit"), canPrice = can("pricing.edit");
  const [meta, setMeta] = useState(null);
  const [f, setF] = useState(EMPTY);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState({ key: "name", desc: false });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(50);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const [drawer, setDrawer] = useState(null);         // { product | null }
  const [bulk, setBulk] = useState(false);
  const [hist, setHist] = useState(null);
  const [ask, setAsk] = useState(null);               // { op, ids, label }
  const [edit, setEdit] = useState(null);             // inline price { id, value }
  const [exporting, setExporting] = useState(false);
  const seq = useRef(0);

  const filters = useMemo(() => {
    const x = { sort: (sort.desc ? "-" : "") + (SORT_KEYS[sort.key] || "name") };
    if (f.q) x.q = f.q;
    if (f.active) x.active = f.active;
    if (f.coverage) x.coverage = f.coverage;
    if (f.region) x.region = f.region;
    if (f.supplier) x.supplier = f.supplier;
    if (f.featured) x.featured = true;
    if (f.flag === "low_margin") x.low_margin = true;
    if (f.flag === "no_image") x.no_image = true;
    if (f.flag === "no_price") x.no_price = true;
    return x;
  }, [f, sort]);

  const loadMeta = useCallback(() => rpc("admin_catalog_stats").then(setMeta).catch((e) => setMsg({ t: "bad", m: e.message })), []);
  const load = useCallback(async () => {
    const my = ++seq.current; setLoading(true);
    try {
      const d = await rpc("admin_catalog_list", { p_filters: { ...filters, page, page_size: size } });
      if (my !== seq.current) return;
      setData(d); if (d.page > d.pages) setPage(d.pages);
    } catch (e) { if (my === seq.current) setMsg({ t: "bad", m: e.message }); }
    if (my === seq.current) setLoading(false);
  }, [filters, page, size]);
  useEffect(() => { loadMeta(); }, [loadMeta]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setTimeout(() => { setF((x) => (x.q === q.trim() ? x : { ...x, q: q.trim() })); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const refresh = () => { load(); loadMeta(); };
  const setFilter = (patch) => { setF((x) => ({ ...x, ...patch })); setPage(1); };
  const rows = data?.rows || [];
  const pageIds = rows.map((r) => r.id);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => sel.has(id));
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const togglePage = () => setSel((s) => { const n = new Set(s); pageIds.forEach((id) => (allOnPage ? n.delete(id) : n.add(id))); return n; });
  const ids = [...sel];

  async function selectAllFiltered() {
    try { const d = await rpc("admin_catalog_list", { p_filters: { ...filters, ids_only: true } }); setSel(new Set(d.ids)); }
    catch (e) { setMsg({ t: "bad", m: e.message }); }
  }
  const summary = (res, verb) => {
    const why = {}; (res.skipped || []).forEach((s) => { why[s.reason] = (why[s.reason] || 0) + 1; });
    const sk = Object.entries(why).map(([k, n]) => `${n} ${skipText(k)}`).join(", ");
    return { t: res.changed ? (sk ? "warn" : "good") : "warn", m: `${res.changed} paket ${verb}.${sk ? ` Atlanan: ${sk}.` : ""}${res.low_margin ? ` Dikkat: ${res.low_margin} paket düşük marjlı.` : ""}` };
  };
  async function runState(op, list, reason) {
    const res = op === "archive" || op === "restore"
      ? await rpc("admin_product_archive", { p_ids: list, p_archive: op === "archive", p_reason: reason })
      : await rpc("admin_product_bulk_set_active", { p_ids: list, p_active: op === "activate", p_reason: reason });
    setMsg(summary(res, { activate: "aktifleştirildi", deactivate: "pasifleştirildi", archive: "arşivlendi", restore: "arşivden geri alındı" }[op]));
    setAsk(null); setDrawer(null); setSel(new Set()); refresh();
  }
  async function quickToggle(r) {
    setMsg(null);
    try {
      const res = await rpc("admin_product_set_active", { p_id: r.id, p_active: !r.is_active, p_reason: null });
      if (res.low_margin) setMsg({ t: "warn", m: `${r.name} aktifleştirildi; satış fiyatı maliyet + %20 eşiğinin altında.` });
      refresh();
    } catch (e) { setMsg({ t: "bad", m: e.message }); }
  }
  async function duplicate(p) {
    setMsg(null);
    try {
      const res = await rpc("admin_product_duplicate", { p_id: p.id });
      setMsg({ t: "good", m: `Kopya oluşturuldu (pasif): ${res.product.name}. Adını ve SKU'sunu düzenleyip aktifleştirin.` });
      setDrawer({ product: res.product }); refresh();
    } catch (e) { setMsg({ t: "bad", m: e.message }); }
  }
  async function savePrice(r) {
    const v = Number(String(edit.value).replace(",", "."));
    if (!edit.value || Number.isNaN(v) || v <= 0) return setMsg({ t: "bad", m: "Geçerli bir fiyat girin." });
    if (v === Number(r.retail_price_usd)) return setEdit(null);
    if (lowMargin(v, r.cost_usd) && !confirm(`${money(v)} fiyatı ${v < Number(r.cost_usd) ? "maliyetin altında (zararına satış)" : "maliyet + %20 eşiğinin altında"}. Maliyet: ${money(r.cost_usd)}. Yine de kaydedilsin mi?`)) return;
    try {
      await rpc("admin_product_bulk_price", { p_ids: [r.id], p_mode: "set", p_value: v, p_reason: "Satır içi fiyat düzenleme" });
      setEdit(null); setMsg({ t: "good", m: `${r.name}: ${money(r.retail_price_usd)} → ${money(v)}` }); refresh();
    } catch (e) { setMsg({ t: "bad", m: e.message }); }
  }
  async function doExport(format) {
    setExporting(true); setMsg(null);
    try {
      const all = await listAll(filters);
      const regionName = (k) => nameOf(meta?.regions.find((r) => r.key === k)?.names, k || "");
      const columns = [{ key: "name", label: "Paket" }, { key: "sku", label: "SKU" }, { key: "type", label: "Tür" }, { key: "region", label: "Bölge" },
        { key: "countries", label: "Ülkeler" }, { key: "data", label: "Veri" }, { key: "validity_days", label: "Gün" }, { key: "network_speed", label: "Hız" },
        ...(canPrice ? [{ key: "cost_usd", label: "Maliyet (USD)" }] : []), { key: "retail_price_usd", label: "Fiyat (USD)" },
        ...(canPrice ? [{ key: "margin_pct", label: "Marj %" }] : []), { key: "status", label: "Durum" }, { key: "supplier", label: "Tedarikçi" }, { key: "updated", label: "Güncelleme" }];
      await exportTable({ filename: `paket-katalogu-${new Date().toISOString().slice(0, 10)}`, title: "PrimeSIM paket kataloğu", columns, format,
        rows: all.map((r) => ({ ...r, type: TYPE_LABEL[r.plan_type] || "", region: regionName(r.region_key), countries: (r.countries || []).join(", "), data: gb(r.data_mb),
          status: STATUS[r.status]?.[0] || r.status, supplier: r.supplier_name || r.supplier_code || "", updated: r.updated_at ? dt(r.updated_at) : "" })) });
    } catch (e) { setMsg({ t: "bad", m: e.message }); }
    setExporting(false);
  }

  const cols = 8 + (canEdit || canPrice ? 1 : 0) + (canPrice ? 2 : 0);
  return (
    <>
      <PageHead title="Paket kataloğu" sub="eSIM paketlerini ekleyin, düzenleyin, fiyatlayın ve arşivleyin. Her değişiklik denetim kaydına, her fiyat değişikliği fiyat geçmişine yazılır."
        actions={<>
          <button className="btn secondary" disabled={exporting || !data?.total} onClick={() => doExport("xlsx")}>Excel</button>
          <button className="btn secondary" disabled={exporting || !data?.total} onClick={() => doExport("pdf")}>PDF</button>
          {canEdit && <button className="btn" disabled={!meta} onClick={() => setDrawer({ product: null })}>Yeni paket</button>}
        </>} />
      <Msg m={msg} />
      <div className="kpis ct-kpis" style={{ marginTop: msg ? 12 : 0 }}>
        <div className="card kpi"><div className="label">Aktif paket</div><div className="value">{num(meta?.active)}</div><div className="sub">{num(meta?.countries)} ülkede satışta</div></div>
        <div className="card kpi"><div className="label">Pasif</div><div className="value">{num(meta?.inactive)}</div><div className="sub">{num(meta?.no_price)} fiyatsız taslak</div></div>
        <div className="card kpi"><div className="label">Arşiv</div><div className="value">{num(meta?.archived)}</div><div className="sub">silinmez, geri alınabilir</div></div>
        <div className="card kpi"><div className="label">Görselsiz aktif</div><div className="value">{num(meta?.no_image)}</div><div className="sub">{num(meta?.featured)} öne çıkan</div></div>
        {canPrice && <div className={`card kpi${meta?.low_margin ? " alert" : ""}`}><div className="label">Düşük marj</div><div className="value">{num(meta?.low_margin)}</div><div className="sub">fiyat &lt; maliyet × 1,2</div></div>}
      </div>

      <div className="card">
        <div className="ct-filters">
          <div><label htmlFor="ct-q">Ara</label><input id="ct-q" className="input" type="search" placeholder="Paket adı, SKU, ülke kodu (TR), etiket" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div><label htmlFor="ct-f-status">Durum</label>
            <select id="ct-f-status" className="input" value={f.active} onChange={(e) => setFilter({ active: e.target.value })}>
              <option value="">Aktif + pasif</option><option value="active">Aktif</option><option value="inactive">Pasif</option><option value="archived">Arşiv</option><option value="all">Tümü (arşiv dahil)</option></select></div>
          <div><label htmlFor="ct-f-type">Tür</label>
            <select id="ct-f-type" className="input" value={f.coverage} onChange={(e) => setFilter({ coverage: e.target.value })}>
              <option value="">Tümü</option><option value="local">Yerel</option><option value="regional">Bölgesel</option><option value="global">Global</option></select></div>
          <div><label htmlFor="ct-f-region">Bölge</label>
            <select id="ct-f-region" className="input" value={f.region} onChange={(e) => setFilter({ region: e.target.value })}>
              <option value="">Tümü</option>{(meta?.regions || []).map((r) => <option key={r.key} value={r.key}>{nameOf(r.names, r.key)} ({r.products})</option>)}</select></div>
          <div><label htmlFor="ct-f-sup">Tedarikçi</label>
            <select id="ct-f-sup" className="input" value={f.supplier} onChange={(e) => setFilter({ supplier: e.target.value })}>
              <option value="">Tümü</option>{(meta?.suppliers || []).map((s) => <option key={s.id} value={s.id}>{s.name || s.code} ({s.products})</option>)}</select></div>
          <div><label htmlFor="ct-f-flag">Kontrol</label>
            <select id="ct-f-flag" className="input" value={f.flag} onChange={(e) => setFilter({ flag: e.target.value })}>
              <option value="">—</option>{canPrice && <option value="low_margin">Düşük marj</option>}<option value="no_image">Görselsiz</option><option value="no_price">Fiyatsız</option></select></div>
          <div><label className="check" style={{ marginBottom: 9 }}><input type="checkbox" checked={!!f.featured} onChange={(e) => setFilter({ featured: e.target.checked ? "1" : "" })} />Öne çıkan</label></div>
        </div>
        <div className="toolbar" style={{ marginBottom: 8 }}>
          <span className="note" aria-live="polite">{loading ? "Yükleniyor…" : `${num(data?.total)} paket`}</span>
          {(JSON.stringify(f) !== JSON.stringify(EMPTY) || q) && <button className="ct-link" onClick={() => { setQ(""); setF(EMPTY); setPage(1); }}>Filtreleri temizle</button>}
        </div>

        {sel.size > 0 && (
          <div className="ct-bulk" role="region" aria-label="Toplu işlemler">
            <b>{num(sel.size)} paket seçili</b>
            {data && sel.size < data.total && <button className="ct-link" onClick={selectAllFiltered}>Filtredeki {num(Math.min(data.total, 5000))} paketin tümünü seç</button>}
            <span style={{ flex: 1 }} />
            {canEdit && <button className="btn small secondary" onClick={() => setAsk({ op: "activate", ids })}>Aktifleştir</button>}
            {canEdit && <button className="btn small secondary" onClick={() => setAsk({ op: "deactivate", ids })}>Pasifleştir</button>}
            {canPrice && <button className="btn small" onClick={() => setBulk(true)}>Toplu fiyat</button>}
            {canEdit && <button className="btn small danger" onClick={() => setAsk({ op: "archive", ids })}>Arşivle</button>}
            <button className="ct-link" onClick={() => setSel(new Set())}>Seçimi temizle</button>
          </div>
        )}

        <div className="table-wrap">
          <table className="ct-table">
            <thead><tr>
              {(canEdit || canPrice) && <th style={{ width: 28 }}><input type="checkbox" className="ct-check" aria-label="Sayfadaki tüm paketleri seç" checked={allOnPage} onChange={togglePage} /></th>}
              <SortTh id="name" sort={sort} onSort={setSort}>Paket</SortTh><th>Kapsam</th>
              <SortTh id="data" sort={sort} onSort={setSort} className="r">Veri</SortTh><SortTh id="validity" sort={sort} onSort={setSort} className="r">Gün</SortTh>
              {canPrice && <SortTh id="cost" sort={sort} onSort={setSort} className="r">Maliyet</SortTh>}
              <SortTh id="price" sort={sort} onSort={setSort} className="r">Fiyat</SortTh>
              {canPrice && <SortTh id="margin" sort={sort} onSort={setSort} className="r">Marj</SortTh>}
              <SortTh id="status" sort={sort} onSort={setSort}>Durum</SortTh><SortTh id="updated" sort={sort} onSort={setSort}>Güncelleme</SortTh><th><span className="ct-sr">İşlemler</span></th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={`${sel.has(r.id) ? "sel" : ""}${r.status !== "active" ? " ct-off" : ""}`}>
                  {(canEdit || canPrice) && <td><input type="checkbox" className="ct-check" aria-label={`${r.name} seç`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td>}
                  <td><div className="ct-name"><Thumb url={r.image_url} />
                    <div><b>{r.name}</b><span className="note small mono">{r.sku || "—"}</span>{r.is_featured && <span className="pill" style={{ marginLeft: 6 }}>Öne çıkan</span>}</div></div></td>
                  <td><span className="pill muted">{TYPE_LABEL[r.plan_type] || "—"}</span> <PlanFlags planType={r.plan_type} countries={r.countries} /></td>
                  <td className="r">{gb(r.data_mb)}{r.data_mb == null && r.fair_use_gb ? <div className="note small">FUP {r.fair_use_gb} GB</div> : null}</td>
                  <td className="r">{r.validity_days}</td>
                  {canPrice && <td className="r">{money(r.cost_usd)}{r.cost_is_estimate && <span className="note small" title="Tahmini maliyet"> ~</span>}</td>}
                  <td className="r">
                    {edit?.id === r.id ? (
                      <span className="ct-price-edit">
                        <input className="input" autoFocus inputMode="decimal" aria-label={`${r.name} yeni fiyat`} value={edit.value}
                          onChange={(e) => setEdit({ id: r.id, value: e.target.value.replace(/[^0-9.,]/g, "") })}
                          onKeyDown={(e) => { if (e.key === "Enter") savePrice(r); if (e.key === "Escape") setEdit(null); }} />
                        <button className="btn small" onClick={() => savePrice(r)}>Kaydet</button>
                        <button className="ct-link" onClick={() => setEdit(null)}>Vazgeç</button>
                      </span>
                    ) : canPrice && !r.archived_at ? (
                      <button className="ct-price-btn" title="Fiyatı düzenle" onClick={() => setEdit({ id: r.id, value: r.retail_price_usd == null ? "" : String(r.retail_price_usd) })}><b>{money(r.retail_price_usd)}</b></button>
                    ) : <b>{money(r.retail_price_usd)}</b>}
                  </td>
                  {canPrice && <td className="r">{pct(r.margin_pct)}{r.below_cost ? <div><span className="pill bad">Zararına</span></div> : r.low_margin ? <div><span className="pill warn">Düşük</span></div> : null}</td>}
                  <td><span className={`pill ${STATUS[r.status]?.[1] || "muted"}`}>{STATUS[r.status]?.[0] || r.status}</span></td>
                  <td className="note small" style={{ whiteSpace: "nowrap" }}>{r.updated_at ? dt(r.updated_at) : "—"}{r.updated_by_email && <div>{r.updated_by_email}</div>}</td>
                  <td className="ct-actions">
                    <button className="ct-link" onClick={() => setDrawer({ product: r })}>{canEdit && !r.archived_at ? "Düzenle" : "Görüntüle"}</button>
                    {canEdit && !r.archived_at && <><span className="ct-sep">·</span><button className="ct-link" onClick={() => quickToggle(r)}>{r.is_active ? "Pasifleştir" : "Aktifleştir"}</button></>}
                    <span className="ct-sep">·</span><button className="ct-link" onClick={() => setHist(r)}>Geçmiş</button>
                    {canEdit && <><span className="ct-sep">·</span><button className="ct-link" onClick={() => duplicate(r)}>Kopyala</button>
                      <span className="ct-sep">·</span><button className={`ct-link${r.archived_at ? "" : " danger"}`} onClick={() => setAsk({ op: r.archived_at ? "restore" : "archive", ids: [r.id], label: r.name })}>{r.archived_at ? "Geri al" : "Arşivle"}</button></>}
                  </td>
                </tr>
              ))}
              {!loading && !rows.length && <tr><td colSpan={cols + 2} className="note" style={{ textAlign: "center", padding: 28 }}>Bu filtrelerle paket bulunamadı.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="ct-pager">
          <div className="grp"><label htmlFor="ct-size" style={{ margin: 0 }}>Sayfa başına</label>
            <select id="ct-size" className="input" style={{ width: 80 }} value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }}>{[25, 50, 100, 200].map((n) => <option key={n}>{n}</option>)}</select></div>
          <div className="grp">
            <button className="btn small secondary" disabled={page <= 1 || loading} onClick={() => setPage(1)}>İlk</button>
            <button className="btn small secondary" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Önceki</button>
            <span className="note">Sayfa {data?.page || 1} / {data?.pages || 1}</span>
            <button className="btn small secondary" disabled={!data || page >= data.pages || loading} onClick={() => setPage(page + 1)}>Sonraki</button>
            <button className="btn small secondary" disabled={!data || page >= data.pages || loading} onClick={() => setPage(data.pages)}>Son</button>
          </div>
        </div>
      </div>

      {drawer && meta && <ProductDrawer key={drawer.product?.id || "new"} product={drawer.product} meta={meta} canEdit={canEdit} canPrice={canPrice}
        onClose={() => setDrawer(null)} onHistory={setHist} onDuplicate={duplicate}
        onArchive={(p, archive) => setAsk({ op: archive ? "archive" : "restore", ids: [p.id], label: p.name })}
        onSaved={(res, created) => {
          const w = res.warnings || [];
          setMsg({ t: w.length ? "warn" : "good", m: `${res.product.name} ${created ? "oluşturuldu" : "kaydedildi"}${created && !res.product.is_active ? " (pasif)" : ""}.${w.includes("below_cost") ? " Uyarı: satış fiyatı maliyetin altında." : w.includes("low_margin") ? " Uyarı: fiyat maliyet + %20 eşiğinin altında." : ""}` });
          setDrawer(null); refresh();
        }} />}
      {bulk && <BulkPriceModal ids={ids} onClose={() => setBulk(false)} onDone={(res) => {
        setBulk(false); setSel(new Set());
        setMsg({ t: res.low_margin + res.below_cost ? "warn" : "good", m: `${res.changed} paketin fiyatı güncellendi${res.skipped ? `, ${res.skipped} atlandı` : ""}.${res.below_cost ? ` ${res.below_cost} paket maliyetin altında.` : ""}${res.low_margin ? ` ${res.low_margin} paket düşük marjlı.` : ""}` });
        refresh();
      }} />}
      {hist && <PriceHistoryModal product={hist} onClose={() => setHist(null)} />}
      {ask && <ReasonModal onClose={() => setAsk(null)} onConfirm={(reason) => runState(ask.op, ask.ids, reason)}
        danger={ask.op === "archive"} requireReason={ask.op === "archive"}
        title={{ activate: "Paketleri aktifleştir", deactivate: "Paketleri pasifleştir", archive: "Arşivle", restore: "Arşivden geri al" }[ask.op]}
        confirmLabel={{ activate: "Aktifleştir", deactivate: "Pasifleştir", archive: "Arşivle", restore: "Geri al" }[ask.op]}
        text={{
          activate: `${ask.ids.length} paket vitrinde satışa açılacak. Fiyatı olmayan ya da arşivdeki paketler atlanır.`,
          deactivate: `${ask.ids.length} paket vitrinden kaldırılacak (satılamaz). Mevcut siparişler ve eSIM'ler etkilenmez.`,
          archive: `${ask.label || `${ask.ids.length} paket`} arşive alınacak: vitrinden kalkar, listede yalnızca “Arşiv” filtresinde görünür. Kayıt silinmez; mevcut siparişler ve eSIM'ler etkilenmez.`,
          restore: `${ask.label || `${ask.ids.length} paket`} arşivden geri alınacak. Pasif olarak döner; satışa açmak için ayrıca aktifleştirin.`,
        }[ask.op]} />}
    </>
  );
}
