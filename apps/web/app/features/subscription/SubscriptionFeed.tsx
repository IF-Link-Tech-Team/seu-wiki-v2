import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { SubscriptionItem, SubscriptionPresentation, SubscriptionProfile, SubscriptionResponse } from "@aihot/contracts/subscription";
import { columnsForGroups, defaultPresentation, groupSubscriptionDays, presentationTopicGroups, splitColumns, upcomingDeadline } from "@aihot/contracts/subscription-presentation";
import { beijingWeekday } from "@aihot/contracts/time";
import { ActivityTimes } from "../feed/ActivityTimes";
import { StarButton } from "../feed/parts";

const button = "rounded-xl border border-line px-3 py-2 text-sm hover:bg-bg-sunk disabled:opacity-40";

export function SubscriptionFeed({ profile, data, loading, saving, query, onQuery, onPage, onSave }: {
  profile: SubscriptionProfile; data: SubscriptionResponse | null; loading: boolean; saving: boolean;
  query: string; onQuery: (query: string) => void; onPage: (page: number) => void;
  onSave: (presentation: SubscriptionPresentation) => Promise<void>;
}) {
  const saved = JSON.stringify(profile.presentation ?? defaultPresentation(profile));
  const [presentation, setPresentation] = useState<SubscriptionPresentation>(() => JSON.parse(saved));
  const [settings, setSettings] = useState(false);
  const [error, setError] = useState("");
  const [unsaved, setUnsaved] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [allUpcoming, setAllUpcoming] = useState(false);
  useEffect(() => { setPresentation(JSON.parse(saved)); setUnsaved(false); setError(""); }, [saved]);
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
    try { await onSave(next); setUnsaved(false); }
    catch (error) { setError(error instanceof Error ? error.message : "设置未能保存，请重试。"); throw error; }
  }
  const upcoming = (data?.upcoming ?? []).flatMap(({ item }) => {
    const deadline = upcomingDeadline(item.activitySchedule, now);
    return deadline ? [{ item, deadline }] : [];
  }).sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline));
  const days = groupSubscriptionDays(data?.items ?? []);
  return <>
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <input aria-label="搜索订阅消息" className="min-w-48 flex-1 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm" placeholder="搜索标题、摘要、来源或主题" value={query} onChange={e => onQuery(e.target.value)} />
      <div role="group" aria-label="消息显示模式" className="inline-flex rounded-xl border border-line bg-surface p-1">
        {([['columns', '主题分列'], ['timeline', '时间列表']] as const).map(([view, title]) => <button key={view} type="button" disabled={saving} aria-pressed={presentation.view === view}
          className={`rounded-lg px-3 py-1.5 text-sm ${presentation.view === view ? "bg-accent-softer font-semibold text-accent-ink" : "text-ink-3 hover:bg-bg-sunk"}`}
          onClick={() => { if (view !== presentation.view) void persist({ ...presentation, view }).catch(() => {}); }}>{title}</button>)}
      </div>
      <button type="button" className={button} disabled={saving} onClick={() => setSettings(true)}>设置重点主题</button>
    </div>
    {unsaved && !settings && <div role={error ? "alert" : "status"} className="mb-4 rounded-xl border border-line p-3 text-sm">
      {error || "正在保存显示设置…"}{error && <button className={button + " ml-3"} disabled={saving} onClick={() => void persist(presentation).catch(() => {})}>重试保存</button>}
    </div>}
    {settings && <ColumnSettings initial={presentation} saving={saving} onCancel={() => setSettings(false)} onSave={async next => { await persist(next, false); setSettings(false); }} />}
    {loading && <p role="status" className="mb-4 text-sm text-ink-3">正在更新消息…</p>}
    {!!upcoming.length && <details open className="mb-7 rounded-2xl border border-accent/20 bg-accent-softer/40 p-4">
      <summary className="cursor-pointer font-semibold text-accent-ink">即将截止 <span className="ml-2 text-sm font-normal text-ink-3">未来 3 天 · {upcoming.length} 条{query && " · 搜索结果"}</span></summary>
      <div className="mt-4 grid grid-cols-1 items-start gap-3 xl:grid-cols-3">
        {(allUpcoming ? upcoming : upcoming.slice(0, 6)).map(({ item, deadline }) => <SubscriptionCard key={item.id} item={item} deadline={deadline} now={now} />)}
      </div>
      {upcoming.length > 6 && <button className={button + " mt-3"} onClick={() => setAllUpcoming(!allUpcoming)}>{allUpcoming ? "收起其余提醒" : `展开其余 ${upcoming.length - 6} 条提醒`}</button>}
    </details>}
    {data && <>
      <p className="mb-5 text-xs text-ink-3">全部日期{data.from && data.to && ` · ${data.from} 至 ${data.to}`}</p>
      {!days.length && <div className="rounded-2xl border border-line p-8 text-center"><h2 className="font-medium">暂时没有相关消息</h2><p className="mt-2 text-sm text-ink-3">试试其他搜索词，或在订阅偏好中添加更多兴趣。</p></div>}
      <div className="space-y-8" aria-busy={loading}>
        {days.map(({ day, items }) => {
          return <section key={day} aria-label={day + "的订阅消息"}>
            <h2 className="mb-3 flex flex-wrap items-baseline gap-2 text-lg font-semibold"><time dateTime={day}>{day.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1年$2月$3日")}</time><span className="text-xs font-normal text-ink-3">{beijingWeekday(day)} · {data.dayCounts?.[day] ?? items.length} 条</span></h2>
            {presentation.view === "columns"
              ? <TopicSections items={items} presentation={presentation} />
              : <div className="space-y-3 border-l border-accent/20 pl-4">{items.map(item => <SubscriptionCard key={item.id} item={item} />)}</div>}
          </section>;
        })}
      </div>
      <div className="mt-7 flex items-center justify-between border-t border-line pt-5"><button className={button} disabled={loading || data.page <= 1} onClick={() => onPage(data.page - 1)}>上一页</button><span className="text-sm text-ink-3">{data.page} / {data.pageCount}</span><button className={button} disabled={loading || data.page >= data.pageCount} onClick={() => onPage(data.page + 1)}>下一页</button></div>
    </>}
  </>;
}

