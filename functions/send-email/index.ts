// PrimeSIM send-email: delivers the transactional e-mail queue (public.email_outbox, migration 060) over SMTP.
// Deploy with verify_jwt = FALSE. Server-to-server only; a call is accepted when it carries either
//   • header  x-cron-secret: <EMAIL_CRON_SECRET>            (pg_cron / private.email_kick), or
//   • the service-role key (Authorization: Bearer …) or a project secret key (apikey: sb_secret_…).
// The publishable / anon key and user JWTs are refused.
//
// Secrets (owner sets them in Supabase → Edge Functions → Secrets; never in code, git or chat):
//   SMTP_USER, SMTP_PASS (required; the mailbox password is typed by the owner only),
//   EMAIL_CRON_SECRET (16+ random characters).
//   With defaults, all changeable: SMTP_HOST (mega.promail.com.tr — ProMail / hosting.com.tr),
//   SMTP_PORT (465), SMTP_SECURE (true | ssl = implicit TLS; false | starttls = STARTTLS),
//   SMTP_FROM ("PrimeSIM <noreply@primesimobile.com>"), SMTP_REPLY_TO (support@primesimobile.com),
//   SMTP_EHLO_NAME (theprimesim.com).
//   Edge Functions cannot open outgoing connections to ports 25 and 587 → keep port 465 (implicit TLS).
//   SMTP_USER must be allowed to send as the SMTP_FROM address (normally the same mailbox).
//
// Body (JSON):
//   {"action":"run","limit":20}       send what is due (default action)
//   {"action":"verify"}               connect + log in to the SMTP server, send nothing
//   {"action":"test","to":"…","template":"generic|esim_ready|refund_processed|welcome","locale":"tr"}
//                                     send one sample e-mail directly (default recipient: the sender address)
// Never logs secrets, recipients or message bodies — only outbox ids, stages and SMTP reply codes.
import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { buildMime, envelopeAddress, parseMailbox, SmtpError, SmtpSession, type Mailbox, type SmtpConfig } from "./smtp.ts";
import { render, samplePayload, TemplateError, TEMPLATES } from "./templates.ts";

const DEFAULT_HOST = "mega.promail.com.tr";
const DEFAULT_FROM = "PrimeSIM <noreply@primesimobile.com>";
const DEFAULT_REPLY_TO = "support@primesimobile.com";
const BUDGET_MS = 40_000;            // stop claiming after this; one in-flight message may finish
const RESERVED = /(^|\.)(invalid|test|example|localhost)$|^example\.(com|net|org)$/i;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i % (y.length || 1)];
  return diff === 0 && y.length > 0;
}

function serviceKeys(): string[] {
  const keys: string[] = [];
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) keys.push(legacy);
  try {
    const named = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    for (const v of Object.values(named)) if (typeof v === "string" && v) keys.push(v);
  } catch { /* not set */ }
  const single = Deno.env.get("SUPABASE_SECRET_KEY");
  if (single) keys.push(single);
  return keys;
}

function authorized(req: Request): boolean {
  const cron = Deno.env.get("EMAIL_CRON_SECRET") ?? "";
  const given = req.headers.get("x-cron-secret") ?? "";
  if (cron.length >= 16 && given && safeEqual(given, cron)) return true;
  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const apikey = req.headers.get("apikey") ?? "";
  for (const k of serviceKeys()) {
    if ((bearer && safeEqual(bearer, k)) || (apikey && safeEqual(apikey, k))) return true;
  }
  return false;
}

interface Config { smtp: SmtpConfig; from: Mailbox; replyTo?: Mailbox }

