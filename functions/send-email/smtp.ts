// Minimal SMTP submission client + MIME builder on Deno's own TLS sockets (no dependency).
// Why not a library (5 Dec 2026, docs/email-service.md §2): denomailer 1.6.0 is reported to spin the CPU /
// crash in the Supabase Edge Runtime, and every nodemailer release below 10.1.4 carries published
// advisories while 10.x targets Node 20+ and could not be verified on the edge runtime from here.
// Scope on purpose: one recipient per message, AUTH PLAIN / LOGIN, implicit TLS (465) or STARTTLS,
// pure 7-bit messages (no SMTPUTF8 / 8BITMIME needed). Credentials are never sent without TLS and
// nothing in this file logs.

export type SmtpStage = "config" | "connect" | "greeting" | "ehlo" | "starttls" | "auth" | "mail" | "rcpt" | "data" | "body" | "quit";

export class SmtpError extends Error {
  constructor(
    public stage: SmtpStage,
    message: string,
    public code: number | null = null,
    /** true = the connection / account is the problem, not this message */
    public connectionLevel = true,
  ) {
    super(message);
    this.name = "SmtpError";
  }
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: "ssl" | "starttls";
  user: string;
  pass: string;
  ehloName: string;
  /** per command; the message body gets 2× */
  timeoutMs?: number;
}

const enc = new TextEncoder();
const dec = new TextDecoder();
const MAX_REPLY = 16 * 1024;

