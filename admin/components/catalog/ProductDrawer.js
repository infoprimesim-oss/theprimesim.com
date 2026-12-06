"use client";
import { useMemo, useState } from "react";
import { money } from "../../lib/supabase";
import { rpc, LANGS, TYPE_LABEL, TYPE_COVERAGE, NETWORKS, nameOf, lowMargin, marginPct, pct } from "./api";
import { countryEn, countryRegion } from "./countries";
import { Overlay, CountryPicker, ImageUpload, LangText } from "./ui";

const autoName = (f, regions) => {
  const dest = f.destination?.trim() || (f.plan_type === "local" ? (f.countries[0] ? countryEn(f.countries[0]) : "")
    : f.plan_type === "global" ? "Global" : regions.find((r) => r.key === f.region_key)?.names?.en || "");
  const data = f.unlimited ? "Unlimited" : f.data_value ? `${f.data_value} ${f.data_unit}` : "";
  return [dest, data, f.validity_days ? `${f.validity_days} days` : ""].filter(Boolean).join(" · ");
};

function initial(p, meta) {
  if (!p) {
    const sup = meta.suppliers.find((s) => s.code === "new-operator") || meta.suppliers[0];
    return { id: null, supplier_id: sup?.id || "", sku: "", supplier_sku: "", plan_type: "local", countries: [], region_key: "", destination: "",
      name: "", autoName: true, unlimited: false, data_value: "", data_unit: "GB", validity_days: "30", fair_use_gb: "",
      network_types: ["4G", "5G"], network_speed: "4G/5G", speed_note: "", retail_price_usd: "", cost_usd: "", cost_is_estimate: false,
      image_url: null, description: {}, tags: "", is_featured: false, sort_order: "100", is_active: false, reason: "" };
  }
  const mb = p.data_mb;
  return { id: p.id, supplier_id: p.supplier_id || "", sku: p.sku || "", supplier_sku: p.supplier_sku ?? "", plan_type: p.plan_type || "local",
    countries: p.countries || [], region_key: p.region_key || "", destination: p.destination || "", name: p.name || "", autoName: false,
    unlimited: mb == null, data_value: mb == null ? "" : mb % 1024 === 0 ? String(mb / 1024) : String(mb), data_unit: mb != null && mb % 1024 !== 0 ? "MB" : "GB",
    validity_days: String(p.validity_days ?? ""), fair_use_gb: p.fair_use_gb == null ? "" : String(p.fair_use_gb),
    network_types: p.network_types || [], network_speed: p.network_speed || "", speed_note: p.speed_note || "",
    retail_price_usd: p.retail_price_usd == null ? "" : String(p.retail_price_usd), cost_usd: p.cost_usd == null ? "" : String(p.cost_usd),
    cost_is_estimate: !!p.cost_is_estimate, image_url: p.image_url || null, description: p.description || {}, tags: (p.tags || []).join(", "),
    is_featured: !!p.is_featured, sort_order: String(p.sort_order ?? 100), is_active: !!p.is_active, reason: "", updated_at: p.updated_at };
}

