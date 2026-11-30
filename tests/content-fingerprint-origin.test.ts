import { tag } from "./setup.ts";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { stopBoss } from "@aihot/backend/jobs/queue";
import { upsertMaterial } from "@aihot/backend/content/materials";
import {
  classifyBodySimilarity,
  extractReferencedUrls,
  hammingDistance64,
  normalizeBodyForFingerprint,
  simhash64,
} from "@aihot/backend/content/fingerprint";
import { deriveFactOrigin, type OriginCandidate } from "@aihot/backend/events/origin";
import { groupArticle } from "@aihot/backend/events/group";
import { publishArticle } from "@aihot/backend/publication/publish";
import { loadTimeline } from "@aihot/backend/publication/timeline";
import { loadPool } from "@aihot/backend/publication/pool";
import { loadGroupReports } from "@aihot/backend/publication/groups";

const T = tag();

after(async () => {
  await stopBoss();
  await closeDb();
});

const CORE_NOTICE = [
  "各学院、各相关单位：为深入贯彻学校人才培养工作部署，现启动2026年秋季学期本科生创新创业训练计划项目中期检查与结题验收工作。",
  "请各项目负责人于2026年12月10日前登录教务处综合服务平台提交中期检查报告、阶段性成果清单及经费使用明细。",
  "各学院需在12月15日前完成院级评审并汇总报送教务处实践教学科，逾期未提交材料的项目将按中止处理。",
].join("\n");

test("fingerprint normalization strips WeChat repost chrome and matches exact/near copies", () => {
  const official = normalizeBodyForFingerprint(CORE_NOTICE);
  const repost = normalizeBodyForFingerprint([
    "来源：东南大学教务处",
    "同学们注意，院团委特别整理了本次项目验收的关键时间节点，请大家务必提前准备材料！",
    CORE_NOTICE,
    "编辑：张三",
    "审核：李四",
    "点击阅读原文查看附件",
  ].join("\n"));

  // Pure boilerplate stripped: exact match when only chrome lines differ
  const pureChromeRepost = normalizeBodyForFingerprint([
    "来源：教务处官网",
    CORE_NOTICE,
    "责编：王五",
    "扫码关注我们获取更多资讯",
  ].join("\n"));
  assert.equal(classifyBodySimilarity(official, pureChromeRepost).kind, "exact");

  // Extra editorial intro + chrome: still matches via SimHash + containment
  const h1 = simhash64(official)!;
  const h2 = simhash64(repost)!;
  assert.ok(hammingDistance64(h1, h2) <= 14);
  assert.equal(classifyBodySimilarity(official, repost).kind, "near");

  // Citation extraction skips images and self URL, keeps campus notice URL
  const refs = extractReferencedUrls(
    '<p>原文见 <a href="https://jwc.seu.edu.cn/2026/1128/c123a456/page.htm">教务处通知</a></p><img src="https://mmbiz.qpic.cn/a.jpg">',
    "链接：https://mp.weixin.qq.com/s?__biz=AAA&mid=1&idx=1",
    "https://mp.weixin.qq.com/s?__biz=AAA&mid=1&idx=1",
  );
  assert.deepEqual(refs, ["https://jwc.seu.edu.cn/2026/1128/c123a456/page.htm"]);
});

test("deriveFactOrigin prefers citation root and precision-aware earliest timestamp", () => {
  const base: Omit<OriginCandidate, "articleId" | "sourceId" | "sourceKind" | "sourceTier" | "url" | "publishedAt" | "publishedAtPrecision" | "discoveredAt"> = {
    referencedUrls: [],
    manualPrimary: false,
  };
  // 1. Cross-day: earlier calendar day wins even if crawled later
  const webYesterday: OriginCandidate = {
    ...base,
    articleId: "a-web",
    sourceId: "s-web",
    sourceKind: "web_list",
    sourceTier: "T1",
    url: "https://jwc.seu.edu.cn/2026/1127/page.htm",
    publishedAt: new Date("2026-11-27T00:00:00+08:00"),
    publishedAtPrecision: "day",
    discoveredAt: new Date("2026-11-28T10:00:00+08:00"),
  };
  const mpToday: OriginCandidate = {
    ...base,
    articleId: "a-mp",
    sourceId: "s-mp",
    sourceKind: "mp_account",
    sourceTier: "T2",
    url: "https://mp.weixin.qq.com/s?__biz=TEST&mid=1&idx=1",
    publishedAt: new Date("2026-11-28T09:00:00+08:00"),
    publishedAtPrecision: "second",
    discoveredAt: new Date("2026-11-28T09:05:00+08:00"),
  };
  assert.deepEqual(deriveFactOrigin([mpToday, webYesterday]), { articleId: "a-web", method: "published_at" });

  // 2. Explicit citation root wins even if published timestamps are ambiguous
  const mpCitingWeb: OriginCandidate = {
    ...mpToday,
    publishedAt: new Date("2026-11-27T08:00:00+08:00"),
    referencedUrls: ["https://jwc.seu.edu.cn/2026/1127/page.htm"],
  };
  assert.deepEqual(deriveFactOrigin([mpCitingWeb, webYesterday]), { articleId: "a-web", method: "ref_link" });

  // 3. Same-day T1 MP (second precision) beats T2 website (day precision)
  const t1MpMorning: OriginCandidate = {
    ...mpToday,
    articleId: "a-t1-mp",
    sourceTier: "T1",
    publishedAt: new Date("2026-11-28T08:30:00+08:00"),
    publishedAtPrecision: "second",
  };
  const t2WebSameDay: OriginCandidate = {
    ...webYesterday,
    articleId: "a-t2-web",
    sourceTier: "T2",
    publishedAt: new Date("2026-11-28T00:00:00+08:00"),
    publishedAtPrecision: "day",
  };
  assert.equal(deriveFactOrigin([t2WebSameDay, t1MpMorning])?.articleId, "a-t1-mp");
});