function TopicSections({ items, presentation }: { items: SubscriptionItem[]; presentation: SubscriptionPresentation }) {
  const [first, second, other] = splitColumns(items, presentation);
  const topics = [
    { column: presentation.columns[0], items: first, slot: 0 },
    { column: presentation.columns[1], items: second, slot: 1 },
  ].filter(({ column }) => column.topics.length > 0);
  const populated = topics.filter(topic => topic.items.length > 0);
  const empty = topics.filter(topic => topic.items.length === 0);

  return <div className="@container/day space-y-3">
    {empty.length > 0 && <ul aria-label="暂无更新的重点主题" className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-bg-sunk/50 px-3 py-2 text-xs text-ink-3">
      {empty.map(({ column, slot }) => <li key={slot}><span className="font-medium text-ink-2">{column.name}</span> · 暂无更新</li>)}
    </ul>}
    {populated.length > 0 && <div className={populated.length > 1 ? "grid items-start gap-3 @min-[760px]/day:grid-cols-2" : ""}>
      {populated.map(({ column, items, slot }) => <TopicSection
        key={`${slot}:${column.groupId ?? column.topics.join(",")}`} name={column.name} items={items} />)}
    </div>}
    {other.length > 0 && <TopicSection name="其他订阅" items={other} other />}
  </div>;
}

const topicPreviewLimit = 6;

function TopicSection({ name, items, other = false }: { name: string; items: SubscriptionItem[]; other?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, topicPreviewLimit);
  return <section className="@container/topic min-w-0 overflow-hidden rounded-2xl border border-line bg-bg-sunk/30" aria-label={name}>
    <div className={`flex items-center justify-between gap-2 px-4 py-2.5 ${other ? "bg-bg-sunk text-ink-2" : "bg-accent-softer text-accent-ink"}`}>
      <h3 className="min-w-0 break-words font-semibold">{name}</h3>
      <span className="shrink-0 rounded-full bg-surface/80 px-2 py-0.5 text-xs">{items.length} 条</span>
    </div>
    <div className="p-3">
      <div className={`grid items-start gap-3 ${visible.length > 1 ? "@min-[580px]/topic:grid-cols-2" : ""} ${visible.length > 2 ? "@min-[840px]/topic:grid-cols-3" : ""}`}>
        {visible.map(item => <SubscriptionCard key={item.id} item={item} />)}
      </div>
      {items.length > topicPreviewLimit && <button type="button" className={button + " mt-3 w-full"} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? "收起更多消息" : `展开其余 ${items.length - topicPreviewLimit} 条消息`}
      </button>}
    </div>
  </section>;
}

