// Best-effort country of the visitor for the in-app calling region check (UAE block).
// Vercel sets x-vercel-ip-country from the client IP. The browser passes this value to
// start_call/answer_call as p_client_country; the database also uses the country seen by the
// turn-credentials edge function. Not a security boundary on its own (see docs/in-app-calling.md).
export const dynamic = "force-dynamic";

export async function GET(request) {
  const raw = (request.headers.get("x-vercel-ip-country") || "").trim().toUpperCase();
  const country = /^[A-Z]{2}$/.test(raw) ? raw : null;
  return Response.json({ country }, { headers: { "Cache-Control": "no-store" } });
}
