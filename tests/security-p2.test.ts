// P2 security regressions: PRIVATE_FEED_HOSTS opt-in, cross-origin redirect header stripping,
// OIDC PKCE & logout-token hardening, safe parseCookies, imgproxy mode allowlist, and unified production secret checks.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

process.env.IMG_PROXY_SIGN_SECRET ||= "test-img-proxy-secret-0123456789abcdef";

const { assertProductionSecrets, config } = await import("@aihot/backend/config");
const { parseCookies } = await import("@aihot/backend/admin/auth");
const { guardedFetch } = await import("@aihot/backend/lib/http-fetch");
const { signature, verifyProxyRequest } = await import("@aihot/backend/media/imgproxy");
const { beginSignIn, verifyLogoutToken } = await import("@aihot/backend/member/oidc");
const { evictRevocationCache } = await import("@aihot/backend/member/accounts");

const { privateKey, publicKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "p2-key", alg: "RS256", use: "sig" };

let lastBReq: { method?: string; auth?: string; cookie?: string; custom?: string; body?: string } | null = null;
const serverB = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    lastBReq = {
      method: req.method,
      auth: req.headers.authorization,
      cookie: req.headers.cookie,
      custom: String(req.headers["x-custom"] ?? ""),
      body: Buffer.concat(chunks).toString("utf8"),
    };
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("ok-b");
  });
});
await new Promise<void>((resolve) => serverB.listen(0, "127.0.0.1", resolve));
const portB = (serverB.address() as AddressInfo).port;

const serverA = createServer((req, res) => {
  if (req.url === "/redirect-b") {
    res.writeHead(302, { location: `http://127.0.0.1:${portB}/target` });
    return res.end();
  }
  if (req.url === "/oidc/jwks") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ keys: [jwk] }));
  }
  res.writeHead(200, { "content-type": "text/plain" });
  res.end("ok-a");
});
await new Promise<void>((resolve) => serverA.listen(0, "127.0.0.1", resolve));
const portA = (serverA.address() as AddressInfo).port;

after(async () => {
  serverA.closeAllConnections();
  serverB.closeAllConnections();
  await Promise.all([
    new Promise<void>((resolve) => serverA.close(() => resolve())),
    new Promise<void>((resolve) => serverB.close(() => resolve())),
  ]);
});

test("guardedFetch strips Authorization/Cookie on cross-origin 302 and downgrades POST to GET", async () => {
  const prevAllow = config.allowPrivateNetworkFetch;
  config.allowPrivateNetworkFetch = true;
  try {
    lastBReq = null;
    const res = await guardedFetch(`http://127.0.0.1:${portA}/redirect-b`, {
      method: "POST",
      body: "sensitive-body",
      headers: { Authorization: "Bearer secret-token", Cookie: "session=abc", "X-Custom": "keep" },
    });
    assert.equal(res.status, 200);
    assert.equal(res.text(), "ok-b");
    const got = lastBReq as { method?: string; auth?: string; cookie?: string; custom?: string; body?: string } | null;
    assert.equal(got?.method, "GET");
    assert.equal(got?.body, "");
    assert.equal(got?.auth, undefined);
    assert.equal(got?.cookie, undefined);
    assert.equal(got?.custom, "keep");
  } finally {
    config.allowPrivateNetworkFetch = prevAllow;
  }
});

test("PRIVATE_FEED_HOSTS applies only when allowPrivateFeedHost is explicitly enabled", async () => {
  const prevAllow = config.allowPrivateNetworkFetch;
  const prevHosts = [...config.privateFeedHosts];
  config.allowPrivateNetworkFetch = false;
  config.privateFeedHosts = ["127.0.0.1"];
  try {
    await assert.rejects(
      guardedFetch(`http://127.0.0.1:${portA}/ok`),
      /Blocked/,
      "default callers must not inherit PRIVATE_FEED_HOSTS",
    );
    const allowed = await guardedFetch(`http://127.0.0.1:${portA}/ok`, { allowPrivateFeedHost: true });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.text(), "ok-a");
  } finally {
    config.allowPrivateNetworkFetch = prevAllow;
    config.privateFeedHosts = prevHosts;
  }
});

