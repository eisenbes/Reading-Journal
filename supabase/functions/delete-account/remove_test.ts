// Run with: deno test supabase/functions/delete-account/
import { removeAccount } from "./remove.ts";

const ID = "11111111-2222-3333-4444-555555555555";
const eq = (a: unknown, b: unknown) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
};

/** A pretend Supabase that remembers what it was asked. */
function fake(files: string[], database: () => Response = () => Response.json(true), stuck = false) {
  const calls: { path: string; key: string; auth: string | null }[] = [];
  const request = ((url: string, init: RequestInit) => {
    const headers = new Headers(init.headers), body = JSON.parse(String(init.body)), path = new URL(url).pathname;
    calls.push({ path, key: headers.get("apikey")!, auth: headers.get("Authorization") });
    if (path.includes("/rpc/")) return Promise.resolve(database());
    if (path.endsWith("/list/covers")) {
      const inside = files.filter((f) => f.startsWith(body.prefix + "/")).slice(0, body.limit);
      return Promise.resolve(Response.json(inside.map((f) => ({ name: f.slice(body.prefix.length + 1) }))));
    }
    if (!stuck) files.splice(0, files.length, ...files.filter((f) => !body.prefixes.includes(f)));
    return Promise.resolve(Response.json([]));
  }) as unknown as typeof fetch;
  return { calls, request, files };
}
const run = (f: ReturnType<typeof fake>, id: unknown = ID, secretKey = "sb_secret_x") =>
  removeAccount(id, "Bearer admin", { url: "https://p.example", publicKey: "public", secretKey }, f.request).then((ok) => String(ok), (e) => e.message);
const refuse = (code: string) => () => Response.json({ code }, { status: 400 });

Deno.test("removes every cover of that account and nobody else's", async () => {
  const f = fake([...Array.from({ length: 250 }, (_, i) => `${ID}/${i}.jpg`), "someone-else/1.jpg"]);
  eq(await run(f), "true");
  eq(f.files, ["someone-else/1.jpg"]);
});
Deno.test("the database is asked as the admin, never with the secret key", async () => {
  const f = fake([]);
  await run(f);
  eq(f.calls[0], { path: "/rest/v1/rpc/delete_inactive_account", key: "public", auth: "Bearer admin" });
  eq(f.calls[1].auth, null);
});
Deno.test("an older secret key is also sent as a token", async () => {
  const f = fake([]);
  await run(f, ID, "eyJold");
  eq(f.calls[1].auth, "Bearer eyJold");
});
Deno.test("covers stay when the database refuses", async () => {
  for (const [code, reason] of [["42501", "admins-only"], ["P0001", "in-use"], ["XX000", "failed"]]) {
    const f = fake([`${ID}/1.jpg`], refuse(code));
    eq(await run(f), reason);
    eq(f.calls.length, 1);
  }
});
Deno.test("an account that is already gone still gets its covers removed", async () => {
  const f = fake([`${ID}/1.jpg`], () => Response.json(false));
  eq(await run(f), "true");
  eq(f.files, []);
});
Deno.test("says so when covers will not go, instead of trying for ever", async () => {
  eq(await run(fake([`${ID}/1.jpg`], undefined, true)), "false");
});
Deno.test("refuses anything that is not an account id", async () => {
  for (const id of [null, "", "../covers", ID + "/x", 5]) {
    const f = fake([]);
    eq(await run(f, id), "bad-request");
    eq(f.calls.length, 0);
  }
});