const b64 = (bytes: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const clean = (s: string) => s.replace(/[\x00-\x1f\x7f]+/g, " ").trim();

interface Reply { code: number; lines: string[]; text: string }

export class SmtpSession {
  private buf = new Uint8Array(0);
  private caps: string[] = [];
  private closed = false;

  private constructor(private conn: Deno.Conn, private cfg: SmtpConfig) {}

  /** Connect, upgrade to TLS, EHLO and authenticate. Throws SmtpError (connectionLevel) on any failure. */
  static async open(cfg: SmtpConfig): Promise<SmtpSession> {
    if (!cfg.host || !cfg.user || !cfg.pass) throw new SmtpError("config", "SMTP_HOST / SMTP_USER / SMTP_PASS not set");
    if (!Number.isInteger(cfg.port) || cfg.port < 1 || cfg.port > 65535) throw new SmtpError("config", "SMTP_PORT invalid");
    const t = cfg.timeoutMs ?? 15000;
    let conn: Deno.Conn;
    const opening: Promise<Deno.Conn> = cfg.secure === "ssl"
      ? Deno.connectTls({ hostname: cfg.host, port: cfg.port })
      : Deno.connect({ hostname: cfg.host, port: cfg.port });
    try {
      conn = await deadline(opening, t, "connect");
    } catch (e) {
      opening.then((c) => c.close()).catch(() => {});   // a connection that arrives after the timeout

      throw e instanceof SmtpError ? e : new SmtpError("connect", `cannot connect to ${cfg.host}:${cfg.port} (${errName(e)})`);
    }
    const s = new SmtpSession(conn, cfg);
    try {
      s.expect(await s.read("greeting"), [220], "greeting");
      await s.ehlo();
      if (cfg.secure === "starttls") {
        if (!s.caps.some((c) => c.toUpperCase() === "STARTTLS")) throw new SmtpError("starttls", "server does not offer STARTTLS; refusing to authenticate without TLS");
        s.expect(await s.cmd("STARTTLS", "starttls"), [220], "starttls");
        if (s.buf.length) throw new SmtpError("starttls", "unexpected data before TLS handshake");
        try {
          s.conn = await deadline(Deno.startTls(s.conn as Deno.TcpConn, { hostname: cfg.host }), t, "starttls");
        } catch (e) {
          throw e instanceof SmtpError ? e : new SmtpError("starttls", `TLS handshake failed (${errName(e)})`);
        }
        await s.ehlo();
      }
      await s.auth();
      return s;
    } catch (e) {
      s.close();
      throw e;
    }
  }

  /** One message to one recipient. Returns the server's final reply ("250 OK id=…"). */
  async send(from: string, to: string, message: Uint8Array): Promise<string> {
    this.expect(await this.cmd(`MAIL FROM:<${from}>`, "mail"), [250], "mail");
    const r = await this.cmd(`RCPT TO:<${to}>`, "rcpt");
    if (r.code !== 250 && r.code !== 251) throw new SmtpError("rcpt", r.text, r.code, false);
    this.expect(await this.cmd("DATA", "data"), [354], "data", false);
    await this.write(dotStuff(message), "body");
    await this.write(enc.encode("\r\n.\r\n"), "body");
    const done = await this.read("body", (this.cfg.timeoutMs ?? 15000) * 2);
    if (done.code !== 250) throw new SmtpError("body", done.text, done.code, false);
    return done.text;
  }

  /** Forget a half-finished transaction so the connection can be reused. */
  async reset(): Promise<void> {
    this.expect(await this.cmd("RSET", "mail"), [250], "mail");
  }

  async quit(): Promise<void> {
    try { if (!this.closed) await this.cmd("QUIT", "quit", 3000); } catch { /* closing anyway */ }
    this.close();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try { this.conn.close(); } catch { /* already closed */ }
  }

  private async ehlo(): Promise<void> {
    const r = this.expect(await this.cmd(`EHLO ${this.cfg.ehloName}`, "ehlo"), [250], "ehlo");
    this.caps = r.lines.slice(1);
  }

  private async auth(): Promise<void> {
    const line = this.caps.find((c) => /^AUTH[ =]/i.test(c)) ?? "";
    const mechs = line.replace(/^AUTH[ =]/i, "").toUpperCase().split(/\s+/).filter(Boolean);
    const user = enc.encode(this.cfg.user), pass = enc.encode(this.cfg.pass);
    let r: Reply;
    if (mechs.includes("PLAIN") || mechs.length === 0) {
      const tok = new Uint8Array(user.length + pass.length + 2);
      tok.set(user, 1);
      tok.set(pass, user.length + 2);
      r = await this.cmd(`AUTH PLAIN ${b64(tok)}`, "auth");
    } else if (mechs.includes("LOGIN")) {
      r = await this.cmd("AUTH LOGIN", "auth");
      if (r.code === 334) r = await this.cmd(b64(user), "auth");
      if (r.code === 334) r = await this.cmd(b64(pass), "auth");
    } else {
      // e.g. Outlook.com offers only XOAUTH2: a mailbox password cannot be used there
      throw new SmtpError("auth", `server offers no password login (AUTH ${mechs.join(" ")})`);
    }
    if (r.code !== 235) throw new SmtpError("auth", r.text, r.code);
  }

  private expect(r: Reply, codes: number[], stage: SmtpStage, connectionLevel = true): Reply {
    if (!codes.includes(r.code)) throw new SmtpError(stage, r.text, r.code, connectionLevel);
    return r;
  }

  private async cmd(line: string, stage: SmtpStage, timeoutMs?: number): Promise<Reply> {
    if (/[\r\n]/.test(line)) throw new SmtpError(stage, "line break in SMTP command", null, false);
    await this.write(enc.encode(line + "\r\n"), stage);
    return await this.read(stage, timeoutMs);
  }

  private async write(bytes: Uint8Array, stage: SmtpStage): Promise<void> {
    if (this.closed) throw new SmtpError(stage, "connection closed");
    try {
      await deadline((async () => {
        let o = 0;
        while (o < bytes.length) o += await this.conn.write(bytes.subarray(o));
      })(), (this.cfg.timeoutMs ?? 15000) * 2, stage, () => this.close());
    } catch (e) {
      this.close();
      throw e instanceof SmtpError ? e : new SmtpError(stage, `connection lost while sending (${errName(e)})`);
    }
  }

  // One SMTP reply: "250-first", "250-more", "250 last". Bounded in size and time.
  private async read(stage: SmtpStage, timeoutMs?: number): Promise<Reply> {
    if (this.closed) throw new SmtpError(stage, "connection closed");
    const lines: string[] = [];
    let code = 0;
    try {
      return await deadline((async () => {
        const chunk = new Uint8Array(4096);
        for (;;) {
          let nl: number;
          while ((nl = this.buf.indexOf(10)) >= 0) {
            const line = dec.decode(this.buf.subarray(0, nl)).replace(/\r$/, "");
            this.buf = this.buf.slice(nl + 1);
            const m = /^(\d{3})([ -])?(.*)$/.exec(line);
            if (!m) throw new SmtpError(stage, "malformed reply from server");
            code = Number(m[1]);
            lines.push(m[3] ?? "");
            if (m[2] !== "-") return { code, lines, text: clean(`${code} ${lines.join(" ")}`).slice(0, 300) };
          }
          if (this.buf.length > MAX_REPLY || lines.length > 100) throw new SmtpError(stage, "reply from server too long");
          const n = await this.conn.read(chunk);
          if (n === null) throw new SmtpError(stage, "server closed the connection");
          const next = new Uint8Array(this.buf.length + n);
          next.set(this.buf);
          next.set(chunk.subarray(0, n), this.buf.length);
          this.buf = next;
        }
      })(), timeoutMs ?? this.cfg.timeoutMs ?? 15000, stage, () => this.close());
    } catch (e) {
      this.close();
      throw e instanceof SmtpError ? e : new SmtpError(stage, `connection lost (${errName(e)})`);
    }
  }
}

function errName(e: unknown): string {
  // error class + first line only; socket errors never contain credentials
  const err = e as { name?: string; message?: string };
  return clean(`${err?.name ?? "Error"}: ${String(err?.message ?? "").split("\n")[0]}`).slice(0, 160);
}

function deadline<T>(p: Promise<T>, ms: number, stage: SmtpStage, onTimeout?: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      try { onTimeout?.(); } catch { /* ignore */ }
      reject(new SmtpError(stage, `timeout after ${ms} ms`));
    }, ms);
  });
  p.catch(() => {});   // a late rejection after the timeout must not become an unhandled rejection
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

