// First-party site API (/api/site/*). Not public, not versioned, never called /api/v2.
// Reads through the same public read layer as v1; no cookies are read or set.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { isCategoryKey, isChannelKey, type CategoryKey, type ChannelKey } from "@aihot/contracts/taxonomy";
import { InvalidCursorError } from "@aihot/backend/lib/cursor";
import { exportMarkdown, loadItemDetail, siteItemDetail } from "@aihot/backend/publication/detail";
import { loadPool, SearchBusyError } from "@aihot/backend/publication/pool";
import { listPublicSources } from "@aihot/backend/publication/sources";
import { loadTimeline } from "@aihot/backend/publication/timeline";
import { loadForYou, parseForYouProfile } from "@aihot/backend/publication/foryou";
import { loadDoc, loadExperienceIndex, loadSurvivalIndex, resolveDocRedirect } from "@aihot/backend/publication/docs";
import { guide2Article, guide2Full, guide2Index } from "@aihot/backend/publication/guide-2";
import { getTaxonomyTerms } from "@aihot/backend/taxonomy/terms";
import { loadStoryFollowups } from "@aihot/backend/publication/followups";
import { loadDevelopments, loadGroupReports } from "@aihot/backend/publication/groups";
import { loadTopicTags } from "@aihot/backend/publication/topics";
import { loadHotStrip } from "@aihot/backend/events/hot-read";
import { loadChangelog, siteMeta } from "@aihot/backend/site/meta";
import { loadContact, loadMakerAvatar } from "@aihot/backend/site/contact";
import { loadSiteStats } from "@aihot/backend/site/stats";
import { itemAvailability } from "@aihot/backend/publication/availability";
import { listTopicSummaries, loadTopicPage } from "@aihot/backend/publication/topics";
import { registerFeedback } from "./feedback.ts";
import { SUBSCRIPTION_TAXONOMY } from "@aihot/industry/subscription-v2";
import { loadSubscription } from "@aihot/backend/publication/subscription";
import { memberPrincipal } from "@aihot/backend/member/auth";
import { subscriptionExperimentEnabled } from "@aihot/backend/member/subscription-profile";

import { loadHot, loadStoryDetail, resolveStory } from "@aihot/backend/publication/stories";
import { cached } from "@aihot/backend/lib/cache";
import { ConcurrencyBusyError, createConcurrencyGate, SlidingWindowLimiter } from "../http/rate-limit.ts";
import { looseQuery, sendJsonWithEtag, sendProblem } from "../http/respond.ts";

const forYouLimiter = new SlidingWindowLimiter({ max: 30, windowMs: 60_000 });
const subscriptionPreviewLimiter = new SlidingWindowLimiter({ max: 20, windowMs: 60_000 });
const forYouGate = createConcurrencyGate(6, 5);
const subscriptionPreviewGate = createConcurrencyGate(4, 5);

type Handler = (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;


class BadRequest extends Error {}

/** Cache until the earliest pending release in scope (an absolute deadline shared with any proxy or CDN in front). */
export function cacheUntil(reply: FastifyReply, defaultSeconds: number, refreshAt: string | null, now = Date.now()) {
  let seconds = defaultSeconds;
  if (refreshAt) seconds = Math.max(0, Math.min(seconds, Math.floor((Date.parse(refreshAt) - now) / 1000)));
  reply.header("Cache-Control", seconds > 0 ? `public, max-age=${seconds}, s-maxage=${seconds}` : "no-cache");
  reply.header("X-Accel-Expires", `@${Math.floor(now / 1000) + seconds}`);
  return `public, max-age=${seconds}, s-maxage=${seconds}`;
}

export function siteHandler(fn: Handler): Handler {
  return async (req, reply) => {
    try {
      return await fn(req, reply);
    } catch (error) {
      if (error instanceof BadRequest) return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: error.message });
      if (error instanceof InvalidCursorError) return sendProblem(req, reply, { status: 400, code: "invalid_cursor", detail: error.message });
      if (error instanceof SearchBusyError || error instanceof ConcurrencyBusyError) {
        return sendProblem(req, reply, { status: 503, code: "temporarily_unavailable", detail: "service busy", retryAfter: error.retryAfter });
      }
      req.log.error({ err: error, path: req.url.split("?")[0] }, "site api error");
      return sendProblem(req, reply, { status: 503, code: "temporarily_unavailable", detail: "temporarily unavailable", retryAfter: 10 });
    }
  };
}

