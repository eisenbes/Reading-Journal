// Deletes one inactive account, then the cover pictures it saved.

export interface Project {
  url: string;
  publicKey: string;
  secretKey: string;
}

export class Refused extends Error {
  constructor(reason: string, readonly status: number) {
    super(reason);
  }
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const PAGE = 100;

/**
 * The database makes the decision, acting as the person who asked: it refuses anyone who is not an admin,
 * and any account used in the last 30 days. Covers are only touched once it says the account is gone, which it
 * also says for an account deleted earlier, so asking again finishes a job that stopped halfway.
 * Returns whether every cover was removed.
 */
export async function removeAccount(id: unknown, authorization: string, project: Project, request: typeof fetch = fetch): Promise<boolean> {
  if (typeof id !== "string" || !UUID.test(id)) throw new Refused("bad-request", 400);
  const res = await request(project.url + "/rest/v1/rpc/delete_inactive_account", {
    method: "POST",
    headers: { Authorization: authorization, apikey: project.publicKey, "Content-Type": "application/json" },
    body: JSON.stringify({ target: id }),
  });
  if (!res.ok) {
    const code = (await res.json().catch(() => null))?.code;
    if (code === "42501") throw new Refused("admins-only", 403);
    if (code === "P0001") throw new Refused("in-use", 409);
    throw new Refused("failed", 502);
  }
  await res.body?.cancel();
  try {
    await removeCovers(id, project, request);
    return true;
  } catch (e) {
    console.error("delete-account:", e instanceof Error ? e.message : e);
    return false;
  }
}

async function removeCovers(id: string, project: Project, request: typeof fetch) {
  const headers: Record<string, string> = { apikey: project.secretKey, "Content-Type": "application/json" };
  // Only the older kind of key is a token. The newer kind is refused in this header.
  if (project.secretKey.startsWith("eyJ")) headers.Authorization = "Bearer " + project.secretKey;
  const storage = async (method: string, path: string, body: unknown) => {
    const res = await request(project.url + "/storage/v1/object/" + path, { method, headers, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} covers answered ${res.status}`);
    return await res.json();
  };
  let before = "";
  for (;;) {
    const files: { name: string }[] = await storage("POST", "list/covers", { prefix: id, limit: PAGE, offset: 0 });
    if (!files.length) return;
    if (files[0].name === before) throw new Error("covers are still there after removing them");
    before = files[0].name;
    await storage("DELETE", "covers", { prefixes: files.map((f) => id + "/" + f.name) });
  }
}
