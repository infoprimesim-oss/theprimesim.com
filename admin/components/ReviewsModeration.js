"use client";
/**
 * ReviewsModeration — self-contained moderation screen for verified customer reviews (BACKLOG 8f).
 * To be mounted by the orchestrator in the admin app (admin.theprimesim.com), e.g. /reviews.
 *
 *   import ReviewsModeration from "@/components/ReviewsModeration";
 *   <ReviewsModeration supabase={supabase} />
 *
 * Props
 *   supabase  a signed-in supabase-js client (publishable key + the admin's session)
 *   lang      "tr" | "en" (default "tr")
 *
 * Permission: 'reviews.moderate' (checked in the database by every admin RPC through
 * private.require_perm('reviews.moderate'), or private.require_admin() until RBAC is live).
 * Hide the menu item for users without that permission; the RPCs refuse them anyway.
 *
 * Uses: admin_list_reviews(p_status), admin_moderate_review(p_id, p_status, p_reason),
 *       edge function 'review-moderator' {review_id} (AI flags only).
 * Rules shown to the moderator: the customer's text is never edited; negative reviews are published
 * unless they break a rule; AI only suggests.
 * Plain React + inline styles, no other imports, so it works in any Next.js app.
 */
import { useCallback, useEffect, useState } from "react";

const T = {
  tr: {
    title: "Müşteri yorumları",
    intro: "Yalnızca doğrulanmış alıcıların yorumları. Metin asla düzenlenmez. Olumsuz yorumlar da, kurallara uyduğu sürece yayımlanır. Yapay zekâ yalnızca işaretler ve öneri verir; kararı siz verirsiniz.",
    tabs: { pending: "Bekleyen", published: "Yayında", rejected: "Reddedilen", all: "Tümü" },
    refresh: "Yenile", loading: "Yükleniyor…", empty: "Bu listede yorum yok.",
    publish: "Yayımla", reject: "Reddet", toPending: "Beklemeye al", recheck: "AI ile tekrar kontrol et",
    reasonPh: "Ret gerekçesi (müşteri görür)", reasonReq: "Ret için gerekçe yazın (en az 3 karakter).",
    confirmReject: "Reddi onayla", cancel: "Vazgeç",
    ai: "AI önerisi", aiNone: "AI kontrolü yok", aiErr: "AI kullanılamadı — elle değerlendirin",
    suggest: { approve: "onayla", reject: "reddet", manual: "elle bak" },
    flags: { profanity: "küfür/hakaret", pii: "kişisel veri", spam: "spam/bağlantı", off_topic: "konu dışı", competitor_promo: "rakip reklamı" },
    anon: "anonim", order: "Sipariş", notEligible: "Sipariş artık uygun değil (ör. iade edildi)", reason: "Gerekçe",
    forbidden: "Bu ekran için 'reviews.moderate' yetkisi gerekli.",
  },
  en: {
    title: "Customer reviews",
    intro: "Verified buyers only. Never edit the text. Publish negative reviews too unless they break a rule. AI only flags and suggests; you decide.",
    tabs: { pending: "Pending", published: "Published", rejected: "Rejected", all: "All" },
    refresh: "Refresh", loading: "Loading…", empty: "No reviews in this list.",
    publish: "Publish", reject: "Reject", toPending: "Back to pending", recheck: "Re-check with AI",
    reasonPh: "Rejection reason (visible to the customer)", reasonReq: "Give a rejection reason (min. 3 characters).",
    confirmReject: "Confirm reject", cancel: "Cancel",
    ai: "AI suggestion", aiNone: "Not checked by AI", aiErr: "AI unavailable — review manually",
    suggest: { approve: "approve", reject: "reject", manual: "manual" },
    flags: { profanity: "profanity", pii: "personal data", spam: "spam/link", off_topic: "off-topic", competitor_promo: "competitor promo" },
    anon: "anonymous", order: "Order", notEligible: "Order no longer eligible (e.g. refunded)", reason: "Reason",
    forbidden: "This screen needs the 'reviews.moderate' permission.",
  },
};
const FLAG_KEYS = ["profanity", "pii", "spam", "off_topic", "competitor_promo"];

