import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addFollowedCollege,
  COLLEGES,
  computeBubbleLayout,
  matchColleges,
  searchTopics,
  selectOwnCollege,
  subscribedGroupIds,
  toggleChildTopic,
  toggleParentTopic,
  toggleTopicGroup,
} from "../app/features/subscription/onboarding-data.ts";
import { OPTIMIZED_TOPIC_GROUPS } from "@aihot/industry/subscription-onboarding";

test("empty query browses available colleges while excluding own and already-followed ones", () => {
  const all = matchColleges("", { exclude: ["吴健雄学院", "机械工程学院"] });
  assert.equal(all.length, COLLEGES.length - 2);
  assert.ok(!all.some((item) => item.name === "吴健雄学院" || item.name === "机械工程学院"));
});

test("SEU campus abbreviations match canonical college names", () => {
  assert.equal(matchColleges("计院")[0]?.name, "计算机科学与工程学院");
  assert.equal(matchColleges("计院")[0]?.matchedAlias, "计院");
  assert.equal(matchColleges("吴院")[0]?.name, "吴健雄学院");
  assert.equal(matchColleges("未院")[0]?.name, "未来技术学院");
  assert.equal(matchColleges("经管")[0]?.name, "经济管理学院");
  assert.equal(matchColleges("信院")[0]?.name, "信息科学与工程学院");
  assert.equal(matchColleges("机械")[0]?.name, "机械工程学院");
  assert.equal(matchColleges("不存在的学院").length, 0);
});

test("own college, duplicates, non-canonical text and selections above 10 are rejected", () => {
  const base = ["机械工程学院"];
  assert.deepEqual(addFollowedCollege(base, "机械工程学院", "吴健雄学院"), base);
  assert.deepEqual(addFollowedCollege(base, "吴健雄学院", "吴健雄学院"), base);
  assert.deepEqual(addFollowedCollege(base, "计院", "吴健雄学院"), base);
  assert.deepEqual(addFollowedCollege(base, "计算机科学与工程学院", "吴健雄学院"), [
    "机械工程学院",
    "计算机科学与工程学院",
  ]);
  const full = COLLEGES.slice(0, 10);
  assert.equal(addFollowedCollege(full, COLLEGES[11]!, "").length, 10);
});

test("selecting own college uses canonical name and removes duplicate follow", () => {
  const result = selectOwnCollege("机械工程学院", ["机械工程学院", "吴健雄学院"]);
  assert.equal(result.college, "机械工程学院");
  assert.deepEqual(result.followedColleges, ["吴健雄学院"]);
});

test("topic search matches groups, parent tags and third-level child keywords", () => {
  const cet = searchTopics("四六级");
  assert.ok(cet.matchedGroups.has("study"));
  assert.ok(cet.matchedTags.has("选课与成绩"));
  assert.ok(cet.matchedChildren.has("四六级"));

  const autumn = searchTopics("秋招");
  assert.ok(autumn.matchedGroups.has("career"));
  assert.ok(autumn.matchedTags.has("校园招聘"));
  assert.ok(autumn.matchedChildren.has("秋招"));

  const empty = searchTopics("   ");
  assert.equal(empty.active, false);
});

test("topic bubble state toggles cleanly across whole group, parent tag, and child tag", () => {
  let state = { topicGroups: [] as string[], topics: [] as string[] };
  state = toggleTopicGroup(state, "research");
  assert.deepEqual(state.topicGroups, ["research"]);
  assert.deepEqual(state.topics, []);
  assert.deepEqual(subscribedGroupIds(state), ["research"]);

  // Selecting a specific tag inside a whole-subscribed group switches out of whole-group only when toggled off,
  // or adds fine-grained selection when not whole-subscribed.
  state = toggleTopicGroup(state, "research");
  assert.deepEqual(state.topicGroups, []);

  state = toggleParentTopic(state, "学科竞赛");
  assert.deepEqual(state.topics, ["学科竞赛"]);
  assert.deepEqual(subscribedGroupIds(state), ["research"]);

  // Clicking a child tag adds it independently; toggling parent cleans duplicate children when selected.
  state = toggleChildTopic(state, "四六级");
  assert.deepEqual(state.topics, ["学科竞赛", "四六级"]);
  assert.deepEqual(subscribedGroupIds(state), ["study", "research"]);
});

test("organic bubble layout keeps initial 9 groups and exploded children non-overlapping and inside bounds", () => {
  const allIds = OPTIMIZED_TOPIC_GROUPS.map((g) => g.id);
  for (const width of [360, 740]) {
    const initial = computeBubbleLayout({ width, groupIds: allIds, expandedGroups: [], expandedTags: [] });
    assert.equal(initial.nodes.length, 9);
    assert.equal(initial.edges.length, 0);

    const exploded = computeBubbleLayout({
      width,
      groupIds: allIds,
      expandedGroups: ["research", "further"],
      expandedTags: ["学科竞赛", "保研"],
    });
    assert.ok(exploded.nodes.length > 20);
    assert.ok(exploded.edges.length > 10);
    for (const n of exploded.nodes) {
      assert.ok(n.x - n.r >= 0 && n.x + n.r <= width + 0.5, `x out of bounds for ${n.id}`);
      assert.ok(n.y - n.r >= 0 && n.y + n.r <= exploded.height + 0.5, `y out of bounds for ${n.id}`);
    }
    for (let i = 0; i < exploded.nodes.length; i++) {
      for (let j = i + 1; j < exploded.nodes.length; j++) {
        const a = exploded.nodes[i]!;
        const b = exploded.nodes[j]!;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        assert.ok(dist >= a.r + b.r - 2, `overlap between ${a.id} and ${b.id}: ${dist} < ${a.r + b.r}`);
      }
    }
  }
});
