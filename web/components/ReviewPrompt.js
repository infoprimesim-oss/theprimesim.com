"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { callFn } from "../lib/session";
import { useLang, useT } from "../lib/i18n";
import { localizePlanName } from "../lib/plan-names";
import Flag from "./Flag";
import { Stars } from "./Reviews";

const TITLE_MAX = 80;
const BODY_MAX = 1000;
const DISMISS_KEY = (id) => `ps_review_later_${id}`;

/**
 * Post-purchase review prompt for /esims. Lists the signed-in customer's completed orders that the
 * database says are eligible (my_reviewable_orders) and the status of reviews already sent.
 * Renders nothing when there is nothing to show or the RPC is not available yet.
 */
export default function ReviewPrompt() {
  const t = useT("reviews");
  const [orders, setOrders] = useState(null);
  const [hidden, setHidden] = useState({});

  const load = async () => {
    try {
      const { data, error } = await supabase.rpc("my_reviewable_orders");
      if (error) { setOrders([]); return; }
      setOrders(Array.isArray(data) ? data : []);
    } catch { setOrders([]); }
  };
  useEffect(() => {
    load();
    const h = {};
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith("ps_review_later_")) h[k.slice(16)] = true; } } catch {}
    setHidden(h);
  }, []);

  if (!orders) return null;
  const open = orders.filter((o) => o.eligible && !hidden[o.order_id]);
  // sent reviews: pending/rejected, or published in the last 14 days
  const sent = orders.filter((o) => o.review && (o.review.status !== "published"
    || Date.now() - new Date(o.review.published_at || 0).getTime() < 14 * 864e5));
  if (!open.length && !sent.length) return null;

  const later = (id) => {
    try { localStorage.setItem(DISMISS_KEY(id), "1"); } catch {}
    setHidden((h) => ({ ...h, [id]: true }));
  };

  return (
    <section className="review-prompt-wrap" aria-label={t("prompt.title")}>
      {open.map((o) => <ReviewForm key={o.order_id} order={o} t={t} onDone={load} onLater={() => later(o.order_id)} />)}
      {sent.map((o) => <ReviewStatus key={o.order_id} order={o} t={t} onDone={load} />)}
    </section>
  );
}

function OrderLine({ order, t }) {
  const { lang } = useLang();
  const tc = useT("common");
  const plan = order.product_name || order.destination || "";
  const title = localizePlanName(plan, lang, tc);
  return (
    <div className="review-prompt-order">
      <Flag name={plan} size="sm" label={title} />
      <span><strong>{title}</strong>{order.order_no ? <span className="note"> · {t("prompt.order", { no: order.order_no })}</span> : null}</span>
    </div>
  );
}

function ReviewForm({ order, t, onDone, onLater, initial, onCancel }) {
  const [rating, setRating] = useState(initial?.rating || 0);
  const [hover, setHover] = useState(0);
  const [title, setTitle] = useState(initial?.title || "");
  const [body, setBody] = useState(initial?.body || "");
  const [anon, setAnon] = useState(!!initial?.anonymous);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [done, setDone] = useState(null);
  const id = order.order_id;

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) { setMsg(t("prompt.pickRating")); return; }
    setBusy(true); setMsg(null);
    const { data, error } = await supabase.rpc("submit_review", {
      p_order: id, p_rating: rating, p_title: title.trim() || null, p_body: body.trim() || null, p_anonymous: anon,
    });
    setBusy(false);
    if (error) { setMsg(t("prompt.error")); return; }
    setDone(data);
    // AI pre-check for the moderator (flags only; never publishes). Fire and forget.
    if (data?.review_id) callFn("review-moderator", { review_id: data.review_id }).catch(() => {});
    setTimeout(() => onDone?.(), 2500);
  };

  if (done) {
    return (
      <div className="card review-prompt review-prompt-done" role="status">
        <strong>{t("prompt.thanks")}</strong>
        {done.display_name && <span className="note"> {t("prompt.shownAs", { name: done.anonymous ? t("card.anonymous") : done.display_name })}</span>}
      </div>
    );
  }

  const shown = hover || rating;
  return (
    <form className="card review-prompt" onSubmit={submit}>
      <div className="review-prompt-head">
        <div>
          <h2 className="review-prompt-title">{t("prompt.title")}</h2>
          <p className="note">{t("prompt.intro")}</p>
        </div>
      </div>
      <OrderLine order={order} t={t} />
      <fieldset className="review-rate" onMouseLeave={() => setHover(0)}>
        <legend>{t("prompt.rating")}</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={`review-rate-star${n <= shown ? " on" : ""}`} onMouseEnter={() => setHover(n)}>
            <input type="radio" name={`rating-${id}`} value={n} checked={rating === n} onChange={() => setRating(n)} />
            <svg viewBox="0 0 20 20" width="30" height="30" aria-hidden="true" focusable="false">
              <path d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.7L10 14.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
            </svg>
            <span className="review-sr">{t("prompt.star", { count: n })}</span>
          </label>
        ))}
      </fieldset>
      <label className="review-field">
        <span>{t("prompt.titleLabel")}</span>
        <input className="input" maxLength={TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("prompt.titlePh")} />
      </label>
      <label className="review-field">
        <span>{t("prompt.bodyLabel")} <span className="review-chars">{`${body.length}/${BODY_MAX}`}</span></span>
        <textarea className="input" rows={4} maxLength={BODY_MAX} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("prompt.bodyPh")} />
      </label>
      <label className="review-anon">
        <input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} /> {t("prompt.anonymous")}
      </label>
      {msg && <p className="review-error" role="alert">{msg}</p>}
      <div className="review-actions">
        <button className="btn" type="submit" disabled={busy}>{busy ? t("prompt.sending") : t("prompt.submit")}</button>
        {onLater && <button className="btn secondary" type="button" onClick={onLater}>{t("prompt.later")}</button>}
        {onCancel && <button className="btn secondary" type="button" onClick={onCancel}>✕</button>}
      </div>
    </form>
  );
}

function ReviewStatus({ order, t, onDone }) {
  const r = order.review;
  const [editing, setEditing] = useState(false);
  if (editing) return <ReviewForm order={order} t={t} initial={r} onDone={() => { setEditing(false); onDone?.(); }} onCancel={() => setEditing(false)} />;
  const text = r.status === "published" ? t("prompt.published") : r.status === "rejected" ? t("prompt.rejected") : t("prompt.pending");
  return (
    <div className={`card review-prompt review-status review-status-${r.status}`}>
      <OrderLine order={order} t={t} />
      <div className="review-status-line">
        <Stars value={r.rating} label={t("card.stars", { n: r.rating })} />
        <span>{text}</span>
        {r.status === "pending" && <button type="button" className="btn secondary small" onClick={() => setEditing(true)}>{t("prompt.edit")}</button>}
      </div>
      {r.status === "rejected" && r.rejection_reason && <p className="note">{t("prompt.reason")}: {r.rejection_reason}</p>}
    </div>
  );
}
