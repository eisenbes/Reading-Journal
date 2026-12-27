// Run with: deno test supabase/functions/fetch-cover/
import { getCover, imageType, previewImage, privateIp } from "./cover.ts";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const eq = (a: unknown, b: unknown) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
};
const dns = (host: string) => Promise.resolve(host === "inside.example" ? ["10.0.0.5"] : host === "gone.example" ? [] : ["93.184.216.34"]);
const site = (pages: Record<string, () => Response>) => ((u: URL) => Promise.resolve((pages[u.href] ?? (() => new Response("", { status: 404 })))())) as unknown as typeof fetch;
const reason = (link: string, pages: Record<string, () => Response> = {}) => getCover(link, site(pages), dns).then(() => "ok", (e) => e.message);
const to = (link: string) => () => new Response(null, { status: 302, headers: { location: link } });

Deno.test("a link to a picture", async () => {
  eq((await getCover("https://a.example/c.jpg", site({ "https://a.example/c.jpg": () => new Response(JPEG) }), dns)).type, "image/jpeg");
});
Deno.test("follows a redirect, and a book page to its preview picture", async () => {
  eq(await reason("https://a.example/book", {
    "https://a.example/book": to("/book/1"),
    "https://a.example/book/1": () => new Response(`<html><meta content="/c.jpg?a=1&amp;b=2" property="og:image">`),
    "https://a.example/c.jpg?a=1&b=2": () => new Response(JPEG),
  }), "ok");
});
Deno.test("refuses private addresses, directly, by name, by redirect and by preview picture", async () => {
  for (const u of ["http://127.0.0.1/", "http://2130706433/", "http://[::1]/", "http://[::ffff:10.0.0.1]/", "https://inside.example/", "https://a.example:8080/", "file:///etc/passwd", "https://me:pw@a.example/", "hello"]) eq(await reason(u), "bad-link");
  eq(await reason("https://a.example/", { "https://a.example/": to("http://169.254.169.254/latest") }), "bad-link");
  eq(await reason("https://a.example/", { "https://a.example/": () => new Response(`<meta property="og:image" content="http://10.0.0.1/x.png">`) }), "bad-link");
});
Deno.test("explains other failures", async () => {
  eq(await reason("https://gone.example/"), "unreachable");
  eq(await reason("https://a.example/none.jpg"), "not-found");
  eq(await reason("https://a.example/x", { "https://a.example/x": () => new Response("", { status: 403 }) }), "refused");
  eq(await reason("https://a.example/x", { "https://a.example/x": () => new Response("<p>hi") }), "not-picture");
  eq(await reason("https://a.example/x", { "https://a.example/x": () => new Response(new Uint8Array(9 * 1024 * 1024)) }), "too-big");
  eq(await reason("https://a.example/x", { "https://a.example/x": to("/x") }), "unreachable");
});
Deno.test("helpers", () => {
  eq(["8.8.8.8", "2607:f8b0::1"].map(privateIp), [false, false]);
  eq(["172.20.0.1", "100.64.0.1", "fe80::1", "fd00::1", "::"].map(privateIp), [true, true, true, true, true]);
  eq(imageType(new TextEncoder().encode("<svg xmlns=")), "");
  eq(previewImage(`<meta name='twitter:image' content='https://x/y.png'/>`), "https://x/y.png");
});
Deno.test("Google links: finds the picture inside, or says it is a results page", async () => {
  const pic = { "https://a.example/c.jpg": () => new Response(JPEG) };
  const inside = "https://www.google.com/imgres?imgurl=https%3A%2F%2Fa.example%2Fc.jpg&imgrefurl=x";
  eq(await reason(inside, pic), "ok");
  eq(await reason("https://images.app.goo.gl/abc", { ...pic, "https://images.app.goo.gl/abc": to(inside) }), "ok");
  const share = "https://www.google.com/share.google?q=abc"; // the route a phone's Share button gives, as seen on 2026-12-27
  eq(await reason("https://share.google/abc", { ...pic, "https://share.google/abc": to(share), [share]: to("https://www.google.com/imgres?imgurl=https://a.example/c.jpg&tbnid=x") }), "ok");
  eq(await reason("https://www.google.com/imgres?imgurl=http%3A%2F%2F10.0.0.1%2Fx"), "bad-link");
  const page = () => new Response(`<meta property="og:image" content="https://a.example/c.jpg">`);
  for (const u of ["https://share.google/abc", "https://www.google.com/search?q=x", "https://www.google.co.uk/search?q=x"]) eq(await reason(u, { ...pic, [u]: page }), "google");
  eq(await reason("https://books.google.com/x", { ...pic, "https://books.google.com/x": page }), "ok");
});
