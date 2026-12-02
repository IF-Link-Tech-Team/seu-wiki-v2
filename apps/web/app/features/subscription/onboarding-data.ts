import { SUBSCRIPTION_TAXONOMY as TAX } from "@aihot/industry/subscription-v2";
import { OPTIMIZED_TOPIC_GROUPS, TOPIC_TAG_CHILDREN } from "@aihot/industry/subscription-onboarding";

export const DEGREES = ["本科生", "硕士生", "博士生"] as const;

export const ENROLLMENT_YEARS = [
  "2026", "2025", "2024", "2023", "2022", "2021", "2020", "2019", "2018", "2017", "2016", "2015",
] as const;

export const COLLEGES: readonly string[] = (
  TAX.groups.find((g) => g.id === "group:12")!.terms as readonly string[]
).map((id) => id.slice("publisher:".length));

const COLLEGE_SET = new Set<string>(COLLEGES);

/** 东大校内高频院系简称 / 俗称索引，仅用于辅助检索，落库仍严格使用规范全称。 */
export const COLLEGE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "机械工程学院": ["机院", "机械", "二系"],
  "仪器科学与工程学院": ["仪科", "仪器"],
  "生物科学与医学工程学院": ["生医", "生医学院"],
  "自动化学院": ["自院", "自动化", "八系"],
  "电气工程学院": ["电气", "十六系"],
  "信息科学与工程学院": ["信院", "信息", "四系", "无线电"],
  "电子科学与工程学院": ["电院", "电子", "六系"],
  "集成电路学院": ["集电", "芯院", "IC"],
  "计算机科学与工程学院": ["计院", "计算机", "CS", "九系"],
  "软件学院": ["软院", "软件"],
  "人工智能学院": ["AI学院", "人工智能", "智院"],
  "网络空间安全学院": ["网安", "网安学院"],
  "建筑学院": ["建院", "建筑", "一系"],
  "土木工程学院": ["土木", "五系"],
  "交通学院": ["交通", "交院", "二十一系"],
  "能源与环境学院": ["能环", "动力", "三系"],
  "材料科学与工程学院": ["材料", "材院", "十二系"],
  "化学化工学院": ["化工", "化院"],
  "数学学院": ["数院", "数学", "七系"],
  "物理学院": ["物院", "物理", "十系"],
  "统计与数据科学学院": ["统计", "数统"],
  "生命科学与技术学院": ["生科", "生命"],
  "医学院": ["医学", "丁家桥"],
  "公共卫生学院": ["公卫"],
  "人文学院": ["人文"],
  "外国语学院": ["外院", "外语"],
  "马克思主义学院": ["马院"],
  "艺术学院": ["艺院", "艺术"],
  "经济管理学院": ["经管", "十四系"],
  "法学院": ["法学", "法院"],
  "吴健雄学院": ["吴院", "健雄", "615", "拔尖"],
  "未来技术学院": ["未院", "未来院", "FutureMap"],
  "国家卓越工程师学院": ["卓工", "卓越工程师"],
  "海外教育学院": ["海外", "留学生"],
  "雷恩研究生学院": ["雷恩"],
  "蒙纳士大学国际学院": ["蒙纳士", "苏州"],
  "新生学院": ["新生", "大一"],
  "成贤学院": ["成贤"],
};

export const PUBLISHER_GROUPS = [
  { label: "教学与学生服务", values: ["教务处", "研究生院", "学生处（党委学工部）", "就业指导中心", "校团委", "心理健康中心"] },
  { label: "科研与国际", values: ["科研院", "社会科学处", "实验室与设备管理处", "国际合作处"] },
  { label: "校园保障", values: ["总务处", "网络与信息中心", "图书馆", "校医院", "保卫处", "财务处"] },
  { label: "资讯与校友", values: ["信息公开网", "东大新闻网", "校友服务与基金事务处"] },
] as const;