export interface FilterParams {
  channel: ChannelKey;
  category: CategoryKey | null;
  tag: string | null;
  topic: string | null;
  topicTags: string[] | null;
  sources: string[] | null;
}

/** 信源筛选参数：?sources=id1,id2，id 白名单字符，最多 50 个。 */
function parseSources(value: string | undefined): string[] | null {
  const ids = (value ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 50);
  if (ids.some((id) => !/^[a-zA-Z0-9_-]{1,80}$/.test(id))) throw new BadRequest("invalid sources");
  return ids.length ? ids : null;
}

export async function parseFilters(q: Record<string, string>): Promise<FilterParams> {
  const channel = q.channel ?? "all";
  if (!isChannelKey(channel)) throw new BadRequest("invalid channel");
  const category = q.category ?? null;
  if (category !== null && !isCategoryKey(category)) throw new BadRequest("invalid category");
  const tag = q.tag?.trim() ? q.tag.trim().slice(0, 60) : null;
  const topic = q.topic?.trim() || null;
  let topicTags: string[] | null = null;
  if (topic) {
    topicTags = await loadTopicTags(topic);
    if (!topicTags) throw new BadRequest("unknown topic");
  }
  return { channel, category: category as CategoryKey | null, tag, topic, topicTags, sources: parseSources(q.sources) };
}

