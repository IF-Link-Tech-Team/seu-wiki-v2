import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { buttonClass } from "../../components/ui/Controls";
import { Presence } from "../../components/ui/Presence";
import { exportBundle, importBundle, removeStar, useStarred, type ImportReport } from "../../lib/local-state";
import { fullDateTime, monthDayTime, publishedDateTime, shortSourceName } from "../../lib/format";
import { IconBookmark, IconClose, IconDownload, IconExternal } from "../../components/icons";

interface ForumBookmarkItem {
  id: string;
  target: {
    id: string;
    title: string | null;
    excerpt?: string;
    created_at?: string | null;
    likes_count?: number;
    comments_count?: number;
    author?: { display_name?: string | null; username?: string | null } | null;
  } | null;
}

function reportText(r: ImportReport): string {
  const parts = [`新增收藏 ${r.starredAdded} 条`, `已读记录 ${r.readAdded} 条`];
  if (r.starredSkipped || r.readSkipped) parts.push(`超出上限或格式不对而跳过 ${r.starredSkipped + r.readSkipped} 条`);
  if (r.themeApplied) parts.push("已沿用导入的主题");
  if (r.readFailed) parts.push("已读记录没能保存（浏览器存储已满或不可用）");
  return parts.join("，");
}

export function StarredPanel({ forumBase, isSignedIn }: { forumBase: string; isSignedIn: boolean }) {
  const starred = useStarred();
  const [mounted, setMounted] = useState(false);
  const [availability, setAvailability] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [forumState, setForumState] = useState<
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "unauthorized" }
    | { kind: "error" }
    | { kind: "ok"; items: ForumBookmarkItem[] }
  >({ kind: "idle" });
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => setMounted(true), []);

  const starredIds = starred.map((s) => s.id).join(",");
  useEffect(() => {
    if (!mounted || !starredIds) return;
    const controller = new AbortController();
    fetch(`/api/site/items/availability?ids=${encodeURIComponent(starredIds)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : {}))
      .then((data) => {
        if (!controller.signal.aborted) setAvailability(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [mounted, starredIds]);

  useEffect(() => {
    if (!mounted || !isSignedIn) return;
    let cancelled = false;
    setForumState({ kind: "loading" });
    fetch(`${forumBase}/api/bookmarks?limit=20`, { credentials: "include", headers: { accept: "application/json" } })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 401) return setForumState({ kind: "unauthorized" });
        if (!res.ok) return setForumState({ kind: "error" });
        const data = (await res.json()) as { bookmarks?: ForumBookmarkItem[] };
        setForumState({ kind: "ok", items: (data.bookmarks ?? []).filter((b) => b.target) });
      })
      .catch(() => {
        if (!cancelled) setForumState({ kind: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [mounted, isSignedIn, forumBase]);

  const doExport = () => {
    const blob = new Blob([JSON.stringify(exportBundle(), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `aihot-local-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const report = importBundle(await file.text());
      setNotice({ kind: report.readFailed ? "error" : "ok", text: `导入完成：${reportText(report)}` });
    } catch (e) {
      setNotice({ kind: "error", text: e instanceof Error ? e.message : "导入备份失败：文件格式不兼容，请检查 JSON 备份文件后重试。" });
    }
  };

  const action = "inline-flex min-h-11 items-center rounded-full px-3 text-[12.5px] font-medium text-ink-3 transition-[transform,opacity] duration-150 hover:bg-bg-sunk hover:text-accent active:scale-[0.96]";

  return (
    <div className="space-y-6">
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-ink">资讯收藏</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => fileRef.current?.click()} className={action}>
              导入备份
            </button>
            {mounted && starred.length > 0 && (
              <button type="button" onClick={doExport} className={`${action} gap-1`}>
                <IconDownload size={13} /> 导出备份
              </button>
            )}
            <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => doImport(e.target.files?.[0])} />
          </div>
        </div>

        <Presence show={!!notice} enter="anim-notice-in" exit="anim-fade-out" duration={160}>
          <div
            role={notice?.kind === "error" ? "alert" : "status"}
            className={`mt-3 flex items-start justify-between gap-3 rounded-tile border px-4 py-3 text-[13px] ${notice?.kind === "ok" ? "border-accent/25 bg-accent-soft text-accent-ink dark:text-accent" : "border-hot/25 bg-hot-soft text-hot"}`}
          >
            <span className="max-w-[65ch]">{notice?.text}</span>
            <button type="button" aria-label="关闭" onClick={() => setNotice(null)} className="shrink-0 opacity-70 hover:opacity-100">
              <IconClose size={14} />
            </button>
          </div>
        </Presence>

        {!mounted ? null : starred.length === 0 ? (
          <div className="mt-3 flex flex-col items-center rounded-card border border-dashed border-line-strong px-6 py-10 text-center">
            <IconBookmark size={20} className="text-ink-4" />
            <p className="mt-3 text-[13.5px] font-medium text-ink-2">暂无收藏资讯</p>
            <Link to="/" className={`mt-4 ${buttonClass("secondary")}`}>
              浏览广场
            </Link>
          </div>
        ) : (
          <ul className="mt-3 space-y-2.5">
            {starred.map((s) => {
              const status = availability[s.id];
              const unavailable = status === "unavailable";
              return (
                <li key={s.id} className={`card relative px-4 py-3.5 ${unavailable ? "opacity-70" : "card-hover"}`}>
                  <div className="flex items-center gap-2 text-[12.5px] text-ink-4">
                    <span className="min-w-0 truncate text-ink-3">{shortSourceName(s.sourceName)}</span>
                    {s.publishedAt && <span className="num shrink-0">· {publishedDateTime(s.publishedAt, s.publishedAtPrecision)}</span>}
                    <span className="ml-auto hidden shrink-0 md:inline">
                      收藏于 <span className="num">{fullDateTime(s.savedAt)}</span>
                    </span>
                    <button
                      type="button"
                      aria-label="取消收藏"
                      title="取消收藏"
                      onClick={() => removeStar(s.id)}
                      className="relative z-10 -my-1 ml-auto grid size-7 shrink-0 place-items-center rounded-full text-ink-4 transition-colors hover:bg-bg-sunk hover:text-ink md:ml-0"
                    >
                      <IconClose size={14} />
                    </button>
                  </div>
                  <h3 className="mt-1.5 text-[15px] font-semibold leading-[1.55] text-ink">
                    {unavailable ? (
                      s.title
                    ) : (
                      <Link to={`/items/${s.id}`} className="transition-colors after:absolute after:inset-0 after:content-[''] hover:text-accent">
                        {s.title}
                      </Link>
                    )}
                  </h3>
                  {s.summary && <p className="mt-1 line-clamp-2 text-[13.5px] leading-[1.7] text-ink-3">{s.summary}</p>}
                  {unavailable && <p className="mt-2 text-[12.5px] text-hot">这条内容已不再公开，收藏会保留直到你手动移除。</p>}
                  {status === "summary-only" && <p className="mt-2 text-[12.5px] text-amber-ink">应来源方要求，这条内容现在只提供摘要。</p>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="border-t border-line-soft pt-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-ink">论坛帖子收藏</h2>
          <a href={forumBase} className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-[12.5px] font-medium text-ink-3 hover:text-accent">
            打开论坛 <IconExternal size={13} />
          </a>
        </div>

        {!isSignedIn ? (
          <p className="mt-3 rounded-tile border border-line bg-surface px-4 py-3 text-[13px] text-ink-3">登录后同步查看论坛收藏。</p>
        ) : forumState.kind === "loading" || forumState.kind === "idle" ? (
          <p className="mt-3 text-[13px] text-ink-4">正在加载论坛收藏…</p>
        ) : forumState.kind === "unauthorized" ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-tile border border-line bg-surface px-4 py-3 text-[13px] text-ink-3">
            <span className="max-w-[65ch]">论坛会话尚未同步，打开论坛确认登录即可加载收藏。</span>
            <a href={forumBase} className="font-medium text-accent hover:underline">
              同步登录 →
            </a>
          </div>
        ) : forumState.kind === "error" ? (
          <p role="alert" className="mt-3 max-w-[65ch] rounded-tile border border-hot/25 bg-hot-soft px-4 py-3 text-[13px] text-hot">
            论坛收藏加载失败：论坛接口暂时无响应，请刷新页面重试或直接打开论坛查看。
          </p>
        ) : forumState.items.length === 0 ? (
          <div className="mt-3 flex flex-col items-center rounded-tile border border-dashed border-line-strong px-4 py-6 text-center">
            <p className="text-[13px] text-ink-3">暂无收藏帖子</p>
            <a href={forumBase} className={`mt-3 ${buttonClass("secondary")}`}>
              打开论坛
            </a>
          </div>
        ) : (
          <ul className="mt-3 space-y-2.5">
            {forumState.items.map((b) => {
              const post = b.target!;
              const author = post.author?.display_name ?? post.author?.username ?? "匿名";
              return (
                <li key={b.id}>
                  <a href={`${forumBase}/posts/${post.id}`} className="card card-hover block px-4 py-3.5">
                    <div className="flex items-center gap-1.5 text-[12px] text-ink-4">
                      <span className="truncate">{author}</span>
                      {post.created_at && (
                        <>
                          <span aria-hidden>·</span>
                          <span className="num shrink-0">{monthDayTime(post.created_at)}</span>
                        </>
                      )}
                    </div>
                    {post.title && <h3 className="mt-1 text-[15px] font-semibold leading-snug text-ink">{post.title}</h3>}
                    {post.excerpt && <p className="mt-1 line-clamp-2 text-[13.5px] leading-relaxed text-ink-3">{post.excerpt}</p>}
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
