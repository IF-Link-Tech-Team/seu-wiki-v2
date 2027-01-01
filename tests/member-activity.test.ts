import assert from "node:assert/strict";
import { test } from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import {
  getPublicMemberActivity,
  MemberActivityAuthError,
  memberActivityConfig,
  parseMemberActivityQuery,
  verifyMemberActivityToken,
} from "@aihot/backend/member/activity";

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
