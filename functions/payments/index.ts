// PrimeSIM payments: Stripe Checkout for eSIM orders and wallet top-ups, and admin refunds to card.
// Secrets: STRIPE_SECRET_KEY (set in Supabase dashboard). SUPABASE_* are provided by the platform.
import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const ORIGINS = ["https://theprimesim.com", "https://www.theprimesim.com", "https://primesim-os.vercel.app"];
// The admin console (separate domain) calls only the "refund" action; it is never used as a Stripe return URL.
const CORS_ORIGINS = [...ORIGINS, "https://admin.theprimesim.com", "https://primesim-admin.vercel.app"];
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && CORS_ORIGINS.includes(origin) ? origin : ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, origin);

  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  if (!stripeKey) return json({ error: "payments not configured" }, 503, origin);
  const stripe = new Stripe(stripeKey);

  const auth = req.headers.get("Authorization") ?? "";
  const userDb = createClient(URL_, ANON, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await userDb.auth.getUser();
  if (!user) return json({ error: "sign in required" }, 401, origin);
  const svc = createClient(URL_, SERVICE);

  let body: Record<string, string> = {};
  try { body = await req.json(); } catch { return json({ error: "invalid body" }, 400, origin); }
  const site = body.origin && ORIGINS.includes(body.origin) ? body.origin : ORIGINS[0];

  try {
    if (body.action === "create") {
      // Only payments visible to this user (RLS) can be paid.
      let q = userDb.from("payments").select("id,amount_usd,purpose,order_id").eq("provider", "stripe").eq("status", "pending");
      q = body.order_id ? q.eq("order_id", body.order_id) : q.eq("id", body.payment_id);
      const { data: pay } = await q.maybeSingle();
      if (!pay) return json({ error: "nothing to pay" }, 404, origin);

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: user.email,
        client_reference_id: pay.id,
        metadata: { payment_id: pay.id, user_id: user.id, purpose: pay.purpose },
        payment_intent_data: { metadata: { payment_id: pay.id } },
        line_items: [{
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(Number(pay.amount_usd) * 100),
            product_data: { name: pay.purpose === "wallet_topup" ? "PrimeSIM wallet top-up" : "PrimeSIM eSIM data plan" },
          },
        }],
        success_url: `${site}/order?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${site}/order?cancelled=1${pay.order_id ? `&id=${pay.order_id}` : ""}`,
      });
      await svc.rpc("svc_attach_session", { p_payment: pay.id, p_session: session.id });
      return json({ url: session.url }, 200, origin);
    }

    if (body.action === "confirm" || body.action === "reconcile") {
      // confirm: one session after redirect. reconcile: re-check this user's pending payments (browser closed after paying).
      const sessions: string[] = [];
      if (body.action === "confirm" && body.session_id) sessions.push(body.session_id);
      if (body.action === "reconcile") {
        const { data } = await userDb.from("payments").select("provider_ref").eq("provider", "stripe").eq("status", "pending").not("provider_ref", "is", null).limit(10);
        (data || []).forEach((p) => sessions.push(p.provider_ref));
      }
      const results = [];
      for (const id of sessions) {
        const s = await stripe.checkout.sessions.retrieve(id);
        if (s.metadata?.user_id !== user.id) { results.push({ session: id, error: "not yours" }); continue; }
        if (s.payment_status !== "paid" || s.currency !== "usd") { results.push({ session: id, status: s.payment_status }); continue; }
        const { data, error } = await svc.rpc("svc_confirm_payment", {
          p_payment: s.metadata.payment_id, p_session: s.id, p_amount_cents: s.amount_total,
          p_raw: { session: s.id, payment_intent: s.payment_intent, amount_total: s.amount_total, currency: s.currency, livemode: s.livemode },
        });
        results.push(error ? { session: id, error: error.message } : { session: id, ...data });
      }
      return json(body.action === "confirm" ? (results[0] ?? { error: "missing session" }) : { results }, 200, origin);
    }

    if (body.action === "refund") {
      // Admin only: the refund row was created by admin_refund_order(order, 'card', ...) and is 'pending'.
      // RBAC (migration 030): active admin with permission refunds.approve, on an MFA-verified session (aal2).
      const token = auth.replace(/^Bearer\s+/i, "");
      let aal: unknown = null;
      try {
        const part = token.split(".")[1] ?? "";
        aal = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="))).aal;
      } catch { /* treated as no MFA */ }
      if (aal !== "aal2") return json({ error: "mfa_required" }, 403, origin);
      const { data: allowed, error: permErr } = await svc.rpc("svc_admin_has", { p_uid: user.id, p_perm: "refunds.approve" });
      if (permErr) return json({ error: "permission check failed" }, 500, origin);
      if (allowed !== true) return json({ error: "forbidden: refunds.approve required" }, 403, origin);
      if (!body.refund_id) return json({ error: "missing refund_id" }, 400, origin);

      const { data: ref } = await svc.from("refunds")
        .select("id,order_id,amount_usd,status,method,payment_id,payments(provider,provider_ref,status)")
        .eq("id", body.refund_id).maybeSingle();
      const pay = ref?.payments as { provider: string; provider_ref: string | null; status: string } | null;
      if (!ref || ref.method !== "card") return json({ error: "refund not found" }, 404, origin);
      if (ref.status !== "pending") return json({ refund_id: ref.id, status: ref.status, idempotent: true }, 200, origin);
      if (!pay || pay.provider !== "stripe" || pay.status !== "succeeded" || !pay.provider_ref) {
        return json({ error: "no refundable Stripe payment" }, 409, origin);
      }

      const cents = Math.round(Number(ref.amount_usd) * 100);
      let stripeRefund: Stripe.Refund | null = null;
      let failure: string | null = null;
      try {
        const s = await stripe.checkout.sessions.retrieve(pay.provider_ref, { expand: ["payment_intent"] });
        const pi = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id;
        if (!pi) throw new Error("checkout session has no payment_intent");
        stripeRefund = await stripe.refunds.create(
          { payment_intent: pi, amount: cents, reason: "requested_by_customer", metadata: { refund_id: ref.id, order_id: ref.order_id } },
          { idempotencyKey: `primesim-refund-${ref.id}` },   // a retried click never refunds twice
        );
        if (stripeRefund.status === "failed" || stripeRefund.status === "canceled") failure = stripeRefund.failure_reason ?? stripeRefund.status;
      } catch (e) {
        failure = e instanceof Error ? e.message : "stripe refund error";
      }

      const status = failure ? "failed" : stripeRefund!.status === "succeeded" ? "succeeded" : "pending";
      const { data, error } = await svc.rpc("svc_confirm_refund", {
        p_refund: ref.id, p_stripe_refund: stripeRefund?.id ?? null,
        p_amount_cents: stripeRefund?.amount ?? cents, p_status: status, p_error: failure,
      });
      if (error) return json({ error: error.message }, 500, origin);
      return json(failure ? { ...data, error: failure } : data, failure ? 502 : 200, origin);
    }

    return json({ error: "unknown action" }, 400, origin);
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "payment error" }, 500, origin);
  }
});
