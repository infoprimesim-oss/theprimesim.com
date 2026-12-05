"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { money, num } from "../../lib/supabase";
import { exportTable } from "../../lib/export";
import { PageHead, Msg, useCan } from "../Console";
import { rpc, nameOf, LANGS, TYPE_LABEL } from "./api";
import { countryNames, countryRegion, countryTr, COUNTRY_CODES } from "./countries";
import { Overlay, Flag, Thumb, ImageUpload, LangText } from "./ui";

const fold = (s) => String(s || "").toLocaleLowerCase("tr");
const slugify = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").toLowerCase().replace(/['’`.]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);

export default function DestinationsPage() {
  const can = useCan();
  const canEdit = can("catalog.edit");
  const [tab, setTab] = useState("destinations");
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [q, setQ] = useState("");
  const [f, setF] = useState({ type: "", region: "", only: "plans", popular: false });
  const [edit, setEdit] = useState(null);       // { kind: 'destination' | 'region', row | null }
  const [shown, setShown] = useState(100);

  const load = useCallback(() => rpc("admin_destination_list").then(setData).catch((e) => setMsg({ t: "bad", m: e.message })), []);
  useEffect(() => { load(); }, [load]);
  const regions = data?.regions || [];
  const regionName = (k) => nameOf(regions.find((r) => r.key === k)?.names, k || "—");
  const list = useMemo(() => {
    const s = fold(q.trim());
    return (data?.destinations || []).filter((d) =>
      (!f.type || d.plan_type === f.type) && (!f.region || d.region_key === f.region) && (!f.popular || d.is_popular)
      && (f.only === "plans" ? d.plans > 0 : f.only === "inactive" ? !d.is_active : f.only === "no_image" ? d.plans > 0 && !d.card_image_url : true)
      && (!s || d.slug.includes(s) || fold(d.iso2) === s || Object.values(d.display_names || {}).some((n) => fold(n).includes(s))));
  }, [data, q, f]);
  useEffect(() => setShown(100), [q, f]);

  async function quick(d, patch) {
    setMsg(null);
    try { await rpc("admin_destination_upsert", { p: { slug: d.slug, ...patch } }); load(); } catch (e) { setMsg({ t: "bad", m: e.message }); }
  }
  async function doExport(format) {
    try {
      if (tab === "regions") {
        await exportTable({ filename: "bolgeler", title: "PrimeSIM bölgeler", format, rows: regions.map((r) => ({ ...r, tr: r.names?.tr, en: r.names?.en, active: r.is_active ? "Evet" : "Hayır" })),
          columns: [{ key: "key", label: "Anahtar" }, { key: "tr", label: "Ad (TR)" }, { key: "en", label: "Ad (EN)" }, { key: "sort", label: "Sıra" }, { key: "products", label: "Paket" }, { key: "destinations", label: "Destinasyon" }, { key: "active", label: "Aktif" }] });
      } else {
        await exportTable({ filename: "destinasyonlar", title: "PrimeSIM destinasyonlar", format,
          rows: list.map((d) => ({ ...d, tr: d.display_names?.tr, en: d.display_names?.en, type: TYPE_LABEL[d.plan_type], region: regionName(d.region_key), popular: d.is_popular ? "Evet" : "", active: d.is_active ? "Evet" : "Hayır", card: d.card_image_url ? "Var" : "", hero: d.hero_image_url ? "Var" : "" })),
          columns: [{ key: "tr", label: "Ad (TR)" }, { key: "en", label: "Ad (EN)" }, { key: "slug", label: "Slug" }, { key: "iso2", label: "ISO" }, { key: "type", label: "Tür" }, { key: "region", label: "Bölge" },
            { key: "active_plans", label: "Aktif paket" }, { key: "from_price_usd", label: "Başlangıç (USD)" }, { key: "popular", label: "Popüler" }, { key: "sort_order", label: "Sıra" }, { key: "card", label: "Kart görseli" }, { key: "hero", label: "Kapak görseli" }, { key: "active", label: "Aktif" }] });
      }
    } catch (e) { setMsg({ t: "bad", m: e.message }); }
  }

  return (
    <>
      <PageHead title="Destinasyonlar ve bölgeler" sub="Vitrindeki ülke / bölge sayfalarının adları (dil bazında), görselleri, açıklamaları ve sırası. Bir destinasyon, aktif olduğunda ve en az bir aktif paketi bulunduğunda vitrinde listelenir."
        actions={<>
          <button className="btn secondary" disabled={!data} onClick={() => doExport("xlsx")}>Excel</button>
          <button className="btn secondary" disabled={!data} onClick={() => doExport("pdf")}>PDF</button>
          {canEdit && <button className="btn" disabled={!data} onClick={() => setEdit({ kind: tab === "regions" ? "region" : "destination", row: null })}>{tab === "regions" ? "Yeni bölge" : "Yeni destinasyon"}</button>}
        </>} />
      <Msg m={msg} />
      <div className="card" style={{ marginTop: msg ? 12 : 0 }}>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "destinations"} className={tab === "destinations" ? "on" : ""} onClick={() => setTab("destinations")}>Destinasyonlar ({num(data?.destinations.filter((d) => d.plans > 0).length)})</button>
          <button role="tab" aria-selected={tab === "regions"} className={tab === "regions" ? "on" : ""} onClick={() => setTab("regions")}>Bölgeler ({num(regions.length)})</button>
        </div>

        {tab === "destinations" && (<>
          <div className="ct-filters">
            <div><label htmlFor="ds-q">Ara</label><input id="ds-q" className="input" type="search" placeholder="Ad, slug veya ülke kodu" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <div><label htmlFor="ds-only">Göster</label>
              <select id="ds-only" className="input" value={f.only} onChange={(e) => setF({ ...f, only: e.target.value })}>
                <option value="plans">Paketi olanlar</option><option value="all">Tümü</option><option value="no_image">Kart görseli eksik</option><option value="inactive">Pasif</option></select></div>
            <div><label htmlFor="ds-type">Tür</label>
              <select id="ds-type" className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
                <option value="">Tümü</option><option value="local">Yerel</option><option value="regional">Bölgesel</option><option value="global">Global</option></select></div>
            <div><label htmlFor="ds-region">Bölge</label>
              <select id="ds-region" className="input" value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })}>
                <option value="">Tümü</option>{regions.map((r) => <option key={r.key} value={r.key}>{nameOf(r.names, r.key)}</option>)}</select></div>
            <div><label className="check" style={{ marginBottom: 9 }}><input type="checkbox" checked={f.popular} onChange={(e) => setF({ ...f, popular: e.target.checked })} />Popüler</label></div>
          </div>
          <p className="note" style={{ marginBottom: 8 }} aria-live="polite">{data ? `${num(list.length)} destinasyon` : "Yükleniyor…"}</p>
          <div className="table-wrap"><table className="ct-table">
            <thead><tr><th>Destinasyon</th><th>Tür</th><th>Bölge</th><th className="r">Aktif paket</th><th className="r">Başlangıç</th><th className="c">Popüler</th><th className="r">Sıra</th><th className="c">Görseller</th><th>Durum</th><th><span className="ct-sr">İşlemler</span></th></tr></thead>
            <tbody>{list.slice(0, shown).map((d) => (
              <tr key={d.slug} className={d.is_active ? "" : "ct-off"}>
                <td><div className="ct-name">{d.card_image_url ? <Thumb url={d.card_image_url} /> : d.iso2 ? <Flag code={d.iso2} lg /> : <span className="ct-globe">{d.plan_type === "global" ? "G" : "B"}</span>}
                  <div><b>{nameOf(d.display_names, d.slug)}</b><span className="note small">{d.display_names?.en && d.display_names?.tr ? `${d.display_names.en} · ` : ""}<span className="mono">{d.slug}</span>{d.iso2 ? ` · ${d.iso2}` : ""}</span></div></div></td>
                <td><span className="pill muted">{TYPE_LABEL[d.plan_type]}</span></td>
                <td className="note">{regionName(d.region_key)}</td>
                <td className="r">{d.active_plans}{d.plans > d.active_plans && <span className="note small"> / {d.plans}</span>}</td>
                <td className="r">{money(d.from_price_usd)}</td>
                <td className="c"><input type="checkbox" className="ct-check" aria-label={`${nameOf(d.display_names, d.slug)} popüler`} disabled={!canEdit} checked={d.is_popular} onChange={(e) => quick(d, { is_popular: e.target.checked })} /></td>
                <td className="r">{canEdit ? <input className="input ct-num" inputMode="numeric" aria-label={`${nameOf(d.display_names, d.slug)} sıra`} defaultValue={d.sort_order} key={`${d.slug}-${d.sort_order}`}
                  onBlur={(e) => { const v = Number(e.target.value); if (e.target.value !== "" && Number.isInteger(v) && v !== d.sort_order) quick(d, { sort_order: v }); else e.target.value = d.sort_order; }}
                  onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} /> : d.sort_order}</td>
                <td className="c note small">{d.card_image_url ? "Kart ✓" : "Kart —"}<br />{d.hero_image_url ? "Kapak ✓" : "Kapak —"}</td>
                <td>{d.is_active ? (d.active_plans > 0 ? <span className="pill good">Vitrinde</span> : <span className="pill muted">Paket yok</span>) : <span className="pill bad">Pasif</span>}</td>
                <td className="ct-actions"><button className="ct-link" onClick={() => setEdit({ kind: "destination", row: d })}>{canEdit ? "Düzenle" : "Görüntüle"}</button></td>
              </tr>))}
              {data && !list.length && <tr><td colSpan={10} className="note" style={{ textAlign: "center", padding: 28 }}>Bu filtrelerle destinasyon bulunamadı.</td></tr>}
            </tbody></table></div>
          {list.length > shown && <p style={{ marginTop: 10 }}><button className="btn small secondary" onClick={() => setShown(shown + 200)}>Daha fazla göster ({num(list.length - shown)} kaldı)</button></p>}
        </>)}

        {tab === "regions" && (
          <div className="table-wrap"><table className="ct-table">
            <thead><tr><th>Bölge</th><th>Anahtar</th><th>İkon</th><th className="r">Sıra</th><th className="r">Paket</th><th className="r">Destinasyon</th><th>Durum</th><th><span className="ct-sr">İşlemler</span></th></tr></thead>
            <tbody>{regions.map((r) => (
              <tr key={r.key} className={r.is_active ? "" : "ct-off"}>
                <td><b>{nameOf(r.names, r.key)}</b><div className="note small">{r.names?.en}{Object.keys(r.names || {}).length ? ` · ${Object.keys(r.names).length} dil` : ""}</div></td>
                <td className="mono">{r.key}</td>
                <td>{r.icon?.startsWith("https://") ? <Thumb url={r.icon} /> : <span className="note small mono">{r.icon || "—"}</span>}</td>
                <td className="r">{r.sort}</td><td className="r">{r.products}</td><td className="r">{r.destinations}</td>
                <td>{r.is_active ? <span className="pill good">Aktif</span> : <span className="pill bad">Pasif</span>}</td>
                <td className="ct-actions"><button className="ct-link" onClick={() => setEdit({ kind: "region", row: r })}>{canEdit ? "Düzenle" : "Görüntüle"}</button></td>
              </tr>))}</tbody></table></div>
        )}
      </div>

      {edit?.kind === "destination" && <DestinationDrawer key={edit.row?.slug || "new"} row={edit.row} regions={regions} taken={data.destinations} canEdit={canEdit} onClose={() => setEdit(null)}
        onSaved={(res) => { setEdit(null); setMsg({ t: "good", m: `${nameOf(res.destination.display_names, res.slug)} ${res.created ? "oluşturuldu" : "kaydedildi"}.` }); load(); }} />}
      {edit?.kind === "region" && <RegionDrawer key={edit.row?.key || "new"} row={edit.row} canEdit={canEdit} onClose={() => setEdit(null)}
        onSaved={(res) => { setEdit(null); setMsg({ t: "good", m: `${nameOf(res.region.names, res.key)} ${res.created ? "oluşturuldu" : "kaydedildi"}.` }); load(); }} />}
    </>
  );
}

