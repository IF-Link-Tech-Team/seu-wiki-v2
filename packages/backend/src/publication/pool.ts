// Public pool (/all) with numeric pages, and search in its two orderings.
import type { GroupInfo, PoolResponse, TimelineFilters } from "@aihot/contracts/site";
import { beijingDate, beijingMidnight } from "@aihot/contracts/time";
import { one, sql, withCustomPlans, type Db } from "../db.ts";
import {
  categoryCondition, channelCondition, ITEM_COLUMNS, ITEM_FROM, listedCondition, sourceCondition, tagCondition, toFeedItemSummary, topicCondition,
  type ItemRow,
} from "./items.ts";
import { searchDocs } from "./search.ts";

export const POOL_PAGE_SIZE = 40;
export const POOL_MAX_PAGES = 50;

export class SearchBusyError extends Error {
  readonly retryAfter: number;
  constructor(retryAfter: number) {
    super("search capacity exhausted");
    this.retryAfter = retryAfter;
  }
}

// Search capacity guard: bounded concurrency with a short queue. Overflow answers 503 + Retry-After
// instead of letting machine traffic drag list browsing down.
const MAX_CONCURRENT_SEARCHES = Number(process.env.SEARCH_MAX_CONCURRENCY || 4);
const MAX_QUEUED_SEARCHES = Number(process.env.SEARCH_MAX_QUEUE || 8);
let running = 0;
const waiters: Array<() => void> = [];

export async function withSearchCapacity<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT_SEARCHES) {
    if (waiters.length >= MAX_QUEUED_SEARCHES) throw new SearchBusyError(5);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        const i = waiters.indexOf(go);
        if (i >= 0) waiters.splice(i, 1);
        reject(new SearchBusyError(5));
      }, 3000);
      const go = () => {
        clearTimeout(timer);
        resolve();
      };
      waiters.push(go);
    });
  }
  running += 1;
  try {
    return await withCustomPlans(fn);
  } finally {
    running -= 1;
    waiters.shift()?.();
  }
}

/** Search terms: whitespace separated, lower-cased, LIKE metacharacters escaped. */
export function searchTerms(q: string): string[] {
  return q
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((t) => t.replace(/[\\%_]/g, (m) => `\\${m}`));
}

/** Default search: subject, title or summary match (search_text), newest first. */
export function directMatchCondition(terms: string[]) {
  if (terms.length === 0) return sql``;
  return terms.reduce((acc, t) => sql`${acc} AND p.search_text LIKE ${"%" + t + "%"}`, sql``);
}

/**
 * The public APIs' q (v1 and MCP): every term matches the subject, title or summary, or
 * the start of a body whose full text may be shown, as the API documents it ("title / Chinese
 * title / Chinese summary / body"). Results stay in time order.
 */
export function publicMatchCondition(terms: string[]) {
  if (terms.length === 0) return sql``;
  // Keep the body lookup correlated to the time-ordered candidates. Without OFFSET 0, PostgreSQL
  // may hash every matching body in pool_search before serving even the first 40 recent items.
  return terms.reduce(
    (acc, t) => sql`${acc} AND (p.search_text LIKE ${"%" + t + "%"} OR EXISTS (
      SELECT 1 FROM pool_search ps WHERE ps.article_id = p.article_id AND ps.body LIKE ${"%" + t + "%"} OFFSET 0))`,
    sql``,
  );
}

/** Unfiltered-by-search totals only set the page count; they are reused for 30 seconds per filter. */
const countCache = new Map<string, { at: number; n: number }>();
const countPending = new Map<string, Promise<number>>();
async function poolCount(key: string | null, query: () => Promise<Array<{ n: number }>>): Promise<number> {
  if (key === null) return Number(one(await query()).n);
  const hit = countCache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.n;
  const pending = countPending.get(key);
  if (pending) return pending;
  const load = (async () => {
    const n = Number(one(await query()).n);
    if (countCache.size >= 200) countCache.delete(countCache.keys().next().value!);
    countCache.set(key, { at: Date.now(), n });
    return n;
  })();
  countPending.set(key, load);
  try { return await load; } finally { countPending.delete(key); }
}

export interface PoolQuery extends TimelineFilters {
  q?: string | null;
  tab?: "time" | "relevance";
  /** 统一搜索的内容类型：feed 只看动态，survival/experience 只看长文，all 两者都搜。 */
  type?: "all" | "feed" | "survival" | "experience";
  page?: number;
  topicTags?: string[] | null;
  now?: Date;
}