export function registerSite(app: FastifyInstance) {
  // Subscription trial requires a member session. POST keeps profile fields out of URLs and history.
  app.post("/api/site/subscription-preview", { bodyLimit: 32768 }, siteHandler(async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    reply.header("Vary", "Cookie");
    if (!subscriptionExperimentEnabled()) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "Not found.", cacheControl: "private, no-store" });
    const member = await memberPrincipal(req.headers.cookie);
    if (!member) return reply.code(401).send({ error: "login_required" });
    const limit = subscriptionPreviewLimiter.take(member.memberId);
    if (!limit.allowed) return sendProblem(req, reply, { status: 429, code: "rate_limited", detail: "请求过于频繁，请稍后再试。", retryAfter: limit.retryAfter, cacheControl: "private, no-store" });
    const body = req.body && typeof req.body === "object" ? req.body as Record<string, unknown> : {};
    const asOf = typeof body.asOf === "string" ? body.asOf : undefined;
    if (asOf !== undefined && (!/^20\d{2}-\d{2}-\d{2}$/.test(asOf) || !Number.isFinite(Date.parse(asOf)) || new Date(asOf).toISOString().slice(0,10) !== asOf)) throw new BadRequest("invalid date");
    const lane = body.lane === "possible" || body.lane === "excluded" || body.lane === "matched" ? body.lane : "feed";
    const requestedPage = Math.floor(Number(body.page));
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    return reply.send(await subscriptionPreviewGate(() => loadSubscription({ profile: body.profile, asOf, lane, page, pagination: body.pagination === "days" ? "days" : "items", q: typeof body.q === "string" ? body.q.slice(0,100) : "" })));
  }));
  app.get("/api/site/subscription-taxonomy", siteHandler(async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    reply.header("Vary", "Cookie");
    if (!subscriptionExperimentEnabled()) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "Not found.", cacheControl: "private, no-store" });
    if (!await memberPrincipal(req.headers.cookie)) return reply.code(401).send({ error: "login_required" });
    return reply.send(SUBSCRIPTION_TAXONOMY);
  }));
  app.get("/api/site/guide/2", siteHandler(async (req, reply) =>
    sendJsonWithEtag(req, reply, { articles: guide2Index() }, { etagPrefix: "guide2-idx", cacheControl: "public, max-age=3600, s-maxage=86400" }),
  ));
  app.get("/api/site/guide/2/full", siteHandler(async (req, reply) =>
    sendJsonWithEtag(req, reply, { articles: guide2Full() }, { etagPrefix: "guide2-full", cacheControl: "public, max-age=3600, s-maxage=86400" }),
  ));
  app.get<{ Params: { slug: string } }>("/api/site/guide/2/:slug", siteHandler(async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const article = guide2Article(slug);
    if (!article) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "Article not found." });
    return sendJsonWithEtag(req, reply, { article }, { etagPrefix: `guide2-${slug}`, cacheControl: "public, max-age=3600, s-maxage=86400" });
  }));
  app.get("/api/site/meta", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, siteMeta(), { etagPrefix: "meta", cacheControl: "public, max-age=60, s-maxage=60" });
  }));


  app.get("/api/site/timeline", siteHandler(async (req, reply) => {
    const q = looseQuery(req);
    const filters = await parseFilters(q);
    const limit = Math.min(Math.max(Number(q.limit) || 20, 1), 40);
    const unfiltered = filters.channel === "all" && !filters.category && !filters.tag && !filters.topic && !filters.sources && !q.cursor;
    const [data, hot] = await Promise.all([
      loadTimeline({ ...filters, cursor: q.cursor || null, limit }),
      unfiltered ? loadHotStrip() : null,
    ]);
    const body = { ...data, hot, generatedAt: new Date().toISOString() };
    const cc = cacheUntil(reply, 60, data.refreshAt);
    return sendJsonWithEtag(req, reply, body, { etagPrefix: "tl", cacheControl: cc, etagOf: { ...data, hot } });
  }));

  // 「为你」：画像是查询参数，响应因人而异，永不进共享缓存。
  app.get("/api/site/for-you", siteHandler(async (req, reply) => {
    const rate = forYouLimiter.take(String(req.ip ?? ""));
    if (!rate.allowed) return sendProblem(req, reply, { status: 429, code: "rate_limited", detail: "请求过于频繁，请稍后再试。", retryAfter: rate.retryAfter, cacheControl: "private, no-store" });
    const q = looseQuery(req);
    const category = q.category ?? null;
    if (category !== null && !isCategoryKey(category)) throw new BadRequest("invalid category");
    const limit = Math.min(Math.max(Number(q.limit) || 20, 1), 40);
    const data = await forYouGate(() => loadForYou({ profile: parseForYouProfile(q), category: category as CategoryKey | null, cursor: q.cursor || null, limit }));
    reply.header("Cache-Control", "private, no-store");
    return reply.send(data);
  }));

  // 信源筛选器的选项（学院/部门筛选）：启用且产出过公开条目的信源。
  app.get("/api/site/sources", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, await listPublicSources(), { etagPrefix: "sources", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  app.get("/api/site/docs/survival", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, await loadSurvivalIndex(), { etagPrefix: "docs-survival", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  app.get("/api/site/docs/experience", siteHandler(async (req, reply) => {
    const q = looseQuery(req);
    const list = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim().slice(0, 60)).filter(Boolean).slice(0, 10);
    const data = await loadExperienceIndex({ category: list(q.category), grade: list(q.grade), college: list(q.college) });
    return sendJsonWithEtag(req, reply, data, { etagPrefix: "docs-experience", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  app.get("/api/site/doc-redirect", siteHandler(async (req, reply) => {
    const target = await resolveDocRedirect(String(looseQuery(req).path ?? ""));
    if (!target) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "no redirect for this path" });
    return sendJsonWithEtag(req, reply, { target }, { etagPrefix: "doc-redirect", cacheControl: "public, max-age=3600, s-maxage=3600" });
  }));

  app.get("/api/site/docs/*", siteHandler(async (req, reply) => {
    const raw = String((req.params as Record<string, string>)["*"] ?? "");
    let end = raw.length;
    while (end > 0 && raw[end - 1] === "/") end--;
    const slug = raw.slice(0, Math.min(end, 300));
    const doc = slug ? await loadDoc(slug) : null;
    if (!doc) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "doc not found", cacheControl: "public, max-age=60" });
    return sendJsonWithEtag(req, reply, doc, { etagPrefix: "doc", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  app.get("/api/site/pool", siteHandler(async (req, reply) => {
    const q = looseQuery(req);
    const filters = await parseFilters(q);
    const page = Math.min(Math.max(Number(q.page) || 1, 1), 50);
    const search = q.q?.trim() ? q.q.trim().slice(0, 200) : null;
    const tab = q.tab === "relevance" ? "relevance" : "time";
    const type = (["feed", "survival", "experience"] as const).find((t) => t === q.type) ?? "all";
    const data = await loadPool({ ...filters, q: search, tab, type, page });
    const { generatedAt: _, ...content } = data;
    return sendJsonWithEtag(req, reply, data, { etagPrefix: "pool", cacheControl: "public, max-age=60, s-maxage=60", etagOf: content });
  }));

  app.get("/api/site/items/:id", siteHandler(async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "item not found" });
    const result = await loadItemDetail(id);
    if (result.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "item not found", cacheControl: "public, max-age=60" });
    return sendJsonWithEtag(req, reply, siteItemDetail(result.detail), { etagPrefix: "item", cacheControl: "public, max-age=60, s-maxage=60" });
  }));

  app.get("/api/site/items/:id/original", siteHandler(async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "item not found" });
    const result = await loadItemDetail(id);
    if (result.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "item not found", cacheControl: "public, max-age=60" });
    return sendJsonWithEtag(req, reply, siteItemDetail(result.detail, true), { etagPrefix: "item-original", cacheControl: "public, max-age=60, s-maxage=60" });
  }));

  app.get("/api/site/stories/:publicId/followups", siteHandler(async (req, reply) => {
    const result = await loadStoryFollowups((req.params as { publicId: string }).publicId);
    if (!result) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "story not found" });
    return reply.header("Cache-Control", "no-store").send(result);
  }));

  app.get("/api/site/groups/:factId/reports", siteHandler(async (req, reply) => {
    const q = looseQuery(req);
    const filters = await parseFilters(q);
    const take = Math.min(Math.max(Number(q.take) || 20, 1), 40);
    const data = await loadGroupReports({ factPublicId: (req.params as { factId: string }).factId, ...filters, cursor: q.cursor || null, take, revision: q.revision || null });
    if (data.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "reading group unavailable" });
    if (data.kind === "changed") return sendProblem(req, reply, { status: 409, code: "group_changed", detail: "reading group changed; reload it" });
    reply.header("Cache-Control", "no-store");
    return reply.send(data.body);
  }));

  app.get("/api/site/stories/:publicId/developments", siteHandler(async (req, reply) => {
    const q = looseQuery(req);
    const filters = await parseFilters(q);
    const take = Math.min(Math.max(Number(q.take) || 10, 1), 20);
    const data = await loadDevelopments({ storyPublicId: (req.params as { publicId: string }).publicId, ...filters, cursor: q.cursor || null, take, revision: q.revision || null });
    if (data.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "reading group unavailable" });
    if (data.kind === "changed") return sendProblem(req, reply, { status: 409, code: "group_changed", detail: "reading group changed; reload it" });
    reply.header("Cache-Control", "no-store");
    return reply.send(data.body);
  }));

  app.get("/api/site/contact", siteHandler(async (req, reply) => {
    const [contact, makerAvatar] = await Promise.all([loadContact(), loadMakerAvatar()]);
    return sendJsonWithEtag(req, reply, { ...contact, makerAvatar }, { etagPrefix: "contact", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  app.get("/api/site/stats", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, await loadSiteStats(), { etagPrefix: "stats", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  app.get("/api/site/changelog", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, loadChangelog(), { etagPrefix: "changelog", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  app.get("/api/site/items/availability", siteHandler(async (req, reply) => {
    const ids = (looseQuery(req).ids ?? "").split(",").filter(Boolean);
    reply.header("Cache-Control", "no-store");
    return reply.send(await itemAvailability(ids));
  }));

  app.get("/api/site/topics", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, { topics: await listTopicSummaries() }, { etagPrefix: "topics", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  // 运行时兴趣词表（active 词；/for-you 的兴趣 chip 从这里读）。
  app.get("/api/site/taxonomy", siteHandler(async (req, reply) => {
    const tax = await getTaxonomyTerms();
    return sendJsonWithEtag(req, reply, { topics: tax.active }, { etagPrefix: "taxonomy", cacheControl: "public, max-age=60, s-maxage=60" });
  }));

  app.get("/api/site/topics/:slug", siteHandler(async (req, reply) => {
    const slug = (req.params as { slug: string }).slug;
    const page = Number(looseQuery(req).page ?? 1);
    const data = Number.isInteger(page) ? await loadTopicPage(slug, page) : null;
    if (!data) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "topic page not found", cacheControl: "public, max-age=60" });
    return sendJsonWithEtag(req, reply, data, { etagPrefix: "topic", cacheControl: "public, max-age=60, s-maxage=60" });
  }));

  registerFeedback(app);


  app.get("/api/site/hot", siteHandler(async (req, reply) => {
    const data = await loadHot();
    return sendJsonWithEtag(req, reply, data, { etagPrefix: "hot", cacheControl: "public, max-age=30, s-maxage=30" });
  }));

  app.get("/api/site/stories/:publicId", siteHandler(async (req, reply) => {
    const publicId = (req.params as { publicId: string }).publicId;
    const found = await resolveStory(publicId);
    if (found.kind === "merged") {
      return reply.code(308).header("Location", `/api/site/stories/${found.target}`).header("Cache-Control", "public, max-age=300").send({ mergedInto: found.target });
    }
    if (found.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "story not found", cacheControl: "public, max-age=60" });
    const data = await loadStoryDetail(found.storyId);
    if (!data) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "story not public", cacheControl: "public, max-age=60" });
    return sendJsonWithEtag(req, reply, data, { etagPrefix: "story", cacheControl: "public, max-age=60, s-maxage=60" });
  }));

  app.get("/api/site/reports/:kind", siteHandler(async (req, reply) => sendProblem(req, reply, { status: 410, code: "gone", detail: "日报、周报和月报已下线。" })));

  app.get("/api/site/reports/:kind/latest-page", siteHandler(async (req, reply) => sendProblem(req, reply, { status: 410, code: "gone", detail: "日报、周报和月报已下线。" })));

  app.get("/api/site/reports/:kind/navigation/:key", siteHandler(async (req, reply) => sendProblem(req, reply, { status: 410, code: "gone", detail: "日报、周报和月报已下线。" })));

  app.get("/api/site/reports/daily/months/:month", siteHandler(async (req, reply) => sendProblem(req, reply, { status: 410, code: "gone", detail: "日报、周报和月报已下线。" })));

  app.get("/api/site/reports/:kind/:key", siteHandler(async (req, reply) => sendProblem(req, reply, { status: 410, code: "gone", detail: "日报、周报和月报已下线。" })));

  // Markdown export: attachment, 404 when there is nothing to export (same predicate as the button).
  app.get("/items/:id/markdown", siteHandler(async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return reply.code(404).type("text/plain; charset=utf-8").send("Not found");
    const md = await exportMarkdown(id);
    if (!md) return reply.code(404).header("Cache-Control", "public, max-age=60").type("text/plain; charset=utf-8").send("Not found");
    return reply
      .header("Content-Type", "text/markdown; charset=utf-8")
      .header("Content-Disposition", `attachment; filename="${md.filename}"`)
      .header("Cache-Control", "public, max-age=300, s-maxage=300")
      .header("X-Robots-Tag", "noindex")
      .send(md.body);
  }));
}

