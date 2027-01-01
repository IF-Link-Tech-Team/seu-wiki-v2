import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { isApiOwned } from "@aihot/contracts/http-policy";
import {
  getPublicMemberActivity,
  MemberActivityAuthError,
  memberActivityConfig,
  parseMemberActivityQuery,
  verifyMemberActivityToken,
} from "@aihot/backend/member/activity";
import { buildApp } from "../apps/api/src/app.ts";

const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

test("memberActivityConfig fails closed when required env vars are missing", () => {
  const prev = {
    LOGTO_ENDPOINT: process.env.LOGTO_ENDPOINT,
    MEMBER_ACTIVITY_API_RESOURCE: process.env.MEMBER_ACTIVITY_API_RESOURCE,
    MEMBER_ACTIVITY_ALLOWED_CLIENT_IDS: process.env.MEMBER_ACTIVITY_ALLOWED_CLIENT_IDS,
  };
  try {
    delete process.env.MEMBER_ACTIVITY_API_RESOURCE;
    delete process.env.MEMBER_ACTIVITY_ALLOWED_CLIENT_IDS;
    assert.equal(memberActivityConfig(), null);

    process.env.LOGTO_ENDPOINT = "https://auth.iflink.tech";
    process.env.MEMBER_ACTIVITY_API_RESOURCE = "https://seu.wiki/api/internal/member-activity";
    process.env.MEMBER_ACTIVITY_ALLOWED_CLIENT_IDS = "ifbase-reader, second-reader";
    const cfg = memberActivityConfig();
    assert.ok(cfg);
    assert.equal(cfg.requiredScope, "profile:activity:read");
    assert.equal(cfg.allowedClientIds.has("ifbase-reader"), true);
    assert.equal(cfg.allowedClientIds.has("second-reader"), true);
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("verifyMemberActivityToken enforces signature, audience, allowlist, and scope", async () => {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "activity-test", alg: "RS256", use: "sig" };
  const jwks = createLocalJWKSet({ keys: [jwk] });
  const cfg = {
    logtoEndpoint: "https://auth.iflink.tech",
    apiResource: "https://seu.wiki/api/internal/member-activity",
    allowedClientIds: new Set(["ifbase-m2m"]),
    requiredScope: "profile:activity:read",
  };

  async function sign(claims: Record<string, unknown>, aud = cfg.apiResource) {
    return new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "activity-test" })
      .setIssuer("https://auth.iflink.tech/oidc")
      .setAudience(aud)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
  }

  await assert.rejects(
    () => verifyMemberActivityToken(cfg, undefined, { jwks }),
    (err: unknown) => err instanceof MemberActivityAuthError && err.status === 401,
  );

  const validToken = await sign({ client_id: "ifbase-m2m", scope: "profile:activity:read other:scope" });
  const verified = await verifyMemberActivityToken(cfg, `Bearer ${validToken}`, { jwks });
  assert.equal(verified.clientId, "ifbase-m2m");

  const wrongClient = await sign({ client_id: "unknown-client", scope: "profile:activity:read" });
  await assert.rejects(
    () => verifyMemberActivityToken(cfg, `Bearer ${wrongClient}`, { jwks }),
    (err: unknown) => err instanceof MemberActivityAuthError && err.status === 403 && err.code === "forbidden_client",
  );

  const missingScope = await sign({ client_id: "ifbase-m2m", scope: "users:resolve" });
  await assert.rejects(
    () => verifyMemberActivityToken(cfg, `Bearer ${missingScope}`, { jwks }),
    (err: unknown) => err instanceof MemberActivityAuthError && err.status === 403 && err.code === "insufficient_scope",
  );

  const wrongAud = await sign({ client_id: "ifbase-m2m", scope: "profile:activity:read" }, "https://accounts.iflink.tech/api");
  await assert.rejects(
    () => verifyMemberActivityToken(cfg, `Bearer ${wrongAud}`, { jwks }),
    (err: unknown) => err instanceof MemberActivityAuthError && err.status === 401,
  );

  // Missing exp claim must be rejected.
  const noExpToken = await new SignJWT({ client_id: "ifbase-m2m", scope: "profile:activity:read" })
    .setProtectedHeader({ alg: "RS256", kid: "activity-test" })
    .setIssuer("https://auth.iflink.tech/oidc")
    .setAudience(cfg.apiResource)
    .setIssuedAt()
    .sign(privateKey);
  await assert.rejects(
    () => verifyMemberActivityToken(cfg, `Bearer ${noExpToken}`, { jwks }),
    (err: unknown) => err instanceof MemberActivityAuthError && err.status === 401,
  );

  // sub-only token without client_id must be rejected.
  const subOnlyToken = await new SignJWT({ sub: "ifbase-m2m", scope: "profile:activity:read" })
    .setProtectedHeader({ alg: "RS256", kid: "activity-test" })
    .setIssuer("https://auth.iflink.tech/oidc")
    .setAudience(cfg.apiResource)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
  await assert.rejects(
    () => verifyMemberActivityToken(cfg, `Bearer ${subOnlyToken}`, { jwks }),
    (err: unknown) => err instanceof MemberActivityAuthError && err.status === 401,
  );
});

