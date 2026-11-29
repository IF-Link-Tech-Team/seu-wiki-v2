// Idempotent backfill for migration 0053:
// 1. Populates article_fingerprints for existing articles with body text/html.
// 2. Links deterministic cross-source duplicates (exact body, ref link, near-verbatim body)
//    within the backfill window into the earliest origin's fact (zero LLM calls).
// 3. Refreshes facts.origin_article_id and re-publishes any articles whose fact changed.
//
// Usage: node scripts/backfill-fingerprints.ts [--days 60] [--dry-run]
import { closeDb, sql } from "@aihot/backend/db";
import {
  classifyBodySimilarity,
  FINGERPRINT_ALGORITHM,
  hammingDistance64,
  normalizeBodyForFingerprint,
  SIMHASH_MAX_HAMMING,
  upsertArticleFingerprint,
} from "@aihot/backend/content/fingerprint";
import { deriveFactOrigin, refreshFactOrigin, type OriginCandidate } from "@aihot/backend/events/origin";
import { newShortId, newUuid } from "@aihot/backend/lib/ids";
import { publishArticle } from "@aihot/backend/publication/publish";
import type { PublishedAtPrecision } from "@aihot/contracts/time";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const daysIdx = args.indexOf("--days");
const windowDays = daysIdx >= 0 ? Math.max(1, Number.parseInt(args[daysIdx + 1] ?? "60", 10) || 60) : 60;

async function backfillFingerprints(): Promise<number> {
  let done = 0;
  for (;;) {
    const batch = await sql<{ id: string; url: string; body_text: string | null; body_html: string | null }[]>`
      SELECT a.id, a.url, a.body_text, a.body_html
      FROM articles a
      LEFT JOIN article_fingerprints af ON af.article_id = a.id
      WHERE (a.body_text IS NOT NULL OR a.body_html IS NOT NULL)
        AND (af.article_id IS NULL OR af.algorithm <> ${FINGERPRINT_ALGORITHM})
      ORDER BY a.discovered_at DESC
      LIMIT 200`;
    if (batch.length === 0) break;
    if (!dryRun) {
      for (const a of batch) {
        await upsertArticleFingerprint(a.id, { url: a.url, bodyText: a.body_text, bodyHtml: a.body_html });
      }
    }
    done += batch.length;
    if (dryRun) break;
  }
  return done;
}

interface RecentRow {
  id: string;
  source_id: string;
  source_kind: string;
  source_tier: string;
  url: string;
  title: string;
  body_text: string | null;
  published_at: Date | null;
  published_at_precision: PublishedAtPrecision;
  discovered_at: Date;
  body_exact_hash: string | null;
  body_simhash: string | null;
  body_norm_len: number;
  referenced_urls: string[];
  fact_id: number | null;
  story_id: number | null;
  manual: boolean;
}