function dotStuff(msg: Uint8Array): Uint8Array {
  const out: number[] = [];
  let lineStart = true;
  for (let i = 0; i < msg.length; i++) {
    if (lineStart && msg[i] === 46) out.push(46);
    out.push(msg[i]);
    lineStart = msg[i] === 10;
  }
  return new Uint8Array(out);
}

// ───────────────────────────── MIME ─────────────────────────────

export interface Mailbox { name?: string | null; address: string }
export interface InlineImage { cid: string; filename: string; contentType: string; data: Uint8Array }
export interface MailMessage {
  from: Mailbox;
  to: Mailbox;
  replyTo?: Mailbox;
  subject: string;
  text: string;
  html: string;
  inline?: InlineImage[];
  /** without angle brackets, e.g. "ps-<uuid>@primesimobile.com" */
  messageId: string;
  date?: Date;
}

const ADDR_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

/** Strict, ASCII-only address for the SMTP envelope. An IDN domain is converted to punycode. Null = unusable. */
export function envelopeAddress(input: string): string | null {
  const raw = String(input ?? "").trim();
  const at = raw.lastIndexOf("@");
  if (at < 1 || raw.length > 254) return null;
  let domain = raw.slice(at + 1);
  // deno-lint-ignore no-control-regex
  if (/[^\x00-\x7f]/.test(domain)) {
    try { domain = new URL(`http://${domain}`).hostname; } catch { return null; }
  }
  const addr = `${raw.slice(0, at)}@${domain}`;
  return ADDR_RE.test(addr) && !addr.includes("..") ? addr : null;
}

/** "PrimeSIM <support@primesimobile.com>" or a bare address → Mailbox. Null when the address is unusable. */
export function parseMailbox(input: string): Mailbox | null {
  const s = String(input ?? "").trim();
  const m = /^(.*)<([^<>]+)>$/.exec(s);
  const address = envelopeAddress(m ? m[2] : s);
  if (!address) return null;
  const name = m ? m[1].trim().replace(/^"(.*)"$/, "$1").trim() : "";
  return { name: name || null, address };
}

// deno-lint-ignore no-control-regex
const isAscii = (s: string) => /^[\x20-\x7e]*$/.test(s);
const headerSafe = (s: string) => String(s ?? "").replace(/[\x00-\x1f\x7f\u2028\u2029]+/g, " ").trim();

// RFC 2047 encoded-words (UTF-8, base64), short enough for a 76-character header line, split on character boundaries.
function encodedWords(s: string): string[] {
  const words: string[] = [];
  let cur: number[] = [];
  for (const ch of s) {
    const bytes = enc.encode(ch);
    if (cur.length + bytes.length > 39) { words.push(`=?UTF-8?B?${b64(new Uint8Array(cur))}?=`); cur = []; }
    cur.push(...bytes);
  }
  if (cur.length) words.push(`=?UTF-8?B?${b64(new Uint8Array(cur))}?=`);
  return words;
}

function foldHeader(name: string, value: string): string {
  const v = headerSafe(value);
  if (!isAscii(v)) return `${name}: ${encodedWords(v).join("\r\n ")}`;
  const out: string[] = [];
  let line = `${name}:`;
  for (const word of v.split(" ")) {
    if (line.length + 1 + word.length > 76 && line.length > name.length + 1) { out.push(line); line = ""; }
    line += ` ${word}`;
  }
  out.push(line);
  return out.join("\r\n");
}

