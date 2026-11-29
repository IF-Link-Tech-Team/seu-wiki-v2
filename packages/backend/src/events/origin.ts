// Earliest-origin derivation for a fact: given multiple sources reporting or reposting the same
// content (e.g. an official campus website notice and college WeChat reposts), derives the
// original issuer from explicit citations and precision-aware publication timestamps.
import { beijingDate, type PublishedAtPrecision } from "@aihot/contracts/time";
import { sql, type Db } from "../db.ts";
import { normalizeUrl } from "../lib/url.ts";

export type OriginMethod = "manual" | "ref_link" | "published_at" | "discovered_at";

export interface OriginCandidate {
  articleId: string;
  sourceId: string;
  sourceKind: string;
  sourceTier: string;
  url: string;
  publishedAt: Date | null;
  publishedAtPrecision: PublishedAtPrecision;
  discoveredAt: Date;
  referencedUrls: string[];
  manualPrimary: boolean;
}

export interface DerivedOrigin {
  articleId: string;
  method: OriginMethod;
}

function tierRank(tier: string): number {
  if (tier === "T1") return 0;
  if (tier === "T1_5") return 1;
  if (tier === "T2") return 2;
  return 3;
}

function institutionalKindRank(kind: string): number {
  if (kind === "web_list" || kind === "json_list" || kind === "rss") return 0;
  if (kind === "mp_account") return 1;
  return 2;
}

function isFinePrecision(p: PublishedAtPrecision): boolean {
  return p === "second" || p === "minute";
}

function safeNormUrl(url: string): string {
  try {
    return normalizeUrl(url) ?? url;
  } catch {
    return url;
  }
}

/**
 * Precision-aware chronological comparator for two candidates reporting the same fact.
 * Cross-day published dates are strictly ordered; same-day comparisons when one side only has
 * day-level precision (00:00:00) avoid falsely letting midnight beat an earlier fine timestamp by
 * breaking ties via source authority tier, discovery time, and institutional web source preference.
 */
export function compareOriginCandidates(a: OriginCandidate, b: OriginCandidate): number {
  if (a.publishedAt && b.publishedAt) {
    const dayA = beijingDate(a.publishedAt);
    const dayB = beijingDate(b.publishedAt);
    if (dayA !== dayB) return dayA < dayB ? -1 : 1;
    if (isFinePrecision(a.publishedAtPrecision) && isFinePrecision(b.publishedAtPrecision)) {
      const diff = a.publishedAt.getTime() - b.publishedAt.getTime();
      if (diff !== 0) return diff;
    } else {
      const tDiff = tierRank(a.sourceTier) - tierRank(b.sourceTier);
      if (tDiff !== 0) return tDiff;
      const dDiff = a.discoveredAt.getTime() - b.discoveredAt.getTime();
      if (dDiff !== 0) return dDiff;
      const kDiff = institutionalKindRank(a.sourceKind) - institutionalKindRank(b.sourceKind);
      if (kDiff !== 0) return kDiff;
    }
  } else {
    const timeA = (a.publishedAt ?? a.discoveredAt).getTime();
    const timeB = (b.publishedAt ?? b.discoveredAt).getTime();
    if (timeA !== timeB) return timeA - timeB;
  }
  const discDiff = a.discoveredAt.getTime() - b.discoveredAt.getTime();
  if (discDiff !== 0) return discDiff;
  const tDiff = tierRank(a.sourceTier) - tierRank(b.sourceTier);
  if (tDiff !== 0) return tDiff;
  const kDiff = institutionalKindRank(a.sourceKind) - institutionalKindRank(b.sourceKind);
  if (kDiff !== 0) return kDiff;
  return a.articleId.localeCompare(b.articleId);
}

/**
 * Pure derivation of the earliest original source for a fact:
 * 1. Explicit manual primary wins.
 * 2. Unambiguous citation root (another member links directly to this article's URL, and this
 *    article does not link to another member) wins even if crawled later.
 * 3. Precision-aware earliest published_at (falling back to discovered_at).
 */
