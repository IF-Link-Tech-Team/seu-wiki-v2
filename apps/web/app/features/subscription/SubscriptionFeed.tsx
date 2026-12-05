import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { SubscriptionItem, SubscriptionPresentation, SubscriptionProfile, SubscriptionResponse } from "@aihot/contracts/subscription";
import { columnsForGroups, defaultPresentation, groupSubscriptionDays, presentationTopicGroups, splitColumns, upcomingDeadline } from "@aihot/contracts/subscription-presentation";
import { beijingWeekday } from "@aihot/contracts/time";
import { ActivityTimes } from "../feed/ActivityTimes";
import { StarButton } from "../feed/parts";

const button =
  "inline-flex min-h-11 w-full items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-[15px] font-medium text-ink-2 transition-[transform,opacity] duration-150 hover:border-ink-4 hover:text-ink active:scale-[0.96] disabled:opacity-40 md:min-h-10 md:w-auto md:text-[13px]";

function profileSubscribedGroupIds(profile: SubscriptionProfile): string[] {
  const chosen = new Set(profile.topicGroups ?? []);
  const inferred = presentationTopicGroups
    .filter((group) =>
      group.topics.some((id) => profile.interests.includes(id)),
    )
    .map((group) => group.id);
  const fromDefault = defaultPresentation(profile).columns.flatMap((col) =>
    col.groupId ? [col.groupId] : [],
  );
  return [...new Set([...chosen, ...inferred, ...fromDefault])];
}

