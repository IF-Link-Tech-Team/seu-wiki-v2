import { SITE } from "@aihot/industry/site";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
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
      setNotice({ kind: "error", text: e instanceof Error ? e.message : "导入失败" });
    }
  };

  const action = "text-[12.5px] text-ink-3 transition-colors hover:text-accent";

  return (
    <div className="space-y-6">
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">资讯收藏</h2>
            <p className="mt-0.5 text-[12.5px] text-ink-3">保存在当前浏览器的 {SITE.name} 资讯收藏，支持导入和导出备份。</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <button type="button" onClick={() => fileRef.current?.click()} className={action}>
              导入文件
            </button>
            {mounted && starred.length > 0 && (
              <button type="button" onClick={doExport} className={`${action} inline-flex items-center gap-1`}>
                <IconDownload size={13} /> 导出
              </button>
            )}
            <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => doImport(e.target.files?.[0])} />
          </div>
        </div>

        <Presence show={!!notice} enter="anim-notice-in" exit="anim-fade-out" duration={160}>
          <div
            role="status"
            className={`mt-3 flex items-start justify-between gap-3 rounded-tile px-4 py-2.5 text-[13px] ${notice?.kind === "ok" ? "bg-accent-soft text-accent-ink dark:text-accent" : "bg-hot-soft text-hot"}`}
          >
            {notice?.text}
            <button type="button" aria-label="关闭" onClick={() => setNotice(null)} className="shrink-0 opacity-70 hover:opacity-100">
              <IconClose size={14} />
            </button>
          </div>
        </Presence>

        {!mounted ? null : starred.length === 0 ? (
          <div className="mt-3 flex flex-col items-center rounded-card border border-dashed border-line-strong px-6 py-10 text-center">
            <IconBookmark size={20} className="text-ink-4" />
            <p className="mt-3 text-[13px] text-ink-3">还没有收藏资讯。在任意一条资讯详情页点击收藏即可添加。</p>
            <Link to="/" className="mt-3 text-[12.5px] font-medium text-accent hover:text-accent-ink">
              去信息广场看看 →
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
                    <span className="ml-auto hidden shrink-0 sm:inline">
                      收藏于 <span className="num">{fullDateTime(s.savedAt)}</span>
                    </span>
                    <button
                      type="button"
                      aria-label="取消收藏"
                      title="取消收藏"
                      onClick={() => removeStar(s.id)}
                      className="relative z-10 -my-1 ml-auto grid size-7 shrink-0 place-items-center rounded-full text-ink-4 transition-colors hover:bg-bg-sunk hover:text-ink sm:ml-0"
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
          <div>
            <h2 className="text-[16px] font-semibold text-ink">论坛帖子收藏</h2>
            <p className="mt-0.5 text-[12.5px] text-ink-3">同步你在经验论坛收藏的帖子。</p>
          </div>
          <a href={forumBase} className="inline-flex items-center gap-1 text-[12.5px] text-ink-3 hover:text-accent">
            打开论坛 <IconExternal size={13} />
          </a>
        </div>

        {!isSignedIn ? (
          <p className="mt-3 rounded-tile border border-line bg-surface px-4 py-3 text-[13px] text-ink-3">登录 IF.Link 账号后可同步查看论坛收藏的帖子。</p>
        ) : forumState.kind === "loading" || forumState.kind === "idle" ? (
          <p className="mt-3 text-[13px] text-ink-4">正在加载论坛收藏…</p>
        ) : forumState.kind === "unauthorized" ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-tile border border-line bg-surface px-4 py-3 text-[13px] text-ink-3">
            <span>你的论坛会话尚未在当前浏览器同步，前往论坛确认一次即可自动加载收藏。</span>
            <a href={forumBase} className="font-medium text-accent hover:text-accent-ink">
              同步论坛登录态 →
            </a>
          </div>
        ) : forumState.kind === "error" ? (
          <p className="mt-3 rounded-tile border border-line bg-surface px-4 py-3 text-[13px] text-ink-3">论坛收藏暂时无法加载，请稍后刷新或直接前往论坛查看。</p>
        ) : forumState.items.length === 0 ? (
          <p className="mt-3 rounded-tile border border-dashed border-line-strong px-4 py-6 text-center text-[13px] text-ink-3">还没有收藏论坛帖子。</p>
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
