// Lets an admin delete an account that nobody has used for 30 days. See remove.ts for who decides what.

import { Refused, removeAccount } from "./remove.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

/** Supabase is replacing its older keys, so use the newer ones where the project has them. */
function key(newer: string, older: string): string {
  const keys = JSON.parse(Deno.env.get(newer) || "{}");
  return keys.default ?? Deno.env.get(older) ?? "";
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return reply({ error: "bad-request" }, 405);
  const authorization = req.headers.get("Authorization");
  if (!authorization) return reply({ error: "sign-in" }, 401);
  const id = (await req.json().catch(() => null))?.id;
  try {
    const covers = await removeAccount(id, authorization, {
      url: Deno.env.get("SUPABASE_URL") ?? "",
      publicKey: key("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"),
      secretKey: key("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"),
    });
    return reply({ covers });
  } catch (e) {
    if (e instanceof Refused) return reply({ error: e.message }, e.status);
    console.error("delete-account:", e instanceof Error ? e.name + " " + e.message : e);
    return reply({ error: "failed" }, 502);
  }
}

Deno.serve(handle);
