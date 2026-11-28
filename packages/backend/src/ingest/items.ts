// External collection reports (docs/sources.md). Same identity rules and timeline
// rule as every other entrance: old or future-dated items and explicit backfill never count as
// today's news and are never pushed. Unknown sources are created isolated, awaiting an operator.
import * as cheerio from "cheerio";
import { sql } from "../db.ts";
import { upsertMaterial, type MediaItem } from "../content/materials.ts";
import { sanitizeBody } from "../content/sanitize.ts";
import { stripTags } from "../lib/text.ts";
import { parseLooseDateValue } from "../sources/web-list.ts";
import { queueProcessing } from "../jobs/content.ts";
import { publishArticle } from "../publication/publish.ts";
import { normalizeUrl } from "../lib/url.ts";

export const MAX_ITEMS = 50;

export class IngestError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface MediaIn {
  kind?: unknown;
  url?: unknown;
  alt?: unknown;
  width?: unknown;
  height?: unknown;
}

interface ItemIn {
  title?: unknown;
  url?: unknown;
  publishedAt?: unknown;
  author?: unknown;
  language?: unknown;
  excerpt?: unknown;
  bodyHtml?: unknown;
  bodyText?: unknown;
  media?: unknown;
  raw?: { _aihot?: { backfill?: boolean; baseline?: boolean } } & Record<string, unknown>;
}

function collectMedia(rawMedia: unknown, html: string | null, baseUrl: string): MediaItem[] {
  const media: MediaItem[] = [];
  const addImage = (urlRaw: string, alt?: string | null, width?: number | null, height?: number | null) => {
    try {
      const parsed = new URL(urlRaw, baseUrl);
      if (!["http:", "https:"].includes(parsed.protocol) || media.some((m) => m.url === parsed.href)) return;
      media.push({ kind: "image", url: parsed.href, alt: alt ?? null, width: width ?? null, height: height ?? null });
    } catch { /* ignore malformed upstream image URL */ }
  };
  if (Array.isArray(rawMedia)) {
    for (const item of rawMedia as MediaIn[]) {
      if (!item || typeof item !== "object" || typeof item.url !== "string") continue;
      if (item.kind !== undefined && item.kind !== "image") continue;
      addImage(
        item.url,
        typeof item.alt === "string" ? item.alt.slice(0, 300) : null,
        typeof item.width === "number" && Number.isFinite(item.width) ? item.width : null,
        typeof item.height === "number" && Number.isFinite(item.height) ? item.height : null,
      );
    }
  }
  if (html) {
    cheerio.load(html)("img[src]").each((_, img) => {
      if (img.attribs.src) addImage(img.attribs.src, img.attribs.alt ?? null);
    });
  }
  return media;
}

export async function ingestItems(body: { sourceId?: unknown; sourceName?: unknown; items?: unknown }): Promise<{ ok: true; created: number }> {
  const sourceId = typeof body.sourceId === "string" ? body.sourceId.trim() : "";
  const items = Array.isArray(body.items) ? (body.items as ItemIn[]) : [];
  if (!sourceId || !items.length) throw new IngestError(400, "sourceId and items[] required");
  if (items.length > MAX_ITEMS) throw new IngestError(413, `items[] exceeds max ${MAX_ITEMS} per request`);

  const [source] = await sql<{ id: string; participation_mode: string; enabled: boolean }[]>`
    INSERT INTO sources (id, name, kind, config, tier, participation_mode, interval_minutes, enabled, health, tags)
    VALUES (${sourceId.slice(0, 120)}, ${typeof body.sourceName === "string" && body.sourceName.trim() ? body.sourceName.trim().slice(0, 200) : sourceId.slice(0, 120)},
            'external', '{}'::jsonb, 'T2', 'isolated', 1440, true, 'ok', ${["ingest:auto-created"]})
    ON CONFLICT (id) DO UPDATE SET last_ok_at = now(), fail_count = 0, last_error = NULL, health = 'ok' WHERE sources.enabled
    RETURNING id, participation_mode, enabled`;
  if (!source) throw new IngestError(409, "source paused");

  const seen = new Set<string>();
  let created = 0;
  for (const it of items) {
    if (!it || typeof it !== "object") continue;
    const title = typeof it.title === "string" ? it.title.trim() : "";
    const rawUrl = typeof it.url === "string" ? it.url.trim() : "";
    if (!title || !rawUrl) continue;
    let url: string | null = null;
    try {
      url = normalizeUrl(rawUrl);
    } catch {
      url = null;
    }
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const publishedText = typeof it.publishedAt === "string" ? it.publishedAt : null;
    const parsedPublished = publishedText ? parseLooseDateValue(publishedText) : null;
    const published = parsedPublished?.date ?? null;
    const publishedAtPrecision = parsedPublished?.precision ?? "unknown";
    const flags = it.raw?._aihot ?? {};

    const rawHtml = typeof it.bodyHtml === "string" && it.bodyHtml.trim() ? it.bodyHtml : null;
    const bodyHtml = rawHtml ? sanitizeBody(rawHtml, url) : null;
    const rawText = typeof it.bodyText === "string" && it.bodyText.trim() ? it.bodyText.trim() : null;
    const bodyText = rawText || (bodyHtml ? stripTags(bodyHtml.replace(/<\/p>|<br\s*\/?>/gi, "\n")).trim() || null : null);
    const media = collectMedia(it.media, bodyHtml, url);
    const hasContent = bodyHtml !== null || bodyText !== null || media.length > 0;
    const excerpt = typeof it.excerpt === "string" && it.excerpt.trim() ? it.excerpt.trim().slice(0, 1000) : null;
    const language = typeof it.language === "string" && it.language.trim() ? it.language.trim().slice(0, 16) : null;

    const res = await upsertMaterial({
      sourceId: source!.id,
      url,
      title,
      author: typeof it.author === "string" ? it.author.slice(0, 200) : null,
      language,
      publishedAt: published && Number.isFinite(published.getTime()) ? published : null,
      publishedAtPrecision,
      excerpt,
      ...(hasContent ? { bodyHtml, bodyText, bodyStatus: (bodyText || media.length ? "ok" : "none") as "ok" | "none", media } : {}),
      raw: it.raw ?? null,
      via: "ingest",
      backfill: flags.backfill ? "reported-backfill" : flags.baseline ? "reported-baseline" : null,
    });
    if (res.created) created += 1;
    if (res.created || res.revised) await queueProcessing(res.articleId);
    else if (res.enriched) await publishArticle(res.articleId);
  }
  await sql`UPDATE sources SET last_fetch_at = now(), last_ok_at = now(), fail_count = 0, last_error = NULL, health = 'ok' WHERE id = ${source!.id}`;
  await sql`INSERT INTO ingest_events (client, kind, status, summary) VALUES ('ingest-items', 'items', 'ok', ${sql.json({ sourceId: source!.id, received: items.length, created })})`;
  return { ok: true, created };
}
