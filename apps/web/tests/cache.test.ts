// Run after `npm run build -w @aihot/web`. Real production server/router, synthetic HTTP API only.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseHTML } from "linkedom";
import { CATEGORY_KEYS } from "@aihot/contracts/taxonomy";
import { releaseBoundCache } from "../app/lib/api.server.ts";

let web: ChildProcess;
let origin: string;
let logs = "";
test("authenticated subscription renders setup privately", async () => {
  const entry=await fetch(`${origin}/subscription`,{headers:{cookie:"seuwiki_member=test-member"},redirect:"manual"});
  assert.equal(entry.status,302);
  assert.equal(entry.headers.get("location"),"/welcome");
  const res=await fetch(`${origin}/subscription`,{headers:{cookie:"seuwiki_member=test-member"}});
  assert.equal(res.status,200);
  assert.match(res.headers.get("cache-control")??"",/private.*no-store/);
  const html=await res.text();
  assert.ok(html.includes("首次使用设置"));
  assert.ok(!html.includes("<iframe"));
  assert.ok(html.includes("个性化订阅"));
  assert.ok(html.includes("浏览精选"));
  assert.ok(!html.includes("返回订阅"));
  assert.ok(!html.includes("登录后定制订阅"));
});

test("profile database failure is not rendered as first use", async () => {
  const res=await fetch(`${origin}/subscription`,{headers:{cookie:"seuwiki_member=db-down"}});
  assert.equal(res.status,200);
  const html=await res.text();
  assert.ok(html.includes("订阅设置加载失败"));
  assert.doesNotMatch(html, /<iframe|登录后定制订阅/);
});

