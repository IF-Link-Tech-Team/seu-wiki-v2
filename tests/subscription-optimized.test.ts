import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fromOptimizedProfile, toOptimizedProfile } from "@aihot/contracts/subscription-onboarding";
import { annotateSubscription as annotate, matchSubscription as match, normalizeSubscriptionProfile as normalize } from "@aihot/backend/publication/subscription-rules";
import { OPTIMIZED_TOPIC_GROUPS, OPTIMIZED_TOPIC_NAMES, TOPIC_TAG_CHILDREN } from "@aihot/industry/subscription-onboarding";
import { TAG_SYNONYMS } from "@aihot/industry/taxonomy";

const day = "2026-10-25";
function form() { const p = toOptimizedProfile(); p.userIdentity = { degree: "本科生", college: "计算机科学与工程学院", enrollmentYear: "2025" }; return p; }
function message(summary = "面向全校学生，欢迎参加。", source = "计算机科学与工程学院") { return annotate({ title: "人工智能学术报告预告", summary, source }, true); }

test("展示偏好在重新填写和归一化后保留，但不影响订阅匹配", () => {
  const value = form(); value.subscriptionPreferences.topics = ["AI/机器学习"];
  const plain = fromOptimizedProfile(value);
  const presentation = { view: "columns" as const, columns: [{ name: "AI", topics: ["topic:AI/机器学习"] }, { name: "实习", topics: ["topic:实习"] }] as [{ name: string; topics: string[] }, { name: string; topics: string[] }] };
  const converted = fromOptimizedProfile(value, { ...plain, presentation });
  assert.deepEqual(converted.presentation, presentation);
  assert.deepEqual(normalize(converted).presentation, presentation);
  assert.deepEqual(match(message(), normalize(converted), day), match(message(), normalize(plain), day));
});

test("optimized HTML selections survive conversion and normalization, including its formerly reserved topics", () => {
  const value = form(); value.subscriptionPreferences.topics = [...new Set(OPTIMIZED_TOPIC_GROUPS.flatMap(g => g.subgroups.flatMap(s => [...s.tags])))];
  const converted = fromOptimizedProfile(value);
  const profile = normalize(converted);
  for (const topic of value.subscriptionPreferences.topics) assert.ok(profile.interests.includes(`topic:${topic}`), topic);
  assert.deepEqual(toOptimizedProfile(converted), value);
  const recruitment = annotate({ title: "社团招新通知", summary: "面向全校学生，欢迎参加。", source: "校团委" }, true);
  assert.ok(recruitment.topics.includes("社团活动"));
  assert.notEqual(match(recruitment, profile, day).lane, "excluded");
});

