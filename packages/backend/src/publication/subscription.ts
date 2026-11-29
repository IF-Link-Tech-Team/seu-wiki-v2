import { ANNOTATION_VERSION } from "./subscription-topics.ts";
import type { SubscriptionItem, SubscriptionResponse } from "@aihot/contracts/subscription";
import { sql } from "../db.ts";
import { listedCondition } from "./items.ts";
import { annotateSubscription, matchSubscription, normalizeSubscriptionProfile } from "./subscription-rules.ts";
import { loadActivitySchedulesForItems } from "./activity.ts";
import { upcomingDeadline } from "@aihot/contracts/subscription-presentation";
import type { PublishedAtPrecision } from "@aihot/contracts/time";

const PAGE_SIZE = 25;
const shanghaiDay = (date: Date) => new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 10);

export async function loadSubscription(input: { profile: unknown; asOf?: string; lane: SubscriptionItem["lane"] | "feed"; page: number; q: string; pagination?: "items" | "days" }): Promise<SubscriptionResponse> {
  const profile = normalizeSubscriptionProfile(input.profile);
  const now = new Date();
  const asOf = input.asOf ?? shanghaiDay(now);
  const end = input.asOf ? new Date(`${input.asOf}T23:59:59.999+08:00`) : null;
  const visibleAt = end && end < now ? end : now;
  // Stream the public archive in batches. The matching rules run before pagination, so older
  // matches are reachable without keeping the whole archive and its annotations in memory.
  const byDays = input.pagination === "days";
  const rows = sql<{ id: string; title: string; originalTitle: string | null; summary: string | null; source: string; at: Date; precision: PublishedAtPrecision; selected: boolean; score: number | null }[]>`
    SELECT p.article_id AS id, p.title, p.original_title AS "originalTitle", p.summary, s.name AS source, p.timeline_at AS at,
      p.published_at_precision AS precision, p.selected, p.score
    FROM publications p JOIN sources s ON s.id = p.source_id
    WHERE ${listedCondition(visibleAt)} AND p.eligible
      ${end ? sql`AND p.timeline_at <= ${end}` : sql``}
    ORDER BY p.timeline_at DESC, p.article_id DESC`.cursor(250);
  const counts = { matched: 0, possible: 0, excluded: 0 };
  const quality = { noTopics: 0, unknownAudience: 0, missingSummary: 0 };
  const q = input.q.toLowerCase();
  let total = 0;
  let matches = 0;
  let oldest: Date | null = null;
  let newest: Date | null = null;
  let lastPage: SubscriptionItem[] = [];
  let requestedPage: SubscriptionItem[] = [];
  let dayIndex = -1;
  let previousDay = "";
  let currentPage = 1;
  const dayCounts: Record<string, number> = {};
  const upcoming: NonNullable<SubscriptionResponse["upcoming"]> = [];
  for await (const batch of rows) {
    const batchMatches: SubscriptionItem[] = [];
    for (const row of batch) {
      total++;
      newest ??= row.at;
      oldest = row.at;
      const annotation = annotateSubscription(row, profile.mode !== undefined);
      const match = matchSubscription(annotation, profile, asOf);
      counts[match.lane]++;
      if (!annotation.topics.length) quality.noTopics++;
      if (annotation.warnings.includes("适用对象未明确")) quality.unknownAudience++;
      if (annotation.warnings.includes("摘要缺失或不可用")) quality.missingSummary++;
      if (input.lane === "feed" ? match.lane === "excluded" : match.lane !== input.lane) continue;
      if (q && !`${row.title} ${row.summary ?? ""} ${row.source} ${annotation.topics.join(" ")}`.toLowerCase().includes(q)) continue;
      const day = shanghaiDay(row.at);
      const newDay = day !== previousDay;
      if (newDay) { previousDay = day; dayIndex++; }
      const pageStart = byDays ? newDay && dayIndex % 5 === 0 : matches % PAGE_SIZE === 0;
      currentPage = byDays ? Math.floor(dayIndex / 5) + 1 : Math.floor(matches / PAGE_SIZE) + 1;
      if (pageStart) {
        lastPage = [];
        if (currentPage === input.page) requestedPage = lastPage;
      }
      matches++;
      dayCounts[day] = (dayCounts[day] ?? 0) + 1;
      const item: SubscriptionItem = { id: row.id, title: row.title, summary: row.summary, source: row.source,
        publishedAt: row.at.toISOString(), publishedAtPrecision: row.precision, selected: row.selected, score: row.score, annotation, ...match };
      lastPage.push(item);
      batchMatches.push(item);
    }
    // Batch over all matching dates, so an old announcement can still surface an imminent deadline.
    // Retain only the requested/last page and the small upcoming set in memory.
    if (byDays) {
      const schedules = await loadActivitySchedulesForItems(batchMatches.filter(item => item.selected).map(item => item.id), { channel: "all", category: null, tag: null }, visibleAt);
      for (const item of batchMatches) {
        item.activitySchedule = schedules.get(item.id);
        const deadline = item.lane === "excluded" ? null : upcomingDeadline(item.activitySchedule, now.getTime());
        if (deadline) upcoming.push({ item, deadline });
      }
    }
  }
  const pageCount = Math.max(1, currentPage);
  const page = Math.min(input.page, pageCount);
  const items = page === input.page ? requestedPage : lastPage;
  return {
    version: ANNOTATION_VERSION, profile, asOf,
    from: oldest ? shanghaiDay(oldest) : null, to: newest ? shanghaiDay(newest) : null,
    total, counts, items, page, pageCount, quality,
    ...(byDays ? { pagination: "days" as const,
      dayCounts: Object.fromEntries([...new Set(items.map(item => shanghaiDay(new Date(item.publishedAt))))].map(day => [day, dayCounts[day]!])),
      upcoming: upcoming.sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline) || a.item.id.localeCompare(b.item.id)),
    } : {}),
  };
}