test("beginSignIn emits S256 PKCE code_challenge matching codeVerifier in signed state cookie", () => {
  const cfg = {
    logtoEndpoint: `http://127.0.0.1:${portA}`,
    appId: "app-1",
    appSecret: "secret-1",
    cookieSecret: "0123456789abcdef0123456789abcdef",
    baseUrl: "https://seu.wiki",
    accountsUrl: "https://accounts.iflink.tech",
    accountsApiResource: "https://accounts.iflink.tech/api",
    m2mAppId: "m2m",
    m2mAppSecret: "m2m-s",
  };
  const { url, cookieValue } = beginSignIn(cfg);
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("code_challenge_method"), "S256");
  const challenge = parsed.searchParams.get("code_challenge");
  assert.ok(challenge && challenge.length >= 43);
  const payload = JSON.parse(cookieValue.slice(0, cookieValue.lastIndexOf("."))) as { codeVerifier?: string };
  assert.ok(payload.codeVerifier && payload.codeVerifier.length >= 43);
  const expectedChallenge = createHash("sha256").update(payload.codeVerifier!).digest("base64url");
  assert.equal(challenge, expectedChallenge);
});

test("verifyLogoutToken rejects nonce claim, non-object events value, and stale iat", async () => {
  const cfg = {
    logtoEndpoint: `http://127.0.0.1:${portA}`,
    appId: "app-1",
    appSecret: "secret-1",
    cookieSecret: "0123456789abcdef0123456789abcdef",
    baseUrl: "https://seu.wiki",
    accountsUrl: "https://accounts.iflink.tech",
    accountsApiResource: "https://accounts.iflink.tech/api",
    m2mAppId: "m2m",
    m2mAppSecret: "m2m-s",
  };
  const EVENT = "http://schemas.openid.net/event/backchannel-logout";
  const signToken = (claims: Record<string, unknown>, iat = Math.floor(Date.now() / 1000)) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "p2-key" })
      .setIssuer(`http://127.0.0.1:${portA}`)
      .setAudience("app-1")
      .setSubject("user-1")
      .setJti("jti-1")
      .setIssuedAt(iat)
      .sign(privateKey);

  const withNonce = await signToken({ events: { [EVENT]: {} }, nonce: "forbid-me" });
  await assert.rejects(verifyLogoutToken(cfg, withNonce), /nonce/i);

  const badEvent = await signToken({ events: { [EVENT]: true } });
  await assert.rejects(verifyLogoutToken(cfg, badEvent), /backchannel-logout/i);

  const stale = await signToken({ events: { [EVENT]: {} } }, Math.floor(Date.now() / 1000) - 3600);
  await assert.rejects(verifyLogoutToken(cfg, stale), /stale|iat/i);

  const valid = await signToken({ events: { [EVENT]: {} }, sid: "sid-1" });
  const verified = await verifyLogoutToken(cfg, valid);
  assert.equal(verified.sub, "user-1");
  assert.equal(verified.sid, "sid-1");
  assert.equal(typeof evictRevocationCache, "function");
});

test("parseCookies tolerates malformed percent-encoding and returns null-prototype map", () => {
  const parsed = parseCookies("broken=%E0%A4%A; good=hello%20world; __proto__=pollute");
  assert.equal(Object.getPrototypeOf(parsed), null);
  assert.equal(parsed.good, "hello world");
  assert.equal(parsed.broken, undefined);
});

test("verifyProxyRequest enforces mode allowlist and valid http(s) URL syntax", () => {
  const exp = String(Math.floor(Date.now() / 1000) + 3600);
  const url = "https://example.org/a.png";
  const badMode = "evil|mode";
  const badSig = signature(url, badMode, exp).slice(0, 16);
  assert.deepEqual(verifyProxyRequest({ u: url, mode: badMode, exp, sig: badSig }), { ok: false, reason: "bad-url" });

  const goodSig = signature(url, "thumb", exp).slice(0, 16);
  assert.deepEqual(verifyProxyRequest({ u: url, mode: "thumb", exp, sig: goodSig }), { ok: true, url, mode: "thumb" });
});

test("assertProductionSecrets runs when AIHOT_ENVIRONMENT is production and requires >= 32-char secrets", () => {
  const prevEnv = config.environmentName;
  const prevSecret = process.env.TEST_SHORT_SECRET;
  config.environmentName = "production";
  process.env.TEST_SHORT_SECRET = "short-12345";
  try {
    assert.throws(() => assertProductionSecrets([["auth", "TEST_SHORT_SECRET"]]), /TEST_SHORT_SECRET/);
    process.env.TEST_SHORT_SECRET = "a".repeat(32);
    assert.doesNotThrow(() => assertProductionSecrets([["auth", "TEST_SHORT_SECRET"]]));
  } finally {
    config.environmentName = prevEnv;
    if (prevSecret === undefined) delete process.env.TEST_SHORT_SECRET;
    else process.env.TEST_SHORT_SECRET = prevSecret;
  }
});
