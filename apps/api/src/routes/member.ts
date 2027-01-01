// /api/logto/* 与 /api/member/*: IF.Link 统一账户接入（Logto OIDC + Accounts UUID）。
// 合同按 iflink-community-auth：return cookie 一次性、固定完成地址、精确 Origin、认证响应
// private, no-store + Vary: Cookie。未配置时全部 503 JSON；匿名浏览是主路径。
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  AUTH_PRIVATE_NO_STORE_HEADERS, AUTH_RETURN_COOKIE_MAX_AGE, authorizationFromClaims, buildAccountsBootstrapCompleteUrl,
  parseAuthReturnCookieValue, requestOriginMatches, serializeAuthReturnCookieValue,
} from "iflink-community-auth";
import { cookie, createAdminSessionForIdentity, endSession, parseCookies, SESSION_COOKIE as ADMIN_SESSION_COOKIE, SESSION_DAYS as ADMIN_SESSION_DAYS } from "@aihot/backend/admin/auth";
import { sql } from "@aihot/backend/db";
import { evictRevocationCache, forwardRevocation, resolveAccountsUuid } from "@aihot/backend/member/accounts";
import {
  getPublicMemberActivity,
  MemberActivityAuthError,
  memberActivityConfig,
  parseMemberActivityQuery,
  verifyMemberActivityToken,
} from "@aihot/backend/member/activity";
import { createMemberSession, endMemberSession, MEMBER_SESSION_COOKIE, MEMBER_SESSION_DAYS, memberPrincipal, updateMemberProfile, upsertMember } from "@aihot/backend/member/auth";
import { memberAuthConfig, type MemberAuthConfig } from "@aihot/backend/member/config";
import { deleteSubscriptionProfile, parseSubscriptionProfile, readSubscriptionProfile, saveSubscriptionProfile, SubscriptionProfileConflict, subscriptionExperimentEnabled } from "@aihot/backend/member/subscription-profile";
import { beginSignIn, completeSignIn, consumePendingIdentity, OIDC_PENDING_COOKIE, OIDC_PENDING_MAX_AGE, OIDC_STATE_COOKIE, OIDC_STATE_MAX_AGE, OidcError, readPendingIdentity, safeEqual, verifyLogoutToken } from "@aihot/backend/member/oidc";
import { SlidingWindowLimiter } from "../http/rate-limit.ts";
import { sendProblem } from "../http/respond.ts";

const backchannelLogoutLimiter = new SlidingWindowLimiter({ max: 60, windowMs: 60_000 });
const memberActivityIpFloodLimiter = new SlidingWindowLimiter({ max: 1200, windowMs: 60_000 });
const memberActivityAuthFailLimiter = new SlidingWindowLimiter({ max: 60, windowMs: 60_000 });
const memberActivityClientLimiter = new SlidingWindowLimiter({ max: 600, windowMs: 60_000 });

/** 合同包按 Fetch 的 Request 写（headers.get）；Fastify 的 headers 是平面对象，适配一层。 */
function originMatches(req: FastifyRequest, baseUrl: string): boolean {
  const origin = req.headers.origin;
  const headers = { get: (name: string) => (name.toLowerCase() === "origin" ? (Array.isArray(origin) ? origin[0]! : origin ?? null) : null) };
  return requestOriginMatches({ headers: headers as Headers }, baseUrl);
}

// 各站不同名（合同包默认值是 iflink_auth_return）。
const RETURN_COOKIE = "seuwiki_auth_return";

const secure = (cfg: MemberAuthConfig) => cfg.baseUrl.startsWith("https://");

function authHeaders(reply: FastifyReply) {
  for (const [k, v] of Object.entries(AUTH_PRIVATE_NO_STORE_HEADERS)) reply.header(k, v);
}

function unavailable(req: FastifyRequest, reply: FastifyReply) {
  return sendProblem(req, reply, { status: 503, code: "member_auth_unavailable", detail: "账号功能未启用", cacheControl: "no-store" });
}