function SubscriptionCard({ item, deadline, now }: { item: SubscriptionItem; deadline?: string; now?: number }) {
  const [expanded, setExpanded] = useState(false);
  const remaining = deadline && now ? Math.max(1, Math.ceil((Date.parse(deadline) - now) / 60000)) : null;
  return <article className="min-w-0 rounded-xl border border-line bg-surface p-4 transition-colors hover:border-accent/30">
    <div className="flex items-start justify-between gap-2"><p className="min-w-0 text-xs leading-5 text-ink-3">{item.source.replace(/（本地快照）$/, "")}</p><StarButton item={{ ...item, source: { name: item.source }, publishedAtPrecision: item.publishedAtPrecision ?? "unknown", score: item.score ?? null, selected: item.selected ?? false }} /></div>
    <h3 className="mt-1.5 break-words text-base font-semibold leading-6"><Link to={"/items/" + item.id} target="_blank" rel="noreferrer" className="hover:text-accent">{item.title}</Link></h3>
    {item.summary && <div className="mt-2 text-sm leading-6 text-ink-2"><p className={expanded ? "break-words" : "line-clamp-2 break-words"}>{item.summary}</p><button className="mt-1 text-xs text-ink-3 hover:text-accent" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "收起摘要" : "展开摘要"}</button></div>}
    {remaining !== null && <p className="mt-3 text-xs font-semibold text-accent-ink">{remaining >= 1440 ? `距截止约 ${Math.ceil(remaining / 1440)} 天` : remaining >= 60 ? `距截止约 ${Math.ceil(remaining / 60)} 小时` : `距截止 ${remaining} 分钟`}</p>}
    {item.activitySchedule && <div className="mt-3"><ActivityTimes schedule={item.activitySchedule} /></div>}
    {!!item.annotation.topics.length && <div className="mt-3 flex flex-wrap gap-1.5">{item.annotation.topics.slice(0, 3).map(topic => <span key={topic} className="rounded-md bg-accent-softer px-2 py-0.5 text-[11px] text-accent-ink">{topic}</span>)}</div>}
  </article>;
}

function ColumnSettings({ initial, saving, onSave, onCancel }: { initial: SubscriptionPresentation; saving: boolean; onSave: (value: SubscriptionPresentation) => Promise<void>; onCancel: () => void }) {
  const [selected, setSelected] = useState(() => initial.columns.flatMap(column => column.groupId ? [column.groupId] : []));
  const [edited, setEdited] = useState(false);
  const [error, setError] = useState("");
  const legacyColumns = initial.columns.filter(column => !column.groupId && column.topics.length > 0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.showModal();
    return () => { dialog.current?.close(); document.body.style.overflow = overflow; previous?.focus({ preventScroll: true }); };
  }, []);
  function toggleGroup(id: string) {
    setEdited(true);
    setError("");
    setSelected(current => {
      if (current.includes(id)) return current.filter(value => value !== id);
      return current.length < 2 ? [...current, id] : current;
    });
  }

  return <dialog ref={dialog} aria-labelledby="column-settings-title" onCancel={event => { event.preventDefault(); if (!saving) onCancel(); }} className="m-auto w-[calc(100%-32px)] max-w-3xl rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/45" style={{ width: "calc(100% - 32px)", maxHeight: "85dvh" }}>
    <form onSubmit={event => {
      event.preventDefault();
      if (saving) return;
      if (!edited) { onCancel(); return; }
      void onSave({ ...initial, columns: columnsForGroups(selected) })
        .catch(error => setError(error instanceof Error ? error.message : "保存失败，请重试。"));
    }}>
      <div className="border-b border-line p-5">
        <h2 id="column-settings-title" className="text-lg font-semibold">设置重点主题</h2>
        <p className="mt-2 text-sm text-ink-3">最多选两个方向，优先展示已订阅的相关消息。</p>
      </div>
      <div className="p-5">
        <fieldset disabled={saving}>
          <legend className="mb-3 text-sm font-medium">已选 {selected.length} / 2</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {presentationTopicGroups.map(group => {
              const order = selected.indexOf(group.id);
              return <button key={group.id} type="button" aria-label={group.label} aria-pressed={order >= 0}
                disabled={order < 0 && selected.length === 2} onClick={() => toggleGroup(group.id)}
                className={`flex min-h-12 items-center justify-center gap-2 rounded-2xl border px-2 py-2 text-sm disabled:opacity-45 ${order >= 0 ? "border-accent/40 bg-accent-softer font-medium text-accent-ink" : "border-line hover:bg-bg-sunk"}`}>
                <span aria-hidden="true">{group.icon}</span>{group.label}
              </button>;
            })}
          </div>
        </fieldset>
        {selected.length === 2 && <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-ink-3">{selected.map(id => presentationTopicGroups.find(group => group.id === id)?.label).join(" → ")}</p>
          <button type="button" className={button} disabled={saving} onClick={() => {
            setEdited(true);
            setSelected(value => [...value].reverse());
          }}>交换顺序</button>
        </div>}
        {!edited && legacyColumns.length > 0 && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-3">
          <p>当前自定义栏目为「{legacyColumns.map(column => column.name).join("、")}」。选大主题并保存后会替换这些栏目。</p>
          <button type="button" className={button} disabled={saving} onClick={() => { setEdited(true); setSelected([]); }}>清空重点设置</button>
        </div>}
        {error && <p role="alert" className="mt-4 text-sm">{error}</p>}
      </div>
      <div className="flex justify-end gap-3 border-t border-line p-4"><button type="button" className={button} disabled={saving} onClick={onCancel}>取消</button><button type="submit" className="rounded-xl bg-accent px-5 py-2 text-sm font-semibold text-white disabled:opacity-40" disabled={saving}>{saving ? "正在保存…" : "保存设置"}</button></div>
    </form>
  </dialog>;
}
