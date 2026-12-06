"use client";
// Shared console UI: toasts, confirm dialogs, drawer, pagination, date range, states, data loading.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { supabase, errText } from "../lib/supabase";

// ───────── formatters ─────────
export const money = (v) => (v == null || v === "" ? "—" : "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const num = (v) => (v == null || v === "" ? "—" : Number(v).toLocaleString("tr-TR"));
export const pct = (v) => (v == null || v === "" ? "—" : `%${Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`);
export const dt = (v) => (v ? new Date(v).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "—");
export const d = (v) => (v ? new Date(String(v).length === 10 ? `${v}T00:00:00` : v).toLocaleDateString("tr-TR") : "—");
export const gb = (mb) => (mb == null ? "Sınırsız" : mb < 1024 ? `${num(mb)} MB` : `${(mb / 1024).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} GB`);
const p2 = (n) => String(n).padStart(2, "0");
export const iso = (date) => `${date.getFullYear()}-${p2(date.getMonth() + 1)}-${p2(date.getDate())}`;
export const daysAgo = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return iso(x); };

// ───────── labels ─────────
export const LABELS = {
  order: { pending: "Ödeme bekliyor", paid: "Ödendi", provisioning: "Hazırlanıyor", completed: "Tamamlandı", failed: "Başarısız", refunded: "İade edildi", cancelled: "İptal" },
  esim: { created: "Oluşturuldu", installed: "Kuruldu", active: "Aktif", depleted: "Veri bitti", expired: "Süresi doldu", cancelled: "İptal" },
  ticket: { open: "Açık", in_progress: "İşlemde", waiting_customer: "Müşteri bekleniyor", resolved: "Çözüldü", closed: "Kapalı" },
  priority: { urgent: "Acil", high: "Yüksek", medium: "Orta", low: "Düşük" },
  refund: { pending: "Onay bekliyor", processing: "İşleniyor", succeeded: "Tamamlandı", failed: "Başarısız / reddedildi" },
  payment: { pending: "Bekliyor", succeeded: "Başarılı", failed: "Başarısız" },
  channel: { web: "Web", app: "Uygulama", partner: "Partner", api: "API", admin: "Yönetici", legacy: "Eski panel", bulk: "Toplu (QR)" },
  provider: { stripe: "Kart (Stripe)", wallet: "Cüzdan", test: "Test" },
  method: { wallet: "Cüzdana", card: "Karta" },
  tenant: { house: "PrimeSIM", reseller: "Bayi", white_label: "White-label", api: "API partneri", affiliate: "Affiliate", enterprise: "Kurumsal" },
  wallet: { topup: "Yükleme", purchase: "Satın alma", cashback: "Cashback", refund: "İade", referral: "Davet bonusu", adjustment: "Düzeltme", expiry: "Süresi doldu" },
};
const TONES = {
  pending: "warn", paid: "good", provisioning: "", completed: "good", failed: "bad", refunded: "muted", cancelled: "muted",
  created: "", installed: "", active: "good", depleted: "warn", expired: "muted",
  open: "warn", in_progress: "", waiting_customer: "muted", resolved: "good", closed: "muted",
  urgent: "bad", high: "bad", medium: "warn", low: "muted", processing: "", succeeded: "good",
};
export const label = (kind, v) => LABELS[kind]?.[v] || v || "—";
export function Pill({ kind, value, tone }) {
  if (value == null || value === "") return <span className="note">—</span>;
  return <span className={`pill ${tone ?? TONES[value] ?? ""}`}>{label(kind, value)}</span>;
}

// ───────── toasts (also fed by lib/export.js through the "ps-toast" window event) ─────────
export const toast = (t, m) => window.dispatchEvent(new CustomEvent("ps-toast", { detail: { t, m } }));
export const toastError = (e) => toast("bad", typeof e === "string" ? e : errText(e) || "İşlem başarısız.");
export function ToastHost() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    let id = 0;
    const on = (ev) => {
      const item = { id: ++id, ...ev.detail };
      setItems((l) => [...l.slice(-3), item]);
      setTimeout(() => setItems((l) => l.filter((x) => x.id !== item.id)), item.t === "bad" ? 9000 : 5000);
    };
    window.addEventListener("ps-toast", on);
    return () => window.removeEventListener("ps-toast", on);
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((x) => (
        <div key={x.id} className={`toast ${x.t || ""}`}>
          <span>{x.m}</span>
          <button type="button" aria-label="Kapat" onClick={() => setItems((l) => l.filter((y) => y.id !== x.id))}>×</button>
        </div>
      ))}
    </div>
  );
}