export const CONTENT_TYPES = ["事务通知", "活动预告", "机会招募", "结果公示", "指南说明", "新闻报道"] as const;
export const CAMPUS_LOCATIONS = ["九龙湖校区", "四牌楼校区", "丁家桥校区"] as const;
export const HOT_TOPIC_SHORTCUTS = ["保研", "秋招", "SRTP", "四六级", "数学建模", "国家奖学金"] as const;

export interface CollegeMatch {
  name: string;
  matchedAlias?: string;
}

export function matchColleges(query: string, options: { exclude?: readonly string[] } = {}): CollegeMatch[] {
  const excluded = new Set(options.exclude ?? []);
  const trimmed = query.trim().toLowerCase();
  const candidates = COLLEGES.filter((name) => !excluded.has(name));
  if (!trimmed) return candidates.map((name) => ({ name }));

  const exact: CollegeMatch[] = [];
  const aliasHits: CollegeMatch[] = [];
  const partial: CollegeMatch[] = [];
  for (const name of candidates) {
    const lowerName = name.toLowerCase();
    const aliases = COLLEGE_ALIASES[name] ?? [];
    if (lowerName === trimmed) {
      exact.push({ name });
      continue;
    }
    const exactAlias = aliases.find((a) => a.toLowerCase() === trimmed);
    if (exactAlias) {
      aliasHits.push({ name, matchedAlias: exactAlias });
      continue;
    }
    if (lowerName.includes(trimmed)) {
      partial.push({ name });
      continue;
    }
    const partialAlias = aliases.find((a) => a.toLowerCase().includes(trimmed));
    if (partialAlias) {
      aliasHits.push({ name, matchedAlias: partialAlias });
    }
  }
  return [...exact, ...aliasHits, ...partial];
}

export function addFollowedCollege(current: readonly string[], candidate: string, ownCollege: string): string[] {
  if (!COLLEGE_SET.has(candidate) || candidate === ownCollege || current.includes(candidate) || current.length >= 10) {
    return [...current];
  }
  return [...current, candidate];
}

export function selectOwnCollege(candidate: string, followedColleges: readonly string[]): { college: string; followedColleges: string[] } {
  if (!candidate) return { college: "", followedColleges: [...followedColleges] };
  if (!COLLEGE_SET.has(candidate)) return { college: "", followedColleges: [...followedColleges] };
  return {
    college: candidate,
    followedColleges: followedColleges.filter((item) => item !== candidate),
  };
}

export interface TopicSelectionState {
  topicGroups: string[];
  topics: string[];
}

export function groupAllTags(groupId: string): string[] {
  const group = OPTIMIZED_TOPIC_GROUPS.find((g) => g.id === groupId);
  if (!group) return [];
  return group.subgroups.flatMap((section) => [...section.tags]);
}

export function groupAllTagsAndChildren(groupId: string): string[] {
  const parents = groupAllTags(groupId);
  return [...parents, ...parents.flatMap((parent) => [...(TOPIC_TAG_CHILDREN[parent] ?? [])])];
}

export function toggleTopicGroup(state: TopicSelectionState, groupId: string): TopicSelectionState {
  const exists = state.topicGroups.includes(groupId);
  if (exists) {
    return {
      topicGroups: state.topicGroups.filter((id) => id !== groupId),
      topics: state.topics,
    };
  }
  const covered = new Set(groupAllTagsAndChildren(groupId));
  return {
    topicGroups: [...state.topicGroups, groupId],
    topics: state.topics.filter((tag) => !covered.has(tag)),
  };
}

export function toggleParentTopic(state: TopicSelectionState, parentTag: string): TopicSelectionState {
  const group = OPTIMIZED_TOPIC_GROUPS.find((g) => g.subgroups.some((s) => (s.tags as readonly string[]).includes(parentTag)));
  const children = new Set<string>(TOPIC_TAG_CHILDREN[parentTag] ?? []);

  if (group && state.topicGroups.includes(group.id)) {
    // Switching a single tag off inside an already whole-subscribed group keeps all sibling tags selected.
    const siblings = groupAllTags(group.id).filter((tag) => tag !== parentTag);
    return {
      topicGroups: state.topicGroups.filter((id) => id !== group.id),
      topics: [...new Set([...state.topics.filter((t) => t !== parentTag && !children.has(t)), ...siblings])],
    };
  }

  if (state.topics.includes(parentTag)) {
    return {
      topicGroups: state.topicGroups,
      topics: state.topics.filter((tag) => tag !== parentTag),
    };
  }
  return {
    topicGroups: state.topicGroups,
    topics: [...state.topics.filter((tag) => !children.has(tag)), parentTag],
  };
}

