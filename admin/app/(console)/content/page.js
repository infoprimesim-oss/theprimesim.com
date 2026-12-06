"use client";
import { useState } from "react";
import { Gate, PageHead } from "../../../components/Console";
import { DataState, Modal, Tabs, d, dt, useRpc, useConfirm, act } from "../../../components/ui";

const KINDS = {
  marquee: { name: "Kampanya bandı", hint: "Ana sayfadaki yürüyen bant. Öğeler sırayla döner.", web: true },
  home_banner: { name: "Ana sayfa duyurusu", hint: "Ana sayfanın üstünde gösterilen duyuru / kampanya kutusu.", web: true },
  app_announcement: { name: "Uygulama duyurusu", hint: "Mobil uygulamanın açılış ekranındaki duyuru.", web: false },
};
const LOCALES = [["tr", "Türkçe"], ["en", "English"], ["ar", "العربية"], ["de", "Deutsch"], ["ru", "Русский"], ["es", "Español"]];
const ICONS = [["", "— yok —"], ["percent", "Yüzde"], ["gift", "Hediye"], ["tag", "Etiket"], ["globe", "Dünya"], ["infinity", "Sınırsız"], ["chat", "Sohbet"], ["bolt", "Şimşek"], ["shield", "Kalkan"], ["coin", "Para"]];
const TONES = [["info", "Bilgi"], ["promo", "Kampanya"], ["warning", "Uyarı"]];
const local = (v) => (v ? new Date(new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

export default function Page() { return <Gate perms={["content.web.edit", "content.app.edit"]}><Content /></Gate>; }

function Content() {
  const confirm = useConfirm();
  const [archived, setArchived] = useState(false);
  const { data, error, loading, reload } = useRpc("admin_site_content_list", { p_include_archived: archived });
  const kinds = Object.keys(KINDS).filter((k) => (KINDS[k].web ? data?.can_web : data?.can_app));
  const [kind, setKind] = useState(null); const [locale, setLocale] = useState("tr"); const [edit, setEdit] = useState(null);
  const k = kind && kinds.includes(kind) ? kind : kinds[0];
  const all = (data?.rows || []).filter((r) => r.key === k);
  const rows = all.filter((r) => r.locale === locale);
  const counts = Object.fromEntries(LOCALES.map(([l]) => [l, all.filter((r) => r.locale === l && r.live).length]));

  const state = async (r, action, ok) => { if (await act("admin_site_content_set_state", { p_id: r.id, p_action: action }, ok)) reload(); };
  async function remove(r) {
    if (await confirm({ title: "Öğe kaldırılsın mı?", danger: true, confirmLabel: "Kaldır", body: "Öğe siteden ve bu listeden kalkar. “Kaldırılanları göster” ile geri alabilirsiniz." })) state(r, "archive", "Öğe kaldırıldı.");
  }
  async function move(i, dir) {
    const ids = rows.filter((r) => !r.archived_at).map((r) => r.id); const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    if (await act("admin_site_content_reorder", { p_ids: ids })) reload();
  }
  return (
    <>
      <PageHead title="Web ve uygulama içeriği" sub="Kampanya bandı ve duyurular dil bazında yönetilir. Kaydedilen öğe hemen yayına girer; her değişiklik denetim kaydına yazılır."
        actions={k && <button className="btn" onClick={() => setEdit({ key: k, locale, value: {}, active: true })}>Öğe ekle</button>} />
      {k && <Tabs tabs={kinds.map((x) => [x, KINDS[x].name])} value={k} onChange={setKind} />}
      {k && <p className="note" style={{ margin: "-4px 0 12px" }}>{KINDS[k].hint} Bir dilde yayında öğe yoksa İngilizce öğeler gösterilir.</p>}
      <div className="filters">
        <div><label htmlFor="ct-loc">Dil</label><select id="ct-loc" className="input" value={locale} onChange={(e) => setLocale(e.target.value)}>
          {LOCALES.map(([l, n]) => <option key={l} value={l}>{n} ({l}) — {counts[l] || 0} yayında</option>)}</select></div>
        <label className="check"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />Kaldırılanları göster</label>
      </div>
      <div className="card flush">
        <DataState loading={loading} error={error} empty={!rows.length} onRetry={reload} emptyTitle="Bu dilde öğe yok" emptyText="“Öğe ekle” ile ilk öğeyi oluşturun.">
          <div className="table-scroll"><table>
            <thead><tr><th style={{ width: 70 }}>Sıra</th><th>İçerik</th><th>Bağlantı</th><th>Yayın aralığı</th><th>Durum</th><th></th></tr></thead>
            <tbody>{rows.map((r, i) => { const v = r.value || {}; return (
              <tr key={r.id} style={{ opacity: r.archived_at ? 0.5 : 1 }}>
                <td className="nowrap">{!r.archived_at && <span className="btnrow"><button className="btn small ghost" aria-label="Yukarı taşı" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button className="btn small ghost" aria-label="Aşağı taşı" disabled={i === rows.length - 1} onClick={() => move(i, 1)}>↓</button></span>}</td>
                <td><b>{v.text || v.title}</b>{v.badge && <span className="pill" style={{ marginLeft: 6 }}>{v.badge}</span>}<span className="sub">{v.body}{v.icon ? ` · ikon: ${v.icon}` : ""}{v.tone ? ` · ${v.tone}` : ""}</span></td>
                <td className="mono">{v.href || v.cta_href || "—"}{v.cta_label && <span className="sub">{v.cta_label}</span>}</td>
                <td className="nowrap">{r.starts_at || r.ends_at ? `${r.starts_at ? dt(r.starts_at) : "…"} – ${r.ends_at ? dt(r.ends_at) : "…"}` : "Süresiz"}</td>
                <td>{r.archived_at ? <span className="pill muted">Kaldırıldı</span> : r.live ? <span className="pill good">Yayında</span> : r.active ? <span className="pill warn">Zamanlanmış / süresi doldu</span> : <span className="pill muted">Durduruldu</span>}
                  <span className="sub">{d(r.updated_at)} · {r.updated_by || "—"}</span></td>
                <td className="nowrap"><span className="btnrow">{r.archived_at ? <button className="btn small secondary" onClick={() => state(r, "restore", "Öğe geri alındı (durdurulmuş olarak).")}>Geri al</button> : <>
                  <button className="btn small secondary" onClick={() => setEdit(r)}>Düzenle</button>
                  <button className="btn small secondary" onClick={() => state(r, r.active ? "deactivate" : "activate", r.active ? "Öğe durduruldu." : "Öğe yayına alındı.")}>{r.active ? "Durdur" : "Yayına al"}</button>
                  <button className="btn small danger" onClick={() => remove(r)}>Kaldır</button></>}</span></td>
              </tr>); })}</tbody>
          </table></div>
        </DataState>
      </div>
      {edit && <ItemForm item={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </>
  );
}

function ItemForm({ item, onClose, onSaved }) {
  const marquee = item.key === "marquee";
  const [f, setF] = useState({ locale: item.locale, active: item.active !== false, starts_at: local(item.starts_at), ends_at: local(item.ends_at), ...item.value });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  async function save(e) {
    e.preventDefault(); setBusy(true);
    const value = marquee ? { text: f.text, badge: f.badge, icon: f.icon, href: f.href } : { title: f.title, body: f.body, cta_label: f.cta_label, cta_href: f.cta_href, tone: f.tone || "info" };
    const ok = await act("admin_site_content_upsert", { p_item: { id: item.id, key: item.key, locale: f.locale, value, active: f.active,
      starts_at: f.starts_at ? new Date(f.starts_at).toISOString() : "", ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : "" } }, item.id ? "Öğe güncellendi." : "Öğe eklendi.");
    setBusy(false); if (ok) onSaved();
  }
  const link = { pattern: "(/|#|https://).*", title: "/ veya # veya https:// ile başlamalı", placeholder: "/wallet veya https://…" };
  return (
    <Modal title={`${item.id ? "Düzenle" : "Yeni"}: ${KINDS[item.key].name}`} onClose={onClose} wide>
      <form onSubmit={save}>
        <div className="formgrid">
          <div><label htmlFor="i-loc">Dil</label><select id="i-loc" className="input" value={f.locale} onChange={set("locale")}>{LOCALES.map(([l, n]) => <option key={l} value={l}>{n}</option>)}</select></div>
          {marquee ? <div><label htmlFor="i-icon">İkon</label><select id="i-icon" className="input" value={f.icon || ""} onChange={set("icon")}>{ICONS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></div>
            : <div><label htmlFor="i-tone">Ton</label><select id="i-tone" className="input" value={f.tone || "info"} onChange={set("tone")}>{TONES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></div>}
        </div>
        {marquee ? (<>
          <label htmlFor="i-text">Metin (en fazla 160 karakter)</label><input id="i-text" className="input" required maxLength={160} value={f.text || ""} onChange={set("text")} />
          <div className="formgrid">
            <div><label htmlFor="i-badge">Rozet (isteğe bağlı, ör. Yeni)</label><input id="i-badge" className="input" maxLength={24} value={f.badge || ""} onChange={set("badge")} /></div>
            <div><label htmlFor="i-href">Bağlantı (isteğe bağlı)</label><input id="i-href" className="input" maxLength={300} value={f.href || ""} onChange={set("href")} {...link} /></div>
          </div></>) : (<>
          <label htmlFor="i-title">Başlık (en fazla 90 karakter)</label><input id="i-title" className="input" required maxLength={90} value={f.title || ""} onChange={set("title")} />
          <label htmlFor="i-body">Açıklama (en fazla 280 karakter)</label><textarea id="i-body" className="input" maxLength={280} value={f.body || ""} onChange={set("body")} />
          <div className="formgrid">
            <div><label htmlFor="i-cta">Düğme metni</label><input id="i-cta" className="input" maxLength={40} value={f.cta_label || ""} onChange={set("cta_label")} /></div>
            <div><label htmlFor="i-ctah">Düğme bağlantısı</label><input id="i-ctah" className="input" maxLength={300} value={f.cta_href || ""} onChange={set("cta_href")} {...link} /></div>
          </div></>)}
        <div className="formgrid">
          <div><label htmlFor="i-st">Yayın başlangıcı (boş = hemen)</label><input id="i-st" className="input" type="datetime-local" value={f.starts_at} onChange={set("starts_at")} /></div>
          <div><label htmlFor="i-en">Yayın bitişi (boş = süresiz)</label><input id="i-en" className="input" type="datetime-local" value={f.ends_at} onChange={set("ends_at")} /></div>
        </div>
        <label className="check" style={{ marginTop: 10 }}><input type="checkbox" checked={f.active} onChange={set("active")} />Kaydedince yayında olsun</label>
        <p className="note small">Yalnızca canlıda gerçekten sunulan özellikleri duyurun (ör. kripto ile ödeme henüz yok).</p>
        <div className="modal-foot"><button type="button" className="btn secondary" onClick={onClose}>Vazgeç</button><button className="btn" disabled={busy}>{busy ? "Kaydediliyor…" : "Öğeyi kaydet"}</button></div>
      </form>
    </Modal>
  );
}
