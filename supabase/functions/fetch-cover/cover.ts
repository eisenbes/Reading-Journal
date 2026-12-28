// Getting the picture: which addresses are allowed, following links, and telling a picture from a web page.

const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 15000;
const MAX_HOPS = 5;

/** Google's search pages and its share links. Not Google Books, whose pages do name a cover. */
const GOOGLE = /^(www\.|images\.|consent\.)?google\.[a-z.]+$|^share\.google$|^images\.app\.goo\.gl$/;

/** A reason the app can explain to the reader. */
export class CoverError extends Error {}

export function privateIp(ip: string): boolean {
  if (ip.includes(":")) return !/^[23]/.test(ip) || /^2002:|^2001:0?:/i.test(ip); // only ordinary public IPv6, without the tunnelling ranges
  const [a, b, c] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && (b === 18 || b === 19));
}

async function resolveHost(host: string): Promise<string[]> {
  const found = await Promise.allSettled([Deno.resolveDns(host, "A"), Deno.resolveDns(host, "AAAA")]);
  return found.flatMap((r) => r.status === "fulfilled" ? r.value : []);
}

async function checkUrl(link: string, base: string | undefined, resolve: typeof resolveHost): Promise<URL> {
  let u: URL;
  try {
    u = new URL(link, base);
  } catch {
    throw new CoverError("bad-link");
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) throw new CoverError("bad-link");
  const inside = GOOGLE.test(u.hostname) ? u.searchParams.get("imgurl") : null;
  if (inside && inside !== link) return checkUrl(inside, undefined, resolve); // a Google Images result names the picture inside its link
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const ips = host.includes(":") || /^[\d.]+$/.test(host) ? [host] : await resolve(host);
  if (!ips.length) throw new CoverError("unreachable");
  if (ips.some(privateIp)) throw new CoverError("bad-link");
  return u;
}

async function readCapped(res: Response): Promise<Uint8Array<ArrayBuffer>> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new CoverError("too-big");
    parts.push(chunk);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}

/** What the file really is, whatever the site calls it. */
export function imageType(b: Uint8Array): string {
  const s = String.fromCharCode(...b.subarray(0, 16));
  if (s.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (s.startsWith("\x89PNG")) return "image/png";
  if (s.startsWith("GIF8")) return "image/gif";
  if (s.startsWith("RIFF") && s.slice(8, 12) === "WEBP") return "image/webp";
  if (/^ftypavi[fs]/.test(s.slice(4))) return "image/avif";
  return "";
}

/** The picture a web page offers for link previews, which on a book's page is its cover. */
export function previewImage(html: string): string {
  for (const [tag] of html.matchAll(/<meta\s[^>]*>/gi)) {
    if (!/(?:property|name)\s*=\s*["']?(?:og:image(?::secure_url)?|twitter:image)["'\s>]/i.test(tag)) continue;
    const m = tag.match(/content\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const link = (m?.[1] ?? m?.[2] ?? "").replace(/&amp;/gi, "&").trim();
    if (link) return link;
  }
  return "";
}

export async function getCover(link: string, get: typeof fetch = fetch, resolve = resolveHost) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = await checkUrl(link, undefined, resolve);
  let pageSeen = false;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const res = await get(url, {
      redirect: "manual", // so every address on the way is checked too
      signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; Bookshelf)", "Accept": "image/webp,image/png,image/jpeg,image/*;q=0.9,text/html;q=0.8" },
    });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) {
      await res.body?.cancel();
      url = await checkUrl(next, url.href, resolve);
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new CoverError(res.status === 404 || res.status === 410 ? "not-found" : "refused");
    }
    const bytes = await readCapped(res);
    const type = imageType(bytes);
    if (type) return { bytes, type };
    if (GOOGLE.test(url.hostname)) throw new CoverError("google"); // its preview picture would be a Google logo
    const preview = pageSeen ? "" : previewImage(new TextDecoder().decode(bytes));
    if (!preview) throw new CoverError("not-picture");
    pageSeen = true;
    url = await checkUrl(preview, url.href, resolve);
  }
  throw new CoverError("unreachable");
}