export async function loadPool(query: PoolQuery): Promise<PoolResponse> {
  const now = query.now ?? new Date();
  const page = Math.min(Math.max(query.page ?? 1, 1), POOL_MAX_PAGES);
  const q = query.q?.trim() || null;
  const tab = q && query.tab === "relevance" ? "relevance" : "time";
  const type = query.type ?? "all";
  const terms = q ? searchTerms(q) : [];
  const filters = sql`${channelCondition(query.channel)} ${categoryCondition(query.category)} ${tagCondition(query.tag)} ${topicCondition(query.topicTags)} ${sourceCondition(query.sources)}`;
  const offset = (page - 1) * POOL_PAGE_SIZE;
  const cap = POOL_MAX_PAGES * POOL_PAGE_SIZE;
  // A fixed clock (tests, replays) never shares cached totals.
  const filterKey = query.now ? null : JSON.stringify([query.channel, query.category, query.tag, query.topicTags ?? null, query.sources ?? null]);

  // 统一搜索的手册/经验半边：有检索词且不是只看动态时按相关度查 docs（不按时间埋没长文）。
  const docs = q && type !== "feed" ? await searchDocs(q, type === "all" ? null : type) : [];
  // 只看长文时不碰动态那一半。
  const docsOnly = q !== null && (type === "survival" || type === "experience");

  // Searches go through pool_search (eligible items only): trigram indexes for longer terms, a small
  // table to scan for one- and two-character ones.
  const like = (col: ReturnType<typeof sql>, t: string) => sql`${col} LIKE ${"%" + t + "%"}`;
  const run = async (db: Db) => {
    if (!q) {
      // Fold same-fact reports into one row preferring the derived earliest origin, then page.
      const rows = await db<ItemRow[]>`
        WITH ranked AS (
          SELECT p.article_id, p.timeline_at,
                 row_number() OVER (
                   PARTITION BY coalesce('f' || p.fact_id::text, 'a' || p.article_id)
                   ORDER BY (p.article_id = f.origin_article_id) DESC NULLS LAST,
                            coalesce(p.published_at, p.timeline_at) ASC,
                            (p.body_mode = 'full') DESC,
                            coalesce(p.score, -1) DESC,
                            p.article_id ASC
                 ) AS rn
          FROM publications p
          LEFT JOIN facts f ON f.id = p.fact_id
          WHERE ${listedCondition(now)} AND p.eligible ${filters}
        ), page AS (
          SELECT article_id, timeline_at FROM ranked WHERE rn = 1
          ORDER BY timeline_at DESC, article_id DESC LIMIT ${POOL_PAGE_SIZE} OFFSET ${offset}
        )
        SELECT ${ITEM_COLUMNS} ${ITEM_FROM} WHERE p.article_id IN (SELECT article_id FROM page)
        ORDER BY p.timeline_at DESC, p.article_id DESC`;
      return { rows, total: await poolCount(filterKey, () => db<{ n: number }[]>`
        SELECT count(*) AS n FROM (
          SELECT DISTINCT coalesce('f' || p.fact_id::text, 'a' || p.article_id)
          FROM publications p WHERE ${listedCondition(now)} AND p.eligible ${filters} LIMIT ${cap}
        ) t`) };
    }
    if (tab === "relevance") {
      // Rank narrow rows first: no article bodies or translations enter the sort/count. The public
      // total stops at 2,000, even though ranking must consider every matching item.
      // For an unfiltered trigram search, match each indexed field separately. OR across fields
      // can make PostgreSQL scan every toasted body instead. Keep other searches inline so short
      // terms, additional terms and selective publication filters retain their existing plans.
      const splitFields = terms.length === 1 && /[\p{L}\p{N}]{3}/u.test(terms[0]!)
        && (!query.channel || query.channel === "all") && !query.category && !query.tag && !query.topicTags?.length && !query.sources?.length;
      const partScore = terms.reduce(
        (acc, t) => sql`${acc} + (CASE WHEN ${like(sql`ps.direct`, t)} THEN 3 ELSE 0 END) + (CASE WHEN ${like(sql`ps.body`, t)} THEN 1 ELSE 0 END)`,
        sql`0`,
      );
      const titleScore = terms.reduce((acc, t) => sql`${acc} + (CASE WHEN ${like(sql`lower(p.title)`, t)} THEN 6 ELSE 0 END)`, sql`0`);
      const anyMatch = terms.reduce((acc, t) => sql`${acc} AND (${like(sql`ps.direct`, t)} OR ${like(sql`ps.body`, t)})`, sql`TRUE`);
      const matches = splitFields ? sql`
        SELECT coalesce(d.article_id, b.article_id) AS article_id,
          (CASE WHEN d.article_id IS NOT NULL THEN 3 ELSE 0 END) + (CASE WHEN b.article_id IS NOT NULL THEN 1 ELSE 0 END) AS part
        FROM (SELECT article_id FROM pool_search WHERE direct LIKE ${"%" + terms[0]! + "%"}) d
        FULL JOIN (SELECT article_id FROM pool_search WHERE body LIKE ${"%" + terms[0]! + "%"}) b ON b.article_id = d.article_id`
        : sql`SELECT ps.article_id, (${partScore}) AS part FROM pool_search ps WHERE ${anyMatch}`;
      type RankedRow = Omit<ItemRow, "id"> & { id: string | null; rel: number; total: number };
      const result = await db<RankedRow[]>`
        WITH matches AS ${splitFields ? sql`MATERIALIZED` : sql`NOT MATERIALIZED`} (${matches}), scored AS MATERIALIZED (
          SELECT p.article_id, p.fact_id, p.timeline_at, p.published_at, matches.part + (${titleScore}) AS rel,
                 f.origin_article_id
          FROM matches JOIN publications p ON p.article_id = matches.article_id JOIN sources s ON s.id = p.source_id
          LEFT JOIN facts f ON f.id = p.fact_id
          WHERE ${listedCondition(now)} AND p.eligible ${filters}
        ), folded AS MATERIALIZED (
          SELECT article_id, timeline_at, rel,
                 row_number() OVER (
                   PARTITION BY coalesce('f' || fact_id::text, 'a' || article_id)
                   ORDER BY rel DESC, (article_id = origin_article_id) DESC NULLS LAST,
                            coalesce(published_at, timeline_at) ASC, article_id ASC
                 ) AS rn
          FROM scored
        ), winners AS MATERIALIZED (
          SELECT article_id, timeline_at, rel FROM folded WHERE rn = 1
        ), page AS MATERIALIZED (
          SELECT article_id, rel FROM winners ORDER BY rel DESC, timeline_at DESC, article_id DESC
          LIMIT ${POOL_PAGE_SIZE} OFFSET ${offset}
        ), total AS (SELECT count(*) AS n FROM (SELECT 1 FROM winners LIMIT ${cap}) capped)
        SELECT hydrated.*, total.n AS total FROM total LEFT JOIN LATERAL (
          SELECT ${ITEM_COLUMNS}, page.rel ${ITEM_FROM} JOIN page ON page.article_id = p.article_id
        ) hydrated ON true ORDER BY hydrated.rel DESC, hydrated.timeline_at DESC, hydrated.id DESC`;
      const rows = result.filter((r): r is ItemRow & { rel: number; total: number } => r.id !== null);
      return { rows, total: Number(result[0]!.total) };
    }
    // Default search: newest first, folded by fact preferring earliest origin.
    const rows = await db<ItemRow[]>`
      WITH ranked AS (
        SELECT p.article_id, p.timeline_at,
               row_number() OVER (
                 PARTITION BY coalesce('f' || p.fact_id::text, 'a' || p.article_id)
                 ORDER BY (p.article_id = f.origin_article_id) DESC NULLS LAST,
                          coalesce(p.published_at, p.timeline_at) ASC,
                          (p.body_mode = 'full') DESC,
                          coalesce(p.score, -1) DESC,
                          p.article_id ASC
               ) AS rn
        FROM publications p
        LEFT JOIN facts f ON f.id = p.fact_id
        WHERE ${listedCondition(now)} AND p.eligible ${filters} ${directMatchCondition(terms)}
      ), page AS (
        SELECT article_id, timeline_at FROM ranked WHERE rn = 1
        ORDER BY timeline_at DESC, article_id DESC LIMIT ${POOL_PAGE_SIZE} OFFSET ${offset}
      )
      SELECT ${ITEM_COLUMNS} ${ITEM_FROM} WHERE p.article_id IN (SELECT article_id FROM page)
      ORDER BY p.timeline_at DESC, p.article_id DESC`;
    const direct = terms.reduce((acc, t) => sql`${acc} AND ${like(sql`ps.direct`, t)}`, sql``);
    const { n } = one(await db<{ n: number }[]>`
      SELECT count(*) AS n FROM (
        SELECT DISTINCT coalesce('f' || p.fact_id::text, 'a' || p.article_id)
        FROM pool_search ps JOIN publications p ON p.article_id = ps.article_id
        WHERE ${listedCondition(now)} AND p.eligible ${filters} ${direct} LIMIT ${cap}
      ) t`);
    return { rows, total: Number(n) };
  };

  const result = docsOnly ? { rows: [] as ItemRow[], total: 0 } : q ? await withSearchCapacity(run) : await run(sql);
  let { rows } = result;
  const { total } = result;
  // A search may match only a repost. Keep the matched group's rank but show its actual
  // origin when that publication is visible and passes the current non-search filters.
  const matchedFacts = [...new Set(rows.flatMap((r) => r.fact_id === null ? [] : [r.fact_id]))];
  if (matchedFacts.length) {
    const origins = await sql<ItemRow[]>`
      SELECT ${ITEM_COLUMNS} ${ITEM_FROM}
      JOIN facts origin_fact ON origin_fact.origin_article_id = p.article_id
      WHERE origin_fact.id IN ${sql(matchedFacts)} AND ${listedCondition(now)} AND p.eligible ${filters}`;
    const byFact = new Map(origins.map((r) => [Number(r.fact_id), r]));
    rows = rows.map((r) => r.fact_id === null ? r : byFact.get(Number(r.fact_id)) ?? r);
  }
  const pageFactIds = [...new Set(rows.map((r) => r.fact_id).filter((id): id is number => id !== null))];
  const groups: Record<string, GroupInfo> = {};
  if (pageFactIds.length > 0) {
    type PoolMember = { fact_id: number; article_id: string; source_id: string; source_name: string };
    const [factRows, memberRows] = await Promise.all([
      sql<{ id: number; public_id: string; origin_article_id: string | null }[]>`
        SELECT id, public_id, origin_article_id FROM facts WHERE id IN ${sql(pageFactIds)}`,
      sql<PoolMember[]>`
        SELECT DISTINCT fa.fact_id, p.article_id, p.source_id, s.name AS source_name
        FROM fact_articles fa
        JOIN publications p ON p.article_id = fa.article_id
        JOIN sources s ON s.id = p.source_id
        WHERE fa.fact_id IN ${sql(pageFactIds)} AND ${listedCondition(now)} AND p.eligible ${filters}`,
    ]);
    const factMap = new Map(factRows.map((f) => [Number(f.id), f]));
    const byFact = new Map<number, PoolMember[]>();
    for (const m of memberRows) {
      const fid = Number(m.fact_id);
      const list = byFact.get(fid);
      if (list) list.push(m);
      else byFact.set(fid, [m]);
    }
    for (const row of rows) {
      if (row.fact_id === null) continue;
      const fid = Number(row.fact_id);
      const members = byFact.get(fid) ?? [];
      const reportCount = new Set(members.map((m) => m.article_id)).size;
      const additionalSourceCount = Math.max(0, new Set(members.map((m) => m.source_id)).size - 1);
      if (reportCount > 1) {
        groups[row.id] = {
          factId: factMap.get(fid)?.public_id ?? String(fid),
          story: row.story_public_id ? { publicId: row.story_public_id, title: row.story_title ?? "" } : null,
          additionalSourceCount,
          reportCount,
          developmentCount: 1,
        };
      }
    }
  }
  const items = rows.map((row) => {
    const summary = toFeedItemSummary(row);
    return summary;
  });

  const today = beijingDate(now);
  const meta = docsOnly
    ? { today_count: 0, updated_at: null as Date | null }
    : one(await sql<{ today_count: number; updated_at: Date | null }[]>`
    SELECT (SELECT count(DISTINCT coalesce('f' || p.fact_id::text, 'a' || p.article_id)) FROM publications p
      WHERE ${listedCondition(now)} AND p.eligible AND p.timeline_at >= ${beijingMidnight(today)} ${filters}) AS today_count,
      (SELECT max(p.updated_at) FROM publications p WHERE p.eligible) AS updated_at`);

  return {
    filters: { channel: query.channel, category: query.category, tag: query.tag, topic: query.topic ?? null, sources: query.sources ?? null, q, tab, type: query.type ?? "all" },
    items,
    ...(Object.keys(groups).length > 0 ? { groups } : {}),
    docs,
    page,
    pageCount: Math.min(POOL_MAX_PAGES, Math.max(1, Math.ceil(total / POOL_PAGE_SIZE))),
    total,
    todayCount: Number(meta.today_count),
    freshness: (meta.updated_at ?? now).toISOString(),
    generatedAt: now.toISOString(),
  };
}
