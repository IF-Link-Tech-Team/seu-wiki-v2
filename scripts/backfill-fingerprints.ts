// Backfill fingerprint metadata without moving historical fact memberships or public URLs.
// Default is read-only; --apply writes fingerprints and refreshes existing fact origins.
// Exact duplicate candidates are reported for review, not automatically merged.
import { closeDb, sql } from "@aihot/backend/db";
import { computeFingerprint, FINGERPRINT_ALGORITHM, upsertArticleFingerprint } from "@aihot/backend/content/fingerprint";
import { refreshFactOrigin } from "@aihot/backend/events/origin";

const apply = process.argv.includes("--apply");
let cursor = "";
let processed = 0;
const buckets = new Map<string, string[]>();
try {
  for (;;) {
    const rows = await sql<{ id: string; url: string; body_text: string | null; body_html: string | null }[]>`
      SELECT id, url, body_text, body_html FROM articles
      WHERE id > ${cursor} AND (body_text IS NOT NULL OR body_html IS NOT NULL)
      ORDER BY id LIMIT 200`;
    if (!rows.length) break;
    for (const row of rows) {
      const fp = computeFingerprint({ url: row.url, bodyText: row.body_text, bodyHtml: row.body_html });
      if (fp.bodyExactHash) {
        const ids = buckets.get(fp.bodyExactHash) ?? [];
        ids.push(row.id);
        buckets.set(fp.bodyExactHash, ids);
      }
      if (apply) await upsertArticleFingerprint(row.id, { url: row.url, bodyText: row.body_text, bodyHtml: row.body_html });
      processed++;
    }
    cursor = rows[rows.length - 1]!.id;
  }
  const facts = await sql<{ id: number }[]>`
    SELECT id FROM facts WHERE origin_article_id IS NULL
    AND EXISTS (SELECT 1 FROM fact_articles fa WHERE fa.fact_id = facts.id AND fa.role IN ('primary', 'report'))`;
  if (apply) for (const fact of facts) await refreshFactOrigin(sql, Number(fact.id));
  const candidates = [...buckets.values()].filter((ids) => ids.length > 1);
  console.log(JSON.stringify({ apply, algorithm: FINGERPRINT_ALGORITHM, processed, origins: facts.length, duplicateCandidates: candidates }, null, 2));
} finally {
  await closeDb();
}