async function linkDeterministicDuplicates(): Promise<{ clusters: number; linked: number; touchedFacts: Set<number>; republishIds: Set<string> }> {
  const rows = await sql<RecentRow[]>`
    SELECT a.id, a.source_id, s.kind AS source_kind, s.tier AS source_tier, a.url, a.title, a.body_text,
           a.published_at, a.published_at_precision, a.discovered_at,
           af.body_exact_hash, af.body_simhash::text AS body_simhash, af.body_norm_len, af.referenced_urls,
           p.fact_id, p.story_id,
           EXISTS (SELECT 1 FROM fact_articles fa WHERE fa.article_id = a.id AND fa.manual) AS manual
    FROM articles a
    JOIN sources s ON s.id = a.source_id
    JOIN publications p ON p.article_id = a.id AND p.eligible AND p.visibility = 'public'
    JOIN article_fingerprints af ON af.article_id = a.id
    WHERE a.discovered_at >= now() - make_interval(days => ${windowDays})
      AND NOT EXISTS (SELECT 1 FROM grouping_overrides go WHERE go.article_id = a.id)
    ORDER BY coalesce(a.published_at, a.discovered_at) ASC, a.id ASC`;

  // Union-Find over recent public eligible articles using exact_body, ref_link, and near_body.
  const parent = new Map<string, string>(rows.map((r) => [r.id, r.id]));
  const matchMeta = new Map<string, { kind: "exact_body" | "ref_link" | "near_body"; score: number }>();
  const find = (x: string): string => {
    let cur = x;
    while (parent.get(cur) !== cur) cur = parent.get(cur)!;
    let node = x;
    while (parent.get(node) !== cur) {
      const next = parent.get(node)!;
      parent.set(node, cur);
      node = next;
    }
    return cur;
  };
  const unite = (a: string, b: string, kind: "exact_body" | "ref_link" | "near_body", score: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    parent.set(rb, ra);
    if (!matchMeta.has(b)) matchMeta.set(b, { kind, score });
  };

  // 1. Exact body hash buckets
  const byExact = new Map<string, RecentRow[]>();
  const byUrl = new Map<string, RecentRow>();
  for (const r of rows) {
    byUrl.set(r.url, r);
    if (r.body_exact_hash) byExact.set(r.body_exact_hash, [...(byExact.get(r.body_exact_hash) ?? []), r]);
  }
  for (const bucket of byExact.values()) {
    if (bucket.length < 2) continue;
    for (let i = 1; i < bucket.length; i++) {
      if (bucket[i]!.source_id === bucket[0]!.source_id) continue;
      unite(bucket[0]!.id, bucket[i]!.id, "exact_body", 1);
    }
  }

  // 2. Citation URL links corroborated by body similarity
  const normCache = new Map<string, string>();
  const normOf = (r: RecentRow) => {
    let v = normCache.get(r.id);
    if (v === undefined) {
      v = normalizeBodyForFingerprint(r.body_text);
      normCache.set(r.id, v);
    }
    return v;
  };
  for (const r of rows) {
    for (const ref of r.referenced_urls) {
      const target = byUrl.get(ref);
      if (!target || target.id === r.id) continue;
      const sim = classifyBodySimilarity(normOf(r), normOf(target));
      if (sim.kind !== "none") unite(target.id, r.id, "ref_link", Math.max(sim.score, 0.9));
    }
  }

  // 3. SimHash near-verbatim cross-source pairs (only compare different sources within 30 days & length ratio)
  const simRows = rows.filter((r) => r.body_simhash !== null && r.body_norm_len >= 100);
  const simBig = simRows.map((r) => ({ r, h: BigInt(r.body_simhash!), t: (r.published_at ?? r.discovered_at).getTime() }));
  const thirtyDaysMs = 30 * 86400_000;
  for (let i = 0; i < simBig.length; i++) {
    const a = simBig[i]!;
    for (let j = i + 1; j < simBig.length; j++) {
      const b = simBig[j]!;
      if (b.t - a.t > thirtyDaysMs) break;
      if (a.r.source_id === b.r.source_id) continue;
      if (find(a.r.id) === find(b.r.id)) continue;
      if (b.r.body_norm_len < a.r.body_norm_len * 0.35 || b.r.body_norm_len > a.r.body_norm_len * 3.0) continue;
      if (hammingDistance64(a.h, b.h) > SIMHASH_MAX_HAMMING) continue;
      const sim = classifyBodySimilarity(normOf(a.r), normOf(b.r));
      if (sim.kind === "exact" || sim.kind === "near") {
        unite(a.r.id, b.r.id, sim.kind === "exact" ? "exact_body" : "near_body", sim.score);
      }
    }
  }

  // Collect multi-article clusters that span >1 distinct fact (or include ungrouped articles)
  const clusters = new Map<string, RecentRow[]>();
  for (const r of rows) {
    const root = find(r.id);
    clusters.set(root, [...(clusters.get(root) ?? []), r]);
  }

  let mergedClusters = 0;
  let linked = 0;
  const touchedFacts = new Set<number>();
  const republishIds = new Set<string>();

  for (const members of clusters.values()) {
    if (members.length < 2) continue;
    if (new Set(members.map((m) => m.source_id)).size < 2) continue;
    const distinctFacts = new Set(members.map((m) => m.fact_id).filter((id): id is number => id !== null));
    if (distinctFacts.size === 1 && members.every((m) => m.fact_id !== null)) continue; // Already folded!

    const originCands: OriginCandidate[] = members.map((m) => ({
      articleId: m.id,
      sourceId: m.source_id,
      sourceKind: m.source_kind,
      sourceTier: m.source_tier,
      url: m.url,
      publishedAt: m.published_at,
      publishedAtPrecision: m.published_at_precision,
      discoveredAt: m.discovered_at,
      referencedUrls: m.referenced_urls,
      manualPrimary: m.manual,
    }));
    const derived = deriveFactOrigin(originCands);
    const originRow = members.find((m) => m.id === derived?.articleId) ?? members[0]!;
    mergedClusters += 1;

    if (dryRun) {
      linked += members.length - 1;
      continue;
    }

    await sql.begin(async (tx) => {
      // Pick surviving fact: origin's existing fact, else earliest member's fact, else create a new story+fact.
      let targetFactId = originRow.fact_id ?? members.find((m) => m.fact_id !== null)?.fact_id ?? null;
      let targetStoryId = originRow.story_id ?? members.find((m) => m.story_id !== null)?.story_id ?? null;
      const at = originRow.published_at ?? originRow.discovered_at;
      if (targetStoryId === null) {
        const [st] = await tx<{ id: number }[]>`
          INSERT INTO stories (public_id, title, status, first_report_at, latest_at, origin)
          VALUES (${newUuid()}, ${originRow.title.slice(0, 60)}, 'active', ${at}, ${at}, 'model') RETURNING id`;
        targetStoryId = Number(st!.id);
      }
      if (targetFactId === null) {
        const [f] = await tx<{ id: number }[]>`
          INSERT INTO facts (public_id, story_id, title, created_at)
          VALUES (${`f${newShortId(8)}`}, ${targetStoryId}, ${originRow.title.slice(0, 60)}, ${at}) RETURNING id`;
        targetFactId = Number(f!.id);
      }
      touchedFacts.add(Number(targetFactId));
      for (const m of members) {
        if (m.manual && m.fact_id !== null && Number(m.fact_id) !== Number(targetFactId)) continue;
        if (m.fact_id !== null && Number(m.fact_id) === Number(targetFactId)) continue;
        const oldFact = m.fact_id ? Number(m.fact_id) : null;
        if (oldFact !== null) {
          await tx`DELETE FROM fact_articles WHERE fact_id = ${oldFact} AND article_id = ${m.id} AND NOT manual`;
          touchedFacts.add(oldFact);
        }
        const meta = matchMeta.get(m.id);
        await tx`
          INSERT INTO fact_articles (fact_id, article_id, role, match_kind, match_score, created_at)
          VALUES (${targetFactId}, ${m.id}, 'report', ${meta?.kind ?? "near_body"}, ${meta?.score ?? 1}, ${m.published_at ?? m.discovered_at})
          ON CONFLICT (fact_id, article_id) DO NOTHING`;
        linked += 1;
        republishIds.add(m.id);
      }
      await refreshFactOrigin(tx, Number(targetFactId));
    });
  }
  return { clusters: mergedClusters, linked, touchedFacts, republishIds };
}

async function refreshAllMissingOrigins(extraFacts: Set<number>): Promise<number> {
  const missing = await sql<{ id: number }[]>`
    SELECT id FROM facts
    WHERE origin_article_id IS NULL
      AND EXISTS (SELECT 1 FROM fact_articles fa WHERE fa.fact_id = facts.id AND fa.role IN ('primary', 'report'))`;
  const ids = new Set<number>([...missing.map((r) => Number(r.id)), ...extraFacts]);
  if (dryRun) return ids.size;
  for (const id of ids) await refreshFactOrigin(sql, id);
  return ids.size;
}

try {
  const fingerprinted = await backfillFingerprints();
  const dedup = await linkDeterministicDuplicates();
  const originsRefreshed = await refreshAllMissingOrigins(dedup.touchedFacts);
  let republished = 0;
  if (!dryRun) {
    for (const id of dedup.republishIds) {
      await publishArticle(id);
      republished += 1;
    }
  }
  console.log(JSON.stringify({
    dryRun,
    windowDays,
    fingerprinted,
    duplicateClusters: dedup.clusters,
    linkedMembers: dedup.linked,
    originsRefreshed,
    republished,
  }, null, 2));
} finally {
  await closeDb();
}