function config(): Config | string {
  const host = (Deno.env.get("SMTP_HOST") ?? "").trim() || DEFAULT_HOST;
  const user = (Deno.env.get("SMTP_USER") ?? "").trim();
  const pass = Deno.env.get("SMTP_PASS") ?? "";
  const missing = [["SMTP_USER", user], ["SMTP_PASS", pass]].filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) return `missing secret(s): ${missing.join(", ")}`;
  const port = Number((Deno.env.get("SMTP_PORT") ?? "465").trim());
  if (!Number.isInteger(port) || port < 1 || port > 65535) return "SMTP_PORT is not a port number";
  const mode = (Deno.env.get("SMTP_SECURE") ?? "").trim().toLowerCase();
  const SSL = ["true", "ssl", "tls", "1", "yes"], START = ["false", "starttls", "0", "no"];
  if (mode && !SSL.includes(mode) && !START.includes(mode)) return "SMTP_SECURE must be true (ssl) or false (starttls)";
  const secure: "ssl" | "starttls" = mode ? (SSL.includes(mode) ? "ssl" : "starttls") : (port === 465 ? "ssl" : "starttls");
  if (port === 25 || port === 587) return `port ${port} is blocked for Supabase Edge Functions — use 465 with SMTP_SECURE=true`;
  const from = parseMailbox((Deno.env.get("SMTP_FROM") ?? "").trim() || DEFAULT_FROM);
  if (!from) return "SMTP_FROM is not a valid address";
  const replyRaw = (Deno.env.get("SMTP_REPLY_TO") ?? DEFAULT_REPLY_TO).trim();
  const replyTo = replyRaw ? parseMailbox(replyRaw) : null;
  if (replyRaw && !replyTo) return "SMTP_REPLY_TO is not a valid address";
  const ehloName = (Deno.env.get("SMTP_EHLO_NAME") ?? "").trim() || "theprimesim.com";
  if (!/^[A-Za-z0-9.-]{1,253}$/.test(ehloName)) return "SMTP_EHLO_NAME is not a host name";
  return {
    smtp: { host, port, secure, user, pass, ehloName, timeoutMs: 15000 }, from,
    replyTo: replyTo && replyTo.address.toLowerCase() !== from.address.toLowerCase() ? replyTo : undefined,
  };
}

