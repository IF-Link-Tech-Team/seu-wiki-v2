import assert from "node:assert/strict";
import { test } from "node:test";
import { columnsForGroups, defaultPresentation, groupSubscriptionDays, parsePresentation, splitColumns, upcomingDeadline } from "@aihot/contracts/subscription-presentation";
import type { SubscriptionItem, SubscriptionProfile } from "@aihot/contracts/subscription";
import type { ActivitySchedule } from "@aihot/contracts/site";

const profile: SubscriptionProfile = { degree: "", college: "", enrollmentYear: "", international: "", interests: [], publishers: [], types: [], identityNotices: true };
const item = (id: string, topics: string[], publishedAt = "2026-11-26T10:00:00+08:00"): SubscriptionItem => ({ id, title: id, source: "学院", summary: "摘要", publishedAt, lane: "matched", reasons: [], annotation: { version: "test", topics, publishers: [], types: [], actions: [], locations: [], formats: [], audience: { degrees: [], colleges: [], years: [], internationalOnly: false, schoolwide: false, staffOnly: false }, deadline: null, evidence: [], warnings: [] } });

test("重点主题默认优先使用画像选中的大主题，也能从细分兴趣推断", () => {
  assert.deepEqual(defaultPresentation(profile).columns.map(c => c.topics), [[], []]);
  const single = defaultPresentation({ ...profile, interests: ["topic:大模型", "topic:AI/机器学习"] });
  assert.deepEqual(single.columns.map(c => c.groupId), ["research", undefined]);
  const grouped = defaultPresentation({ ...profile, topicGroups: ["study"], interests: ["topic:大模型"] });
  assert.deepEqual(grouped.columns.map(c => c.groupId), ["study", "research"]);
});

test("一个大主题纳入其多个标签与细分词，旧栏目也可继续使用", () => {
  const slots = columnsForGroups(["research", "career"]);
  const groups = parsePresentation({ view: "columns", columns: slots });
  assert.deepEqual(groups.columns.map(c => c.name), ["科研竞赛", "求职就业"]);
  assert.throws(() => parsePresentation({ view: "columns", columns: [slots[0], slots[0]] }));
  assert.throws(() => parsePresentation({ view: "columns", columns: [{ ...slots[0], groupId: "unknown" }, slots[1]] }));
  const batch = [item("竞赛", ["学科竞赛"]), item("大模型", ["大模型"]), item("招聘", ["秋招"]), item("校友", ["校友活动"])];
  assert.deepEqual(splitColumns(batch, groups).map(section => section.map(i => i.id)), [["竞赛", "大模型"], ["招聘"], ["校友"]]);
});

test("跨列重复、父子标签匹配和其他兜底不漏消息，子标签不反向扩大", () => {
  const preferences = parsePresentation({ view: "columns", columns: [{ name: "AI", topics: ["topic:AI/机器学习"] }, { name: "讲座", topics: ["topic:讲座与文化"] }] });
  const both = item("both", ["AI/机器学习", "讲座与文化"]);
  const child = item("child", ["大模型"]);
  const rest = item("rest", ["实习"]);
  const columns = splitColumns([both, child, rest, both], preferences);
  assert.deepEqual(columns.map(c => c.map(i => i.id)), [["both", "child"], ["both"], ["rest"]]);
  assert.equal(new Set(columns.flat().map(i => i.id)).size, 3);
  preferences.columns[0].topics = ["topic:大模型"];
  assert.deepEqual(splitColumns([item("broad", ["AI/机器学习"])], preferences)[2].map(i => i.id), ["broad"]);
});

test("日期按北京时间归组并去重，不因重复列增加日期计数", () => {
  const a = item("a", [], "2026-11-25T16:01:00Z");
  const b = item("b", [], "2026-11-25T15:59:00Z");
  assert.deepEqual(groupSubscriptionDays([a, b, a]).map(g => [g.day, g.items.length]), [["2026-11-26", 1], ["2026-11-25", 1]]);
});

test("展示设置校验拒绝非法标签、模式、列数及空列名", () => {
  const valid = defaultPresentation(profile);
  assert.deepEqual(parsePresentation(valid), valid);
  for (const invalid of [{ ...valid, view: "bad" }, { ...valid, columns: [] }, { ...valid, columns: [{ name: "", topics: [] }, valid.columns[1]] }, { ...valid, columns: [{ name: "AI", topics: ["topic:不存在"] }, valid.columns[1]] }]) assert.throws(() => parsePresentation(invalid));
});

const now = Date.parse("2026-11-26T12:00:00+08:00");
const schedule = (value: string, precision: "minute" | "second" | "day" = "minute"): ActivitySchedule => ({ activities: [{ name: "讲座", registrationEnd: { value, precision, text: value } }] });

test("截止专区涵盖未来72小时，排除当下、过期、无时分和非法日期", () => {
  assert.equal(upcomingDeadline(schedule("2026-11-29T12:00:00+08:00", "second"), now), "2026-11-29T12:00:00+08:00");
  for (const [date, precision] of [["2026-11-29T12:00:01+08:00", "second"], ["2026-11-26T12:00+08:00", "minute"], ["2026-11-25T12:00+08:00", "minute"], ["2026-11-27", "day"], ["2026-02-30T12:00+08:00", "minute"]] as const) assert.equal(upcomingDeadline(schedule(date, precision), now), null);
});

test("取消或冲突不倒计时，多场次选择最近有效截止，时间流逝后重算", () => {
  const first = schedule("2026-11-27T12:00+08:00");
  for (const notice of ["时间待核实", "活动已取消"] as const) assert.equal(upcomingDeadline({ ...first, notice }, now), null);
  const multi = { activities: [...schedule("2026-11-28T12:00+08:00").activities, ...first.activities] };
  assert.equal(upcomingDeadline(multi, now), "2026-11-27T12:00+08:00");
  assert.equal(upcomingDeadline(multi, now + 24 * 3600000), "2026-11-28T12:00+08:00");
  assert.equal(upcomingDeadline(multi, now + 48 * 3600000), null);
});