test("production gates anonymous subscription without collecting a profile", async () => {
  const production = spawn(process.execPath, [fileURLToPath(new URL("../server.ts", import.meta.url))], {
    env: { ...process.env, NODE_ENV: "production", WEB_PORT: "0", TRUST_PROXY: "false", API_BASE_URL: `http://127.0.0.1:${(api.address() as AddressInfo).port}` },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  try {
    const port = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`production web did not start: ${output}`)), 15_000);
      production.on("error", (error) => { clearTimeout(timer); reject(error); });
      production.on("exit", () => { clearTimeout(timer); reject(new Error(`production web exited: ${output}`)); });
      production.stderr!.on("data", chunk => { output += String(chunk); });
      production.stdout!.on("data", chunk => {
        output += String(chunk);
        const match = output.match(/"msg":"web started","port":(\d+)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
    });
    const response = await fetch(`http://127.0.0.1:${port}/subscription`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.ok(html.includes("订阅尚未开放"));
    assert.ok(html.includes("返回精选"));
    assert.doesNotMatch(html, /<iframe|正在准备订阅设置|本地试验/);
  } finally {
    if (production.exitCode === null) {
      const exited = once(production, "exit");
      production.kill("SIGTERM");
      await exited;
    }
  }
});

test("subscription keeps shared feed topbar and links anonymous visitors to account management", async () => {
  const subscription = await fetch(`${origin}/subscription`, { redirect: "manual" });
  assert.equal(subscription.status, 200);
  assert.match(subscription.headers.get("cache-control") ?? "", /private.*no-store/);
  const html = await subscription.text();
  assert.ok(html.includes("精选"));
  assert.ok(html.includes("教学教务"));
  assert.ok(html.includes("登录后定制订阅"));
  assert.ok(html.includes('href="/account?tab=subscription&amp;from=subscription&amp;redirect=%2Fsubscription"'));
  assert.doesNotMatch(html, /href="[^\"]*(?:channel=firstParty|\/daily|\/weekly|\/monthly)/);
  for (const path of ["/daily", "/daily/archive", "/daily/2026-10-01", "/weekly", "/monthly/2026-10"]) {
    const response = await fetch(`${origin}${path}`);
    assert.equal(response.status, 410, path);
    assert.ok((await response.text()).includes("已下线"), path);
  }
});

test("navigation puts account management in sidebar and More, removing standalone starred from content", async () => {
  const response = await fetch(`${origin}/more`);
  assert.equal(response.status, 200);
  const { document } = parseHTML(await response.text());
  const tabs = [...document.querySelectorAll('nav[aria-label="底部导航"] a')];
  assert.deepEqual(tabs.map((a) => [a.textContent?.trim(), a.getAttribute("href")]), [
    ["信息广场", "/"], ["生存指南", "/handbook"], ["经验论坛", "/experience-forum"], ["更多", "/more"],
  ]);
  const sidebarLinks = [...document.querySelectorAll('nav[aria-label="主导航"] a')].map((a) => a.getAttribute("href"));
  assert.deepEqual(sidebarLinks.slice(0, 3), ["/", "/handbook", "/experience-forum"]);
  assert.ok(!sidebarLinks.includes("/starred"), "sidebar content must not contain standalone /starred");
  assert.ok(document.querySelector('aside a[href="/account"]'), "sidebar has account management link");
  for (const href of ["/account", "/agent"]) assert.ok(document.querySelector(`main a[href="${href}"]`));
  assert.ok(!document.querySelector('main a[href="/starred"]'), "More consolidates starred into account management");

  const starredRedirect = await fetch(`${origin}/starred`, { redirect: "manual" });
  assert.equal(starredRedirect.status, 302);
  assert.equal(starredRedirect.headers.get("location"), "/account?tab=starred");

  const subscriptionDoc = parseHTML(await (await fetch(`${origin}/subscription`, { headers: { cookie: "seuwiki_member=test-member" } })).text()).document;
  assert.equal(subscriptionDoc.querySelector('nav[aria-label="底部导航"] a[aria-current="page"]')?.getAttribute("href"), "/");
});

test("account management renders login, subscription, starred and posts privately", async () => {
  const anon = await fetch(`${origin}/account?from=forum-post&redirect=%2Fexperience-forum%3Fintent%3Dpost`);
  assert.equal(anon.status, 200);
  assert.match(anon.headers.get("cache-control") ?? "", /private.*no-store/);
  const anonHtml = await anon.text();
  assert.ok(anonHtml.includes("账户管理"));
  assert.ok(anonHtml.includes("登录 IF.Link 账号"));
  assert.ok(anonHtml.includes("/api/logto/sign-in?redirect=%2Fexperience-forum%3Fintent%3Dpost"));
  assert.ok(anonHtml.includes("订阅设置"));
  assert.ok(anonHtml.includes("我的收藏"));
  assert.ok(anonHtml.includes("我的帖子"));

  const openRedirectCheck = await fetch(`${origin}/account?redirect=https://evil.example/steal`);
  assert.equal(openRedirectCheck.status, 200);
  assert.doesNotMatch(await openRedirectCheck.text(), /evil\.example/);

  const authed = await fetch(`${origin}/account`, { headers: { cookie: "seuwiki_member=test-member" } });
  assert.equal(authed.status, 200);
  assert.match(authed.headers.get("cache-control") ?? "", /private.*no-store/);
  const authedHtml = await authed.text();
  assert.ok(authedHtml.includes("测试同学"));
  assert.ok(authedHtml.includes("test@seu.edu.cn"));
  assert.ok(authedHtml.includes("/api/logto/sign-out"));
});
let deadline: number;
let refreshAt: string;
let metaDelayMs = 0;
let feedFixture = false;
let scheduleFixture = false;
let sseUpstreamClosed = 0;
const apiCookies: Array<string | undefined> = [];
const api = createServer((req, res) => {
  const url = new URL(req.url!, "http://api.local");
  if (url.pathname === "/api/mcp" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
    res.write(": connected\n\n");
    const tick = setInterval(() => res.write(": keepalive\n\n"), 50);
    req.on("close", () => {
      clearInterval(tick);
      sseUpstreamClosed++;
    });
    return;
  }
  if (!url.pathname.startsWith("/api/member/")) apiCookies.push(req.headers.cookie);
  res.setHeader("Content-Type", "application/json");
  if (url.pathname === "/api/member/subscription-profile") {
    if(req.headers.cookie === "seuwiki_member=test-member") return res.end(JSON.stringify({member:{id:"test-member"},profile:null,revision:0,csrf:"test-csrf"}));
    if(req.headers.cookie === "seuwiki_member=db-down"){res.statusCode=503;return res.end(JSON.stringify({code:"temporarily_unavailable"}));}
    res.statusCode=401;return res.end(JSON.stringify({code:"unauthorized"}));
  }
  if (url.pathname === "/api/member/me") {
    if(req.headers.cookie === "seuwiki_member=test-member") return res.end(JSON.stringify({member:{id:"test-member",name:"测试同学",email:"test@seu.edu.cn"},csrf:"test-csrf"}));
    if(req.headers.cookie === "seuwiki_member=db-down"){res.statusCode=503;return res.end(JSON.stringify({code:"temporarily_unavailable"}));}
    res.statusCode=401;return res.end(JSON.stringify({code:"unauthorized"}));
  }
  if (url.pathname === "/api/site/meta") {
    const respond = () => res.end(JSON.stringify({ changelogVersion: "2026-09-28T12:00" }));
    return metaDelayMs ? setTimeout(respond, metaDelayMs) : respond();
  }
  if (url.pathname === "/api/site/changelog") return res.end(readFileSync(new URL("../../../industry/changelog.json", import.meta.url), "utf8"));
  if (url.pathname === "/api/site/timeline") {
    const filters = { channel: "all", category: url.searchParams.get("category"), tag: null, topic: null };
    res.setHeader("X-Accel-Expires", `@${deadline}`);
    res.setHeader("Cache-Control", "public, max-age=30, s-maxage=30");
    const at = "2026-10-30T08:00:00Z";
    const item = { id: "sample", title: "奖学金公示标题", summary: "不应显示的摘要内容", reason: "不应显示的推荐理由", source: { name: "研究生院" }, publishedAt: at, publishedAtPrecision: "minute", timelineAt: at, category: null, tags: [], score: 77, selected: true, channel: "news", x: null };
    const group = { factId: "fact", story: { publicId: "story", title: "事件" }, additionalSourceCount: 0, reportCount: 2, developmentCount: 2, latestDevelopment: { factId: "new", title: "公示最新进展", at, precision: "day" } };
    const cards = feedFixture ? [{ key: "sample", anchorAt: at, item, group }]
      : scheduleFixture ? [
        {
          key: "pair", anchorAt: at, group: null,
          item: {
            ...item, id: "pair", title: "双场活动测试",
            activitySchedule: {
              activities: [
                { name: "双场第一场", activityStart: { text: "11月24日14:00", value: "2026-11-24T14:00+08:00", precision: "minute" } },
                { name: "双场第二场", activityStart: { text: "11月24日19:00", value: "2026-11-24T19:00+08:00", precision: "minute" } },
              ],
            },
          },
        },
        {
          key: "triple", anchorAt: at, group: null,
          item: {
            ...item, id: "triple", title: "三场活动测试",
            activitySchedule: {
              activities: [
                { name: "三场第一场", activityStart: { text: "11月24日14:00", value: "2026-11-24T14:00+08:00", precision: "minute" } },
                { name: "三场第二场", activityStart: { text: "11月24日16:00", value: "2026-11-24T16:00+08:00", precision: "minute" } },
                { name: "三场第三场", activityStart: { text: "11月24日19:00", value: "2026-11-24T19:00+08:00", precision: "minute" } },
              ],
            },
          },
        },
        {
          key: "multi", anchorAt: at, group: null,
          item: {
            ...item, id: "multi", title: "多场活动测试",
            activitySchedule: {
              activities: [
                { name: "首场活动名称", registrationEnd: { text: "11月25日", value: "2026-11-25", precision: "day" }, activityStart: { text: "11月26日19:00", value: "2026-11-26T19:00+08:00", precision: "minute" } },
                { name: "第二场可见名称", activityStart: { text: "11月27日19:00", value: "2026-11-27T19:00+08:00", precision: "minute" } },
                { name: "第三场可见名称", activityStart: { text: "11月28日19:00", value: "2026-11-28T19:00+08:00", precision: "minute" } },
                { name: "第四场隐藏名称", activityStart: { text: "11月29日19:00", value: "2026-11-29T19:00+08:00", precision: "minute" } },
              ],
            },
          },
        },
        { key: "pending", anchorAt: at, group: null, item: { ...item, id: "pending", title: "待核实活动测试", activitySchedule: { activities: [], notice: "时间待核实" } } },
        { key: "cancelled", anchorAt: at, group: null, item: { ...item, id: "cancelled", title: "取消活动测试", activitySchedule: { activities: [], notice: "活动已取消" } } },
      ] : [];
    const hot = feedFixture ? [{ rank: 1, title: "热点标题", heat: 100, trend: "up", storyPublicId: "story", itemId: null, participants: [], participantCount: 0 }] : null;
    return res.end(JSON.stringify({ filters, cards, nextCursor: null, refreshAt, dayCounts: {}, hot, generatedAt: "2026-09-28T00:00:00Z" }));
  }
  if (url.pathname === "/api/site/hot") return res.end(JSON.stringify({ entries: [] }));
  if (url.pathname === "/api/site/topics") return res.end(JSON.stringify({ topics: [] }));
  if (url.pathname === "/api/site/sources") return res.end(JSON.stringify({ sources: [] }));
  if (url.pathname === "/api/site/pool") {
    const filters = { channel: url.searchParams.get("channel") ?? "all", category: url.searchParams.get("category"), tag: null, topic: null, sources: null, q: null, tab: "time", type: "feed" };
    return res.end(JSON.stringify({ filters, items: [], docs: [], page: 1, pageCount: 1, total: 0, todayCount: 0, freshness: "2026-09-28T00:00:00Z", generatedAt: "2026-09-28T00:00:00Z" }));
  }
  if (url.pathname === "/api/site/echo-client") return res.end(JSON.stringify({ forwarded: req.headers["x-forwarded-for"], real: req.headers["x-real-ip"] }));
  if (url.pathname === "/api/site/items/long-lived") return res.end(JSON.stringify({ id: "long-lived", title: "t" }));
  if (url.pathname === "/api/site/contact") return res.end(JSON.stringify({ wechatQr: "/qr.png", feishuQr: "/qr.png" }));
  if (url.pathname === "/api/site/stories/merged") {
    res.statusCode = 308;
    return res.end(JSON.stringify({ mergedInto: "surviving-story" }));
  }
  res.statusCode = url.pathname.startsWith("/api/admin/") ? 401 : 404;
  res.end(JSON.stringify({ code: "not_found" }));
});

before(async () => {
  deadline = Math.floor(Date.now() / 1000) + 20;
  refreshAt = new Date((deadline + 5) * 1000).toISOString();
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  web = spawn(process.execPath, [fileURLToPath(new URL("../server.ts", import.meta.url))], {
    env: { ...process.env, NODE_ENV: "development", SUBSCRIPTION_EXPERIMENT_ENABLED: "true", WEB_PORT: "0", TRUST_PROXY: "false", API_BASE_URL: `http://127.0.0.1:${(api.address() as AddressInfo).port}` },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`web did not start: ${logs}`)), 15_000);
    web.on("exit", () => { clearTimeout(timeout); reject(new Error(`web exited: ${logs}`)); });
    web.stderr!.on("data", (chunk) => { logs += String(chunk); });
    web.stdout!.on("data", (chunk) => {
      logs += String(chunk);
      const match = logs.match(/"msg":"web started","port":(\d+)/);
      if (match) {
        origin = `http://127.0.0.1:${match[1]}`;
        clearTimeout(timeout);
        resolve();
      }
    });
  });
});

