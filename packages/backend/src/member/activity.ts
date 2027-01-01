// Federated Pull v2 内部端点实现：供 IF.Link 统一主页（iflink.tech）按 Accounts UUID
// 服务端拉取用户在本站的公开动态。只认 Logto M2M Bearer JWT（受众 + 客户端白名单 +
// profile:activity:read 权限范围），未配置时 fail closed（503），且绝不泄露邮箱、学院、
// 订阅画像等私有字段。
import { createRemoteJWKSet, errors as joseErrors, jwtVerify, type JWTPayload } from "jose";
import {
  IFLINK_UUID_PATTERN,
  type MemberActivityItem,
  type MemberActivityResponseV2,
} from "@aihot/contracts/iflink-profile";
import { SITE } from "@aihot/industry/site";
import { credential } from "../config.ts";
import { sql } from "../db.ts";

export const DEFAULT_MEMBER_ACTIVITY_SCOPE = "profile:activity:read";
export const MAX_MEMBER_ACTIVITY_LIMIT = 20;

export interface MemberActivityConfig {
  logtoEndpoint: string;
  apiResource: string;
  allowedClientIds: ReadonlySet<string>;
  requiredScope: string;
}

export class MemberActivityAuthError extends Error {
  readonly status: 401 | 403;
  readonly code: string;

  constructor(status: 401 | 403, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function memberActivityConfig(): MemberActivityConfig | null {
  const logtoEndpoint = credential("auth", "LOGTO_ENDPOINT")?.replace(/\/+$/, "");
  const apiResource = credential("auth", "MEMBER_ACTIVITY_API_RESOURCE")?.trim();
  const rawAllowed = credential("auth", "MEMBER_ACTIVITY_ALLOWED_CLIENT_IDS") ?? "";
  const allowedClientIds = new Set(
    rawAllowed
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );
  const requiredScope =
    credential("auth", "MEMBER_ACTIVITY_REQUIRED_SCOPE")?.trim() ||
    DEFAULT_MEMBER_ACTIVITY_SCOPE;

  if (!logtoEndpoint || !apiResource || allowedClientIds.size === 0) {
    return null;
  }
  return { logtoEndpoint, apiResource, allowedClientIds, requiredScope };
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getJwks(endpoint: string) {
  let jwks = jwksCache.get(endpoint);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${endpoint}/oidc/jwks`));
    jwksCache.set(endpoint, jwks);
  }
  return jwks;
}

function issuerCandidates(endpoint: string): string[] {
  const base = endpoint.replace(/\/+$/, "");
  return [base, `${base}/`, `${base}/oidc`, `${base}/oidc/`];
}

function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) return null;
  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token ? token : null;
}

function extractScopes(payload: JWTPayload): Set<string> {
  const raw = payload.scope;
  if (typeof raw !== "string") return new Set();
  return new Set(raw.split(/\s+/).filter(Boolean));
}

export async function verifyMemberActivityToken(
  cfg: MemberActivityConfig,
  authorizationHeader: string | undefined,
  options?: {
    jwks?: Parameters<typeof jwtVerify>[1];
  },
): Promise<{ clientId: string; scopes: Set<string> }> {
  const token = extractBearerToken(authorizationHeader);
  if (!token) {
    throw new MemberActivityAuthError(401, "unauthorized", "Missing Bearer token.");
  }

  let payload: JWTPayload;
  try {
    const keySource = options?.jwks ?? getJwks(cfg.logtoEndpoint);
    ({ payload } = await jwtVerify(token, keySource as never, {
      algorithms: ["RS256", "ES384"],
      issuer: issuerCandidates(cfg.logtoEndpoint),
      audience: cfg.apiResource,
      requiredClaims: ["exp", "iat", "client_id"],
      clockTolerance: 60,
    }));
  } catch (error) {
    if (error instanceof joseErrors.JOSEError && !(error instanceof joseErrors.JWKSTimeout)) {
      throw new MemberActivityAuthError(401, "invalid_token", "Invalid or expired M2M token.");
    }
    throw error;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (typeof payload.iat !== "number" || !Number.isFinite(payload.iat) || payload.iat > nowSeconds + 60) {
    throw new MemberActivityAuthError(401, "invalid_token", "Invalid M2M token iat.");
  }

  const clientId = typeof payload.client_id === "string" ? payload.client_id.trim() : "";
  if (!clientId || !cfg.allowedClientIds.has(clientId)) {
    throw new MemberActivityAuthError(403, "forbidden_client", "Client is not authorized for member activity.");
  }

  const scopes = extractScopes(payload);
  if (!scopes.has(cfg.requiredScope)) {
    throw new MemberActivityAuthError(403, "insufficient_scope", `Missing required scope: ${cfg.requiredScope}.`);
  }

  return { clientId, scopes };
}

export function parseMemberActivityQuery(query: Record<string, unknown>): {
  userId: string;
  limit: number;
} | null {
  const rawUserId = typeof query.user_id === "string" ? query.user_id.trim() : "";
  if (!IFLINK_UUID_PATTERN.test(rawUserId)) return null;

  const rawLimit = query.limit;
  let limit = MAX_MEMBER_ACTIVITY_LIMIT;
  if (typeof rawLimit === "string" && rawLimit.trim() !== "") {
    const parsed = Number.parseInt(rawLimit, 10);
    if (Number.isFinite(parsed)) {
      limit = Math.max(1, Math.min(MAX_MEMBER_ACTIVITY_LIMIT, parsed));
    }
  } else if (typeof rawLimit === "number" && Number.isFinite(rawLimit)) {
    limit = Math.max(1, Math.min(MAX_MEMBER_ACTIVITY_LIMIT, Math.trunc(rawLimit)));
  }

  return { userId: rawUserId.toLowerCase(), limit };
}

/**
 * Returns strictly public, non-deleted activity for an Accounts UUID following
 * the IF.Link Federated Pull v2 contract. Private fields (email, college,
 * degree, grade, interests, subscription profiles) are never queried or returned.
 */
export async function getPublicMemberActivity(
  userId: string,
  limit: number,
  options?: {
    lookupLinked?: (id: string) => Promise<boolean>;
    listPublicItems?: (id: string, maxItems: number) => Promise<MemberActivityItem[]>;
  },
): Promise<MemberActivityResponseV2> {
  const cappedLimit = Math.max(1, Math.min(MAX_MEMBER_ACTIVITY_LIMIT, Math.trunc(limit)));
  const linked = options?.lookupLinked
    ? await options.lookupLinked(userId)
    : (await sql<{ ok: number }[]>`SELECT 1 AS ok FROM members WHERE id = ${userId} LIMIT 1`).length > 0;

  // Currently seu.wiki holds only private member preferences (subscription profile,
  // college/degree/interests) keyed by members.id. Future explicitly public, non-deleted
  // UGC tables keyed by member_id uuid plug in here while preserving strict privacy.
  const items = linked && options?.listPublicItems
    ? (await options.listPublicItems(userId, cappedLimit)).slice(0, cappedLimit)
    : [];

  return {
    schema_version: 2,
    service: "seu-wiki",
    service_label: SITE.name,
    user_id: userId,
    linked,
    totals: {},
    has_more: false,
    more_url: null,
    items,
  };
}