test("parseMemberActivityQuery validates UUID and clamps limit", () => {
  assert.equal(parseMemberActivityQuery({}), null);
  assert.equal(parseMemberActivityQuery({ user_id: "not-a-uuid" }), null);
  assert.deepEqual(parseMemberActivityQuery({ user_id: VALID_UUID.toUpperCase() }), {
    userId: VALID_UUID,
    limit: 20,
  });
  assert.deepEqual(parseMemberActivityQuery({ user_id: VALID_UUID, limit: "999" }), {
    userId: VALID_UUID,
    limit: 20,
  });
  assert.deepEqual(parseMemberActivityQuery({ user_id: VALID_UUID, limit: "0" }), {
    userId: VALID_UUID,
    limit: 1,
  });
});

test("getPublicMemberActivity returns Federated Pull v2 payload with no private fields", async () => {
  const linkedPayload = await getPublicMemberActivity(VALID_UUID, 10, {
    lookupLinked: async () => true,
  });
  assert.equal(linkedPayload.schema_version, 2);
  assert.equal(linkedPayload.service, "seu-wiki");
  assert.equal(linkedPayload.user_id, VALID_UUID);
  assert.equal(linkedPayload.linked, true);
  assert.deepEqual(linkedPayload.items, []);
  assert.equal("email" in linkedPayload, false);

  const unlinkedPayload = await getPublicMemberActivity(VALID_UUID, 10, {
    lookupLinked: async () => false,
    listPublicItems: async () => [
      { id: "x", kind: "doc", title: "Should not appear when unlinked", url: "https://seu.wiki/x" },
    ],
  });
  assert.equal(unlinkedPayload.linked, false);
  assert.deepEqual(unlinkedPayload.items, []);
});

test("Fastify route /internal/v1/member-activity enforces 503, 401, 403, 400 and no-store headers", async () => {
  assert.equal(isApiOwned("/internal/v1/member-activity"), true);
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "route-test", alg: "RS256", use: "sig" };
  const jwksServer = http.createServer((req, res) => {
    if (req.url === "/oidc/jwks") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    res.writeHead(404);
    res.end("{}");
  });
  await new Promise<void>((resolve) => jwksServer.listen(0, "127.0.0.1", resolve));
  const jwksBase = `http://127.0.0.1:${(jwksServer.address() as AddressInfo).port}`;
  const app = await buildApp();

  const prev = {
    LOGTO_ENDPOINT: process.env.LOGTO_ENDPOINT,
    MEMBER_ACTIVITY_API_RESOURCE: process.env.MEMBER_ACTIVITY_API_RESOURCE,
    MEMBER_ACTIVITY_ALLOWED_CLIENT_IDS: process.env.MEMBER_ACTIVITY_ALLOWED_CLIENT_IDS,
  };

  try {
    delete process.env.MEMBER_ACTIVITY_API_RESOURCE;
    delete process.env.MEMBER_ACTIVITY_ALLOWED_CLIENT_IDS;
    const unconfigured = await app.inject({
      method: "GET",
      url: `/internal/v1/member-activity?user_id=${VALID_UUID}`,
    });
    assert.equal(unconfigured.statusCode, 503);
    assert.equal(unconfigured.headers["cache-control"], "private, no-store");
    assert.equal(unconfigured.headers.vary, "Authorization");

    process.env.LOGTO_ENDPOINT = jwksBase;
    process.env.MEMBER_ACTIVITY_API_RESOURCE = "https://seu.wiki/api/internal/member-activity";
    process.env.MEMBER_ACTIVITY_ALLOWED_CLIENT_IDS = "ifbase-m2m";

    const noAuth = await app.inject({
      method: "GET",
      url: `/internal/v1/member-activity?user_id=${VALID_UUID}`,
    });
    assert.equal(noAuth.statusCode, 401);
    assert.equal(noAuth.headers["cache-control"], "private, no-store");

    const badScopeJwt = await new SignJWT({ client_id: "ifbase-m2m", scope: "users:resolve" })
      .setProtectedHeader({ alg: "RS256", kid: "route-test" })
      .setIssuer(`${jwksBase}/oidc`)
      .setAudience("https://seu.wiki/api/internal/member-activity")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
    const forbidden = await app.inject({
      method: "GET",
      url: `/internal/v1/member-activity?user_id=${VALID_UUID}`,
      headers: { authorization: `Bearer ${badScopeJwt}` },
    });
    assert.equal(forbidden.statusCode, 403);

    const okJwt = await new SignJWT({ client_id: "ifbase-m2m", scope: "profile:activity:read" })
      .setProtectedHeader({ alg: "RS256", kid: "route-test" })
      .setIssuer(`${jwksBase}/oidc`)
      .setAudience("https://seu.wiki/api/internal/member-activity")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
    const badUuid = await app.inject({
      method: "GET",
      url: "/internal/v1/member-activity?user_id=not-a-uuid",
      headers: { authorization: `Bearer ${okJwt}` },
    });
    assert.equal(badUuid.statusCode, 400);
    assert.equal(badUuid.headers["cache-control"], "private, no-store");

    const unknownInternal = await app.inject({
      method: "GET",
      url: "/internal/v1/does-not-exist",
    });
    assert.equal(unknownInternal.statusCode, 404);
    assert.equal(unknownInternal.headers["cache-control"], "private, no-store");
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await app.close();
    await new Promise<void>((resolve) => jwksServer.close(() => resolve()));
  }
});