export function toggleChildTopic(state: TopicSelectionState, childTag: string): TopicSelectionState {
  const parentEntry = Object.entries(TOPIC_TAG_CHILDREN).find(([, children]) => children.includes(childTag));
  const parentTag = parentEntry?.[0];
  const group = parentTag
    ? OPTIMIZED_TOPIC_GROUPS.find((g) => g.subgroups.some((s) => (s.tags as readonly string[]).includes(parentTag)))
    : undefined;

  if (group && state.topicGroups.includes(group.id) && parentTag) {
    const siblings = groupAllTags(group.id).filter((tag) => tag !== parentTag);
    const otherChildren = (TOPIC_TAG_CHILDREN[parentTag] ?? []).filter((c) => c !== childTag);
    return {
      topicGroups: state.topicGroups.filter((id) => id !== group.id),
      topics: [...new Set([...state.topics, ...siblings, ...otherChildren])],
    };
  }

  if (parentTag && state.topics.includes(parentTag)) {
    const otherChildren = (TOPIC_TAG_CHILDREN[parentTag] ?? []).filter((c) => c !== childTag);
    return {
      topicGroups: state.topicGroups,
      topics: [...new Set([...state.topics.filter((t) => t !== parentTag), ...otherChildren])],
    };
  }

  if (state.topics.includes(childTag)) {
    return {
      topicGroups: state.topicGroups,
      topics: state.topics.filter((t) => t !== childTag),
    };
  }
  return {
    topicGroups: state.topicGroups,
    topics: [...state.topics, childTag],
  };
}

export interface TopicSearchResult {
  active: boolean;
  matchedGroups: Set<string>;
  matchedTags: Set<string>;
  matchedChildren: Set<string>;
  totalMatches: number;
}

export function searchTopics(rawQuery: string): TopicSearchResult {
  const query = rawQuery.trim().toLowerCase();
  const matchedGroups = new Set<string>();
  const matchedTags = new Set<string>();
  const matchedChildren = new Set<string>();
  if (!query) return { active: false, matchedGroups, matchedTags, matchedChildren, totalMatches: 0 };

  for (const group of OPTIMIZED_TOPIC_GROUPS) {
    const groupHit = group.label.toLowerCase().includes(query);
    if (groupHit) matchedGroups.add(group.id);
    for (const section of group.subgroups) {
      const sectionHit = section.label.toLowerCase().includes(query);
      for (const tag of section.tags) {
        const tagHit = tag.toLowerCase().includes(query);
        const children = TOPIC_TAG_CHILDREN[tag] ?? [];
        const hitChildren = children.filter((child) => child.toLowerCase().includes(query));
        if (tagHit || sectionHit || hitChildren.length > 0) {
          matchedGroups.add(group.id);
          matchedTags.add(tag);
          for (const child of hitChildren) matchedChildren.add(child);
        }
      }
    }
  }
  const totalMatches = matchedTags.size + matchedChildren.size + (matchedTags.size === 0 ? matchedGroups.size : 0);
  return { active: true, matchedGroups, matchedTags, matchedChildren, totalMatches };
}

export interface BubbleLayoutNode {
  id: string;
  kind: "group" | "tag" | "child";
  groupId: string;
  parentTag?: string;
  label: string;
  x: number;
  y: number;
  r: number;
}

export interface BubbleLayoutResult {
  width: number;
  height: number;
  nodes: BubbleLayoutNode[];
  edges: Array<{ from: string; to: string; groupId: string }>;
}

