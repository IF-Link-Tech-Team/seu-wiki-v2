// P0 security regressions: stored XSS in body image proxying, URL scheme validation on ingestion/feedback/RSS,
// and default HTTP security headers on API responses.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "node:http";
import * as cheerio from "cheerio";

process.env.IMG_PROXY_SIGN_SECRET ||= "test-img-proxy-secret-0123456789abcdef";
process.env.ALLOW_PRIVATE_NETWORK_FETCH = "true";

const { sanitizeBody } = await import("@aihot/backend/content/sanitize");
const { proxiedImage, proxyBodyImages } = await import("@aihot/backend/media/imgproxy");
const { isSafeDataImageUrl, safeHttpUrl, safePageUrl } = await import("@aihot/backend/lib/url");
const { FeedbackRejected, submitFeedback } = await import("@aihot/backend/operations/feedback");
const { fetchRss } = await import("@aihot/backend/sources/rss");
const { fetchJsonList } = await import("@aihot/backend/sources/json-list");
const { buildApp } = await import("../apps/api/src/app.ts");

const server = createServer((req, res) => {
  if (req.url === "/feed.xml") {
    res.writeHead(200, { "content-type": "application/rss+xml; charset=utf-8" });
    return res.end(`<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel><title>Test</title>
        <item><title>Unsafe JS</title><link>javascript:alert(1)</link><description>bad</description></item>
        <item><title>Unsafe Data</title><link>data:text/html,hi</link><description>bad</description></item>
        <item><title>Safe Item</title><link>https://example.org/ok</link><description>good</description></item>
      </channel></rss>`);
  }
  if (req.url === "/atom.xml") {
    res.writeHead(200, { "content-type": "application/atom+xml; charset=utf-8" });
    return res.end(`<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom"><title>Test</title>
        <entry><title>Unsafe Atom</title><link href="javascript:alert(1)" /><id>1</id></entry>
        <entry><title>Safe Atom</title><link href="/post/2" /><id>2</id></entry>
      </feed>`);
  }
  if (req.url === "/list.json") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({
      items: [
        { title: "Bad JS", url: "javascript:void(0)" },
        { title: "Bad Data", url: "data:text/html,abc" },
        { title: "Good HTTP", url: "https://example.org/good" },
      ],
    }));
  }
  res.writeHead(404);
  res.end();
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

const app = await buildApp();
after(async () => {
  await app.close();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test("proxyBodyImages never expands String.prototype.replace special tokens into attributes", () => {
  const html = `<p><img src="https://example.org/pic.png?$'" alt="x onerror=alert(1)"></p>`;
  const $ = cheerio.load(proxyBodyImages(html));
  assert.equal($("img").attr("onerror"), undefined);
  assert.equal($("img").attr("alt"), "x onerror=alert(1)");

  // Even a crafted data: URI containing $' must be stripped and never break out of src="..."
  const dataHtml = `<p><img src="data:image/png,$'" alt="x onerror=alert(1)"></p>`;
  const $d = cheerio.load(proxyBodyImages(dataHtml));
  assert.equal($d("img").attr("onerror"), undefined);
  assert.equal($d("img").attr("src"), undefined);
  assert.equal($d("img").attr("alt"), "x onerror=alert(1)");
});

test("non-base64 or non-raster data: image URIs are rejected in sanitizeBody and proxiedImage", () => {
  const validPng = "data:image/png;base64,iVBORw0KGgo=";
  assert.equal(isSafeDataImageUrl(validPng), true);
  assert.equal(proxiedImage(validPng, "full"), validPng);

  const badDataUrls = [
    "data:image/svg+xml,<svg onload=alert(1)>",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "data:image/png,$'onerror=alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
  ];
  for (const bad of badDataUrls) {
    assert.equal(isSafeDataImageUrl(bad), false, bad);
    assert.equal(proxiedImage(bad, "full"), null, bad);
    const cleaned = sanitizeBody(`<p>hi<img src="${bad}" alt="a"></p>`);
    assert.doesNotMatch(cleaned, /<img/i, bad);
  }

  const kept = sanitizeBody(`<p>hi<img src="${validPng}" alt="ok"></p>`);
  assert.match(kept, /data:image\/png;base64,iVBORw0KGgo=/);
});

test("safeHttpUrl and safePageUrl reject dangerous URI schemes and protocol-relative bypasses", () => {
  assert.equal(safeHttpUrl("https://seu.wiki/items/1"), "https://seu.wiki/items/1");
  assert.equal(safeHttpUrl("http://example.org/a"), "http://example.org/a");
  for (const bad of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,1", "vbscript:msgbox(1)", "file:///etc/passwd", "/relative/only", ""]) {
    assert.equal(safeHttpUrl(bad), null, bad);
  }

  assert.equal(safePageUrl("/daily"), "/daily");
  assert.equal(safePageUrl("/items/abc?tab=1"), "/items/abc?tab=1");
  assert.equal(safePageUrl("https://seu.wiki/items/abc"), "https://seu.wiki/items/abc");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "//evil.example/phish", "/\\evil.example/phish", "vbscript:1", "ftp://example.org"]) {
    assert.equal(safePageUrl(bad), null, bad);
  }
});

test("RSS, Atom, and JSON list collectors drop candidates with non-HTTP(S) URLs", async () => {
  const rss = await fetchRss({ id: "t-rss", kind: "rss", config: { feedUrl: `${base}/feed.xml` } } as never);
  assert.deepEqual(rss.candidates.map((c) => c.url), ["https://example.org/ok"]);

  const atom = await fetchRss({ id: "t-atom", kind: "rss", config: { feedUrl: `${base}/atom.xml` } } as never);
  assert.deepEqual(atom.candidates.map((c) => c.url), [`${base}/post/2`]);

  const list = await fetchJsonList({
    id: "t-json",
    kind: "json_list",
    config: { url: `${base}/list.json`, mode: "json_api", itemsPath: "items", titlePaths: ["title"], urlTemplate: "{raw:url}" },
  } as never);
  assert.deepEqual(list.map((c) => c.url), ["https://example.org/good"]);
});

test("submitFeedback rejects dangerous pageUrl schemes before writing to DB", async () => {
  for (const pageUrl of ["javascript:alert(1)", "data:text/html,hi", "//evil.example/x", "/\\evil.example/x"]) {
    await assert.rejects(
      submitFeedback({ content: "测试反馈内容", pageUrl, ip: "203.0.113.99", userAgent: "test" }),
      (err: unknown) => err instanceof FeedbackRejected && err.status === 400,
      pageUrl,
    );
  }
});

test("API responses include baseline HTTP security headers", async () => {
  const res = await app.inject({ method: "GET", url: "/api/does-not-exist" });
  assert.equal(res.statusCode, 404);
  assert.equal(res.headers["x-content-type-options"], "nosniff");
  assert.equal(res.headers["x-frame-options"], "DENY");
  assert.equal(res.headers["referrer-policy"], "strict-origin-when-cross-origin");
});