function mailboxHeader(name: string, mb: Mailbox): string {
  const display = headerSafe(mb.name ?? "").slice(0, 120);
  if (!display) return `${name}: ${mb.address}`;
  const phrase = isAscii(display) ? `"${display.replace(/["\\]/g, "\\$&")}"` : encodedWords(display).join("\r\n ");
  return `${name}: ${phrase}\r\n <${mb.address}>`;
}

function rfc5322Date(d: Date): string {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const p = (n: number) => String(n).padStart(2, "0");
  return `${days[d.getUTCDay()]}, ${p(d.getUTCDate())} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()} ` +
    `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} +0000`;
}

function base64Lines(bytes: Uint8Array): string {
  return (b64(bytes).match(/.{1,76}/g) ?? []).join("\r\n");
}

function quotedPrintable(text: string): string {
  const out: string[] = [];
  for (const rawLine of text.split("\r\n")) {
    const bytes = enc.encode(rawLine);
    let line = "";
    const push = (tok: string) => {
      if (line.length + tok.length > 75) { out.push(line + "="); line = ""; }
      line += tok;
    };
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      const last = i === bytes.length - 1;
      const plain = (b >= 33 && b <= 126 && b !== 61) || ((b === 32 || b === 9) && !last);
      const dotOrFrom = line.length === 0 && (b === 46 || (b === 70 && rawLine.startsWith("From ") && i === 0));
      push(plain && !dotOrFrom ? String.fromCharCode(b) : "=" + b.toString(16).toUpperCase().padStart(2, "0"));
    }
    out.push(line);
  }
  return out.join("\r\n");
}

function textPart(type: string, content: string): string {
  const body = content.replace(/\r\n|\r|\n/g, "\r\n");
  const bytes = enc.encode(body);
  let high = 0;
  for (const b of bytes) if (b > 127) high++;
  // mostly non-ASCII (ru, ar, ja, zh): base64; otherwise quoted-printable stays readable and filter-friendly
  const useB64 = high > bytes.length / 4;
  return `Content-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: ${useB64 ? "base64" : "quoted-printable"}\r\n\r\n` +
    (useB64 ? base64Lines(bytes) : quotedPrintable(body)) + "\r\n";
}

function boundary(tag: string): string {
  const r = crypto.getRandomValues(new Uint8Array(12));
  return `=_ps_${tag}_${Array.from(r, (x) => x.toString(16).padStart(2, "0")).join("")}`;
}

/** Complete RFC 5322 message, 7-bit clean, CRLF line ends. */
export function buildMime(msg: MailMessage): Uint8Array {
  const alt = boundary("alt");
  const head = [
    mailboxHeader("From", msg.from),
    mailboxHeader("To", msg.to),
    ...(msg.replyTo ? [mailboxHeader("Reply-To", msg.replyTo)] : []),
    foldHeader("Subject", msg.subject),
    `Date: ${rfc5322Date(msg.date ?? new Date())}`,
    `Message-ID: <${headerSafe(msg.messageId).replace(/[<>\s]/g, "")}>`,
    "MIME-Version: 1.0",
    "Auto-Submitted: auto-generated",
    "X-Auto-Response-Suppress: All",
  ];
  const alternative = `Content-Type: multipart/alternative;\r\n boundary="${alt}"\r\n\r\n` +
    `--${alt}\r\n${textPart("text/plain", msg.text)}--${alt}\r\n${textPart("text/html", msg.html)}--${alt}--\r\n`;

  let body: string;
  if (msg.inline?.length) {
    const rel = boundary("rel");
    const images = msg.inline.map((im) => {
      const file = headerSafe(im.filename).replace(/[^A-Za-z0-9._-]/g, "_");
      return `--${rel}\r\nContent-Type: ${im.contentType}; name="${file}"\r\nContent-Transfer-Encoding: base64\r\n` +
        `Content-ID: <${im.cid}>\r\nContent-Disposition: inline; filename="${file}"\r\n\r\n${base64Lines(im.data)}\r\n`;
    }).join("");
    body = `Content-Type: multipart/related; type="multipart/alternative";\r\n boundary="${rel}"\r\n\r\n` +
      `--${rel}\r\n${alternative}${images}--${rel}--\r\n`;
  } else {
    body = alternative;
  }
  return enc.encode(head.join("\r\n") + "\r\n" + body);
}
