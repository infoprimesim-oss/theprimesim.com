"use client";
import "flag-icons/css/flag-icons.min.css";
import "./catalog.css";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { BUCKET, LANGS } from "./api";
import { useMemo } from "react";
import { COUNTRIES, COUNTRY_CODES, countryMatches, countryTr } from "./countries";

/* ── Overlay: drawer / modal with Escape, focus trap and focus return ── */
export function Overlay({ kind = "drawer", title, onClose, footer, narrow, busy, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    const el = ref.current;
    const focusables = () => [...el.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')];
    (focusables().find((x) => x.dataset.autofocus !== undefined) || el).focus();
    const onKey = (e) => {
      if (e.key === "Escape" && !busy) { e.stopPropagation(); onClose(); }
      if (e.key !== "Tab") return;
      const f = focusables(); if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    el.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { el.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; prev?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className={`ct-scrim${kind === "modal" ? " ct-modal-wrap" : ""}`} onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={kind === "modal" ? `ct-modal${narrow ? " narrow" : ""}` : "ct-drawer"}>
        <div className="ct-head"><h2>{title}</h2><button type="button" className="iconbtn" aria-label="Kapat" disabled={busy} onClick={onClose}>✕</button></div>
        <div className="ct-body">{children}</div>
        {footer && <div className="ct-foot">{footer}</div>}
      </div>
    </div>
  );
}

/* ── Flags ── */
export function Flag({ code, lg }) {
  const c = String(code || "").toUpperCase();
  if (!COUNTRIES[c]) return <span className="ct-globe" aria-hidden="true">{c.slice(0, 2) || "?"}</span>;
  return <span className={`ct-flag fi fi-${c.toLowerCase()}${lg ? " lg" : ""}`} role="img" aria-label={countryTr(c)} title={`${countryTr(c)} (${c})`} />;
}
export function PlanFlags({ planType, countries, max = 4 }) {
  const list = countries || [];
  if (planType === "global") return <span className="ct-flags"><span className="ct-globe" title="Global">G</span><span className="note small">{list.length} ülke</span></span>;
  if (planType === "local") return <span className="ct-flags"><Flag code={list[0]} /><span className="note small">{list[0] ? countryTr(list[0]) : "—"}</span></span>;
  return (
    <span className="ct-flags" title={list.map(countryTr).join(", ")}>
      {list.slice(0, max).map((c) => <Flag key={c} code={c} />)}
      <span className="note small">{list.length > max ? `+${list.length - max}` : list.length ? "" : "ülke yok"}</span>
    </span>
  );
}

/* ── Image from the catalogue bucket ──
   The console CSP allows img-src 'self' data: blob: only, so remote images are fetched (connect-src allows
   the Supabase origin) and shown through a blob: URL. */
const cache = new Map();
export function useBlobUrl(url) {
  const [src, setSrc] = useState(() => (url && (url.startsWith("blob:") || url.startsWith("data:")) ? url : cache.get(url) || null));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    if (!url) return setSrc(null);
    if (url.startsWith("blob:") || url.startsWith("data:")) return setSrc(url);
    if (cache.has(url)) return setSrc(cache.get(url));
    let alive = true;
    setSrc(null);
    fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })
      .then((b) => { const u = URL.createObjectURL(b); cache.set(url, u); if (alive) setSrc(u); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [url]);
  return { src, failed };
}
export function Thumb({ url, alt = "" }) {
  const { src, failed } = useBlobUrl(url);
  if (!url) return <span className="ct-thumb empty" aria-hidden="true">—</span>;
  if (!src) return <span className="ct-thumb empty" title={failed ? "Görsel yüklenemedi" : "Yükleniyor"}>{failed ? "!" : "…"}</span>;
  return <img className="ct-thumb" src={src} alt={alt} />;
}

/* ── Client-side resize + compression: longest side <= 1600 px, WebP (JPEG where the browser cannot encode WebP) ── */
const MAX_SIDE = 1600, MAX_INPUT = 25 * 1024 * 1024, MAX_OUTPUT = 3 * 1024 * 1024;
const toBlob = (canvas, type, q) => new Promise((res) => canvas.toBlob(res, type, q));
export async function compressImage(file) {
  if (!/^image\/(jpeg|png|webp|avif|gif)$/.test(file.type)) throw new Error("Desteklenen biçimler: JPG, PNG, WebP, AVIF.");
  if (file.size > MAX_INPUT) throw new Error("Dosya çok büyük (en çok 25 MB).");
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("Görsel okunamadı. Dosya bozuk olabilir ya da tarayıcı bu biçimi desteklemiyor."); }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d"); ctx.imageSmoothingQuality = "high"; ctx.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  let blob = null;
  for (const q of [0.82, 0.7, 0.55]) {
    blob = await toBlob(canvas, "image/webp", q);
    if (!blob || blob.type !== "image/webp") { blob = await toBlob(canvas, "image/jpeg", q); }   // Safari: no WebP encoder
    if (blob && blob.size <= MAX_OUTPUT) break;
  }
  if (!blob) throw new Error("Görsel sıkıştırılamadı.");
  if (blob.size > MAX_OUTPUT) throw new Error("Görsel sıkıştırıldıktan sonra da 3 MB'ı aşıyor.");
  return { blob, width: w, height: h, ext: blob.type === "image/webp" ? "webp" : "jpg", original: { width: Math.round(w / scale), height: Math.round(h / scale), size: file.size } };
}
const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const safe = (s) => String(s || "new").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "new";

/** Drag & drop image field. value = public URL; onChange(url | null). folder: products | destinations | regions. */
export function ImageUpload({ label, value, onChange, folder, entity, name = "image", disabled, hint }) {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState(null);
  const [local, setLocal] = useState(null);           // blob: preview of the image just uploaded
  const input = useRef(null);
  const { src, failed } = useBlobUrl(local || value);
  useEffect(() => { setLocal(null); setInfo(null); setErr(null); }, [entity]);

  async function take(file) {
    if (!file || disabled) return;
    setErr(null); setBusy(true);
    try {
      const out = await compressImage(file);
      const path = `${folder}/${safe(entity)}/${safe(name)}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.${out.ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, out.blob, { contentType: out.blob.type, cacheControl: "31536000", upsert: false });
      if (error) throw new Error(/row-level security|Unauthorized|403/i.test(error.message) ? "Görsel yükleme yetkiniz yok (catalog.edit gerekli)." : error.message);
      const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      setLocal(URL.createObjectURL(out.blob));
      setInfo(`${out.width}×${out.height} px · ${kb(out.blob.size)} ${out.ext.toUpperCase()} (özgün: ${out.original.width}×${out.original.height} px, ${kb(out.original.size)})`);
      onChange(url);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  return (
    <div>
      <label>{label}</label>
      <div className={`ct-upload${over ? " over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}>
        {src ? <img src={src} alt="Önizleme" /> : <div className="ph">{value ? (failed ? "Önizleme yüklenemedi" : "Yükleniyor…") : "Görsel yok"}</div>}
        <div className="info">
          <p className="note small">{hint || "Görseli buraya sürükleyin ya da seçin. Tarayıcıda en uzun kenar 1600 px olacak şekilde küçültülür ve WebP olarak sıkıştırılır."}</p>
          <div className="ct-inline" style={{ flexWrap: "wrap" }}>
            <button type="button" className="btn small secondary" disabled={disabled || busy} onClick={() => input.current?.click()}>{busy ? "Yükleniyor…" : value ? "Değiştir" : "Görsel seç"}</button>
            {value && <button type="button" className="btn small danger" disabled={disabled || busy} onClick={() => { setLocal(null); setInfo(null); onChange(null); }}>Kaldır</button>}
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="ct-sr" tabIndex={-1} aria-label={label}
              onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          {info && <p className="ct-hint" role="status">{info}</p>}
          {err && <p className="ct-warn bad" role="alert">{err}</p>}
        </div>
      </div>
    </div>
  );
}

/* ── Text per language (tabs) ── */
export function LangText({ label, value, onChange, rows = 4, max, disabled, single, hint }) {
  const [lang, setLang] = useState("tr");
  const v = value || {};
  const cur = LANGS.find((l) => l.code === lang);
  const set = (t) => { const next = { ...v }; if (t) next[lang] = t; else delete next[lang]; onChange(next); };
  const Field = single ? "input" : "textarea";
  return (
    <div>
      <label>{label}</label>
      <div className="ct-langs" role="tablist" aria-label={`${label}: dil`}>
        {LANGS.map((l) => (
          <button key={l.code} type="button" role="tab" aria-selected={lang === l.code} className={lang === l.code ? "on" : ""} onClick={() => setLang(l.code)}>
            {l.code.toUpperCase()}{v[l.code] && <span className="dot" title="Dolu" />}
          </button>
        ))}
      </div>
      <Field className="input" style={{ marginTop: 8 }} rows={single ? undefined : rows} dir={cur.rtl ? "rtl" : "ltr"} lang={lang} maxLength={max} disabled={disabled}
        aria-label={`${label} (${cur.label})`} placeholder={`${cur.label}…`} value={v[lang] || ""} onChange={(e) => set(e.target.value)} />
      <p className="ct-hint">{hint || ""}{max ? ` ${(v[lang] || "").length} / ${max}` : ""}</p>
    </div>
  );
}

/* ── Countries multi-select with flags + search ── */
export function CountryPicker({ value, onChange, single, disabled }) {
  const [q, setQ] = useState("");
  const sel = value || [];
  const list = useMemo(() => COUNTRY_CODES.filter((c) => countryMatches(c, q)).sort((a, b) => countryTr(a).localeCompare(countryTr(b), "tr")), [q]);
  const toggle = (c) => {
    if (single) return onChange(sel[0] === c ? [] : [c]);
    onChange(sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c].sort());
  };
  return (
    <div>
      {!!sel.length && (
        <div className="ct-chips">
          {sel.map((c) => (
            <span className="ct-chip" key={c}><Flag code={c} />{countryTr(c)}
              {!disabled && <button type="button" aria-label={`${countryTr(c)} kaldır`} onClick={() => toggle(c)}>✕</button>}</span>
          ))}
          {!single && sel.length > 3 && !disabled && <button type="button" className="ct-link danger" onClick={() => onChange([])}>Tümünü kaldır</button>}
        </div>
      )}
      <input className="input" type="search" disabled={disabled} placeholder="Ülke ara: ad veya kod (Türkiye, TR…)" aria-label="Ülke ara" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="ct-picklist" role="listbox" aria-multiselectable={!single} aria-label="Ülkeler">
        {list.slice(0, 300).map((c) => (
          <button type="button" key={c} role="option" aria-selected={sel.includes(c)} disabled={disabled} className={`ct-pick${sel.includes(c) ? " on" : ""}`} onClick={() => toggle(c)}>
            <Flag code={c} /><span>{countryTr(c)}</span><span className="code">{sel.includes(c) ? "✓ " : ""}{c}</span>
          </button>
        ))}
        {!list.length && <p className="note small" style={{ padding: 10 }}>Sonuç yok.</p>}
      </div>
      <p className="ct-hint">{single ? "Yerel paket tek ülke kapsar." : `${sel.length} ülke seçili.`}</p>
    </div>
  );
}

export function SortTh({ id, sort, onSort, children, className }) {
  const on = sort.key === id;
  return (
    <th className={className} aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button type="button" onClick={() => onSort({ key: id, desc: on ? !sort.desc : false })}>{children}<span aria-hidden="true">{on ? (sort.desc ? "▼" : "▲") : "↕"}</span></button>
    </th>
  );
}