function db() {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? serviceKeys()[0];
  return createClient(Deno.env.get("SUPABASE_URL")!, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const smtpInfo = (e: SmtpError) => ({ stage: e.stage, code: e.code, message: e.message.slice(0, 300) });

// A 5xx on RCPT TO means "this recipient does not exist" unless the server is talking about limits.
function isPermanent(e: SmtpError): boolean {
  return e.stage === "rcpt" && e.code !== null && e.code >= 500 && e.code < 600 &&
    !/limit|exceed|rate|quota|too many|try again|temporar|later/i.test(e.message);
}

interface Row { id: string; to_email: string; to_name: string | null; template: string; locale: string; payload: Record<string, unknown>; attempts: number }

async function deliver(session: SmtpSession, cfg: Config, row: Row, messageId: string): Promise<string> {
  const to = envelopeAddress(row.to_email);
  if (!to || RESERVED.test(to.slice(to.lastIndexOf("@") + 1))) throw new TemplateError("recipient address unusable or reserved test domain");
  const mail = await render(row.template, row.locale, row.payload ?? {}, row.to_name);
  const mime = buildMime({
    from: cfg.from, replyTo: cfg.replyTo, to: { name: row.to_name, address: to }, subject: mail.subject,
    text: mail.text, html: mail.html, inline: mail.inline, messageId,
  });
  return await session.send(cfg.from.address, to, mime);
}

async function run(cfg: Config, limit: number) {
  const started = Date.now();
  const supa = db();
  const stats = { claimed: 0, sent: 0, retry: 0, failed: 0 };

  // Anything due? (no SMTP login for an empty queue)
  const now = new Date();
  const stale = new Date(now.getTime() - 10 * 60_000).toISOString();
  const { count, error: peekErr } = await supa.from("email_outbox").select("id", { count: "exact", head: true })
    .or(`and(status.eq.queued,next_attempt_at.lte.${now.toISOString()}),and(status.eq.sending,claimed_at.lt.${stale})`);
  if (peekErr) return json({ ok: false, error: "queue_read_failed", detail: peekErr.message }, 500);
  if (!count) return json({ ok: true, ...stats, ms: Date.now() - started });

  // Log in BEFORE claiming: a server / password problem must not use up the attempts of queued e-mails.
  let session: SmtpSession;
  try {
    session = await SmtpSession.open(cfg.smtp);
  } catch (e) {
    const info = e instanceof SmtpError ? smtpInfo(e) : { stage: "connect", code: null, message: "unexpected error" };
    console.error("send-email smtp unavailable", JSON.stringify({ stage: info.stage, code: info.code }));
    return json({ ok: false, error: "smtp_unavailable", smtp: info, due: count }, 503);
  }

  const domain = cfg.from.address.slice(cfg.from.address.lastIndexOf("@") + 1);
  let stop: string | null = null;
  try {
    for (let i = 0; i < limit && !stop && Date.now() - started < BUDGET_MS; i++) {
      const { data, error } = await supa.rpc("svc_email_claim", { p_limit: 1 });
      if (error) { stop = `claim_failed: ${error.message}`; break; }
      const row = (data as Row[] | null)?.[0];
      if (!row) break;
      stats.claimed++;

      let ok = false, providerId: string | null = null, errText: string | null = null, permanent = false;
      try {
        // the same Message-ID on every attempt: a retry after an unclear failure is recognisable as a duplicate
        providerId = await deliver(session, cfg, row, `ps-${row.id}@${domain}`);
        ok = true;
      } catch (e) {
        if (e instanceof TemplateError) {
          errText = `render: ${e.message}`; permanent = true;
        } else if (e instanceof SmtpError) {
          errText = `smtp ${e.stage}: ${e.message}`;
          permanent = isPermanent(e);
          if (e.connectionLevel) {
            // connection is gone or the account is refused: one reconnect, otherwise end this run
            session.close();
            try { session = await SmtpSession.open(cfg.smtp); } catch { stop = `smtp ${e.stage}`; }
          } else {
            try { await session.reset(); } catch { session.close(); try { session = await SmtpSession.open(cfg.smtp); } catch { stop = "smtp reset"; } }
          }
        } else {
          errText = `error: ${e instanceof Error ? e.name : "unknown"}`;
        }
      }

      const { error: resErr } = await supa.rpc("svc_email_result", {
        p_id: row.id, p_ok: ok, p_provider_id: providerId, p_error: errText, p_permanent: permanent,
      });
      if (resErr) { stop = `result_failed: ${resErr.message}`; }
      if (ok) stats.sent++; else if (permanent || row.attempts >= 5) stats.failed++; else stats.retry++;
      console.log("send-email", JSON.stringify({ id: row.id, template: row.template, attempt: row.attempts, ok, permanent, error: ok ? undefined : errText?.slice(0, 120) }));
    }
  } finally {
    await session.quit();
  }
  return json({ ok: !stop, ...stats, stopped: stop ?? undefined, ms: Date.now() - started }, stop ? 502 : 200);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  if (!authorized(req)) return json({ error: "unauthorized" }, 401);

  let body: Record<string, unknown> = {};
  try { const t = await req.text(); body = t ? JSON.parse(t) : {}; } catch { return json({ error: "invalid body" }, 400); }
  const action = String(body.action ?? "run");

  const cfg = config();
  if (typeof cfg === "string") return json({ ok: false, error: "not_configured", detail: cfg }, 503);
  const where = { host: cfg.smtp.host, port: cfg.smtp.port, secure: cfg.smtp.secure, from: cfg.from.address, reply_to: cfg.replyTo?.address };

  try {
    if (action === "run") {
      const limit = Math.max(1, Math.min(Number(body.limit) || 20, 50));
      return await run(cfg, limit);
    }

    if (action === "verify" || action === "test") {
      let session: SmtpSession;
      try {
        session = await SmtpSession.open(cfg.smtp);
      } catch (e) {
        return json({ ok: false, error: "smtp_unavailable", smtp: e instanceof SmtpError ? smtpInfo(e) : null, ...where }, 502);
      }
      try {
        if (action === "verify") return json({ ok: true, login: "accepted", ...where });

        const template = String(body.template ?? "generic");
        if (!(TEMPLATES as readonly string[]).includes(template)) return json({ error: "unknown template", templates: TEMPLATES }, 400);
        const to = envelopeAddress(String(body.to ?? cfg.from.address));
        if (!to) return json({ error: "invalid recipient" }, 400);
        const mail = await render(template, body.locale ?? "en", samplePayload(template), "Test");
        const domain = cfg.from.address.slice(cfg.from.address.lastIndexOf("@") + 1);
        const messageId = `ps-test-${crypto.randomUUID()}@${domain}`;
        const mime = buildMime({ from: cfg.from, replyTo: cfg.replyTo, to: { address: to }, subject: `[TEST] ${mail.subject}`, text: mail.text, html: mail.html, inline: mail.inline, messageId });
        const reply = await session.send(cfg.from.address, to, mime);
        return json({ ok: true, sent: true, template, message_id: messageId, server_reply: reply, bytes: mime.length, ...where });
      } catch (e) {
        if (e instanceof SmtpError) return json({ ok: false, error: "smtp_error", smtp: smtpInfo(e), ...where }, 502);
        throw e;
      } finally {
        await session.quit();
      }
    }

    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error("send-email error", action, e instanceof Error ? e.name : "unknown");
    return json({ ok: false, error: "send-email error" }, 500);
  }
});
