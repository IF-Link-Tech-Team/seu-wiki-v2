import { tag } from "./setup.ts";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { stopBoss } from "@aihot/backend/jobs/queue";
import { ingestItems } from "@aihot/backend/ingest/items";
import { scheduleMpReconcile } from "@aihot/backend/sources/mp";

const T = tag();

after(async () => {
  await stopBoss();
  await closeDb();
});

test("ingestItems stores sanitized bodyHtml, bodyText, and media for existing mp_account source", async () => {
  const sourceId = `mp-${T}`;
  await sql`
    INSERT INTO sources (id, name, kind, config, tier, participation_mode, interval_minutes, enabled, health, fail_count, last_error)
    VALUES (${sourceId}, '公众号·测试社团', 'mp_account', ${sql.json({ ghid: `gh_${T}`, nickname: "测试社团" })},
            'T2', 'editorial', 1440, true, 'failing', 3, 'dajiala code 20001')`;
  try {
    const res = await ingestItems({
      sourceId,
      items: [{
        title: `自研接入验收 ${T}`,
        url: `https://mp.weixin.qq.com/s?__biz=MzkwNTI3ODkxNA==&mid=2247486256&idx=1&sn=${T}`,
        publishedAt: new Date().toISOString(),
        language: "zh",
        excerpt: "这是一条摘要",
        bodyHtml: '<p>正文段落</p><script>alert(1)</script><img src="https://mmbiz.qpic.cn/test1.jpg" alt="图1">',
        bodyText: "正文段落",
        media: [{ kind: "image", url: "https://mmbiz.qpic.cn/cover.jpg" }],
        raw: { self_crawler: { route: "weread_mp" } },
      }],
    });
    assert.equal(res.created, 1);
    const [art] = await sql<{ body_status: string; body_text: string | null; body_html: string | null; media: Array<{ url: string }> }[]>`
      SELECT body_status, body_text, body_html, media FROM articles WHERE source_id = ${sourceId}`;
    assert.equal(art!.body_status, "ok");
    assert.equal(art!.body_text, "正文段落");
    assert.ok(art!.body_html?.includes("正文段落") && !art!.body_html?.includes("<script>"));
    assert.deepEqual(art!.media.map((m) => m.url), ["https://mmbiz.qpic.cn/cover.jpg", "https://mmbiz.qpic.cn/test1.jpg"]);
    const [src] = await sql<{ health: string; fail_count: number; last_error: string | null }[]>`
      SELECT health, fail_count, last_error FROM sources WHERE id = ${sourceId}`;
    assert.deepEqual(src, { health: "ok", fail_count: 0, last_error: null });
  } finally {
    await sql`DELETE FROM articles WHERE source_id = ${sourceId}`;
    await sql`DELETE FROM sources WHERE id = ${sourceId}`;
  }
});

test("scheduleMpReconcile skips paid Dajiala polling when MP_DAJIALA_ENABLED=false", async () => {
  const prev = process.env.MP_DAJIALA_ENABLED;
  process.env.MP_DAJIALA_ENABLED = "false";
  try {
    const res = await scheduleMpReconcile();
    assert.equal(res.enqueued, 0);
  } finally {
    if (prev === undefined) delete process.env.MP_DAJIALA_ENABLED;
    else process.env.MP_DAJIALA_ENABLED = prev;
  }
});