export default function ProductDrawer({ product, meta, canEdit, canPrice, onClose, onSaved, onDuplicate, onArchive, onHistory }) {
  const [f, setF] = useState(() => initial(product, meta));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [ack, setAck] = useState(false);
  const isNew = !f.id;
  const archived = !!product?.archived_at;
  const ro = !canEdit || archived;
  const set = (patch) => setF((x) => { const n = { ...x, ...patch }; if (n.autoName) n.name = autoName(n, meta.regions); return n; });
  const regions = meta.regions.filter((r) => r.is_active || r.key === f.region_key);
  const origPrice = product?.retail_price_usd == null ? "" : String(product.retail_price_usd);
  const origCost = product?.cost_usd == null ? "" : String(product.cost_usd);
  const priceChanged = canPrice && (f.retail_price_usd !== origPrice || f.cost_usd !== origCost);
  const num = (v) => (v === "" || v == null ? null : Number(String(v).replace(",", ".")));
  const low = canPrice && lowMargin(num(f.retail_price_usd), num(f.cost_usd));
  const below = low && num(f.retail_price_usd) < num(f.cost_usd);
  const m = canPrice ? marginPct(num(f.retail_price_usd), num(f.cost_usd)) : null;
  const preset = useMemo(() => meta.regions.find((r) => r.key === f.region_key)?.preset_countries || null, [meta, f.region_key]);

  function setType(t) {
    if (t === f.plan_type) return;
    set({ plan_type: t, countries: t === "local" ? f.countries.slice(0, 1) : f.countries, region_key: t === "global" ? "global" : t === "local" ? (countryRegion(f.countries[0]) || "") : "" });
  }
  function setCountries(c) {
    set({ countries: c, ...(f.plan_type === "local" && c[0] ? { region_key: countryRegion(c[0]) || f.region_key } : {}) });
  }
  function setNetworks(t) {
    const next = NETWORKS.filter((x) => (x === t ? !f.network_types.includes(x) : f.network_types.includes(x)));
    set({ network_types: next, network_speed: next.filter((x) => x !== "2G").join("/") || next.join("/") });
  }

  async function save(e) {
    e?.preventDefault(); setErr(null);
    if (low && (isNew || priceChanged) && !ack) return setErr("Fiyat maliyetin %20 üzerinin altında. Devam etmek için aşağıdaki onay kutusunu işaretleyin.");
    const dataMb = f.unlimited ? null : f.data_value === "" ? undefined : Math.round(num(f.data_value) * (f.data_unit === "GB" ? 1024 : 1));
    if (dataMb === undefined) return setErr("Veri miktarını girin ya da “Sınırsız” seçin.");
    const p = {
      name: f.name, supplier_id: f.supplier_id, destination: f.destination, plan_type: f.plan_type, coverage: TYPE_COVERAGE[f.plan_type],
      countries: f.countries, region_key: f.region_key || null, data_mb: dataMb, validity_days: f.validity_days,
      fair_use_gb: f.unlimited ? f.fair_use_gb || null : null, network_types: f.network_types, network_speed: f.network_speed, speed_note: f.speed_note,
      image_url: f.image_url, description: f.description, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean),
      is_featured: f.is_featured, sort_order: f.sort_order || "100", is_active: f.is_active, reason: f.reason || null,
    };
    if (f.sku.trim() || !isNew) p.sku = f.sku;
    if (product && "supplier_sku" in product) p.supplier_sku = f.supplier_sku;
    if (canPrice) Object.assign(p, { retail_price_usd: f.retail_price_usd === "" ? null : f.retail_price_usd, cost_usd: f.cost_usd === "" ? null : f.cost_usd, cost_is_estimate: f.cost_is_estimate });
    if (!isNew) Object.assign(p, { id: f.id, if_updated_at: f.updated_at || null });
    setBusy(true);
    try { const res = await rpc("admin_product_upsert", { p }); onSaved(res, isNew); }
    catch (x) { setErr(x.message); setBusy(false); }
  }

  const title = isNew ? "Yeni paket" : ro ? `Paket: ${product.name}` : `Paketi düzenle`;
  return (
    <Overlay title={title} onClose={onClose} busy={busy} footer={<>
      {!isNew && <button type="button" className="btn small secondary" onClick={() => onHistory(product)}>Fiyat geçmişi</button>}
      {!isNew && canEdit && <button type="button" className="btn small secondary" disabled={busy} onClick={() => onDuplicate(product)}>Kopyala</button>}
      {!isNew && canEdit && <button type="button" className="btn small danger" disabled={busy} onClick={() => onArchive(product, !archived)}>{archived ? "Arşivden geri al" : "Arşivle"}</button>}
      <span className="grow" />
      <button type="button" className="btn secondary" disabled={busy} onClick={onClose}>{ro ? "Kapat" : "Vazgeç"}</button>
      {!ro && <button type="submit" form="ct-product-form" className="btn" disabled={busy}>{busy ? "Kaydediliyor…" : isNew ? "Paketi oluştur" : "Kaydet"}</button>}
    </>}>
      <form id="ct-product-form" onSubmit={save} noValidate>
        {archived && <p className="ct-warn">Bu paket arşivde: vitrinde görünmez ve satılamaz. Düzenlemek için önce arşivden geri alın.</p>}
        {!canEdit && <p className="ct-warn">Salt okunur: düzenleme için <code>catalog.edit</code> yetkisi gerekir.</p>}
        <fieldset disabled={ro || busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="ct-section">
            <h3>Temel bilgiler</h3>
            <label id="ct-type">Plan türü</label>
            <div className="ct-seg" role="group" aria-labelledby="ct-type">
              {Object.entries(TYPE_LABEL).map(([k, v]) => <button type="button" key={k} aria-pressed={f.plan_type === k} className={f.plan_type === k ? "on" : ""} onClick={() => setType(k)}>{v}</button>)}
            </div>
            <label>{f.plan_type === "local" ? "Ülke" : "Kapsanan ülkeler"}</label>
            {f.plan_type !== "local" && preset?.length > 0 && !ro && (
              <p className="ct-hint" style={{ marginBottom: 6 }}>
                <button type="button" className="ct-link" onClick={() => setCountries([...preset].sort())}>Bu bölgedeki mevcut paketin {preset.length} ülkesini doldur</button>
              </p>
            )}
            <CountryPicker value={f.countries} onChange={setCountries} single={f.plan_type === "local"} disabled={ro} />
            <div className="ct-grid">
              <div><label htmlFor="ct-region">Bölge{f.plan_type === "regional" ? " (zorunlu)" : ""}</label>
                <select id="ct-region" className="input" value={f.region_key} disabled={f.plan_type === "global"} onChange={(e) => set({ region_key: e.target.value })}>
                  <option value="">— Seçin —</option>{regions.map((r) => <option key={r.key} value={r.key}>{nameOf(r.names, r.key)}</option>)}
                </select></div>
              <div><label htmlFor="ct-dest">Destinasyon etiketi (İngilizce)</label>
                <input id="ct-dest" className="input" maxLength={80} placeholder={f.plan_type === "local" && f.countries[0] ? countryEn(f.countries[0]) : "ör. Europe"} value={f.destination} onChange={(e) => set({ destination: e.target.value })} /></div>
              <div className="full"><label htmlFor="ct-name">Paket adı (vitrinde görünür)</label>
                <div className="ct-inline">
                  <input id="ct-name" className="input" required maxLength={120} value={f.name} readOnly={f.autoName} onChange={(e) => set({ name: e.target.value })} />
                  <label className="check" style={{ whiteSpace: "nowrap" }}><input type="checkbox" checked={f.autoName} onChange={(e) => set({ autoName: e.target.checked })} />Otomatik</label>
                </div>
                <p className="ct-hint">Vitrin araması adın başına bakar; biçim: <code>Destinasyon · 5 GB · 30 days</code>.</p></div>
              <div><label htmlFor="ct-sup">Tedarikçi</label>
                <select id="ct-sup" className="input" required value={f.supplier_id} onChange={(e) => set({ supplier_id: e.target.value })}>
                  <option value="">— Seçin —</option>{meta.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name || s.code}{s.status && s.status !== "active" ? ` (${s.status})` : ""}</option>)}
                </select></div>
              <div><label htmlFor="ct-sku">SKU / tedarikçi paket kodu</label>
                <input id="ct-sku" className="input mono" maxLength={80} placeholder={isNew ? "Boş bırakılırsa üretilir (PS-TR-5GB-30D)" : ""} value={f.sku} onChange={(e) => set({ sku: e.target.value })} /></div>
              {product && "supplier_sku" in product && <div className="full"><label htmlFor="ct-ssku">Tedarikçi SKU</label>
                <input id="ct-ssku" className="input mono" maxLength={120} value={f.supplier_sku} onChange={(e) => set({ supplier_sku: e.target.value })} /></div>}
            </div>
          </div>

          <div className="ct-section">
            <h3>Veri, süre ve ağ</h3>
            <div className="ct-grid three">
              <div><label htmlFor="ct-data">Veri miktarı</label>
                <div className="ct-inline">
                  <input id="ct-data" className="input" inputMode="decimal" disabled={f.unlimited} value={f.unlimited ? "" : f.data_value} placeholder={f.unlimited ? "Sınırsız" : "5"} onChange={(e) => set({ data_value: e.target.value.replace(/[^0-9.,]/g, "") })} />
                  <select className="input" style={{ flex: "0 0 76px" }} aria-label="Birim" disabled={f.unlimited} value={f.data_unit} onChange={(e) => set({ data_unit: e.target.value })}><option>GB</option><option>MB</option></select>
                </div>
                <label className="check"><input type="checkbox" checked={f.unlimited} onChange={(e) => set({ unlimited: e.target.checked, fair_use_gb: e.target.checked && !f.fair_use_gb ? "50" : f.fair_use_gb })} />Sınırsız</label></div>
              <div><label htmlFor="ct-days">Geçerlilik (gün)</label>
                <input id="ct-days" className="input" inputMode="numeric" required value={f.validity_days} onChange={(e) => set({ validity_days: e.target.value.replace(/\D/g, "") })} /></div>
              <div><label htmlFor="ct-fup">Adil kullanım (GB)</label>
                <input id="ct-fup" className="input" inputMode="decimal" disabled={!f.unlimited} placeholder={f.unlimited ? "50" : "yalnız sınırsız"} value={f.unlimited ? f.fair_use_gb : ""} onChange={(e) => set({ fair_use_gb: e.target.value.replace(/[^0-9.,]/g, "") })} /></div>
            </div>
            <label id="ct-net">Ağ türleri</label>
            <div className="ct-checks" role="group" aria-labelledby="ct-net">
              {NETWORKS.map((t) => <label className="check" key={t}><input type="checkbox" checked={f.network_types.includes(t)} onChange={() => setNetworks(t)} />{t}</label>)}
            </div>
            <div className="ct-grid">
              <div><label htmlFor="ct-speed">Hız etiketi (vitrinde)</label><input id="ct-speed" className="input" maxLength={40} value={f.network_speed} onChange={(e) => set({ network_speed: e.target.value })} /></div>
              <div><label htmlFor="ct-snote">Hız notu</label><input id="ct-snote" className="input" maxLength={200} placeholder="ör. 50 GB sonrası 1 Mbps" value={f.speed_note} onChange={(e) => set({ speed_note: e.target.value })} /></div>
            </div>
          </div>

          <div className="ct-section">
            <h3>Fiyat</h3>
            {canPrice ? (<>
              <div className="ct-grid three">
                <div><label htmlFor="ct-cost">Maliyet (USD)</label><input id="ct-cost" className="input" inputMode="decimal" value={f.cost_usd} onChange={(e) => { setAck(false); set({ cost_usd: e.target.value.replace(/[^0-9.,]/g, "") }); }} /></div>
                <div><label htmlFor="ct-price">Satış fiyatı (USD)</label><input id="ct-price" className="input" inputMode="decimal" value={f.retail_price_usd} onChange={(e) => { setAck(false); set({ retail_price_usd: e.target.value.replace(/[^0-9.,]/g, "") }); }} /></div>
                <div><label>&nbsp;</label><label className="check"><input type="checkbox" checked={f.cost_is_estimate} onChange={(e) => set({ cost_is_estimate: e.target.checked })} />Maliyet tahmini</label></div>
              </div>
              <div className="ct-calc" aria-live="polite">
                <span>Brüt kâr: <b>{num(f.retail_price_usd) != null && num(f.cost_usd) != null ? money(num(f.retail_price_usd) - num(f.cost_usd)) : "—"}</b></span>
                <span>Marj (satış üzerinden): <b>{pct(m)}</b></span>
                <span>Maliyet + %20 eşiği: <b>{num(f.cost_usd) ? money(num(f.cost_usd) * 1.2) : "—"}</b></span>
              </div>
              {low && <div className={`ct-warn${below ? " bad" : ""}`} role="alert">
                {below ? "Satış fiyatı maliyetin altında: bu paket zararına satılır." : "Satış fiyatı maliyetin %20 üzerinin altında (düşük marj)."}
                {(isNew || priceChanged) && <label className="check" style={{ marginTop: 6 }}><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />Bu fiyatla kaydetmek istiyorum</label>}
              </div>}
              {!isNew && priceChanged && <><label htmlFor="ct-reason">Fiyat değişikliği nedeni (fiyat geçmişine yazılır)</label>
                <input id="ct-reason" className="input" maxLength={300} value={f.reason} onChange={(e) => set({ reason: e.target.value })} /></>}
            </>) : (
              <p className="note">Satış fiyatı: <b>{money(product?.retail_price_usd)}</b>. Fiyat ve maliyet için <code>pricing.edit</code> yetkisi gerekir{isNew ? "; paket fiyatsız taslak olarak oluşturulur ve fiyat girilene kadar aktifleştirilemez" : ""}.</p>
            )}
          </div>

          <div className="ct-section">
            <h3>Görsel ve açıklama</h3>
            <ImageUpload label="Paket görseli" value={f.image_url} onChange={(u) => set({ image_url: u })} folder="products" entity={f.id || "new"} name={f.name} disabled={ro} />
            <LangText label="Açıklama" value={f.description} onChange={(d) => set({ description: d })} max={4000} disabled={ro} hint={`${LANGS.length} dil; boş bırakılan dil vitrinde İngilizceye düşer.`} />
          </div>

          <div className="ct-section">
            <h3>Vitrin</h3>
            <div className="ct-grid">
              <div><label htmlFor="ct-tags">Etiketler (virgülle)</label><input id="ct-tags" className="input" placeholder="ör. popüler, 5g, kampanya" value={f.tags} onChange={(e) => set({ tags: e.target.value })} /></div>
              <div><label htmlFor="ct-sort">Sıra (küçük önce)</label><input id="ct-sort" className="input" inputMode="numeric" value={f.sort_order} onChange={(e) => set({ sort_order: e.target.value.replace(/[^0-9-]/g, "") })} /></div>
            </div>
            <label className="check"><input type="checkbox" checked={f.is_featured} onChange={(e) => set({ is_featured: e.target.checked })} />Öne çıkan paket</label>
            <label className="check"><input type="checkbox" checked={f.is_active} onChange={(e) => set({ is_active: e.target.checked })} />Aktif (vitrinde satışta)</label>
          </div>
        </fieldset>
        {err && <p className="ct-warn bad" role="alert">{err}</p>}
      </form>
    </Overlay>
  );
}