// Organic, slightly scattered base anchor ratios (0..1) for the 9 top-level campus topic groups.
const GROUP_ANCHORS: Readonly<Record<string, readonly [number, number]>> = {
  study: [0.16, 0.22],
  further: [0.46, 0.17],
  career: [0.77, 0.21],
  research: [0.27, 0.51],
  awards: [0.58, 0.47],
  community: [0.85, 0.53],
  campus: [0.17, 0.80],
  governance: [0.49, 0.79],
  global: [0.79, 0.82],
};

function hashUnit(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

/**
 * Computes a deterministic, organic scattered layout where expanded tags orbit
 * their parent group bubble and expanded child terms orbit their parent tag,
 * with iterative relaxation so bubbles never overlap or clip outside the canvas.
 */
export function computeBubbleLayout(params: {
  width: number;
  groupIds: readonly string[];
  expandedGroups: readonly string[];
  expandedTags: readonly string[];
  legacyExtras?: readonly { groupId: string; tags: readonly string[] }[];
}): BubbleLayoutResult {
  const width = Math.max(320, Math.round(params.width));
  const compact = width < 560;
  const groupR = compact ? 47 : 58;
  const tagR = compact ? 38 : 46;
  const childR = compact ? 31 : 36;
  const pad = compact ? 14 : 18;
  const gap = compact ? 8 : 11;

  const expandedGroupSet = new Set(params.expandedGroups);
  const expandedTagSet = new Set(params.expandedTags);
  const expandedCount = params.groupIds.filter((id) => expandedGroupSet.has(id)).length;
  const baseHeight = compact
    ? Math.max(520, params.groupIds.length * 64 + expandedCount * 150)
    : Math.max(470, 470 + expandedCount * 115);

  const nodes: BubbleLayoutNode[] = [];
  const edges: Array<{ from: string; to: string; groupId: string }> = [];
  const byId = new Map<string, BubbleLayoutNode>();

  const visibleCount = params.groupIds.length;
  params.groupIds.forEach((groupId, idx) => {
    const group = OPTIMIZED_TOPIC_GROUPS.find((g) => g.id === groupId);
    if (!group) return;
    let ax: number;
    let ay: number;
    if (visibleCount <= 4) {
      const cols = Math.min(visibleCount, compact ? 2 : 3);
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const rows = Math.ceil(visibleCount / cols);
      ax = (col + 0.5) / cols + (hashUnit(groupId + "x") - 0.5) * 0.06;
      ay = (row + 0.5) / rows + (hashUnit(groupId + "y") - 0.5) * 0.06;
    } else if (compact) {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const rows = Math.ceil(visibleCount / 2);
      ax = (col === 0 ? 0.28 : 0.72) + (hashUnit(groupId + "cx") - 0.5) * 0.1;
      ay = (row + 0.5) / rows + (hashUnit(groupId + "cy") - 0.5) * 0.04;
    } else {
      const anchor = GROUP_ANCHORS[groupId] ?? [0.5, 0.5];
      ax = anchor[0];
      ay = anchor[1];
    }

    const gx = Math.min(width - groupR - pad, Math.max(groupR + pad, ax * width));
    const gy = Math.min(baseHeight - groupR - pad, Math.max(groupR + pad, ay * baseHeight));
    const gNode: BubbleLayoutNode = {
      id: `group:${groupId}`,
      kind: "group",
      groupId,
      label: group.label,
      x: gx,
      y: gy,
      r: groupR,
    };
    nodes.push(gNode);
    byId.set(gNode.id, gNode);

    if (expandedGroupSet.has(groupId)) {
      const extras = params.legacyExtras?.find((e) => e.groupId === groupId)?.tags ?? [];
      const tags = [...groupAllTags(groupId), ...extras];
      const orbit = groupR + tagR + gap + (tags.length > 6 ? 18 : 6);
      const angleOffset = hashUnit(groupId) * Math.PI * 2;
      tags.forEach((tag, tIdx) => {
        const angle = angleOffset + (tIdx / Math.max(1, tags.length)) * Math.PI * 2;
        const tx = gx + Math.cos(angle) * orbit;
        const ty = gy + Math.sin(angle) * orbit;
        const tNode: BubbleLayoutNode = {
          id: `tag:${groupId}:${tag}`,
          kind: "tag",
          groupId,
          label: tag,
          x: tx,
          y: ty,
          r: tagR,
        };
        nodes.push(tNode);
        byId.set(tNode.id, tNode);
        edges.push({ from: gNode.id, to: tNode.id, groupId });

        if (expandedTagSet.has(tag)) {
          const children = TOPIC_TAG_CHILDREN[tag] ?? [];
          const cOrbit = tagR + childR + gap;
          children.forEach((child, cIdx) => {
            const spread = children.length === 1 ? 0 : (cIdx - (children.length - 1) / 2) * 0.72;
            const cAngle = angle + spread;
            const cNode: BubbleLayoutNode = {
              id: `child:${groupId}:${tag}:${child}`,
              kind: "child",
              groupId,
              parentTag: tag,
              label: child,
              x: tx + Math.cos(cAngle) * cOrbit,
              y: ty + Math.sin(cAngle) * cOrbit,
              r: childR,
            };
            nodes.push(cNode);
            byId.set(cNode.id, cNode);
            edges.push({ from: tNode.id, to: cNode.id, groupId });
          });
        }
      });
    }
  });

  // Iterative collision resolution + soft spring toward parent so exploded children stay clustered around their mother bubble.
  for (let iter = 0; iter < 90; iter++) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i]!;
        const b = nodes[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        const minDist = a.r + b.r + gap;
        if (dist < minDist) {
          if (dist < 0.01) {
            const angle = hashUnit(`${a.id}:${b.id}`) * Math.PI * 2;
            dx = Math.cos(angle);
            dy = Math.sin(angle);
            dist = 1;
          }
          const push = (minDist - dist) * 0.52;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }

    // Gentle tether keeping children orbiting near their parent.
    for (const edge of edges) {
      const parent = byId.get(edge.from);
      const child = byId.get(edge.to);
      if (!parent || !child) continue;
      const dx = child.x - parent.x;
      const dy = child.y - parent.y;
      const dist = Math.hypot(dx, dy) || 1;
      const target = parent.r + child.r + gap + 6;
      if (dist > target) {
        const pull = (dist - target) * 0.08;
        child.x -= (dx / dist) * pull;
        child.y -= (dy / dist) * pull;
      }
    }

    // Clamp horizontally inside canvas; let vertical bounds breathe downward cleanly.
    for (const node of nodes) {
      node.x = Math.min(width - node.r - pad, Math.max(node.r + pad, node.x));
      if (node.y < node.r + pad) node.y = node.r + pad;
    }
  }

  // Normalize top padding and compute exact canvas height.
  let minY = Infinity;
  let maxY = 0;
  for (const node of nodes) {
    minY = Math.min(minY, node.y - node.r);
    maxY = Math.max(maxY, node.y + node.r);
  }
  const shiftY = Number.isFinite(minY) ? pad - minY : 0;
  for (const node of nodes) {
    node.y += shiftY;
  }
  const height = Math.max(
    compact ? 420 : 450,
    Math.ceil((Number.isFinite(minY) ? maxY - minY : 360) + pad * 2),
  );

  return { width, height, nodes, edges };
}

export function subscribedGroupIds(state: TopicSelectionState): string[] {
  const result: string[] = [];
  for (const group of OPTIMIZED_TOPIC_GROUPS) {
    if (state.topicGroups.includes(group.id)) {
      result.push(group.id);
      continue;
    }
    const parents = groupAllTags(group.id);
    const hasTag = parents.some(
      (parent) =>
        state.topics.includes(parent) ||
        (TOPIC_TAG_CHILDREN[parent] ?? []).some((child) => state.topics.includes(child)),
    );
    if (hasTag) result.push(group.id);
  }
  return result;
}
