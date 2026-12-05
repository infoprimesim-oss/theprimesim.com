// Server-side catalogue access for /plans and /plans/[slug]: reads the public `catalogue` view with
// the publishable key and lets Next.js cache the response for five minutes (shared by every page).
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase";
import { buildDetail, buildListing, indexCatalogue, isSlug, loadCatalogueRows, resolveSlug } from "./plans";

const cachedFetch = (input, init) => fetch(input, { ...init, next: { revalidate: 300, tags: ["catalogue"] } });

let client = null;
const server = () => (client ||= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: cachedFetch },
}));

/** Indexed catalogue, or null when Supabase cannot be reached (pages then load it in the browser). */
export const getCatalogueIndex = cache(async () => {
  try {
    const rows = await loadCatalogueRows(server(), { timeoutMs: 10000 });
    return rows.length ? indexCatalogue(rows) : null;
  } catch (e) {
    console.warn("[plans] catalogue not available on the server:", e?.message || e);
    return null;
  }
});

export async function getListing() {
  const index = await getCatalogueIndex();
  return index ? buildListing(index) : null;
}

/**
 * { status: "ok", detail } | { status: "redirect", to } | { status: "missing" } | { status: "unavailable" }
 */
export async function getDetail(rawSlug) {
  const slug = String(rawSlug || "").toLowerCase();
  if (!isSlug(slug)) return { status: "missing" };
  const index = await getCatalogueIndex();
  if (!index) return { status: "unavailable" };
  const hit = resolveSlug(index, slug);
  if (!hit) return { status: "missing" };
  if (!hit.exact || rawSlug !== slug) return { status: "redirect", to: hit.slug };
  return { status: "ok", detail: buildDetail(index, hit.slug) };
}