export function SubscriptionFeed({
  profile,
  data,
  loading,
  saving,
  query,
  onQuery,
  onPage,
  onSave,
  onEditPreferences,
}: {
  profile: SubscriptionProfile;
  data: SubscriptionResponse | null;
  loading: boolean;
  saving: boolean;
  query: string;
  onQuery: (query: string) => void;
  onPage: (page: number) => void;
  onSave: (presentation: SubscriptionPresentation) => Promise<void>;
  onEditPreferences?: () => void;
}) {
  const saved = JSON.stringify(profile.presentation ?? defaultPresentation(profile));
  const [presentation, setPresentation] = useState<SubscriptionPresentation>(() => JSON.parse(saved));
  const [settings, setSettings] = useState(false);
  const [error, setError] = useState("");
  const [unsaved, setUnsaved] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [upcomingOpen, setUpcomingOpen] = useState(true);
  const [allUpcoming, setAllUpcoming] = useState(false);
  const subscribedGroups = profileSubscribedGroupIds(profile);

  useEffect(() => {
    setPresentation(JSON.parse(saved));
    setUnsaved(false);
    setError("");
  }, [saved]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  async function persist(next: SubscriptionPresentation, preview = true) {
    if (!preview) {
      await onSave(next);
      setPresentation(next);
      setUnsaved(false);
      setError("");
      return;
    }
    setPresentation(next);
    setError("");
    setUnsaved(true);
    try {
      await onSave(next);
      setUnsaved(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : "保存显示设置失败：服务端未能写入偏好，请点击重试保存。");
      throw error;
    }
  }

  const upcoming = (data?.upcoming ?? [])
    .flatMap(({ item }) => {
      const deadline = upcomingDeadline(item.activitySchedule, now);
      return deadline ? [{ item, deadline }] : [];
    })
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline));
  const days = groupSubscriptionDays(data?.items ?? []);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-52 flex-1">
          <input
            type="search"
            aria-label="搜索订阅消息"
            className="h-10 w-full rounded-full border border-line-strong bg-raised pl-4 pr-10 text-[13.5px] text-ink outline-none transition-colors placeholder:text-ink-4 focus:border-accent focus:ring-2 focus:ring-accent-soft"
            placeholder="在你的订阅流内搜索标题、摘要、来源或主题"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              aria-label="清空订阅搜索词"
              onClick={() => onQuery("")}
              className="absolute inset-y-0 right-2 my-auto grid size-7 place-items-center rounded-full text-ink-4 hover:bg-bg-sunk hover:text-ink"
            >
              ×
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="消息显示模式"
          className="inline-flex rounded-full border border-line bg-bg-sunk p-1"
        >
          {(
            [
              ["columns", "主题分列"],
              ["timeline", "时间列表"],
            ] as const
          ).map(([view, title]) => (
            <button
              key={view}
              type="button"
              disabled={saving}
              aria-pressed={presentation.view === view}
              className={`min-h-10 rounded-full px-3.5 text-[13px] transition-[transform,opacity] duration-150 active:scale-[0.96] ${
                presentation.view === view
                  ? "bg-raised font-semibold text-accent-ink shadow-[var(--shadow-thumb)] dark:text-accent"
                  : "text-ink-3 hover:text-ink"
              }`}
              onClick={() => {
                if (view !== presentation.view) {
                  void persist({ ...presentation, view }).catch(() => {});
                }
              }}
            >
              {title}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={button}
          disabled={saving}
          onClick={() => setSettings(true)}
        >
          设置重点
        </button>
      </div>

      {unsaved && !settings && (
        <div
          role={error ? "alert" : "status"}
          className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-tile border px-4 py-3 text-[13px] ${
            error
              ? "border-hot/25 bg-hot-soft text-hot"
              : "border-line bg-surface-2 text-ink-3"
          }`}
        >
          <span className="max-w-[65ch]">{error || "正在保存显示设置…"}</span>
          {error && (
            <button
              type="button"
              className={button}
              disabled={saving}
              onClick={() => void persist(presentation).catch(() => {})}
            >
              重试保存
            </button>
          )}
        </div>
      )}

      {settings && (
        <ColumnSettings
          initial={presentation}
          subscribedGroups={subscribedGroups}
          saving={saving}
          onCancel={() => setSettings(false)}
          onSave={async (next) => {
            await persist(next, false);
            setSettings(false);
          }}
        />
      )}

      {!!upcoming.length && (
        <section
          aria-label="即将截止提醒"
          className="mb-6 rounded-card border border-[var(--paper-amber-border)] bg-[var(--paper-amber-bg)]/65 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[var(--paper-amber-ink)]">
              即将截止
              <span className="ml-2 text-[12.5px] font-normal text-ink-3">
                未来 3 天 · {upcoming.length} 条{query && " · 搜索结果"}
              </span>
            </h2>
            <button
              type="button"
              aria-expanded={upcomingOpen}
              onClick={() => setUpcomingOpen((v) => !v)}
              className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-[12.5px] font-medium text-ink-2 transition-[transform,opacity] duration-150 hover:text-ink active:scale-[0.96]"
            >
              {upcomingOpen ? "收起提醒" : "展开提醒"}
            </button>
          </div>
          {upcomingOpen && (
            <>
              <div className="mt-3.5 grid grid-cols-1 items-start gap-3 md:grid-cols-2 lg:grid-cols-3">
                {(allUpcoming ? upcoming : upcoming.slice(0, 6)).map(({ item, deadline }) => (
                  <SubscriptionCard
                    key={item.id}
                    item={item}
                    deadline={deadline}
                    now={now}
                    headingLevel="h3"
                  />
                ))}
              </div>
              {upcoming.length > 6 && (
                <button
                  type="button"
                  aria-expanded={allUpcoming}
                  className={button + " mt-3"}
                  onClick={() => setAllUpcoming(!allUpcoming)}
                >
                  {allUpcoming ? "收起其余" : `展开其余 ${upcoming.length - 6} 条`}
                </button>
              )}
            </>
          )}
        </section>
      )}

      {!data && loading && (
        <div
          role="status"
          className="card p-8 text-center text-[13.5px] text-ink-3"
        >
          正在载入你的专属校园订阅流…
        </div>
      )}

      {data && (
        <>
          <div className="mb-4 flex min-h-6 flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-3">
            <p>
              全部日期{data.from && data.to && ` · ${data.from} 至 ${data.to}`}
            </p>
            <span role="status" aria-live="polite" className="text-ink-4">
              {loading ? "正在同步最新消息…" : ""}
            </span>
          </div>

          {!days.length && (
            <div className="card p-8 text-center">
              <h2 className="text-[16px] font-semibold text-ink">
                {query ? `未匹配「${query}」` : "暂无匹配通知"}
              </h2>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                {query && (
                  <button type="button" className={button} onClick={() => onQuery("")}>
                    清空搜索
                  </button>
                )}
                {onEditPreferences && (
                  <button
                    type="button"
                    onClick={onEditPreferences}
                    className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast transition-[transform,opacity] duration-150 hover:opacity-88 active:scale-[0.96]"
                  >
                    调整偏好
                  </button>
                )}
              </div>
            </div>
          )}

          <div
            className={`space-y-8 transition-opacity ${loading ? "opacity-75" : "opacity-100"}`}
            aria-busy={loading}
          >
            {days.map(({ day, items }) => (
              <section key={day} aria-label={day + "的订阅消息"}>
                <h2 className="mb-3 flex flex-wrap items-baseline gap-2 text-[17px] font-semibold text-ink">
                  <time dateTime={day}>
                    {day.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1年$2月$3日")}
                  </time>
                  <span className="text-[12.5px] font-normal text-ink-3">
                    {beijingWeekday(day)} · {data.dayCounts?.[day] ?? items.length} 条
                  </span>
                </h2>
                {presentation.view === "columns" ? (
                  <TopicSections items={items} presentation={presentation} />
                ) : (
                  <div data-reveal-group="" className="space-y-3">
                    {items.map((item) => (
                      <div key={item.id} data-reveal="">
                        <SubscriptionCard item={item} headingLevel="h3" />
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>

          <nav
            aria-label="订阅分页"
            className="mt-7 flex items-center justify-between border-t border-line pt-5"
          >
            <button
              type="button"
              className={button}
              disabled={loading || data.page <= 1}
              onClick={() => onPage(data.page - 1)}
            >
              查看上页
            </button>
            <span aria-live="polite" className="text-[13px] text-ink-3">
              {data.page} / {data.pageCount}
            </span>
            <button
              type="button"
              className={button}
              disabled={loading || data.page >= data.pageCount}
              onClick={() => onPage(data.page + 1)}
            >
              查看下页
            </button>
          </nav>
        </>
      )}
    </>
  );
}

function TopicSections({
  items,
  presentation,
}: {
  items: SubscriptionItem[];
  presentation: SubscriptionPresentation;
}) {
  const [first, second, other] = splitColumns(items, presentation);
  const topics = [
    { column: presentation.columns[0], items: first, slot: 0 },
    { column: presentation.columns[1], items: second, slot: 1 },
  ].filter(({ column }) => column.topics.length > 0);
  const populated = topics.filter((topic) => topic.items.length > 0);
  const empty = topics.filter((topic) => topic.items.length === 0);

  return (
    <div className="@container/day space-y-3">
      {empty.length > 0 && (
        <ul
          aria-label="暂无更新的重点主题"
          className="flex flex-wrap gap-x-4 gap-y-1 rounded-tile bg-bg-sunk/60 px-3.5 py-2 text-[12.5px] text-ink-3"
        >
          {empty.map(({ column, slot }) => (
            <li key={slot}>
              <span className="font-medium text-ink-2">{column.name}</span> · 暂无更新
            </li>
          ))}
        </ul>
      )}
      {populated.length > 0 && (
        <div
          className={
            populated.length > 1 ? "grid grid-cols-1 items-start gap-3 md:grid-cols-2" : ""
          }
        >
          {populated.map(({ column, items, slot }) => (
            <TopicSection
              key={`${slot}:${column.groupId ?? column.topics.join(",")}`}
              name={column.name}
              items={items}
            />
          ))}
        </div>
      )}
      {other.length > 0 && <TopicSection name="其他订阅" items={other} other />}
    </div>
  );
}

const topicPreviewLimit = 6;

function TopicSection({
  name,
  items,
  other = false,
}: {
  name: string;
  items: SubscriptionItem[];
  other?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, topicPreviewLimit);
  return (
    <section
      className="@container/topic min-w-0 overflow-hidden rounded-card border border-line bg-surface-2/70"
      aria-label={name}
    >
      <div
        className={`flex items-center justify-between gap-2 border-b border-line-soft px-4 py-2.5 ${
          other ? "bg-bg-sunk/80 text-ink-2" : "bg-surface-2 text-ink"
        }`}
      >
        <h3 className="min-w-0 break-words text-[14px] font-semibold">{name}</h3>
        <span className="shrink-0 rounded-full bg-surface/85 px-2.5 py-0.5 text-[12px] font-medium text-ink-2">
          {items.length} 条
        </span>
      </div>
      <div className="p-3">
        <div
          data-reveal-group=""
          className={`grid grid-cols-1 items-start gap-3 ${visible.length > 1 ? "md:grid-cols-2" : ""} ${visible.length > 2 ? "lg:grid-cols-3" : ""}`}
        >
          {visible.map((item) => (
            <div key={item.id} data-reveal="">
              <SubscriptionCard item={item} headingLevel="h4" />
            </div>
          ))}
        </div>
        {items.length > topicPreviewLimit && (
          <button
            type="button"
            className={button + " mt-3 w-full"}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "收起列表" : `展开其余 ${items.length - topicPreviewLimit} 条`}
          </button>
        )}
      </div>
    </section>
  );
}

function SubscriptionCard({
  item,
  deadline,
  now,
  headingLevel = "h4",
}: {
  item: SubscriptionItem;
  deadline?: string;
  now?: number;
  headingLevel?: "h3" | "h4";
}) {
  const [expanded, setExpanded] = useState(false);
  const remaining =
    deadline && now ? Math.max(1, Math.ceil((Date.parse(deadline) - now) / 60000)) : null;
  const longSummary = (item.summary?.length ?? 0) > 44;
  const Heading = headingLevel;

  return (
    <article className="card card-hover min-w-0 p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[12px] leading-5 text-ink-3">
          {item.source.replace(/（本地快照）$/, "")}
        </p>
        <StarButton
          item={{
            ...item,
            source: { name: item.source },
            publishedAtPrecision: item.publishedAtPrecision ?? "unknown",
            score: item.score ?? null,
            selected: item.selected ?? false,
          }}
        />
      </div>
      <Heading className="mt-1.5 break-words text-[15.5px] font-semibold leading-snug text-ink">
        <Link to={"/items/" + item.id} className="transition-colors hover:text-accent">
          {item.title}
        </Link>
      </Heading>
      {item.summary && (
        <div className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
          <p className={expanded ? "break-words" : "line-clamp-2 break-words"}>{item.summary}</p>
          {longSummary && (
            <button
              type="button"
              className="-mx-2 mt-1 inline-flex min-h-11 items-center rounded-mark px-2 text-[12px] font-medium text-ink-3 transition-[transform,opacity] duration-150 hover:bg-bg-sunk hover:text-accent active:scale-[0.96]"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "收起摘要" : "展开摘要"}
            </button>
          )}
        </div>
      )}
      {remaining !== null && (
        <p className="mt-2.5 text-[12px] font-semibold text-accent-ink dark:text-accent">
          {remaining >= 1440
            ? `距截止约 ${Math.ceil(remaining / 1440)} 天`
            : remaining >= 60
              ? `距截止约 ${Math.ceil(remaining / 60)} 小时`
              : `距截止 ${remaining} 分钟`}
        </p>
      )}
      {item.activitySchedule && (
        <div className="mt-3">
          <ActivityTimes schedule={item.activitySchedule} />
        </div>
      )}
      {!!item.annotation.topics.length && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {item.annotation.topics.slice(0, 3).map((topic) => (
            <span
              key={topic}
              className="rounded-mark bg-accent-softer px-2 py-0.5 text-[11.5px] font-medium text-accent-ink dark:text-accent"
            >
              {topic}
            </span>
          ))}
        </div>
      )}
    </article>
  );
}

function ColumnSettings({
  initial,
  subscribedGroups = [],
  saving,
  onSave,
  onCancel,
}: {
  initial: SubscriptionPresentation;
  subscribedGroups?: string[];
  saving: boolean;
  onSave: (value: SubscriptionPresentation) => Promise<void>;
  onCancel: () => void;
}) {
  const [selected, setSelected] = useState(() =>
    initial.columns.flatMap((column) => (column.groupId ? [column.groupId] : [])),
  );
  const [edited, setEdited] = useState(false);
  const [error, setError] = useState("");
  const legacyColumns = initial.columns.filter(
    (column) => !column.groupId && column.topics.length > 0,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const subscribedSet = new Set(subscribedGroups);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.showModal();
    return () => {
      dialog.current?.close();
      document.body.style.overflow = overflow;
      previous?.focus({ preventScroll: true });
    };
  }, []);

  function toggleGroup(id: string) {
    setEdited(true);
    setError("");
    setSelected((current) => {
      if (current.includes(id)) return current.filter((value) => value !== id);
      return current.length < 2 ? [...current, id] : current;
    });
  }

  const orderedGroups =
    subscribedGroups.length > 0
      ? [
          ...presentationTopicGroups.filter((g) => subscribedSet.has(g.id)),
          ...presentationTopicGroups.filter((g) => !subscribedSet.has(g.id)),
        ]
      : presentationTopicGroups;

  const hasUnsubscribedSelection =
    subscribedGroups.length > 0 && selected.some((id) => !subscribedSet.has(id));

  return (
    <dialog
      ref={dialog}
      aria-labelledby="column-settings-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onCancel();
      }}
      onClick={(event) => {
        if (!saving && event.target === dialog.current) onCancel();
      }}
      className="m-auto w-[calc(100%-32px)] max-w-3xl overflow-hidden rounded-sheet border border-line bg-surface p-0 text-ink shadow-[var(--shadow-pop)] backdrop:bg-black/45 backdrop:backdrop-blur-xs"
      style={{ maxHeight: "85dvh" }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (saving) return;
          if (!edited) {
            onCancel();
            return;
          }
          void onSave({ ...initial, columns: columnsForGroups(selected) }).catch((error) =>
            setError(error instanceof Error ? error.message : "保存重点主题失败：服务端未能写入分栏配置，请检查网络后点击保存设置重试。"),
          );
        }}
      >
        <div className="border-b border-line p-5">
          <h2 id="column-settings-title" className="text-[17px] font-semibold text-ink">
            设置重点主题
          </h2>
        </div>
        <div className="max-h-[55dvh] overflow-y-auto p-5">
          <fieldset disabled={saving}>
            <legend className="mb-3 text-[13.5px] font-semibold text-ink-2">
              已选 {selected.length} / 2
            </legend>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
              {orderedGroups.map((group) => {
                const order = selected.indexOf(group.id);
                const isSubscribed = subscribedSet.has(group.id);
                return (
                  <button
                    key={group.id}
                    type="button"
                    aria-label={group.label}
                    aria-pressed={order >= 0}
                    disabled={order < 0 && selected.length === 2}
                    onClick={() => toggleGroup(group.id)}
                    className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-card border px-3 py-2 text-[13.5px] transition-colors disabled:opacity-45 ${
                      order >= 0
                        ? "border-accent bg-accent-soft font-semibold text-accent-ink dark:text-accent"
                        : "border-line bg-surface-2 text-ink-2 hover:border-line-strong hover:bg-raised"
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <span aria-hidden="true">{group.icon}</span>
                      <span>{group.label}</span>
                    </span>
                    {subscribedGroups.length > 0 && (
                      <span className="text-[11px] font-normal text-ink-4">
                        {order >= 0
                          ? `第 ${order + 1} 栏`
                          : isSubscribed
                            ? "已订阅"
                            : "尚未订阅"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {hasUnsubscribedSelection && (
            <p className="mt-3 rounded-tile border border-[var(--paper-amber-border)] bg-[var(--paper-amber-bg)] px-3.5 py-2 text-[12.5px] text-[var(--paper-amber-ink)]">
              提示：你选中了尚未订阅的方向，若订阅流内无相关消息，该分栏会显示“暂无更新”。
            </p>
          )}

          {selected.length === 2 && (
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-tile bg-surface-2 px-3.5 py-2.5">
              <p aria-live="polite" className="text-[13px] font-medium text-ink-2">
                {selected
                  .map((id) => presentationTopicGroups.find((group) => group.id === id)?.label)
                  .join(" → ")}
              </p>
              <button
                type="button"
                className={button}
                disabled={saving}
                onClick={() => {
                  setEdited(true);
                  setSelected((value) => [...value].reverse());
                }}
              >
                交换顺序
              </button>
            </div>
          )}

          {!edited && legacyColumns.length > 0 && (
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-ink-3">
              <p>
                当前自定义栏目为「{legacyColumns.map((column) => column.name).join("、")}
                」。选大主题并保存后会替换这些栏目。
              </p>
              <button
                type="button"
                className={button}
                disabled={saving}
                onClick={() => {
                  setEdited(true);
                  setSelected([]);
                }}
              >
                清空重点
              </button>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="mt-4 max-w-[65ch] rounded-tile border border-hot/25 bg-hot-soft px-4 py-3 text-[13px] text-hot"
            >
              {error}
            </p>
          )}
        </div>
        <div className="flex flex-col-reverse gap-2.5 border-t border-line bg-surface-2 px-5 py-4 md:flex-row md:justify-end">
          <button type="button" className={button} disabled={saving} onClick={onCancel}>
            取消设置
          </button>
          <button
            type="submit"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-accent px-5 text-[16px] font-semibold text-accent-contrast transition-[transform,opacity] duration-150 hover:opacity-88 active:scale-[0.96] disabled:opacity-40 md:min-h-10 md:w-auto md:text-[13.5px]"
            disabled={saving}
          >
            {saving ? "保存中…" : "保存设置"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