// ───────── modal + confirm ─────────
function useEscape(onClose) {
  useEffect(() => {
    const on = (e) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [onClose]);
}
export function Modal({ title, children, onClose, wide }) {
  const ref = useRef(null);
  useEscape(onClose);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={`modal${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="modal-head"><h2>{title}</h2><button type="button" className="iconbtn" aria-label="Kapat" onClick={onClose}>×</button></div>
        {children}
      </div>
    </div>
  );
}

const ConfirmCtx = createContext(() => Promise.resolve(false));
// const confirm = useConfirm();  const r = await confirm({ title, body, confirmLabel, danger, reason: true, check: "…" });
// Resolves false when dismissed, true when confirmed, or { reason, checked } when reason / check was asked for.
export const useConfirm = () => useContext(ConfirmCtx);
export function ConfirmProvider({ children }) {
  const [ask, setAsk] = useState(null);
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const confirm = useCallback((opts) => new Promise((resolve) => { setReason(""); setChecked(false); setAsk({ ...opts, resolve }); }), []);
  const close = (v) => { ask?.resolve(v); setAsk(null); };
  const min = ask?.reason ? (ask.reasonMin ?? 5) : 0;
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {ask && (
        <Modal title={ask.title || "Emin misiniz?"} onClose={() => close(false)}>
          <form onSubmit={(e) => { e.preventDefault(); if (reason.trim().length >= min) close(ask.reason || ask.check ? { reason: reason.trim(), checked } : true); }}>
            {ask.body && <div className="modal-body">{ask.body}</div>}
            {ask.reason && (<>
              <label htmlFor="confirm-reason">{ask.reasonLabel || "Gerekçe (denetim kaydına yazılır)"}</label>
              <textarea id="confirm-reason" className="input" required minLength={min} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
            </>)}
            {ask.check && <label className="check"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />{ask.check}</label>}
            <div className="modal-foot">
              <button type="button" className="btn secondary" onClick={() => close(false)}>Vazgeç</button>
              <button className={`btn${ask.danger ? " danger-solid" : ""}`} disabled={reason.trim().length < min} autoFocus={!ask.reason}>{ask.confirmLabel || "Onayla"}</button>
            </div>
          </form>
        </Modal>
      )}
    </ConfirmCtx.Provider>
  );
}

// ───────── drawer ─────────
export function Drawer({ title, sub, onClose, children, actions }) {
  const ref = useRef(null);
  useEscape(onClose);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div className="overlay end" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : "Ayrıntı"} tabIndex={-1} ref={ref}>
        <header className="drawer-head">
          <div><h2>{title}</h2>{sub && <p className="note">{sub}</p>}</div>
          <div className="drawer-actions">{actions}<button type="button" className="iconbtn" aria-label="Kapat" onClick={onClose}>×</button></div>
        </header>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>
  );
}

// ───────── states ─────────
export const Loading = ({ text = "Yükleniyor…" }) => <div className="state" role="status"><span className="spinner" aria-hidden="true" />{text}</div>;
export const Empty = ({ title = "Kayıt yok", children }) => <div className="state empty"><b>{title}</b>{children && <p className="note">{children}</p>}</div>;
export const ErrorBox = ({ error, onRetry }) => (
  <div className="state error" role="alert"><b>Veri alınamadı</b><p className="note">{typeof error === "string" ? error : errText(error)}</p>
    {onRetry && <button type="button" className="btn small secondary" onClick={onRetry}>Yeniden dene</button>}</div>
);
// Wraps a table: first load -> spinner, error -> retry box, no rows -> empty text, reload -> keeps the old rows dimmed.
export function DataState({ loading, error, empty, emptyTitle, emptyText, onRetry, children }) {
  if (error) return <ErrorBox error={error} onRetry={onRetry} />;
  if (loading && empty) return <Loading />;
  if (empty) return <Empty title={emptyTitle}>{emptyText}</Empty>;
  return <div className={loading ? "stale" : ""}>{children}</div>;
}

// ───────── data loading ─────────
// const { data, error, loading, reload } = useRpc("admin_orders_search", args, { skip });  (reloads when args change)
export function useRpc(fn, args, { skip = false } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: !skip });
  const key = JSON.stringify(args ?? {});
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (skip) return;
    const mine = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    const { data, error } = await supabase.rpc(fn, JSON.parse(key));
    if (mine !== seq.current) return;
    setState((s) => ({ data: error ? s.data : data, error, loading: false }));
  }, [fn, key, skip]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}
// Runs a write RPC with toast feedback; returns the data or null on error.
export async function act(fn, args, okText) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) { toastError(error); return null; }
  if (okText) toast("good", typeof okText === "function" ? okText(data) : okText);
  return data ?? true;
}
// All pages of a paged search RPC (for exports). Stops at `cap` rows.
export async function fetchAll(fn, args, { page = 200, cap = 5000 } = {}) {
  const rows = [];
  for (let offset = 0; offset < cap; offset += page) {
    const { data, error } = await supabase.rpc(fn, { ...args, p_limit: page, p_offset: offset });
    if (error) throw new Error(errText(error));
    rows.push(...(data?.rows || []));
    if ((data?.rows || []).length < page || rows.length >= (data?.total ?? 0)) break;
  }
  return rows;
}
export function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

// ───────── pagination ─────────
export function Pagination({ total = 0, limit = 50, offset = 0, onChange }) {
  if (!total) return null;
  const page = Math.floor(offset / limit) + 1, pages = Math.max(1, Math.ceil(total / limit));
  return (
    <nav className="pager" aria-label="Sayfalama">
      <span className="note">{num(offset + 1)}–{num(Math.min(offset + limit, total))} / {num(total)}</span>
      <div>
        <button type="button" className="btn small secondary" disabled={page <= 1} onClick={() => onChange(offset - limit)}>Önceki</button>
        <span className="note">Sayfa {page} / {pages}</span>
        <button type="button" className="btn small secondary" disabled={page >= pages} onClick={() => onChange(offset + limit)}>Sonraki</button>
      </div>
    </nav>
  );
}

// ───────── date range ─────────
const monthStart = (shift = 0) => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth() + shift, 1); };
export const PRESETS = [
  ["today", "Bugün", () => [iso(new Date()), iso(new Date())]],
  ["7d", "Son 7 gün", () => [daysAgo(6), iso(new Date())]],
  ["30d", "Son 30 gün", () => [daysAgo(29), iso(new Date())]],
  ["90d", "Son 90 gün", () => [daysAgo(89), iso(new Date())]],
  ["month", "Bu ay", () => [iso(monthStart()), iso(new Date())]],
  ["prev", "Geçen ay", () => [iso(monthStart(-1)), iso(new Date(monthStart().getTime() - 86400000))]],
  ["year", "Bu yıl", () => [`${new Date().getFullYear()}-01-01`, iso(new Date())]],
];
export const presetRange = (key) => { const p = PRESETS.find((x) => x[0] === key) || PRESETS[2]; const [from, to] = p[2](); return { from, to, preset: p[0] }; };
export const rangeText = (r) => (r?.from || r?.to ? `${r.from ? d(r.from) : "…"} – ${r.to ? d(r.to) : "…"}` : "Tüm zamanlar");
// value: { from, to, preset }; allowAll adds "Tüm zamanlar" (from/to = null)
export function DateRange({ value, onChange, allowAll }) {
  return (
    <div className="daterange">
      <div><label htmlFor="dr-preset">Dönem</label>
        <select id="dr-preset" className="input" value={value.preset || "custom"}
          onChange={(e) => { const k = e.target.value; if (k === "all") onChange({ from: null, to: null, preset: "all" }); else if (k !== "custom") onChange(presetRange(k)); else onChange({ ...value, preset: "custom" }); }}>
          {allowAll && <option value="all">Tüm zamanlar</option>}
          {PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          <option value="custom">Özel aralık</option>
        </select></div>
      <div><label htmlFor="dr-from">Başlangıç</label>
        <input id="dr-from" className="input" type="date" value={value.from || ""} max={value.to || undefined} onChange={(e) => onChange({ ...value, from: e.target.value || null, preset: "custom" })} /></div>
      <div><label htmlFor="dr-to">Bitiş</label>
        <input id="dr-to" className="input" type="date" value={value.to || ""} min={value.from || undefined} onChange={(e) => onChange({ ...value, to: e.target.value || null, preset: "custom" })} /></div>
    </div>
  );
}

// ───────── small pieces ─────────
export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(([k, l, badge]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} className={value === k ? "on" : ""} onClick={() => onChange(k)}>
          {l}{badge ? <span className="badge">{badge}</span> : null}</button>
      ))}
    </div>
  );
}
export function Stat({ label: l, value, sub, delta, tone }) {
  return (
    <div className={`card kpi${tone ? ` ${tone}` : ""}`}>
      <div className="label">{l}</div><div className="value">{value}</div>
      {(sub || delta != null) && <div className="sub">{delta != null && <DeltaText value={delta} />} {sub}</div>}
    </div>
  );
}
export const delta = (now, prev) => (prev == null || Number(prev) === 0 ? null : (100 * (Number(now) - Number(prev))) / Math.abs(Number(prev)));
function DeltaText({ value }) {
  if (value == null || !isFinite(value)) return null;
  const up = value >= 0;
  return <span className={up ? "up" : "down"}>{up ? "▲" : "▼"} %{Math.abs(value).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}</span>;
}
export const KV = ({ rows }) => <dl className="kv">{rows.filter(Boolean).map(([k, v]) => [<dt key={`k${k}`}>{k}</dt>, <dd key={`v${k}`}>{v ?? "—"}</dd>])}</dl>;
export function Copy({ text, children }) {
  if (!text) return children || null;
  return <button type="button" className="copy" title="Kopyala" onClick={async (e) => { e.stopPropagation(); try { await navigator.clipboard.writeText(text); toast("good", "Kopyalandı."); } catch { toast("bad", "Kopyalanamadı."); } }}>{children || text}</button>;
}
export const useMemoArgs = (obj) => useMemo(() => obj, [JSON.stringify(obj)]); // eslint-disable-line react-hooks/exhaustive-deps