export function deriveFactOrigin(candidates: OriginCandidate[]): DerivedOrigin | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) {
    const only = candidates[0]!;
    return {
      articleId: only.articleId,
      method: only.manualPrimary ? "manual" : only.publishedAt ? "published_at" : "discovered_at",
    };
  }

  const manuals = candidates.filter((c) => c.manualPrimary);
  if (manuals.length > 0) {
    manuals.sort(compareOriginCandidates);
    return { articleId: manuals[0]!.articleId, method: "manual" };
  }

  // Citation graph: if B is referenced by at least one peer and references no peer, B is upstream.
  const urlToIds = new Map<string, string[]>();
  for (const c of candidates) {
    const u = safeNormUrl(c.url);
    urlToIds.set(u, [...(urlToIds.get(u) ?? []), c.articleId]);
  }
  const citedBy = new Map<string, Set<string>>();
  const citesPeer = new Map<string, Set<string>>();
  for (const c of candidates) {
    for (const ref of c.referencedUrls) {
      const targets = urlToIds.get(safeNormUrl(ref));
      if (!targets) continue;
      for (const tid of targets) {
        if (tid === c.articleId) continue;
        if (!citedBy.has(tid)) citedBy.set(tid, new Set());
        citedBy.get(tid)!.add(c.articleId);
        if (!citesPeer.has(c.articleId)) citesPeer.set(c.articleId, new Set());
        citesPeer.get(c.articleId)!.add(tid);
      }
    }
  }
  const refRoots = candidates.filter((c) => (citedBy.get(c.articleId)?.size ?? 0) > 0 && (citesPeer.get(c.articleId)?.size ?? 0) === 0);
  if (refRoots.length > 0) {
    refRoots.sort(compareOriginCandidates);
    return { articleId: refRoots[0]!.articleId, method: "ref_link" };
  }

  const ordered = [...candidates].sort(compareOriginCandidates);
  const winner = ordered[0]!;
  return {
    articleId: winner.articleId,
    method: winner.publishedAt ? "published_at" : "discovered_at",
  };
}

/**
 * Recomputes and persists facts.origin_article_id & facts.origin_method from the fact's current
 * trusted members, and keeps automatic primary role aligned with the derived origin.
 */
export async function refreshFactOrigin(db: Db, factId: number): Promise<DerivedOrigin | null> {
  const rows = await db<{
    article_id: string;
    source_id: string;
    source_kind: string;
    source_tier: string;
    url: string;
    published_at: Date | null;
    published_at_precision: PublishedAtPrecision;
    discovered_at: Date;
    referenced_urls: string[] | null;
    manual_primary: boolean;
  }[]>`
    SELECT fa.article_id, a.source_id, s.kind AS source_kind, s.tier AS source_tier, a.url,
           a.published_at, a.published_at_precision, a.discovered_at,
           af.referenced_urls, (fa.manual AND fa.role = 'primary') AS manual_primary
    FROM fact_articles fa
    JOIN articles a ON a.id = fa.article_id
    JOIN sources s ON s.id = a.source_id
    LEFT JOIN article_fingerprints af ON af.article_id = a.id
    WHERE fa.fact_id = ${factId} AND fa.role IN ('primary', 'report')
      AND (fa.manual OR NOT EXISTS (SELECT 1 FROM regroup_pending rp WHERE rp.article_id = fa.article_id))`;

  const candidates: OriginCandidate[] = rows.map((r) => ({
    articleId: r.article_id,
    sourceId: r.source_id,
    sourceKind: r.source_kind,
    sourceTier: r.source_tier,
    url: r.url,
    publishedAt: r.published_at,
    publishedAtPrecision: r.published_at_precision,
    discoveredAt: r.discovered_at,
    referencedUrls: r.referenced_urls ?? [],
    manualPrimary: r.manual_primary,
  }));

  const derived = deriveFactOrigin(candidates);
  await db`
    UPDATE facts
    SET origin_article_id = ${derived?.articleId ?? null},
        origin_method = ${derived?.method ?? null},
        updated_at = now()
    WHERE id = ${factId}`;

  if (derived && derived.method !== "manual") {
    await db`
      UPDATE fact_articles
      SET role = CASE WHEN article_id = ${derived.articleId} THEN 'primary' ELSE 'report' END
      WHERE fact_id = ${factId} AND role IN ('primary', 'report') AND NOT manual`;
  }
  return derived;
}