after(async () => {
  if (web && web.exitCode === null) {
    web.kill("SIGTERM");
    await once(web, "exit");
  }
  api.closeAllConnections();
  await new Promise<void>((resolve) => api.close(() => resolve()));
});

test("public route subsets produce the same complete navigation data; filters still differ", async () => {
  const answers = await Promise.all(["", "?_routes=root", "?_routes=routes%2Fhome", "?_routes=unknown"].map(async (query) => {
    const res = await fetch(`${origin}/_.data${query}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("Cache-Control")!, /^public,/);
    assert.equal(res.headers.get("X-Accel-Expires"), `@${deadline}`);
    assert.doesNotMatch(res.headers.get("Cache-Control")!, /stale/);
    const body = await res.text();
    assert.ok(body.includes("root") && body.includes("routes/home"));
    return body;
  }));
  assert.ok(answers.every((body) => body === answers[0]));
  const category = CATEGORY_KEYS.at(-1)!;
  const filtered = await fetch(`${origin}/_.data?category=${category}&_routes=root`);
  const body = await filtered.text();
  assert.ok(body.includes(category));
  assert.notEqual(body, answers[0]);
});

test("HTML and navigation share freshness; cookies do not personalize public results", async () => {
  const html = await fetch(`${origin}/`);
  assert.equal(html.status, 200);
  assert.equal(html.headers.get("X-Accel-Expires"), `@${deadline}`);
  assert.match(await html.text(), /精选/);
  const plain = await fetch(`${origin}/about.data`);
  const signedIn = await fetch(`${origin}/about.data?_routes=root`, { headers: { cookie: "admin_session=private; aihot_vid=reader" } });
  assert.match(plain.headers.get("Cache-Control")!, /^public,/);
  assert.match(plain.headers.get("X-Accel-Expires")!, /^@\d+$/);
  assert.equal(plain.headers.get("Cache-Control"), "public, max-age=300, s-maxage=300, must-revalidate");
  assert.equal(Date.parse(plain.headers.get("Date")!) / 1000 + 300, Number(plain.headers.get("X-Accel-Expires")!.slice(1)));
  assert.equal(signedIn.headers.get("Set-Cookie"), null);
  assert.equal(await signedIn.text(), await plain.text());
  assert.ok(apiCookies.every((cookie) => !cookie));
});

test("home renders titles and developments without the hot strip, card summaries or reasons", async () => {
  feedFixture = true;
  try {
    const response = await fetch(`${origin}/`);
    assert.equal(response.status, 200);
    const html = await response.text();
    const visible = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
    assert.doesNotMatch(visible, /当前热点|热点标题|不应显示的摘要内容|推荐理由/);
    assert.match(visible, /奖学金公示标题/);
    assert.doesNotMatch(visible, /<time dateTime="2026-10-30T08:00:00Z"/);
    assert.match(visible, /href="\/items\/sample"/);
    assert.doesNotMatch(visible, /AI 评分/);
    assert.match(visible, /aria-label="收藏"/);
    assert.match(visible, /最新进展/);
    assert.match(visible, /公示最新进展/);
  } finally {
    feedFixture = false;
  }
});

test("home activity schedule shows up to three sessions in horizontal grid, collapses four or more, orders event before registration, hides pending notices and keeps cancelled", async () => {
  scheduleFixture = true;
  try {
    const response = await fetch(`${origin}/`);
    assert.equal(response.status, 200);
    const { document } = parseHTML(await response.text());
    for (const script of document.querySelectorAll("script")) script.remove();
    const pairCard = document.querySelector('[data-item-id="pair"]');
    assert.ok(pairCard, "renders two-session card");
    assert.match(pairCard.textContent ?? "", /双场第一场/);
    assert.match(pairCard.textContent ?? "", /双场第二场/);
    assert.doesNotMatch(pairCard.textContent ?? "", /展开其余/);

    const tripleCard = document.querySelector('[data-item-id="triple"]');
    assert.ok(tripleCard, "renders three-session card");
    assert.match(tripleCard.textContent ?? "", /三场第一场/);
    assert.match(tripleCard.textContent ?? "", /三场第二场/);
    assert.match(tripleCard.textContent ?? "", /三场第三场/);
    assert.doesNotMatch(tripleCard.textContent ?? "", /展开其余/);

    const multiCard = document.querySelector('[data-item-id="multi"]');
    assert.ok(multiCard, "renders four-session card");
    assert.match(multiCard.textContent ?? "", /首场活动名称/);
    assert.match(multiCard.textContent ?? "", /第二场可见名称/);
    assert.match(multiCard.textContent ?? "", /第三场可见名称/);
    assert.doesNotMatch(multiCard.textContent ?? "", /第四场隐藏名称/);
    assert.match(multiCard.textContent ?? "", /展开其余 1 场/);
    const pills = [...multiCard.querySelectorAll(".paper-note")].map((el) => el.className);
    assert.ok(pills.some((c) => c.includes("paper-note-green")));
    assert.ok(pills.some((c) => c.includes("paper-note-amber")));
    assert.ok(pills.findIndex((c) => c.includes("paper-note-green")) < pills.findIndex((c) => c.includes("paper-note-amber")), "活动块排在报名块前面");

    const visibleText = document.body.textContent ?? "";
    assert.doesNotMatch(visibleText, /时间待核实/);
    assert.ok(document.querySelector(".paper-note-cancelled"));
    assert.match(visibleText, /活动已取消/);
  } finally {
    scheduleFixture = false;
  }
});

test("changelog renders the latest release", async () => {
  const response = await fetch(`${origin}/changelog`);
  assert.equal(response.status, 200);
  const { document } = parseHTML(await response.text());
  for (const script of document.querySelectorAll("script")) script.remove();
  const html = document.body.textContent ?? "";
  assert.match(html, /扩充校园信源，优化信息流和生存手册/);
  assert.match(html, /接入 84 个已核准的校园公众号/);
  assert.match(html, /移除消息列表中的 AI 评分和左侧时间点/);
});

test("missing routes cannot be hidden by a root-only request; errors and redirects stay uncached", async () => {
  for (const pathname of ["/items/missing.data?_routes=root", "/does-not-exist.data?_routes=root", "/items/missing"]) {
    const res = await fetch(origin + pathname);
    assert.equal(res.status, 404, pathname);
    assert.equal(res.headers.get("Cache-Control"), "private, no-store");
    assert.equal(res.headers.get("X-Accel-Expires"), "0");
    await res.text();
  }
  for (const [pathname, target] of [["/story/merged.data?_routes=root", "/story/surviving-story"], ["/_.data?q=search&_routes=root", "/all?q=search"]]) {
    const res = await fetch(origin + pathname);
    assert.equal(res.status, 202);
    assert.equal(res.headers.get("Cache-Control"), "private, no-store");
    assert.match(await res.text(), new RegExp(target.replace("?", "\\?")));
  }
});

test("admin data and actions never become public cache entries", async () => {
  const admin = await fetch(`${origin}/admin/sources.data?_routes=admin-layout`);
  assert.equal(admin.status, 202);
  assert.equal(admin.headers.get("Cache-Control"), "private, no-store");
  assert.equal(admin.headers.get("X-Accel-Expires"), "0");
  assert.match(await admin.text(), /admin\/login/);
  const action = await fetch(`${origin}/hot.data`, { method: "POST" });
  assert.equal(action.status, 405);
  assert.equal(action.headers.get("Cache-Control"), "private, no-store");
  assert.equal(action.headers.get("X-Accel-Expires"), "0");
  await action.text();
});

test("an elapsed release deadline cannot be extended by a fresh page/data response", async () => {
  const saved = refreshAt;
  refreshAt = new Date(Date.now() - 1000).toISOString();
  try {
    for (const pathname of ["/", "/_.data?_routes=routes%2Fhome"]) {
      const res = await fetch(origin + pathname);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("Cache-Control"), "no-cache");
      assert.equal(res.headers.get("X-Accel-Expires"), "0");
      await res.text();
    }
  } finally {
    refreshAt = saved;
  }
  const now = Date.parse("2026-09-28T00:00:00Z");
  const upstream = new Headers({ "X-Accel-Expires": `@${now / 1000 + 7}` });
  const headers = releaseBoundCache(new Date(now + 20_000).toISOString(), 30, now + 2_000, upstream);
  assert.equal(headers["Cache-Control"], "public, max-age=0, s-maxage=5");
  assert.equal(headers["X-Accel-Expires"], upstream.get("X-Accel-Expires"));
});

test("browser freshness shares the selected deadline, including slow sibling loaders", async () => {
  const savedDeadline = deadline;
  const savedRefresh = refreshAt;
  try {
    deadline = Math.floor(Date.now() / 1000) + 20;
    refreshAt = new Date((deadline + 5) * 1000).toISOString();
    for (const pathname of ["/", "/_.data?_routes=routes%2Fhome"]) {
      const res = await fetch(origin + pathname);
      const cc = res.headers.get("Cache-Control")!;
      const browser = Number(cc.match(/(?:^|,)\s*max-age=(\d+)/)![1]);
      const shared = Number(cc.match(/(?:^|,)\s*s-maxage=(\d+)/)![1]);
      assert.ok(browser > 0 && browser === shared);
      assert.ok(Date.parse(res.headers.get("Date")!) / 1000 + browser <= deadline);
      assert.equal(res.headers.get("X-Accel-Expires"), `@${deadline}`);
      assert.match(cc, /must-revalidate/);
      assert.doesNotMatch(cc, /stale/);
      await res.text();
    }
    // The selected loader initially grants a positive TTL, but root metadata finishes after it.
    deadline = Math.floor(Date.now() / 1000) + 2;
    refreshAt = new Date((deadline + 5) * 1000).toISOString();
    metaDelayMs = 2300;
    await Promise.all(["/", "/_.data?_routes=routes%2Fhome"].map(async (pathname) => {
      const res = await fetch(origin + pathname);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("Cache-Control"), "no-cache");
      assert.equal(res.headers.get("X-Accel-Expires"), "0");
      await res.text();
    }));
  } finally {
    deadline = savedDeadline;
    refreshAt = savedRefresh;
    metaDelayMs = 0;
  }
});

test("the edge may keep a page longer than browsers, which a withdrawal purge cannot reach", async () => {
  const res = await fetch(`${origin}/items/long-lived.data`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Cache-Control"), "public, max-age=300, s-maxage=600, must-revalidate");
  await res.text();
});

test("browser caching preserves noindex and private sign-in responses", async () => {
  const feedback = await fetch(origin + "/feedback");
  assert.equal(feedback.status, 200);
  assert.match(await feedback.text(), /name="robots" content="noindex/);
  assert.equal(feedback.headers.get("Cache-Control"), "public, max-age=300, s-maxage=300, must-revalidate");
  const login = await fetch(origin + "/admin/login");
  assert.equal(login.status, 200);
  assert.equal(login.headers.get("Cache-Control"), "private, no-store");
  assert.equal(login.headers.get("X-Robots-Tag"), "noindex, nofollow");
  await login.text();
});

test("official nav switches inside 信息广场 with standalone topbar button and confirmed SEU links", async () => {
  const homeRes = await fetch(`${origin}/`);
  assert.equal(homeRes.status, 200);
  const homeDoc = parseHTML(await homeRes.text()).document;
  const navLinksOnHome = [...homeDoc.querySelectorAll('header a[href="/nav"]')];
  assert.ok(navLinksOnHome.length >= 1, "FeedTopBar renders standalone 官网导航 button");
  assert.ok(navLinksOnHome.every((a) => a.textContent?.includes("官网导航")));

  const res = await fetch(`${origin}/nav`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Cache-Control"), "public, max-age=300, s-maxage=300, must-revalidate");
  const html = await res.text();
  const { document } = parseHTML(html);
  assert.equal(document.querySelector('nav[aria-label="主导航"] a[aria-current="page"]')?.getAttribute("href"), "/nav");
  assert.equal(document.querySelector('nav[aria-label="底部导航"] a[aria-current="page"]')?.getAttribute("href"), "/");
  assert.ok(document.querySelector('header a[href="/nav"][aria-current="page"]'), "官网导航 button shows active state on /nav");
  assert.equal(document.querySelector('nav[aria-label="筛选"] a[aria-current="page"]'), null, "CategoryTabs has no active tab on /nav");
  assert.equal(document.querySelectorAll("main [data-reveal]").length, 0, "/nav cards render without scroll-reveal opacity trap");

  for (const script of document.querySelectorAll("script")) script.remove();
  const visibleText = document.body.textContent ?? "";
  for (const label of ["精选常用", "学业发展", "工具资源", "研究生专区", "其他", "需校园网/VPN", "仅校外可用"]) {
    assert.ok(visibleText.includes(label), `expected ${label} on /nav`);
  }
  const siteCards = [...document.querySelectorAll('main a[target="_blank"]')];
  const siteHrefs = siteCards.map((a) => a.getAttribute("href"));
  for (const card of siteCards) {
    assert.ok(card.querySelectorAll("svg").length >= 2, `expected site icon and external arrow on ${card.getAttribute("href")}`);
    assert.ok(card.querySelector(".nav-host-head")?.textContent?.trim(), `expected emphasized domain head on ${card.getAttribute("href")}`);
  }
  const ehallCard = siteCards.find((a) => a.getAttribute("href") === "https://ehall.seu.edu.cn/");
  assert.equal(ehallCard?.querySelector(".nav-host-head")?.textContent, "ehall");
  assert.equal(ehallCard?.querySelector(".nav-host-head + span")?.textContent, ".seu.edu.cn");
  const jobCard = siteCards.find((a) => a.getAttribute("href") === "https://seu.91job.org.cn/");
  assert.equal(jobCard?.querySelector(".nav-host-head")?.textContent, "seu.91job");
  assert.equal(jobCard?.querySelector(".nav-host-head + span")?.textContent, ".org.cn");
  for (const expected of ["https://i.seu.edu.cn/", "https://software.seu.edu.cn/", "https://cxcy.seu.edu.cn/", "https://srtp.seu.edu.cn/", "https://cvs.seu.edu.cn/", "https://vpn.seu.edu.cn/", "https://seugs.seu.edu.cn/", "https://yzb.seu.edu.cn/", "https://chatseu.seu.edu.cn/chat", "https://aiuconsole.seu.edu.cn/#/", "https://aicloud.seu.edu.cn/"]) {
    assert.ok(siteHrefs.includes(expected), `expected ${expected} on /nav`);
  }
  const featuredOrder = ["https://www.seu.edu.cn/", "https://jwc.seu.edu.cn/", "https://xsc.seu.edu.cn/", "https://i.seu.edu.cn/", "https://ehall.seu.edu.cn/", "https://cvs.seu.edu.cn/"];
  for (let i = 1; i < featuredOrder.length; i++) {
    assert.ok(siteHrefs.indexOf(featuredOrder[i - 1]!) < siteHrefs.indexOf(featuredOrder[i]!), `expected ${featuredOrder[i - 1]} before ${featuredOrder[i]}`);
  }
  assert.doesNotMatch(visibleText, /星火科研助手|my\.seu\.edu\.cn/);
  assert.ok(!siteHrefs.some((href) => href?.includes("my.seu.edu.cn")));
});

test("a visitor cannot name its own address to the api without a trusted proxy in front", async () => {
  const res = await fetch(`${origin}/api/site/echo-client`, { headers: { "X-Forwarded-For": "6.6.6.6", "X-Real-IP": "6.6.6.6" } });
  assert.deepEqual(await res.json(), { forwarded: "127.0.0.1", real: "127.0.0.1" });
});

test("Astryx Neutral theme unifies /plaza and public routes in default light mode without legacy overrides", async () => {
  const res = await fetch(`${origin}/plaza`);
  assert.equal(res.status, 200);
  const html = await res.text();
  const { document } = parseHTML(html);

  assert.equal(document.documentElement.getAttribute("data-theme"), "light");
  assert.ok(document.querySelector('[data-astryx-theme="neutral"]'), "renders Astryx neutral theme wrapper");
  assert.equal(document.querySelector('meta[name="theme-color"][media*="light"]')?.getAttribute("content"), "#f1f1f1");
  assert.equal(document.querySelector('meta[name="theme-color"][media*="dark"]')?.getAttribute("content"), "#1b1b1b");
  assert.equal(document.querySelector('nav[aria-label="主导航"] a[aria-current="page"]')?.getAttribute("href"), "/plaza");
  assert.ok(html.includes("先查手册，再问人。"));
  assert.doesNotMatch(html, /#242021|#1a1818|#b1fa63|#fe7733|#b2a1ff|glass-on-forest|editorial-banner/i);

  for (const path of ["/", "/topics", "/more"]) {
    const pageRes = await fetch(`${origin}${path}`);
    assert.equal(pageRes.status, 200, path);
    const pageHtml = await pageRes.text();
    const pageDoc = parseHTML(pageHtml).document;
    assert.ok(pageDoc.querySelector('[data-astryx-theme="neutral"]'), `${path} renders neutral theme`);
    assert.doesNotMatch(pageHtml, /glass-on-forest|editorial-banner/, `${path} has no legacy forest classes`);
  }

  const anonSession = await fetch(`${origin}/account/session`);
  assert.equal(anonSession.status, 200);
  assert.match(anonSession.headers.get("cache-control") ?? "", /private.*no-store/);
  assert.deepEqual(await anonSession.json(), { authenticated: false, member: null });

  const authedSession = await fetch(`${origin}/account/session`, { headers: { cookie: "seuwiki_member=test-member" } });
  assert.equal(authedSession.status, 200);
  assert.match(authedSession.headers.get("cache-control") ?? "", /private.*no-store/);
  assert.deepEqual(await authedSession.json(), {
    authenticated: true,
    member: { name: "测试同学", email: "test@seu.edu.cn" },
  });
});

test("aborting a proxied SSE stream immediately tears down the upstream API socket", async () => {
  const before = sseUpstreamClosed;
  const ac = new AbortController();
  const res = await fetch(`${origin}/api/mcp`, { headers: { accept: "text/event-stream" }, signal: ac.signal });
  assert.equal(res.status, 200);
  const reader = res.body!.getReader();
  const first = await reader.read();
  assert.match(new TextDecoder().decode(first.value), /connected/);
  ac.abort();
  await reader.cancel().catch(() => {});
  const deadlineMs = Date.now() + 2000;
  while (sseUpstreamClosed === before && Date.now() < deadlineMs) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.equal(sseUpstreamClosed, before + 1, "upstream API SSE connection must close promptly on client disconnect");
});