const S = {
  wrap: { display: "grid", gap: 14, fontSize: 14, color: "#1b2140" },
  tabs: { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" },
  tab: (on) => ({ padding: "6px 12px", borderRadius: 99, border: "1px solid #e3e7f1", background: on ? "#262f5e" : "#fff", color: on ? "#fff" : "#262f5e", cursor: "pointer", fontWeight: 600 }),
  card: { background: "#fff", border: "1px solid #e3e7f1", borderRadius: 14, padding: 16, display: "grid", gap: 8 },
  row: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" },
  muted: { color: "#5d6585", fontSize: 13 },
  stars: { color: "#f2a516", letterSpacing: 1, fontSize: 16 },
  pill: (bg, fg) => ({ display: "inline-block", fontSize: 12, padding: "2px 8px", borderRadius: 99, background: bg, color: fg }),
  btn: (kind) => ({ border: kind === "ghost" ? "1px solid #e3e7f1" : 0, borderRadius: 10, padding: "7px 12px", cursor: "pointer", fontWeight: 600,
    background: kind === "good" ? "#1f8a5b" : kind === "bad" ? "#c2413b" : kind === "ghost" ? "#fff" : "#262f5e", color: kind === "ghost" ? "#262f5e" : "#fff" }),
  input: { flex: 1, minWidth: 220, padding: "7px 10px", border: "1px solid #e3e7f1", borderRadius: 10, font: "inherit" },
  text: { whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: 0, lineHeight: 1.5 },
  err: { color: "#c2413b" },
};

const statusPill = (s) => s === "published" ? S.pill("#e7f6ee", "#1f8a5b") : s === "rejected" ? S.pill("#fdecec", "#c2413b") : S.pill("#fff4e5", "#a35a00");
const fmt = (d) => { try { return new Date(d).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" }); } catch { return d || ""; } };

export default function ReviewsModeration({ supabase, lang = "tr", showHeader = true }) {
  const t = T[lang] || T.tr;
  const [tab, setTab] = useState("pending");
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setList(null); setError(null);
    const { data, error: e } = await supabase.rpc("admin_list_reviews", { p_status: tab === "all" ? null : tab });
    if (e) { setError(/forbidden|permission|42501/i.test(`${e.message} ${e.code}`) ? t.forbidden : e.message); setList([]); return; }
    setList(Array.isArray(data) ? data : []);
  }, [supabase, tab, t.forbidden]);
  useEffect(() => { load(); }, [load]);

  return (
    <div style={S.wrap}>
      {showHeader && <div>
        <h1 style={{ margin: "0 0 4px", fontSize: 22, color: "#262f5e" }}>{t.title}</h1>
        <p style={{ ...S.muted, margin: 0, maxWidth: 760 }}>{t.intro}</p>
      </div>}
      <div style={S.tabs} role="tablist">
        {["pending", "published", "rejected", "all"].map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} style={S.tab(tab === k)} onClick={() => setTab(k)}>{t.tabs[k]}</button>
        ))}
        <button type="button" style={S.btn("ghost")} onClick={load}>{t.refresh}</button>
      </div>
      {error && <p style={S.err}>{error}</p>}
      {list === null ? <p style={S.muted}>{t.loading}</p>
        : list.length === 0 ? (!error && <p style={S.muted}>{t.empty}</p>)
        : list.map((r) => <Item key={r.id} r={r} t={t} supabase={supabase} onChange={load} />)}
    </div>
  );
}

