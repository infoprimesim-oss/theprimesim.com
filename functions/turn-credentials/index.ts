// PrimeSIM in-app calling: ICE server credentials (STUN + Cloudflare Realtime TURN) and the
// server-side country check. Deploy with verify_jwt = true.
//
// Secrets (set by the owner in Supabase → Edge Functions → Secrets; never in code):
//   CF_TURN_KEY_ID, CF_TURN_KEY_TOKEN — Cloudflare Realtime TURN key. Optional: without them the
//   function returns STUN only (calls still work on most networks, not behind strict NAT/firewalls).
//
// Response: { iceServers: RTCIceServer[], turn: boolean, ttl: number|null,
//             calling: { enabled, blocked, country } }
// When calling is blocked for the caller's country the response is 200 with blocked: true and
// iceServers: [] so the client can show a clear notice.
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const ORIGINS = ["https://theprimesim.com", "https://www.theprimesim.com", "https://primesim-os.vercel.app"];
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && (ORIGINS.includes(origin) || /^http:\/\/localhost:\d+$/.test(origin)) ? origin : ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const STUN_ONLY = [{ urls: ["stun:stun.cloudflare.com:3478"] }];
const TTL = 3600;

// Country of the request as seen by the edge (first header that carries a valid ISO code).
function requestCountry(req: Request): { country: string | null; source: string | null } {
  // Only edge-set headers; client-chosen hints go to start_call as p_client_country instead.
  for (const h of ["cf-ipcountry", "x-vercel-ip-country"]) {
    const v = (req.headers.get(h) || "").trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(v) && !["XX", "T1", "ZZ"].includes(v)) return { country: v, source: h };
  }
  return { country: null, source: null };
}

// Port 53 is blocked by browsers (Cloudflare docs) → drop those URLs to avoid ICE timeouts.
function cleanIce(servers: Array<{ urls: string | string[]; username?: string; credential?: string }>) {
  return servers
    .map((s) => {
      const urls = (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u) => !/:53(\?|$)/.test(u));
      return { ...s, urls };
    })
    .filter((s) => s.urls.length > 0);
}

async function cloudflareIce(keyId: string, token: string) {
  const res = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: TTL }),
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!res.ok) throw new Error(`cloudflare turn ${res.status}`);
  const body = await res.json();
  if (!Array.isArray(body?.iceServers)) throw new Error("cloudflare turn: no iceServers");
  return cleanIce(body.iceServers);
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, origin);

  const auth = req.headers.get("Authorization") ?? "";
  const userDb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: { user } } = await userDb.auth.getUser();
  if (!user) return json({ error: "sign in required" }, 401, origin);

  const svc = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { country, source } = requestCountry(req);
  const { data: check, error } = await svc.rpc("svc_calling_check", { p_auth_uid: user.id, p_country: country });
  if (error) {
    console.error("svc_calling_check failed:", error.message);
    return json({ error: "calling check failed" }, 500, origin);
  }
  const calling = { enabled: !!check?.enabled, blocked: !!check?.blocked, country: check?.country ?? null, source };
  if (!calling.enabled || calling.blocked) {
    return json({ iceServers: [], turn: false, ttl: null, calling }, 200, origin);
  }

  const keyId = Deno.env.get("CF_TURN_KEY_ID");
  const token = Deno.env.get("CF_TURN_KEY_TOKEN");
  if (keyId && token) {
    try {
      const iceServers = await cloudflareIce(keyId, token);
      return json({ iceServers, turn: true, ttl: TTL, calling }, 200, origin);
    } catch (e) {
      // never log the key or the generated credentials
      console.error("TURN credentials unavailable, falling back to STUN:", (e as Error).message);
    }
  }
  return json({ iceServers: STUN_ONLY, turn: false, ttl: null, calling }, 200, origin);
});
