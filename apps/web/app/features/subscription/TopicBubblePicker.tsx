import { useEffect, useMemo, useRef, useState } from "react";
import { OPTIMIZED_TOPIC_GROUPS, TOPIC_TAG_CHILDREN } from "@aihot/industry/subscription-onboarding";
import {
  computeBubbleLayout,
  groupAllTags,
  searchTopics,
  toggleChildTopic,
  toggleParentTopic,
  toggleTopicGroup,
  type TopicSelectionState,
} from "./onboarding-data";

function groupSelectedCount(groupId: string, state: TopicSelectionState): number {
  if (state.topicGroups.includes(groupId)) return groupAllTags(groupId).length;
  const parents = groupAllTags(groupId);
  let count = 0;
  for (const parent of parents) {
    if (state.topics.includes(parent)) {
      count++;
      continue;
    }
    const children = TOPIC_TAG_CHILDREN[parent] ?? [];
    count += children.filter((child) => state.topics.includes(child)).length;
  }
  return count;
}

export function TopicBubblePicker({
  value,
  onChange,
  legacyExtras = [],
}: {
  value: TopicSelectionState;
  onChange: (next: TopicSelectionState) => void;
  legacyExtras?: Array<{ groupId: string; tags: string[] }>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasWidth, setCanvasWidth] = useState(720);
  const [query, setQuery] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const [expandedTags, setExpandedTags] = useState<string[]>([]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const next = Math.floor(el.clientWidth);
      if (next > 0) setCanvasWidth(next);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const search = useMemo(() => searchTopics(query), [query]);

  const visibleGroupIds = useMemo(
    () =>
      (search.active
        ? OPTIMIZED_TOPIC_GROUPS.filter((g) => search.matchedGroups.has(g.id))
        : OPTIMIZED_TOPIC_GROUPS
      ).map((g) => g.id),
    [search],
  );

  const activeExpandedGroups = useMemo(() => {
    if (!search.active) return expandedGroups;
    return visibleGroupIds;
  }, [search.active, expandedGroups, visibleGroupIds]);

  const activeExpandedTags = useMemo(() => {
    if (!search.active) return expandedTags;
    const auto: string[] = [];
    for (const [parent, children] of Object.entries(TOPIC_TAG_CHILDREN)) {
      if (children.some((child) => search.matchedChildren.has(child))) auto.push(parent);
    }
    return [...new Set([...expandedTags, ...auto])];
  }, [search, expandedTags]);

  const layout = useMemo(
    () =>
      computeBubbleLayout({
        width: canvasWidth,
        groupIds: visibleGroupIds,
        expandedGroups: activeExpandedGroups,
        expandedTags: activeExpandedTags,
        legacyExtras,
      }),
    [canvasWidth, visibleGroupIds, activeExpandedGroups, activeExpandedTags, legacyExtras],
  );

  const nodeMap = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout.nodes]);

  function toggleExpandGroup(groupId: string) {
    setExpandedGroups((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId],
    );
  }

  function toggleExpandTag(tag: string) {
    setExpandedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  }

  function isParentSelected(groupId: string, tag: string) {
    return value.topicGroups.includes(groupId) || value.topics.includes(tag);
  }

  function isChildSelected(groupId: string, parent: string, child: string) {
    return isParentSelected(groupId, parent) || value.topics.includes(child);
  }

  return (
    <div className="space-y-3.5">
      <div className="relative">
        <input
          type="search"
          aria-label="搜索兴趣主题关键词"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索关键词查找气泡，如：保研、秋招、SRTP、四六级、数学建模…"
          className="h-10 w-full rounded-full border border-line-strong bg-raised pl-4 pr-10 text-[13.5px] text-ink outline-none transition-colors placeholder:text-ink-4 focus:border-accent focus:ring-2 focus:ring-accent-soft"
        />
        {query && (
          <button
            type="button"
            aria-label="清空主题搜索词"
            onClick={() => setQuery("")}
            className="absolute inset-y-0 right-2 my-auto grid size-7 place-items-center rounded-full text-ink-4 hover:bg-bg-sunk hover:text-ink"
          >
            ×
          </button>
        )}
      </div>

      {search.active && visibleGroupIds.length === 0 ? (
        <div className="rounded-card border border-line bg-surface-2 p-6 text-center">
          <p className="text-[13.5px] font-medium text-ink">
            没有找到与「{query.trim()}」匹配的主题气泡
          </p>
          <button
            type="button"
            onClick={() => setQuery("")}
            className="mt-3 inline-flex min-h-9 items-center rounded-full border border-line-strong bg-raised px-4 text-[13px] font-medium text-ink-2 hover:text-ink"
          >
            清空搜索词
          </button>
        </div>
      ) : (
        <div
          ref={containerRef}
          className="relative w-full overflow-hidden rounded-card border border-line bg-[radial-gradient(circle_at_18%_16%,var(--accent-softer),transparent_48%),radial-gradient(circle_at_84%_82%,var(--amber-soft),transparent_44%),var(--surface-2)]"
          style={{ height: layout.height }}
        >
          {/* Subtle color-matched tethers connecting exploded bubbles to their mother bubble */}
          <svg
            aria-hidden="true"
            width={layout.width}
            height={layout.height}
            className="pointer-events-none absolute inset-0"
          >
            {layout.edges.map((edge) => {
              const from = nodeMap.get(edge.from);
              const to = nodeMap.get(edge.to);
              if (!from || !to) return null;
              return (
                <line
                  key={`${edge.from}->${edge.to}`}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  className="topic-bubble-scope"
                  data-bubble-group={edge.groupId}
                  style={{ stroke: "var(--b-edge)" }}
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                />
              );
            })}
          </svg>

          {layout.nodes.map((node) => {
            const diameter = node.r * 2;
            const left = node.x - node.r;
            const top = node.y - node.r;

            if (node.kind === "group") {
              const group = OPTIMIZED_TOPIC_GROUPS.find((g) => g.id === node.groupId)!;
              const isExpanded = activeExpandedGroups.includes(node.groupId);
              const wholeSelected = value.topicGroups.includes(node.groupId);
              const count = groupSelectedCount(node.groupId, value);
              const matched = search.active && search.matchedGroups.has(node.groupId);

              return (
                <div
                  key={node.id}
                  data-bubble-group={node.groupId}
                  className="topic-bubble-scope topic-bubble-node absolute"
                  style={{ left, top, width: diameter, height: diameter }}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-label={`${isExpanded ? "收起" : "展开"}${group.label}子气泡`}
                    onClick={() => toggleExpandGroup(node.groupId)}
                    className={`flex size-full flex-col items-center justify-center rounded-full border-[1.5px] px-2.5 text-center shadow-[0_6px_16px_-8px_rgba(24,62,48,0.16)] transition-transform hover:scale-[1.03] active:scale-[0.98] ${
                      isExpanded ? "border-dashed" : ""
                    } ${matched ? "ring-2 ring-[var(--b-solid)] ring-offset-2 ring-offset-surface" : ""}`}
                    style={{
                      backgroundColor: wholeSelected ? "var(--b-solid)" : "var(--b-bg)",
                      borderColor: wholeSelected ? "var(--b-solid)" : "var(--b-border)",
                      color: wholeSelected ? "var(--b-solid-ink)" : "var(--b-ink)",
                    }}
                  >
                    <span aria-hidden="true" className="text-[14px] leading-none">
                      {group.icon}
                    </span>
                    <span className="mt-1 text-[13px] font-bold leading-snug sm:text-[13.5px]">
                      {group.label}
                    </span>
                    {count > 0 && (
                      <span className="mt-0.5 text-[10.5px] font-medium opacity-85">
                        {wholeSelected ? "已整组添加" : `已选 ${count} 项`}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    aria-pressed={wholeSelected}
                    aria-label={wholeSelected ? `取消添加整组${group.label}` : `添加整组${group.label}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onChange(toggleTopicGroup(value, node.groupId));
                    }}
                    className="absolute -right-0.5 -top-0.5 grid size-8 place-items-center rounded-full border-[1.5px] text-[14px] font-bold shadow-sm transition-transform hover:scale-105 active:scale-95"
                    style={{
                      backgroundColor: wholeSelected ? "var(--b-solid)" : "var(--raised)",
                      borderColor: wholeSelected ? "var(--b-solid-ink)" : "var(--b-solid)",
                      color: wholeSelected ? "var(--b-solid-ink)" : "var(--b-ink)",
                    }}
                  >
                    {wholeSelected ? "✓" : "+"}
                  </button>
                </div>
              );
            }

            if (node.kind === "tag") {
              const children = TOPIC_TAG_CHILDREN[node.label] ?? [];
              const hasChildren = children.length > 0;
              const isExpanded = activeExpandedTags.includes(node.label);
              const selected = isParentSelected(node.groupId, node.label);
              const hasSelectedChild =
                !selected && children.some((child) => value.topics.includes(child));
              const matched =
                search.active &&
                (search.matchedTags.has(node.label) ||
                  children.some((c) => search.matchedChildren.has(c)));

              return (
                <div
                  key={node.id}
                  data-bubble-group={node.groupId}
                  className="topic-bubble-scope topic-bubble-node topic-bubble-burst absolute"
                  style={{ left, top, width: diameter, height: diameter }}
                >
                  <button
                    type="button"
                    aria-expanded={hasChildren ? isExpanded : undefined}
                    aria-pressed={hasChildren ? undefined : selected}
                    aria-label={
                      hasChildren
                        ? `${isExpanded ? "收起" : "展开"}${node.label}细分气泡`
                        : selected
                          ? `取消添加${node.label}`
                          : `添加${node.label}`
                    }
                    onClick={() => {
                      if (hasChildren) {
                        toggleExpandTag(node.label);
                      } else {
                        onChange(toggleParentTopic(value, node.label));
                      }
                    }}
                    className={`relative flex size-full flex-col items-center justify-center rounded-full border-[1.5px] px-2 text-center text-[11.5px] font-semibold leading-snug text-balance shadow-[0_5px_14px_-8px_rgba(24,62,48,0.14)] transition-transform hover:scale-[1.03] active:scale-[0.98] sm:text-[12px] ${
                      isExpanded ? "border-dashed" : ""
                    } ${matched ? "ring-2 ring-[var(--b-solid)] ring-offset-2 ring-offset-surface" : ""}`}
                    style={{
                      backgroundColor: selected ? "var(--b-solid)" : "var(--b-child-bg)",
                      borderColor:
                        selected || hasSelectedChild ? "var(--b-solid)" : "var(--b-border)",
                      color: selected ? "var(--b-solid-ink)" : "var(--b-ink)",
                    }}
                  >
                    <span>{node.label}</span>
                    {hasSelectedChild && (
                      <span className="mt-0.5 text-[10px] font-medium opacity-80">已选细分</span>
                    )}
                    {!hasChildren && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-1 -top-1 grid size-7 place-items-center rounded-full border-[1.5px] text-[13px] font-bold shadow-sm"
                        style={{
                          backgroundColor: selected ? "var(--b-solid)" : "var(--raised)",
                          borderColor: selected ? "var(--b-solid-ink)" : "var(--b-solid)",
                          color: selected ? "var(--b-solid-ink)" : "var(--b-ink)",
                        }}
                      >
                        {selected ? "✓" : "+"}
                      </span>
                    )}
                  </button>

                  {hasChildren && (
                    <button
                      type="button"
                      aria-pressed={selected}
                      aria-label={selected ? `取消添加${node.label}` : `添加${node.label}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onChange(toggleParentTopic(value, node.label));
                      }}
                      className="absolute -right-1 -top-1 grid size-7 place-items-center rounded-full border-[1.5px] text-[13px] font-bold shadow-sm transition-transform hover:scale-105 active:scale-95"
                      style={{
                        backgroundColor: selected ? "var(--b-solid)" : "var(--raised)",
                        borderColor: selected ? "var(--b-solid-ink)" : "var(--b-solid)",
                        color: selected ? "var(--b-solid-ink)" : "var(--b-ink)",
                      }}
                    >
                      {selected ? "✓" : "+"}
                    </button>
                  )}
                </div>
              );
            }

            // Third-level leaf bubble
            const selected = isChildSelected(node.groupId, node.parentTag ?? "", node.label);
            const matched = search.active && search.matchedChildren.has(node.label);
            return (
              <div
                key={node.id}
                data-bubble-group={node.groupId}
                className="topic-bubble-scope topic-bubble-node topic-bubble-burst absolute"
                style={{ left, top, width: diameter, height: diameter }}
              >
                <button
                  type="button"
                  aria-pressed={selected}
                  aria-label={selected ? `取消添加${node.label}` : `添加${node.label}`}
                  onClick={() => onChange(toggleChildTopic(value, node.label))}
                  className={`relative flex size-full items-center justify-center rounded-full border px-1.5 text-center text-[11px] font-semibold leading-tight text-balance shadow-xs transition-transform hover:scale-[1.04] active:scale-[0.97] ${
                    matched ? "ring-2 ring-[var(--b-solid)] ring-offset-2 ring-offset-surface" : ""
                  }`}
                  style={{
                    backgroundColor: selected ? "var(--b-solid)" : "var(--b-child-bg)",
                    borderColor: selected ? "var(--b-solid)" : "var(--b-border)",
                    color: selected ? "var(--b-solid-ink)" : "var(--b-ink)",
                  }}
                >
                  <span>{node.label}</span>
                  <span
                    aria-hidden="true"
                    className="absolute -right-1 -top-1 grid size-6 place-items-center rounded-full border text-[12px] font-bold shadow-xs"
                    style={{
                      backgroundColor: selected ? "var(--b-solid)" : "var(--raised)",
                      borderColor: selected ? "var(--b-solid-ink)" : "var(--b-solid)",
                      color: selected ? "var(--b-solid-ink)" : "var(--b-ink)",
                    }}
                  >
                    {selected ? "✓" : "+"}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
