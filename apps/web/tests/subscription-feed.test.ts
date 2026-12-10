import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import { transformWithOxc } from "vite";
import * as presentation from "@aihot/contracts/subscription-presentation";
import { beijingWeekday } from "@aihot/contracts/time";

// Execute event handlers from the real component without a browser or network.
// This checks state transitions, not CSS layout or native focus behaviour.
type Element = { type: any; props: any; children: any[] };
const source = readFileSync(new URL("../app/features/subscription/SubscriptionFeed.tsx", import.meta.url), "utf8");
const { code } = await transformWithOxc(source.replace(/^import .*$/gm, "").replace("export function SubscriptionFeed", "function SubscriptionFeed"), "SubscriptionFeed.tsx", { jsx: { runtime: "classic", pragma: "jsx" } });
function harness(component: "SubscriptionFeed" | "ColumnSettings" | "TopicSections" | "TopicSection", props: any) {
  let cursor = 0;
  const states: any[] = [];
  const exports: any = {};
  runInNewContext(code + "\nObject.assign(exports, { SubscriptionFeed, ColumnSettings, TopicSections, TopicSection });", {
    ...presentation, beijingWeekday, exports, structuredClone, Error,
    React: { Fragment: "fragment" }, Link: "a", StarButton: "star", ActivityTimes: "times",
    jsx: (type: any, props: any, ...children: any[]): Element => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
    useState: (initial: any) => {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], (value: any) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
    },
    useRef: () => ({ current: null }), useEffect: () => {},
  });
  return { render: () => { cursor = 0; return exports[component](props) as Element; } };
}
function nodes(root: Element, predicate: (node: Element) => boolean): Element[] {
  if (!root || typeof root !== "object" || !root.children) return [];
  return [...(predicate(root) ? [root] : []), ...root.children.flatMap(child => nodes(child, predicate))];
}
function text(root: any): string {
  return typeof root === "string" || typeof root === "number" ? String(root) : root?.children?.map(text).join("") ?? "";
}
function button(root: Element, label: string): Element {
  const found = nodes(root, node => node.type === "button" && (node.props["aria-label"] ?? text(node)) === label)[0];
  assert.ok(found, label); return found;
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const profile = { degree: "", college: "", enrollmentYear: "", international: "", interests: ["topic:AI/机器学习"], publishers: [], types: [], identityNotices: false };

test("切换模式保存失败保留选择，重试保存同一设置，不触发分页或搜索重置", async () => {
  let failure = true;
  const writes: any[] = [];
  const h = harness("SubscriptionFeed", { profile, data: null, loading: false, saving: false, query: "原搜索",
    onQuery: () => assert.fail("must not reset search"), onPage: () => assert.fail("must not reset page"),
    onSave: async (value: any) => { writes.push(value); if (failure) throw Error("保存失败"); },
  });
  button(h.render(), "时间列表").props.onClick();
  await tick();
  assert.equal(button(h.render(), "时间列表").props["aria-pressed"], true);
  assert.ok(text(h.render()).includes("保存失败"));
  failure = false;
  button(h.render(), "重试保存").props.onClick();
  await tick();
  assert.equal(writes.length, 2);
  assert.equal(JSON.stringify(writes[0]), JSON.stringify(writes[1]));
  assert.ok(!text(h.render()).includes("保存失败"));
});

test("从画像大主题中最多选择两个，可交换顺序，保存失败可原样重试", async () => {
  const initial = presentation.defaultPresentation({ ...profile, interests: [] });
  const writes: any[] = [];
  let failure = true;
  const h = harness("ColumnSettings", { initial, saving: false, onCancel: () => {}, onSave: async (value: any) => { writes.push(structuredClone(value)); if (failure) throw Error("版本冲突"); } });
  const tree = h.render();
  button(tree, "学业教务").props.onClick();
  button(tree, "科研竞赛").props.onClick();
  button(tree, "求职就业").props.onClick();
  let updated = h.render();
  assert.equal(button(updated, "求职就业").props.disabled, true);
  assert.equal(button(updated, "学业教务").props["aria-pressed"], true);
  assert.equal(button(updated, "科研竞赛").props["aria-pressed"], true);
  button(updated, "交换顺序").props.onClick();
  updated = h.render();
  nodes(updated, n => n.type === "form")[0]!.props.onSubmit({ preventDefault() {} });
  await tick();
  assert.ok(text(h.render()).includes("版本冲突"));
  assert.equal(writes[0].columns[0].groupId, "research");
  assert.equal(writes[0].columns[1].groupId, "study");
  assert.ok(writes[0].columns[0].topics.includes("topic:AI/机器学习"));
  failure = false;
  nodes(h.render(), n => n.type === "form")[0]!.props.onSubmit({ preventDefault() {} });
  await tick();
  assert.equal(JSON.stringify(writes[0]), JSON.stringify(writes[1]));
});

test("0、1、5 条时空主题只出现提示，重点与其他订阅各占一行", () => {
  const items = [
    { id: "study", annotation: { topics: ["选课与成绩"] } },
    ...Array.from({ length: 5 }, (_, index) => ({ id: String(index), annotation: { topics: [] } })),
  ];
  const selected = { view: "columns", columns: presentation.columnsForGroups(["research", "study"]) };
  const tree = harness("TopicSections", { items, presentation: selected }).render();
  assert.equal(text(nodes(tree, node => node.type === "ul")[0]), "科研竞赛 · 暂无更新");
  const sections = nodes(tree, node => node.type.name === "TopicSection");
  assert.deepEqual(sections.map(node => [node.props.name, node.props.items.length]), [["学业教务", 1], ["其他订阅", 5]]);
});

test("每个区域先显示六条，展开后可访问剩余消息", () => {
  const items = Array.from({ length: 8 }, (_, index) => ({ id: String(index) }));
  const h = harness("TopicSection", { name: "其他订阅", items, other: true });
  const cards = (tree: Element) => nodes(tree, node => node.type.name === "SubscriptionCard");
  const initial = h.render();
  assert.equal(cards(initial).length, 6);
  button(initial, "展开其余 2 条消息").props.onClick();
  assert.equal(cards(h.render()).length, 8);
  button(h.render(), "收起更多消息").props.onClick();
  assert.equal(cards(h.render()).length, 6);
});
