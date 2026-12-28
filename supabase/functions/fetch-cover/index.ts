// Fetches a book cover from a link so the app can keep its own copy.
// Browsers stop a page from copying pictures off other sites, so this does it for them.
// It stores nothing: it hands the picture back, and the app saves it in the reader's own covers folder.
// Only signed-in readers can use it, and it will not open private or internal addresses.

import { CoverError, getCover } from "./cover.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const fail = (reason: string, status: number) => Response.json({ error: reason }, { status, headers: CORS });

/** Supabase is replacing its older keys, so use the newer one where the project has it. */
function publicKey(): string {
  const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
  return keys.default ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
}

/** The app's public key also counts as a valid token, so ask who this is rather than trusting the token alone. */
async function signedIn(req: Request): Promise<boolean> {
  const auth = req.headers.get("Authorization");
  if (!auth) return false;
  const res = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", {
    headers: { Authorization: auth, apikey: publicKey() },
  });
  await res.body?.cancel();
  return res.ok;
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return fail("bad-request", 405);
  if (!await signedIn(req)) return fail("sign-in", 401);
  const link = (await req.json().catch(() => null))?.url;
  if (typeof link !== "string" || link.length > 4000) return fail("bad-link", 400);
  try {
    const { bytes } = await getCover(link);
    // octet-stream, because the Supabase library reads any other type as text and spoils the picture
    return new Response(bytes, { headers: { ...CORS, "Content-Type": "application/octet-stream", "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    if (e instanceof CoverError) return fail(e.message, 422);
    console.error("fetch-cover:", e instanceof Error ? e.name + " " + e.message : e);
    return fail("unreachable", 422);
  }
}

Deno.serve(handle);