function Names({ label, value, onChange, disabled, onAuto }) {
  const v = value || {};
  return (
    <div>
      <label>{label}{onAuto && !disabled && <button type="button" className="ct-link" style={{ marginLeft: 10, fontWeight: 400 }} onClick={onAuto}>Boş dilleri otomatik doldur</button>}</label>
      <div className="ct-grid">
        {LANGS.map((l) => (
          <div className="ct-inline" key={l.code} style={{ marginBottom: 6 }}>
            <span className="pill muted" style={{ minWidth: 34, textAlign: "center" }}>{l.code.toUpperCase()}</span>
            <input className="input" maxLength={80} dir={l.rtl ? "rtl" : "ltr"} lang={l.code} disabled={disabled} aria-label={`${label} (${l.label})`} placeholder={l.label} value={v[l.code] || ""}
              onChange={(e) => { const n = { ...v }; if (e.target.value) n[l.code] = e.target.value; else delete n[l.code]; onChange(n); }} />
          </div>))}
      </div>
    </div>
  );
}

function DestinationDrawer({ row, regions, taken, canEdit, onClose, onSaved }) {
  const isNew = !row;
  const [d, setD] = useState(() => row ? { ...row, seo: row.seo || {}, sort_order: String(row.sort_order) }
    : { slug: "", plan_type: "local", iso2: "", region_key: "", display_names: {}, description: {}, seo: {}, hero_image_url: null, card_image_url: null, is_popular: false, sort_order: "100", is_active: true });
  const [slugTouched, setSlugTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const ro = !canEdit;
  const set = (p) => setD((x) => { const n = { ...x, ...p }; if (isNew && !slugTouched && ("display_names" in p || "iso2" in p)) n.slug = slugify(n.display_names.en || n.display_names.tr || ""); return n; });
  const usedIso = useMemo(() => new Set(taken.filter((x) => x.plan_type === "local").map((x) => x.iso2)), [taken]);
  const free = useMemo(() => COUNTRY_CODES.filter((c) => !usedIso.has(c)).sort((a, b) => countryTr(a).localeCompare(countryTr(b), "tr")), [usedIso]);
  const autoNames = () => {
    const src = d.plan_type === "local" && d.iso2 ? countryNames(d.iso2, LANGS.map((l) => l.code)) : regions.find((r) => r.key === d.region_key)?.names || {};
    set({ display_names: { ...src, ...d.display_names } });
  };
  async function save(e) {
    e.preventDefault(); setErr(null); setBusy(true);
    const p = { slug: d.slug, plan_type: d.plan_type, iso2: d.plan_type === "local" ? d.iso2 : null, region_key: d.region_key || null, display_names: d.display_names, description: d.description, seo: d.seo,
      hero_image_url: d.hero_image_url, card_image_url: d.card_image_url, is_popular: d.is_popular, sort_order: d.sort_order || "100", is_active: d.is_active };
    try { onSaved(await rpc("admin_destination_upsert", { p })); } catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <Overlay title={isNew ? "Yeni destinasyon" : `Destinasyon: ${nameOf(row.display_names, row.slug)}`} onClose={onClose} busy={busy} footer={<>
      {!isNew && <span className="note small">{row.active_plans} aktif / {row.plans} paket{row.from_price_usd != null ? ` · ${money(row.from_price_usd)} başlangıç` : ""}</span>}
      <span className="grow" /><button type="button" className="btn secondary" disabled={busy} onClick={onClose}>{ro ? "Kapat" : "Vazgeç"}</button>
      {!ro && <button type="submit" form="ct-dest-form" className="btn" disabled={busy}>{busy ? "Kaydediliyor…" : "Kaydet"}</button>}</>}>
      <form id="ct-dest-form" onSubmit={save}>
        <fieldset disabled={ro || busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="ct-section">
            <h3>Kimlik</h3>
            <label id="ds-kind">Tür</label>
            <div className="ct-seg" role="group" aria-labelledby="ds-kind">
              {Object.entries(TYPE_LABEL).map(([k, v]) => <button type="button" key={k} disabled={!isNew} aria-pressed={d.plan_type === k} className={d.plan_type === k ? "on" : ""}
                onClick={() => set({ plan_type: k, iso2: "", region_key: k === "global" ? "global" : "" })}>{v}</button>)}
            </div>
            <div className="ct-grid">
              {d.plan_type === "local" && <div><label htmlFor="ds-iso">Ülke</label>
                {isNew ? <select id="ds-iso" className="input" required value={d.iso2} onChange={(e) => set({ iso2: e.target.value, region_key: countryRegion(e.target.value) || d.region_key, display_names: countryNames(e.target.value, LANGS.map((l) => l.code)) })}>
                  <option value="">— Seçin —</option>{free.map((c) => <option key={c} value={c}>{countryTr(c)} ({c})</option>)}</select>
                  : <div className="ct-inline" style={{ padding: "8px 0" }}><Flag code={d.iso2} lg /> {countryTr(d.iso2)} ({d.iso2})</div>}
                {isNew && !free.length && <p className="ct-hint">Tüm ISO ülkeleri için destinasyon zaten var; listeden düzenleyin.</p>}</div>}
              <div><label htmlFor="ds-reg">Bölge{d.plan_type !== "local" ? " (zorunlu)" : " (vitrin gruplaması)"}</label>
                <select id="ds-reg" className="input" required={d.plan_type !== "local"} value={d.region_key || ""} onChange={(e) => set({ region_key: e.target.value })}>
                  <option value="">— Seçin —</option>{regions.map((r) => <option key={r.key} value={r.key}>{nameOf(r.names, r.key)}</option>)}</select></div>
              <div className={d.plan_type === "local" ? "full" : ""}><label htmlFor="ds-slug">Kısa ad (slug, adres çubuğunda)</label>
                <input id="ds-slug" className="input mono" required readOnly={!isNew} maxLength={64} value={d.slug} onChange={(e) => { setSlugTouched(true); setD({ ...d, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") }); }} />
                <p className="ct-hint">{isNew ? "Adlardan üretilir; oluşturduktan sonra değiştirilemez." : "Değiştirilemez (bağlantılar bozulmasın)."}</p></div>
            </div>
            <Names label="Adlar" value={d.display_names} onChange={(n) => set({ display_names: n })} disabled={ro} onAuto={autoNames} />
          </div>
          <div className="ct-section">
            <h3>Görseller</h3>
            <ImageUpload label="Kart görseli (liste / arama kartı)" value={d.card_image_url} onChange={(u) => set({ card_image_url: u })} folder="destinations" entity={d.slug || "new"} name="card" disabled={ro} />
            <ImageUpload label="Kapak görseli (destinasyon sayfası üstü)" value={d.hero_image_url} onChange={(u) => set({ hero_image_url: u })} folder="destinations" entity={d.slug || "new"} name="hero" disabled={ro}
              hint="Yatay, geniş bir fotoğraf seçin. Tarayıcıda en uzun kenar 1600 px olacak şekilde küçültülür ve WebP olarak sıkıştırılır." />
          </div>
          <div className="ct-section">
            <h3>İçerik ve SEO</h3>
            <LangText label="Açıklama" value={d.description} onChange={(v) => set({ description: v })} rows={5} max={6000} disabled={ro} />
            <LangText label="SEO başlığı" single value={d.seo.title} onChange={(v) => set({ seo: { ...d.seo, title: v } })} max={120} disabled={ro} hint="Arama sonuçlarında görünen başlık; 60 karakter civarı önerilir." />
            <LangText label="SEO açıklaması" value={d.seo.description} onChange={(v) => set({ seo: { ...d.seo, description: v } })} rows={2} max={320} disabled={ro} hint="155 karakter civarı önerilir." />
          </div>
          <div className="ct-section">
            <h3>Vitrin</h3>
            <div className="ct-grid"><div><label htmlFor="ds-sort">Sıra (küçük önce)</label><input id="ds-sort" className="input" inputMode="numeric" value={d.sort_order} onChange={(e) => set({ sort_order: e.target.value.replace(/[^0-9-]/g, "") })} /></div></div>
            <label className="check"><input type="checkbox" checked={d.is_popular} onChange={(e) => set({ is_popular: e.target.checked })} />Popüler destinasyon</label>
            <label className="check"><input type="checkbox" checked={d.is_active} onChange={(e) => set({ is_active: e.target.checked })} />Aktif (paketi varsa vitrinde listelenir)</label>
          </div>
        </fieldset>
        {err && <p className="ct-warn bad" role="alert">{err}</p>}
      </form>
    </Overlay>
  );
}

function RegionDrawer({ row, canEdit, onClose, onSaved }) {
  const isNew = !row;
  const [r, setR] = useState(() => row ? { ...row, sort: String(row.sort), icon: row.icon || "" } : { key: "", names: {}, sort: "100", icon: "", is_active: true });
  const [keyTouched, setKeyTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const ro = !canEdit;
  const set = (p) => setR((x) => { const n = { ...x, ...p }; if (isNew && !keyTouched && "names" in p) n.key = slugify(n.names.en || n.names.tr || "").replace(/-/g, "_").slice(0, 40); return n; });
  const isUrl = r.icon.startsWith("https://");
  async function save(e) {
    e.preventDefault(); setErr(null); setBusy(true);
    try { onSaved(await rpc("admin_region_upsert", { p: { key: r.key, names: r.names, sort: r.sort || "100", icon: r.icon || null, is_active: r.is_active } })); }
    catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <Overlay title={isNew ? "Yeni bölge" : `Bölge: ${nameOf(row.names, row.key)}`} onClose={onClose} busy={busy} footer={<>
      {!isNew && <span className="note small">{row.products} paket · {row.destinations} destinasyon</span>}
      <span className="grow" /><button type="button" className="btn secondary" disabled={busy} onClick={onClose}>{ro ? "Kapat" : "Vazgeç"}</button>
      {!ro && <button type="submit" form="ct-region-form" className="btn" disabled={busy}>{busy ? "Kaydediliyor…" : "Kaydet"}</button>}</>}>
      <form id="ct-region-form" onSubmit={save}>
        <fieldset disabled={ro || busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="ct-section">
            <Names label="Adlar" value={r.names} onChange={(n) => set({ names: n })} disabled={ro} />
            <div className="ct-grid">
              <div><label htmlFor="rg-key">Anahtar</label>
                <input id="rg-key" className="input mono" required readOnly={!isNew} maxLength={40} value={r.key} onChange={(e) => { setKeyTouched(true); setR({ ...r, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") }); }} />
                <p className="ct-hint">{isNew ? "Küçük harf, rakam, alt çizgi (ör. central_asia). Sonradan değiştirilemez." : "Değiştirilemez."}</p></div>
              <div><label htmlFor="rg-sort">Sıra (küçük önce)</label><input id="rg-sort" className="input" inputMode="numeric" value={r.sort} onChange={(e) => set({ sort: e.target.value.replace(/[^0-9-]/g, "") })} /></div>
            </div>
            {!isUrl && <><label htmlFor="rg-icon">İkon adı</label>
              <input id="rg-icon" className="input mono" maxLength={40} placeholder="ör. globe-europe" value={r.icon} onChange={(e) => set({ icon: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} />
              <p className="ct-hint">Vitrinin ikon setindeki ad. Bunun yerine aşağıdan bir ikon görseli de yükleyebilirsiniz.</p></>}
            <ImageUpload label="İkon görseli (isteğe bağlı)" value={isUrl ? r.icon : null} onChange={(u) => set({ icon: u || "" })} folder="regions" entity={r.key || "new"} name="icon" disabled={ro} />
            <label className="check" style={{ marginTop: 12 }}><input type="checkbox" checked={r.is_active} onChange={(e) => set({ is_active: e.target.checked })} />Aktif (vitrinin bölge listesinde görünür)</label>
          </div>
        </fieldset>
        {err && <p className="ct-warn bad" role="alert">{err}</p>}
      </form>
    </Overlay>
  );
}