function Item({ r, t, supabase, onChange }) {
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState(null);
  const m = r.moderation || {};
  const flagged = FLAG_KEYS.filter((k) => m[k] === true);

  const moderate = async (status) => {
    if (status === "rejected" && reason.trim().length < 3) { setMsg(t.reasonReq); return; }
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("admin_moderate_review", { p_id: r.id, p_status: status, p_reason: status === "rejected" ? reason.trim() : null });
    setBusy(false);
    if (error) { setMsg(error.details || error.message); return; }
    onChange();
  };
  const recheck = async () => {
    setBusy(true); setMsg(null);
    const { error } = await supabase.functions.invoke("review-moderator", { body: { review_id: r.id } });
    setBusy(false);
    if (error) { let x = error.message; try { const j = await error.context?.json(); if (j?.error) x = j.error; } catch {} setMsg(x); return; }
    onChange();
  };

  return (
    <article style={S.card}>
      <div style={{ ...S.row, justifyContent: "space-between" }}>
        <div style={S.row}>
          <span style={S.stars} aria-label={`${r.rating}/5`}>{"★".repeat(r.rating)}<span style={{ color: "#d6dbe8" }}>{"★".repeat(5 - r.rating)}</span></span>
          <span style={statusPill(r.status)}>{t.tabs[r.status] || r.status}</span>
          <strong>{r.destination || r.product_name}</strong>
          {r.language && <span style={S.muted}>[{r.language}]</span>}
        </div>
        <span style={S.muted}>{fmt(r.created_at)}</span>
      </div>

      {r.title && <h3 style={{ margin: 0, fontSize: 15 }}>{r.title}</h3>}
      {r.body ? <p style={S.text}>{r.body}</p> : <p style={S.muted}>—</p>}

      <div style={S.muted}>
        {r.display_name}{r.anonymous ? ` (${t.anon})` : ""} · {r.customer_email}{r.country_iso2 ? ` · ${r.country_iso2}` : ""} · {t.order} {r.order_no} ({r.order_status}) · {r.product_name}
      </div>
      {r.eligible_now === false && <div style={S.err}>{t.notEligible}</div>}

      <div style={S.row}>
        <span style={S.muted}>{t.ai}:</span>
        {!m.checked_at ? <span style={S.muted}>{t.aiNone}</span> : (
          <>
            <span style={m.suggest === "approve" ? S.pill("#e7f6ee", "#1f8a5b") : m.suggest === "reject" ? S.pill("#fdecec", "#c2413b") : S.pill("#eef4fb", "#22609a")}>
              {t.suggest[m.suggest] || m.suggest}
            </span>
            {flagged.map((k) => <span key={k} style={S.pill("#fdecec", "#c2413b")}>{t.flags[k]}</span>)}
            {(m.ai === "error" || m.ai === "unavailable") && <span style={S.muted}>{t.aiErr}</span>}
            {Array.isArray(m.reasons) && m.reasons.length > 0 && <span style={S.muted}>— {m.reasons.join("; ")}</span>}
          </>
        )}
      </div>
      {r.status === "rejected" && r.rejection_reason && <div style={S.muted}>{t.reason}: {r.rejection_reason}</div>}

      {rejecting ? (
        <div style={S.row}>
          <input style={S.input} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t.reasonPh} autoFocus />
          <button type="button" style={S.btn("bad")} disabled={busy} onClick={() => moderate("rejected")}>{t.confirmReject}</button>
          <button type="button" style={S.btn("ghost")} disabled={busy} onClick={() => { setRejecting(false); setMsg(null); }}>{t.cancel}</button>
        </div>
      ) : (
        <div style={S.row}>
          {r.status !== "published" && <button type="button" style={S.btn("good")} disabled={busy || r.eligible_now === false} onClick={() => moderate("published")}>{t.publish}</button>}
          {r.status !== "rejected" && <button type="button" style={S.btn("bad")} disabled={busy} onClick={() => setRejecting(true)}>{t.reject}</button>}
          {r.status !== "pending" && <button type="button" style={S.btn("ghost")} disabled={busy} onClick={() => moderate("pending")}>{t.toPending}</button>}
          <button type="button" style={S.btn("ghost")} disabled={busy} onClick={recheck}>{t.recheck}</button>
        </div>
      )}
      {msg && <div style={S.err} role="alert">{msg}</div>}
    </article>
  );
}
