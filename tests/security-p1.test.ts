// P1 security regressions: feedback screenshot binary validation, complete admin+member sign-out,
// guide-2 memoization + ETag caching, and sliding-window rate limiter without active-key wipe.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { FeedbackRejected, submitFeedback } from "@aihot/backend/operations/feedback";
import { guide2Article, guide2Full, guide2Index } from "@aihot/backend/publication/guide-2";
import { ConcurrencyBusyError, createConcurrencyGate, SlidingWindowLimiter } from "../apps/api/src/http/rate-limit.ts";
import { buildApp } from "../apps/api/src/app.ts";

const app = await buildApp();
after(async () => {
  await app.close();
});

test("submitFeedback rejects non-image payloads disguised with image/* MIME", async () => {
  const fakes = [
    { mime: "image/png", data: Buffer.from("<html><script>alert(1)</script></html>") },
    { mime: "image/png", data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>') },
    { mime: "image/jpeg", data: Buffer.from("plain text pretending to be jpeg") },
    { mime: "image/webp", data: Buffer.alloc(128, 0x41) },
  ];
  for (const screenshot of fakes) {
    await assert.rejects(
      submitFeedback({ content: "测试截图安全校验", screenshot, ip: "203.0.113.50", userAgent: "test" }),
      (err: unknown) => err instanceof FeedbackRejected && err.status === 400,
    );
  }
});

test("POST /api/logto/sign-out clears both member and admin session cookies", async () => {
  const res = await app.inject({ method: "POST", url: "/api/logto/sign-out" });
  assert.equal(res.statusCode, 303);
  const cookies = Array.isArray(res.headers["set-cookie"]) ? res.headers["set-cookie"] : [String(res.headers["set-cookie"] ?? "")];
  assert.ok(cookies.some((c) => /^seuwiki_member=;\s*.*Max-Age=0/i.test(c)), `expected member cookie clear, got ${cookies.join(" | ")}`);
  assert.ok(cookies.some((c) => /^aihot_admin=;\s*.*Max-Age=0/i.test(c)), `expected admin cookie clear, got ${cookies.join(" | ")}`);
});

test("guide-2 endpoints are memoized and return ETag + Cache-Control + 304", async () => {
  assert.equal(guide2Index(), guide2Index(), "guide2Index should be memoized");
  const full1 = guide2Full();
  const full2 = guide2Full();
  assert.equal(full1, full2, "guide2Full should be memoized");
  const slug = full1[0]!.slug;
  assert.equal(guide2Article(slug), guide2Article(slug), "guide2Article should be memoized");

  const first = await app.inject({ method: "GET", url: "/api/site/guide/2/full" });
  assert.equal(first.statusCode, 200);
  const etag = String(first.headers.etag ?? "");
  assert.ok(etag.length > 0, "expected ETag header");
  assert.match(String(first.headers["cache-control"] ?? ""), /public, max-age=/);

  const second = await app.inject({ method: "GET", url: "/api/site/guide/2/full", headers: { "if-none-match": etag } });
  assert.equal(second.statusCode, 304);
});

test("SlidingWindowLimiter enforces limits and prunes expired keys without resetting active keys", () => {
  let now = 1_000_000;
  const limiter = new SlidingWindowLimiter({ max: 2, windowMs: 60_000, maxKeys: 3, now: () => now });
  assert.equal(limiter.take("victim").allowed, true);
  assert.equal(limiter.take("victim").allowed, true);
  const blocked = limiter.take("victim");
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfter > 0);

  // Fill beyond maxKeys with other keys; expired ones are pruned, active "victim" stays blocked.
  now += 10_000;
  assert.equal(limiter.take("other-1").allowed, true);
  assert.equal(limiter.take("other-2").allowed, true);
  assert.equal(limiter.take("other-3").allowed, true);
  assert.equal(limiter.take("victim").allowed, false, "active key must not be wiped by map growth");

  // Once window elapses, victim is allowed again.
  now += 60_000;
  assert.equal(limiter.take("victim").allowed, true);
});

test("createConcurrencyGate bounds parallel executions and releases slots on completion", async () => {
  const gate = createConcurrencyGate(1, 7);
  let release!: () => void;
  const first = gate(() => new Promise<string>((resolve) => { release = () => resolve("done"); }));
  await assert.rejects(
    gate(async () => "second"),
    (err: unknown) => err instanceof ConcurrencyBusyError && err.retryAfter === 7,
  );
  release();
  assert.equal(await first, "done");
  assert.equal(await gate(async () => "after"), "after");
});