test("cross-source reposts fold automatically without LLM, attribute earliest origin (Option A), and fold on /all", async () => {
  const srcWeb = `web-${T}`;
  const srcMp1 = `mp1-${T}`;
  const srcMp2 = `mp2-${T}`;
  const now = new Date();
  const t0 = new Date(now.getTime() - 4 * 3600_000); // earliest: official website
  const t1 = new Date(now.getTime() - 2 * 3600_000); // repost 1: WeChat MP (selected!)
  const t2 = new Date(now.getTime() - 1 * 3600_000); // repost 2: another WeChat MP
  const createdArticles: string[] = [];
  const createdFacts = new Set<number>();
  const createdStories = new Set<number>();

  await sql`
    INSERT INTO sources (id, name, kind, config, tier, participation_mode, interval_minutes, enabled, health)
    VALUES
      (${srcWeb}, '教务处官网', 'web_list', '{}'::jsonb, 'T1', 'editorial', 60, true, 'ok'),
      (${srcMp1}, '公众号·某学院团委', 'mp_account', '{}'::jsonb, 'T2', 'editorial', 1440, true, 'ok'),
      (${srcMp2}, '公众号·某社团', 'mp_account', '{}'::jsonb, 'T2', 'editorial', 1440, true, 'ok')`;

  try {
    // 1. Repost 1 arrives FIRST (WeChat MP, changed title + WeChat boilerplate, selected=true)
    const mp1Res = await upsertMaterial({
      sourceId: srcMp1,
      url: `https://mp.weixin.qq.com/s?__biz=BIZ1&mid=1001&idx=1&sn=${T}`,
      title: `转发周知｜2026秋季大创项目中期检查通知 ${T}`,
      publishedAt: t1,
      publishedAtPrecision: "second",
      discoveredAt: t1,
      bodyText: `来源：教务处\n${CORE_NOTICE}\n编辑：小明\n点击阅读原文`,
      bodyHtml: `<p>来源：教务处</p><p>${CORE_NOTICE}</p><a href="https://jwc.seu.edu.cn/2026/${T}/page.htm">阅读原文</a>`,
      bodyStatus: "ok",
      via: "ingest",
    });
    createdArticles.push(mp1Res.articleId);
    await sql`
      INSERT INTO analyses (article_id, input_revision, origin, relevance, category, title_zh, summary_zh, score, selected)
      VALUES (${mp1Res.articleId}, 1, 'model', 'pass', 'notice', ${`大创中期检查通知（转载） ${T}`}, '2026秋季大创中期检查与结题验收通知。', 85, true)`;
    await publishArticle(mp1Res.articleId, { now: t1, releasedAt: t1 });
    const g1 = await groupArticle(mp1Res.articleId);
    assert.equal(g1.verdict, "new-story");
    createdFacts.add(g1.factId!);
    createdStories.add(g1.storyId!);

    // 2. Official website arrives LATER, with an EARLIER published_at and selected=false (Option A test!)
    const webRes = await upsertMaterial({
      sourceId: srcWeb,
      url: `https://jwc.seu.edu.cn/2026/${T}/page.htm`,
      title: `关于开展2026年秋季学期大创项目中期检查的通知 ${T}`,
      publishedAt: t0,
      publishedAtPrecision: "second",
      discoveredAt: now,
      bodyText: CORE_NOTICE,
      bodyHtml: `<p>${CORE_NOTICE}</p>`,
      bodyStatus: "ok",
      via: "fetch",
    });
    createdArticles.push(webRes.articleId);
    await sql`
      INSERT INTO analyses (article_id, input_revision, origin, relevance, category, title_zh, summary_zh, score, selected)
      VALUES (${webRes.articleId}, 1, 'model', 'pass', 'notice', ${`关于开展2026年秋季学期大创项目中期检查的通知 ${T}`}, '教务处大创中期检查官方通知。', 55, false)`;
    await publishArticle(webRes.articleId, { now, releasedAt: now });
    const g2 = await groupArticle(webRes.articleId);
    assert.equal(g2.verdict, "same-fact");
    assert.equal(g2.factId, g1.factId, "website notice must attach to the exact same fact with 0 LLM calls");

    // 3. Repost 2 (different title, slightly wrapped intro + core notice) -> matches via near_body!
    const mp2Res = await upsertMaterial({
      sourceId: srcMp2,
      url: `https://mp.weixin.qq.com/s?__biz=BIZ2&mid=2002&idx=1&sn=${T}`,
      title: `重要提醒！这项本科生项目即将截止 ${T}`,
      publishedAt: t2,
      publishedAtPrecision: "second",
      discoveredAt: t2,
      bodyText: `各位同学注意啦，下面为大家整理了最新的项目检查要求，请抓紧时间准备材料：\n${CORE_NOTICE}\n关注我们获取更多校园通知`,
      bodyStatus: "ok",
      via: "ingest",
    });
    createdArticles.push(mp2Res.articleId);
    await sql`
      INSERT INTO analyses (article_id, input_revision, origin, relevance, category, title_zh, summary_zh, score, selected)
      VALUES (${mp2Res.articleId}, 1, 'model', 'pass', 'notice', ${`重要提醒！大创项目即将截止 ${T}`}, '提醒本科生按时提交中期检查材料。', 70, false)`;
    await publishArticle(mp2Res.articleId, { now, releasedAt: now });
    const g3 = await groupArticle(mp2Res.articleId);
    assert.equal(g3.verdict, "same-fact");
    assert.equal(g3.factId, g1.factId, "slightly wrapped repost must match via near_body without LLM");

    // Verify facts.origin_article_id automatically back-corrected to the earliest official website!
    const [factRow] = await sql<{ origin_article_id: string | null; origin_method: string | null }[]>`
      SELECT origin_article_id, origin_method FROM facts WHERE id = ${g1.factId!}`;
    assert.equal(factRow!.origin_article_id, webRes.articleId);
    assert.ok(factRow!.origin_method === "ref_link" || factRow!.origin_method === "published_at");

    // Verify Home Timeline (Option A): card uses selected mp1 content, but outer source is attributed to 教务处官网!
    const tl = await loadTimeline({ channel: "all", category: null, tag: null, sources: [srcWeb, srcMp1, srcMp2], now });
    assert.equal(tl.cards.length, 1);
    assert.equal(tl.cards[0]!.item.id, webRes.articleId);
    assert.equal(tl.cards[0]!.item.source.name, "教务处官网");
    assert.equal(tl.cards[0]!.group?.additionalSourceCount, 2);

    // Verify /all (loadPool): all 3 fold into 1 row showing the earliest official website source + expandable groups!
    const pool = await loadPool({ channel: "all", category: null, tag: null, sources: [srcWeb, srcMp1, srcMp2], now });
    assert.equal(pool.total, 1);
    assert.equal(pool.items.length, 1);
    assert.equal(pool.items[0]!.id, webRes.articleId);
    assert.equal(pool.items[0]!.source.name, "教务处官网");
    const grp = pool.groups?.[webRes.articleId];
    assert.ok(grp);
    assert.equal(grp!.additionalSourceCount, 2);
    assert.equal(grp!.reportCount, 3);

    // A term unique to the repost still finds the group, but the card links to the origin.
    for (const tab of ["time", "relevance"] as const) {
      const search = await loadPool({ channel: "all", category: null, tag: null, sources: [srcWeb, srcMp1, srcMp2], q: "转载", tab, now });
      assert.equal(search.total, 1);
      assert.equal(search.items[0]?.id, webRes.articleId);
      assert.equal(search.items[0]?.source.name, "教务处官网");
    }

    // Verify group expansion lists earliest origin first
    const expanded = await loadGroupReports({ factPublicId: grp!.factId, channel: "all", category: null, tag: null, topicTags: null, cursor: null, take: 10, revision: null }, now);
    assert.equal(expanded.kind, "ok");
    if (expanded.kind === "ok") {
      assert.equal(expanded.body.reports[0]!.id, webRes.articleId);
      assert.equal(expanded.body.reports.length, 3);
    }
  } finally {
    if (createdArticles.length) {
      await sql`DELETE FROM fact_articles WHERE article_id = ANY(${createdArticles})`;
      await sql`DELETE FROM articles WHERE id = ANY(${createdArticles})`;
    }
    if (createdFacts.size) await sql`DELETE FROM facts WHERE id = ANY(${[...createdFacts]}::bigint[])`;
    if (createdStories.size) await sql`DELETE FROM stories WHERE id = ANY(${[...createdStories]}::bigint[])`;
    await sql`DELETE FROM sources WHERE id = ANY(${[srcWeb, srcMp1, srcMp2]})`;
  }
});