export function registerMember(app: FastifyInstance) {
  // 发起登录：?redirect= 的站内相对路径消毒后写一次性 return cookie，再跳 Logto 授权。
  app.get("/api/logto/sign-in", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const cfg = memberAuthConfig();
    if (!cfg) return unavailable(req, reply);
    const redirectTo = String((req.query as Record<string, string>).redirect ?? "/");
    const { url, cookieValue } = beginSignIn(cfg);
    reply.header("Set-Cookie", [
      cookie(RETURN_COOKIE, serializeAuthReturnCookieValue(redirectTo, cfg.baseUrl), AUTH_RETURN_COOKIE_MAX_AGE, secure(cfg)),
      cookie(OIDC_STATE_COOKIE, cookieValue, OIDC_STATE_MAX_AGE, secure(cfg)),
    ]);
    return reply.redirect(url, 302);
  });

  // OIDC 回调：验证完成后先存 pending 身份，再跳 Accounts 建档（固定完成地址，不传页面 URL）。
  app.get("/api/logto/sign-in-callback", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const cfg = memberAuthConfig();
    if (!cfg) return unavailable(req, reply);
    try {
      const raw = new URL(req.raw.url ?? "/", cfg.baseUrl).toString();
      const { pendingCookie } = await completeSignIn(cfg, raw, parseCookies(req.headers.cookie)[OIDC_STATE_COOKIE]);
      reply.header("Set-Cookie", [
        cookie(OIDC_PENDING_COOKIE, pendingCookie, OIDC_PENDING_MAX_AGE, secure(cfg)),
        cookie(OIDC_STATE_COOKIE, "", 0, secure(cfg)),
      ]);
      return reply.redirect(buildAccountsBootstrapCompleteUrl(cfg.accountsUrl, `${cfg.baseUrl}/api/logto/bootstrap-complete`), 302);
    } catch (error) {
      if (error instanceof OidcError) {
        reply.header("Set-Cookie", cookie(OIDC_STATE_COOKIE, "", 0, secure(cfg)));
        return sendProblem(req, reply, { status: 400, code: "oidc_failed", detail: error.message, cacheControl: "no-store" });
      }
      throw error;
    }
  });

  // 固定完成地址：Accounts 建档后回跳这里。解析 UUID → 建/更新 member → 签会话 →
  // 消费 return cookie。启用订阅时普通登录先完成画像，后台/机构仍回原页面。
  app.get("/api/logto/bootstrap-complete", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const cfg = memberAuthConfig();
    if (!cfg) return unavailable(req, reply);
    const cookies = parseCookies(req.headers.cookie);
    const clearCookies = [cookie(OIDC_PENDING_COOKIE, "", 0, secure(cfg)), cookie(RETURN_COOKIE, "", 0, secure(cfg))];
    try {
      const pending = await readPendingIdentity(cfg, cookies[OIDC_PENDING_COOKIE]);
      if (!pending) return reply.header("Set-Cookie", clearCookies).redirect("/", 302);
      const resolved = await resolveAccountsUuid(cfg, pending.sub);
      if (!resolved) {
        // 该端点不建用户：没建档说明 bootstrap 没成功，重新走一遍。
        return reply.redirect(buildAccountsBootstrapCompleteUrl(cfg.accountsUrl, `${cfg.baseUrl}/api/logto/bootstrap-complete`), 302);
      }
      const identity = await consumePendingIdentity(cfg, cookies[OIDC_PENDING_COOKIE]);
      reply.header("Set-Cookie", clearCookies);
      if (!identity) return reply.redirect("/", 302);
      const memberId = await upsertMember({ uuid: resolved.uuid, sub: identity.sub, email: identity.email ?? resolved.email, name: identity.name ?? resolved.name });
      const session = await createMemberSession(memberId, identity, req.headers["user-agent"]);
      const setCookies = [...clearCookies, cookie(MEMBER_SESSION_COOKIE, session, MEMBER_SESSION_DAYS * 86400, secure(cfg))];
      const target = parseAuthReturnCookieValue(cookies[RETURN_COOKIE], cfg.baseUrl) ?? "/";
      // 后台授权（决策 13.7）：roles 里的社区管理员角色在服务端判定，权限真源在 IF.Link，本站不留名单。
      const wantsAdmin = /^\/admin(\/|\?|$)/.test(target);
      const authz = authorizationFromClaims({ roles: identity.roles });
      if (wantsAdmin && !authz.isAdmin) {
        reply.header("Set-Cookie", setCookies);
        return reply.code(403).type("text/html; charset=utf-8").send(
          `<!doctype html><meta charset="utf-8"><title>没有后台权限</title><p style="font:16px system-ui;padding:40px">这个 IF.Link 账户不是社区管理员，进不了后台。<a href="/">回到首页</a></p>`,
        );
      }
      if (authz.isAdmin) {
        const admin = await createAdminSessionForIdentity({ ...identity, uuid: resolved.uuid }, req.headers["user-agent"]);
        setCookies.push(cookie(ADMIN_SESSION_COOKIE, admin.token, ADMIN_SESSION_DAYS * 86400, secure(cfg)));
      }
      reply.header("Set-Cookie", setCookies);
      const bypassOnboarding = wantsAdmin || /^\/(?:org|account|experience-forum)(?:\/|\?|$)/.test(target);
      const needsOnboarding = subscriptionExperimentEnabled() && !bypassOnboarding && !(await readSubscriptionProfile(memberId));
      return reply.redirect(needsOnboarding ? "/welcome" : target, 302);
    } catch (error) {
      req.log.error({ err: error }, "bootstrap-complete failed");
      return sendProblem(req, reply, { status: 503, code: "accounts_unavailable", detail: "账号服务暂时不可用，请重试", cacheControl: "no-store" });
    }
  });

  // back-channel logout：验 Logto 签名/issuer/audience/iat/jti/logout event，转发 Accounts。
  // 有效 204，无效 400，无效通知不写本地库。
  app.post("/api/logto/backchannel-logout", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const rate = backchannelLogoutLimiter.take(String(req.ip ?? ""));
    if (!rate.allowed) return reply.code(429).header("Retry-After", String(rate.retryAfter)).send({ error: "rate_limited" });
    const cfg = memberAuthConfig();
    if (!cfg) return reply.code(400).send({ error: "member auth not configured" });
    const token = String((req.body as Record<string, unknown> | null)?.logout_token ?? "");
    try {
      const payload = await verifyLogoutToken(cfg, token);
      await forwardRevocation(cfg, payload);
      evictRevocationCache(payload);
      // 同步清理本地已签发会话，避免等待中心撤销缓存过期。
      if (payload.sub && payload.sid) {
        await Promise.all([
          sql`DELETE FROM member_sessions WHERE sub = ${payload.sub} AND sid = ${payload.sid}`,
          sql`DELETE FROM admin_sessions WHERE sub = ${payload.sub} AND sid = ${payload.sid}`,
        ]);
      } else if (payload.sub) {
        await Promise.all([
          sql`DELETE FROM member_sessions WHERE sub = ${payload.sub}`,
          sql`DELETE FROM admin_sessions WHERE sub = ${payload.sub}`,
        ]);
      } else if (payload.sid) {
        await Promise.all([
          sql`DELETE FROM member_sessions WHERE sid = ${payload.sid}`,
          sql`DELETE FROM admin_sessions WHERE sid = ${payload.sid}`,
        ]);
      }
      return reply.code(204).send();
    } catch (error) {
      if (error instanceof OidcError) return reply.code(400).send({ error: error.message });
      req.log.error({ err: error }, "backchannel logout forward failed");
      return reply.code(400).send({ error: "forward failed" });
    }
  });

  // 退出本站（同时清会员会话和后台管理员会话；Logto 中心会话的退出由 Accounts 身份中心负责）。
  app.post("/api/logto/sign-out", async (req, reply) => {
    await Promise.all([endMemberSession(req.headers.cookie), endSession(req.headers.cookie)]);
    const cfg = memberAuthConfig();
    const isSecure = cfg ? secure(cfg) : false;
    reply
      .header("Set-Cookie", [cookie(MEMBER_SESSION_COOKIE, "", 0, isSecure), cookie(ADMIN_SESSION_COOKIE, "", 0, isSecure)])
      .header("Cache-Control", "no-store");
    return reply.redirect("/", 303);
  });

  // 登录状态：动态、禁缓存、按 Cookie 变化。
  app.get("/api/member/me", async (req, reply) => {
    authHeaders(reply);
    if (!memberAuthConfig()) return unavailable(req, reply);
    const member = await memberPrincipal(req.headers.cookie);
    if (!member) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "未登录", cacheControl: "private, no-store, max-age=0" });
    return reply.send({
      member: {
        id: member.memberId, email: member.email, name: member.name,
        profile: { college: member.college, degree: member.degree, grade: member.grade, interests: member.interests },
      },
      csrf: member.csrf,
    });
  });

  // 画像绑定（cookie 画像一键迁入）：认证 + CSRF + 精确 Origin。
  app.post("/api/member/profile", async (req, reply) => {
    authHeaders(reply);
    const cfg = memberAuthConfig();
    if (!cfg) return unavailable(req, reply);
    const member = await memberPrincipal(req.headers.cookie);
    if (!member) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "未登录", cacheControl: "private, no-store, max-age=0" });
    if (!safeEqual(String(req.headers["x-csrf-token"] ?? ""), member.csrf)) return sendProblem(req, reply, { status: 403, code: "forbidden", detail: "Missing or stale CSRF token." });
    if (!originMatches(req, cfg.baseUrl)) return sendProblem(req, reply, { status: 403, code: "forbidden", detail: "Origin mismatch." });
    const b = (req.body ?? {}) as Record<string, unknown>;
    await updateMemberProfile(member.memberId, {
      college: typeof b.college === "string" ? b.college.trim().slice(0, 40) || null : null,
      degree: typeof b.degree === "string" && ["本科", "硕士", "博士"].includes(b.degree) ? b.degree : null,
      grade: typeof b.grade === "string" ? b.grade.trim().slice(0, 20) || null : null,
      interests: Array.isArray(b.interests) ? (b.interests as string[]) : [],
    });
    return reply.send({ ok: true });
  });

  const experimentUnavailable = (req: FastifyRequest, reply: FastifyReply) =>
    sendProblem(req, reply, { status: 404, code: "not_found", detail: "Not found.", cacheControl: "private, no-store" });

  app.get("/api/member/subscription-profile", async (req, reply) => {
    authHeaders(reply);
    if (!subscriptionExperimentEnabled()) return experimentUnavailable(req, reply);
    if (!memberAuthConfig()) return unavailable(req, reply);
    const member = await memberPrincipal(req.headers.cookie);
    if (!member) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "未登录", cacheControl: "private, no-store, max-age=0" });
    const stored = await readSubscriptionProfile(member.memberId);
    return reply.send({ member: { id: member.memberId }, profile: stored?.profile ?? null, revision: stored?.revision ?? 0, taxonomyVersion: stored?.taxonomyVersion ?? null, updatedAt: stored?.updatedAt ?? null, csrf: member.csrf });
  });

  app.put("/api/member/subscription-profile", { bodyLimit: 32768 }, async (req, reply) => {
    authHeaders(reply);
    if (!subscriptionExperimentEnabled()) return experimentUnavailable(req, reply);
    const cfg = memberAuthConfig();
    if (!cfg) return unavailable(req, reply);
    const member = await memberPrincipal(req.headers.cookie);
    if (!member) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "未登录", cacheControl: "private, no-store, max-age=0" });
    if (!safeEqual(String(req.headers["x-csrf-token"] ?? ""), member.csrf)) return sendProblem(req, reply, { status: 403, code: "forbidden", detail: "Missing or stale CSRF token." });
    if (!originMatches(req, cfg.baseUrl)) return sendProblem(req, reply, { status: 403, code: "forbidden", detail: "Origin mismatch." });
    const body = req.body && typeof req.body === "object" ? req.body as Record<string, unknown> : {};
    if (!Number.isInteger(body.revision) || Number(body.revision) < 0) return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "修订号无效" });
    let profile;
    try { profile = parseSubscriptionProfile(body.profile); }
    catch (error) { return sendProblem(req, reply, { status: 400, code: "invalid_profile", detail: error instanceof Error ? error.message : "画像无效" }); }
    try {
      return reply.send(await saveSubscriptionProfile(member.memberId, profile, Number(body.revision)));
    } catch (error) {
      if (error instanceof SubscriptionProfileConflict) return sendProblem(req, reply, { status: 409, code: "revision_conflict", detail: "画像已在另一页面更新，请重新读取后修改。" });
      throw error;
    }
  });

  app.delete("/api/member/subscription-profile", { bodyLimit: 4096 }, async (req, reply) => {
    authHeaders(reply);
    if (!subscriptionExperimentEnabled()) return experimentUnavailable(req, reply);
    const cfg = memberAuthConfig();
    if (!cfg) return unavailable(req, reply);
    const member = await memberPrincipal(req.headers.cookie);
    if (!member) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "未登录", cacheControl: "private, no-store, max-age=0" });
    if (!safeEqual(String(req.headers["x-csrf-token"] ?? ""), member.csrf)) return sendProblem(req, reply, { status: 403, code: "forbidden", detail: "Missing or stale CSRF token." });
    if (!originMatches(req, cfg.baseUrl)) return sendProblem(req, reply, { status: 403, code: "forbidden", detail: "Origin mismatch." });
    const body = req.body && typeof req.body === "object" ? req.body as Record<string, unknown> : {};
    if (!Number.isInteger(body.revision) || Number(body.revision) < 0) return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "修订号无效" });
    try {
      await deleteSubscriptionProfile(member.memberId, Number(body.revision));
      return reply.code(204).send();
    } catch (error) {
      if (error instanceof SubscriptionProfileConflict) return sendProblem(req, reply, { status: 409, code: "revision_conflict", detail: "画像已在另一页面更新，请重新读取后修改。" });
      throw error;
    }
  });

  // Federated Pull v2：供 IF.Link 统一主页（iflink.tech）经 Logto M2M 拉取成员公开动态。
  app.get("/internal/v1/member-activity", async (req, reply) => {
    reply.header("Cache-Control", "private, no-store").header("Vary", "Authorization");
    const ip = String(req.ip ?? "");
    const ipFlood = memberActivityIpFloodLimiter.take(ip);
    if (!ipFlood.allowed) {
      return sendProblem(req, reply, {
        status: 429,
        code: "rate_limited",
        detail: "Too many requests.",
        retryAfter: ipFlood.retryAfter,
        cacheControl: "private, no-store",
      });
    }
    const cfg = memberActivityConfig();
    if (!cfg) {
      return sendProblem(req, reply, {
        status: 503,
        code: "member_activity_unavailable",
        detail: "成员生态动态接口未启用",
        cacheControl: "private, no-store",
      });
    }
    let clientId: string;
    try {
      ({ clientId } = await verifyMemberActivityToken(cfg, req.headers.authorization));
    } catch (error) {
      if (error instanceof MemberActivityAuthError) {
        const failRate = memberActivityAuthFailLimiter.take(ip);
        if (!failRate.allowed) {
          return sendProblem(req, reply, {
            status: 429,
            code: "rate_limited",
            detail: "Too many failed authentication attempts.",
            retryAfter: failRate.retryAfter,
            cacheControl: "private, no-store",
          });
        }
        return sendProblem(req, reply, {
          status: error.status,
          code: error.code,
          detail: error.message,
          cacheControl: "private, no-store",
        });
      }
      throw error;
    }
    const clientRate = memberActivityClientLimiter.take(clientId);
    if (!clientRate.allowed) {
      return sendProblem(req, reply, {
        status: 429,
        code: "rate_limited",
        detail: "Client rate limit exceeded.",
        retryAfter: clientRate.retryAfter,
        cacheControl: "private, no-store",
      });
    }
    const parsed = parseMemberActivityQuery((req.query ?? {}) as Record<string, unknown>);
    if (!parsed) {
      return sendProblem(req, reply, {
        status: 400,
        code: "invalid_user_id",
        detail: "user_id must be a valid Accounts UUID.",
        cacheControl: "private, no-store",
      });
    }
    const activity = await getPublicMemberActivity(parsed.userId, parsed.limit);
    return reply.send(activity);
  });
}
