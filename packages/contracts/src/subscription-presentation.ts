import { OPTIMIZED_TOPIC_GROUPS, OPTIMIZED_TOPIC_NAMES, TOPIC_TAG_CHILDREN } from "@aihot/industry/subscription-onboarding";
import { SUBSCRIPTION_TAXONOMY as TAX } from "@aihot/industry/subscription-v2";
import type { ActivitySchedule } from "./site.ts";
import type { SubscriptionColumn, SubscriptionItem, SubscriptionPresentation, SubscriptionProfile } from "./subscription.ts";
import { beijingDate, isValidDate } from "./time.ts";

const presentationTopics = TAX.tags.filter(t => t.dimension === "topic" && (!t.reserved || OPTIMIZED_TOPIC_NAMES.has(t.label)));
const ids = new Set<string>(presentationTopics.map(t => t.id));
export const presentationTopicGroups = OPTIMIZED_TOPIC_GROUPS.map(group => ({
  id: group.id,
  label: group.label,
  icon: group.icon,
  topics: group.subgroups.flatMap(section => section.tags.map(tag => `topic:${tag}`)),
}));

export function columnsForGroups(selected: string[]): SubscriptionPresentation["columns"] {
  const columns = [...new Set(selected)].flatMap(id => {
    const group = presentationTopicGroups.find(group => group.id === id);
    return group ? [{ groupId: group.id, name: group.label, topics: group.topics }] : [];
  });
  return [
    columns[0] ?? { name: "重点主题 1", topics: [] },
    columns[1] ?? { name: "重点主题 2", topics: [] },
  ];
}

export function parsePresentation(raw: unknown): SubscriptionPresentation {
  if (!raw || typeof raw !== "object") throw new Error("分列设置无效");
  const value = raw as Record<string, unknown>;
  if (value.view !== "columns" && value.view !== "timeline") throw new Error("显示模式无效");
  if (!Array.isArray(value.columns) || value.columns.length !== 2) throw new Error("请设置两个主题列");
  const columns = value.columns.map((column: unknown): SubscriptionColumn => {
    if (!column || typeof column !== "object") throw new Error("主题列无效");
    const c = column as Record<string, unknown>;
    if (c.groupId !== undefined) {
      if (typeof c.groupId !== "string" || !presentationTopicGroups.some(group => group.id === c.groupId)) throw new Error("重点主题无效");
      return columnsForGroups([c.groupId])[0];
    }
    if (typeof c.name !== "string" || !c.name.trim() || c.name.trim().length > 20) throw new Error("列名需为 1–20 个字符");
    if (!Array.isArray(c.topics) || c.topics.length > 250 || c.topics.some(id => typeof id !== "string" || !ids.has(id))) throw new Error("分列含有无效主题");
    return { name: c.name.trim(), topics: [...new Set(c.topics as string[])] };
  });
  if (columns[0]?.groupId && columns[0].groupId === columns[1]?.groupId) throw new Error("请选择不同的重点主题");
  return { view: value.view, columns: [columns[0]!, columns[1]!] };
}

export function defaultPresentation(profile: SubscriptionProfile): SubscriptionPresentation {
  const chosen = presentationTopicGroups.filter(group => profile.topicGroups?.includes(group.id));
  const inferred = presentationTopicGroups.filter(group => group.topics.some(id => {
    const name = id.slice(6);
    return profile.interests.includes(id) || (TOPIC_TAG_CHILDREN[name] ?? []).some(child => profile.interests.includes(`topic:${child}`));
  }));
  return { view: "columns", columns: columnsForGroups([...chosen, ...inferred].map(group => group.id)) };
}

export function columnMatches(topics: string[], item: SubscriptionItem): boolean {
  return topics.some(id => {
    const name = id.slice(6);
    return item.annotation.topics.includes(name) || (TOPIC_TAG_CHILDREN[name] ?? []).some(child => item.annotation.topics.includes(child));
  });
}

export function splitColumns(items: SubscriptionItem[], presentation: SubscriptionPresentation): [SubscriptionItem[], SubscriptionItem[], SubscriptionItem[]] {
  const result: [SubscriptionItem[], SubscriptionItem[], SubscriptionItem[]] = [[], [], []];
  for (const item of new Map(items.map(item => [item.id, item])).values()) {
    const first = columnMatches(presentation.columns[0].topics, item);
    const second = columnMatches(presentation.columns[1].topics, item);
    if (first) result[0].push(item);
    if (second) result[1].push(item);
    if (!first && !second) result[2].push(item);
  }
  return result;
}

export function groupSubscriptionDays(items: SubscriptionItem[]): Array<{ day: string; items: SubscriptionItem[] }> {
  const groups = new Map<string, SubscriptionItem[]>();
  for (const item of new Map(items.map(item => [item.id, item])).values()) {
    const day = beijingDate(item.publishedAt);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day)!.push(item);
  }
  return [...groups].sort(([a], [b]) => b.localeCompare(a)).map(([day, items]) => ({ day, items }));
}

/** Only clock-precise, checked registration times can trigger a deadline reminder. */
export function upcomingDeadline(schedule: ActivitySchedule | undefined, now: number): string | null {
  if (!schedule || schedule.notice) return null;
  const deadlines = schedule.activities.flatMap(entry => {
    const end = entry.registrationEnd;
    if (!end?.value || !["minute", "second"].includes(end.precision ?? "") || entry.registrationNote === "无需报名") return [];
    if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\+08:00$/.test(end.value) || !isValidDate(end.value.slice(0, 10))) return [];
    const time = Date.parse(end.value);
    const start = entry.registrationStart?.value;
    if (start && (entry.registrationStart?.precision === "day" ? start.slice(0, 10) > end.value.slice(0, 10) : Date.parse(start) > time)) return [];
    return time > now && time <= now + 72 * 3600000 ? [end.value] : [];
  });
  return deadlines.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}