test("the onboarding HTML keeps the same child-tag list as the industry package", () => {
  const html = readFileSync(new URL("../apps/web/app/features/subscription/optimized-profile.html", import.meta.url), "utf8");
  const block = html.slice(html.indexOf("const tagChildren = {"), html.indexOf("};", html.indexOf("const tagChildren = {")));
  const parsed = Object.fromEntries([...block.matchAll(/"([^"]+)"\s*:\s*\[([^\]]*)\]/g)].map((m) => [m[1], [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1])]));
  assert.deepEqual(parsed, TOPIC_TAG_CHILDREN);
});

test("explicit group selection expands to its actual supplied leaves; opening a group does not select it", () => {
  const value = form(); value.subscriptionPreferences.followOwnCollege = false;
  assert.equal(match(message(), normalize(fromOptimizedProfile(value)), day).lane, "excluded");
  value.subscriptionPreferences.topicGroups = ["research"];
  const p = normalize(fromOptimizedProfile(value));
  assert.ok(p.interests.includes("topic:AI/机器学习"));
  assert.equal(match(message(), p, day).lane, "matched");
});

test("child topics are selectable third-level tags and alias back to their parent for whole-category recall", () => {
  for (const [parent, children] of Object.entries(TOPIC_TAG_CHILDREN)) {
    assert.ok(OPTIMIZED_TOPIC_NAMES.has(parent), parent);
    for (const child of children) assert.equal(TAG_SYNONYMS[child], parent, child);
  }
  const value = form();
  value.subscriptionPreferences.topics = ["招新", "百团大战"];
  const converted = fromOptimizedProfile(value);
  const p = normalize(converted);
  assert.ok(p.interests.includes("topic:招新") && p.interests.includes("topic:百团大战"));
  assert.deepEqual(toOptimizedProfile(converted), value);
  const baiwan = annotate({ title: "百团大战社团招新", summary: "面向全校学生。", source: "校团委" }, true);
  assert.ok(baiwan.topics.includes("社团活动") && baiwan.topics.includes("百团大战"));
  assert.equal(match(baiwan, p, day).lane, "matched");
  const childOnly = normalize({ degree: "本科生", interests: ["topic:招新"], identityNotices: true, international: "no", types: [] });
  assert.deepEqual(childOnly.interests, ["topic:招新"]);
  assert.notEqual(match(annotate({ title: "社团招新通知", summary: "面向全校学生。", source: "校团委" }, true), childOnly, day).lane, "excluded");
  assert.notEqual(match(annotate({ title: "迎新晚会预告", summary: "面向全校学生。", source: "校团委" }, true), childOnly, day).lane, "matched");
});

test("own-college following is independent of interest and never overrides explicit degree restrictions", () => {
  const p = normalize(fromOptimizedProfile(form()));
  assert.equal(match(message(), p, day).lane, "matched");
  assert.equal(match(message("仅限硕士研究生报名。"), p, day).lane, "excluded");
  assert.equal(match(message(undefined, "自动化学院"), p, day).lane, "excluded");
});

test("followed colleges match by publisher and audience and waive college conflicts", () => {
  const value = form();
  value.userIdentity.college = "吴健雄学院";
  value.subscriptionPreferences.followOwnCollege = false;
  value.subscriptionPreferences.followedColleges = ["信息科学与工程学院"];
  const p = normalize(fromOptimizedProfile(value));
  assert.deepEqual(p.followColleges, ["信息科学与工程学院"]);
  // 面向关注学院的通知：豁免所在学院冲突并给出原因
  const targeted = annotate({ title: "信息科学与工程学院专业分流说明", summary: "面向信息科学与工程学院本科生。", source: "教务处" }, true);
  assert.deepEqual(targeted.audience.colleges, ["信息科学与工程学院"]);
  const targetedMatch = match(targeted, p, day);
  assert.notEqual(targetedMatch.lane, "excluded");
  assert.ok(targetedMatch.reasons.some(r => r.includes("面向你关注的学院")));
  // 关注学院发布的消息照进订阅流
  const posted = annotate({ title: "学院学术论坛预告", summary: "面向全校学生。", source: "信息科学与工程学院" }, true);
  assert.ok(match(posted, p, day).reasons.some(r => r.includes("关注学院")));
  // 未关注时同样的受众通知仍因所在学院不符被排除
  const plain = normalize(fromOptimizedProfile({ ...value, subscriptionPreferences: { ...value.subscriptionPreferences, followedColleges: [] } }));
  assert.equal(match(targeted, plain, day).lane, "excluded");
  // 关注学院不会把培养层次冲突一起豁免
  assert.equal(match(annotate({ title: "人工智能学术报告预告", summary: "仅限硕士研究生报名。", source: "信息科学与工程学院" }, true), p, day).lane, "excluded");
});

test("identity-all broadens candidates but keeps conflicts, unknown audience and exclusions", () => {
  const value = form(); value.subscriptionPreferences.mode = "identity_all"; value.subscriptionPreferences.followOwnCollege = false;
  let p = normalize(fromOptimizedProfile(value));
  assert.equal(match(message(undefined, "自动化学院"), p, day).lane, "matched");
  assert.equal(match(message("仅限硕士研究生报名。"), p, day).lane, "excluded");
  assert.equal(match(message("欢迎参加。"), p, day).lane, "possible");
  value.subscriptionPreferences.excludedContentTypes = ["活动预告"];
  p = normalize(fromOptimizedProfile(value));
  assert.equal(match(message(), p, day).lane, "excluded");
});

test("offline exclusion uses canonical campus IDs, allows online, and keeps ambiguous multiple sites for review", () => {
  const value = form(); value.subscriptionPreferences.excludedLocations = ["丁家桥校区"];
  const p = normalize(fromOptimizedProfile(value));
  assert.deepEqual(p.excludedLocations, ["location:丁家桥"]);
  assert.equal(match(message("面向全校学生。地点：丁家桥校区。"), p, day).lane, "excluded");
  assert.equal(match(message("面向全校学生。丁家桥校区组织，线上腾讯会议参加。"), p, day).lane, "matched");
  assert.equal(match(message("面向全校学生。丁家桥校区及九龙湖校区均有会场。"), p, day).lane, "possible");
  assert.equal(match(message(), p, day).lane, "possible");
});

test("type exclusions still apply to online events and all excluded known types cannot enter", () => {
  const value = form(); value.subscriptionPreferences.excludedLocations = ["丁家桥校区"]; value.subscriptionPreferences.excludedContentTypes = ["活动预告"];
  const p = normalize(fromOptimizedProfile(value));
  assert.equal(match(message("面向全校学生，丁家桥校区组织线上腾讯会议。"), p, day).lane, "excluded");
});

test("legacy settings remain valid and old topic names migrate to merged ones", () => {
  const legacy = normalize({ degree: "本科生", interests: ["topic:校科协"], identityNotices: true, international: "no", types: ["type:事务通知"] });
  assert.equal(legacy.mode, undefined);
  assert.deepEqual(legacy.interests, ["topic:学生组织"]);
  const converted = fromOptimizedProfile(toOptimizedProfile(legacy), legacy);
  assert.deepEqual(converted.interests, legacy.interests); assert.equal(converted.international, "no");
  assert.ok(!converted.excludedTypes!.includes("type:事务通知"));
  assert.ok(converted.excludedTypes!.includes("type:新闻报道"));
  assert.deepEqual(normalize({ interests: ["topic:校科协", "topic:社团联合会"] }).interests, ["topic:学生组织"]);
});

test("bridge conversion rejects malformed data and missing identity instead of silently losing selections", () => {
  assert.throws(() => fromOptimizedProfile(null)); assert.throws(() => fromOptimizedProfile(toOptimizedProfile()));
  const value = form(); value.subscriptionPreferences.topics = ["不存在的标签"];
  assert.throws(() => fromOptimizedProfile(value), /兴趣/);
  value.subscriptionPreferences.topics = []; value.userIdentity.college = "自定义学院";
  assert.throws(() => fromOptimizedProfile(value), /学院/);
});
