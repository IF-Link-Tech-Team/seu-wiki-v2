import { useEffect, useState } from "react";
import { IconExternal, IconMessage, IconPen } from "../../components/icons";
import { buttonClass } from "../../components/ui/Controls";
import { EmptyState } from "../../components/ui/Page";
import { monthDayTime } from "../../lib/format";

interface ForumViewer {
  id: string;
  displayName?: string | null;
  username?: string | null;
}

interface ForumNotification {
  id: string;
  type?: string;
  read_at?: string | null;
  created_at?: string | null;
  actor?: { display_name?: string | null; username?: string | null } | null;
  post?: { id: string; title?: string | null; excerpt?: string } | null;
}

function actionLabel(type: string | undefined): string {
  if (type === "reply") return "回复了你的评论";
  if (type === "comment") return "评论了你的帖子";
  if (type === "like" || type === "post_like" || type === "comment_like") return "赞了你的内容";
  if (type === "follow") return "关注了你";
  return "与你产生了互动";
}

export function ForumPostsPanel({
  forumBase,
  isSignedIn,
  configured,
  signInHref,
}: {
  forumBase: string;
  isSignedIn: boolean;
  configured: boolean;
  signInHref: string;
}) {
  const [viewer, setViewer] = useState<ForumViewer | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "unauthorized" | "error" | "ok">("idle");
  const [notifications, setNotifications] = useState<ForumNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [marking, setMarking] = useState(false);

  useEffect(() => {
    if (!isSignedIn) return;
    let cancelled = false;
    setStatus("loading");
    (async () => {
      try {
        const [meRes, notifRes] = await Promise.all([
          fetch(`${forumBase}/api/me`, { credentials: "include", headers: { accept: "application/json" } }),
          fetch(`${forumBase}/api/notifications?limit=20`, { credentials: "include", headers: { accept: "application/json" } }),
        ]);
        if (cancelled) return;
        if (meRes.ok) {
          const meData = (await meRes.json()) as { isAuthenticated?: boolean; viewer?: ForumViewer | null };
          if (meData.isAuthenticated && meData.viewer) setViewer(meData.viewer);
        }
        if (notifRes.status === 401) {
          setStatus("unauthorized");
          return;
        }
        if (!notifRes.ok) {
          setStatus("error");
          return;
        }
        const data = (await notifRes.json()) as { notifications?: ForumNotification[]; unread_count?: number };
        setNotifications(data.notifications ?? []);
        setUnreadCount(data.unread_count ?? 0);
        setStatus("ok");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSignedIn, forumBase]);

  async function markAllRead() {
    if (marking || unreadCount <= 0) return;
    setMarking(true);
    try {
      const res = await fetch(`${forumBase}/api/notifications/mark-read`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", accept: "application/json" },
        body: "{}",
      });
      if (res.ok) {
        setUnreadCount(0);
        setNotifications((prev) => prev.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })));
      }
    } finally {
      setMarking(false);
    }
  }

  if (!isSignedIn) {
    return (
      <EmptyState
        title="登录后管理帖子"
        action={
          configured ? (
            <a href={signInHref} className={buttonClass("primary")}>
              登录账号
            </a>
          ) : (
            <span className="text-[13px] text-ink-4">暂未开放登录</span>
          )
        }
      />
    );
  }

  const profileUrl = viewer?.username ? `${forumBase}/u/${encodeURIComponent(viewer.username)}` : forumBase;
  const forumHost = (() => {
    try {
      return new URL(forumBase).host;
    } catch {
      return "forum.seu.wiki";
    }
  })();

  return (
    <div className="space-y-5">
      <div className="card flex flex-col gap-3 p-4 md:flex-row md:flex-wrap md:items-center md:justify-between">
        <h2 className="text-[16px] font-semibold text-ink md:text-[15.5px]">经验论坛</h2>
        <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
          <a href={`${forumBase}/submit-post`} className={buttonClass("primary")}>
            <IconPen size={14} /> 发布帖子
          </a>
          <a href={profileUrl} className={buttonClass("secondary")}>
            查看主页 <IconExternal size={13} />
          </a>
        </div>
      </div>

      <section>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-[16px] font-semibold text-ink">评论与回复动态</h2>
            {unreadCount > 0 && (
              <span className="rounded-full bg-hot-soft px-2 py-0.5 text-[11.5px] font-medium text-hot">{unreadCount} 条未读</span>
            )}
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={marking}
              onClick={() => void markAllRead()}
              className="inline-flex min-h-11 items-center rounded-full px-3 text-[12.5px] font-medium text-accent transition-[transform,opacity] duration-150 hover:bg-accent-softer active:scale-[0.96] disabled:opacity-50"
            >
              {marking ? "标记中…" : "全部已读"}
            </button>
          )}
        </div>

        {status === "loading" || status === "idle" ? (
          <p className="mt-3 text-[13px] text-ink-4">正在加载互动消息…</p>
        ) : status === "unauthorized" ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-tile border border-line bg-surface px-4 py-3.5 text-[13px] text-ink-3">
            <span className="max-w-[65ch]">论坛（{forumHost}）会话尚未同步，打开论坛确认登录即可同步互动消息。</span>
            <a href={forumBase} className="font-medium text-accent hover:underline">
              同步登录 →
            </a>
          </div>
        ) : status === "error" ? (
          <p role="alert" className="mt-3 max-w-[65ch] rounded-tile border border-hot/25 bg-hot-soft px-4 py-3 text-[13px] text-hot">
            互动消息加载失败：论坛接口暂时无响应，请刷新页面重试或直接打开论坛查看。
          </p>
        ) : notifications.length === 0 ? (
          <div className="mt-3 flex flex-col items-center rounded-card border border-dashed border-line-strong px-6 py-10 text-center">
            <IconMessage size={20} className="text-ink-4" />
            <p className="mt-3 text-[13.5px] font-medium text-ink-2">暂无互动消息</p>
            <a href={`${forumBase}/submit-post`} className={`mt-4 ${buttonClass("secondary")}`}>
              发布帖子
            </a>
          </div>
        ) : (
          <ul className="mt-3 space-y-2.5">
            {notifications.map((n) => {
              const actor = n.actor?.display_name ?? n.actor?.username ?? "某位同学";
              const href = n.post?.id ? `${forumBase}/posts/${n.post.id}` : forumBase;
              return (
                <li key={n.id}>
                  <a href={href} className="card card-hover block px-4 py-3.5">
                    <div className="flex items-center gap-2 text-[12.5px] text-ink-4">
                      {!n.read_at && <span className="size-1.5 shrink-0 rounded-full bg-hot" aria-label="未读" />}
                      <span className="font-medium text-ink-2">{actor}</span>
                      <span>{actionLabel(n.type)}</span>
                      {n.created_at && <span className="num ml-auto shrink-0">{monthDayTime(n.created_at)}</span>}
                    </div>
                    {n.post?.title && <h3 className="mt-1 text-[14.5px] font-semibold text-ink">{n.post.title}</h3>}
                    {n.post?.excerpt && <p className="mt-0.5 line-clamp-2 text-[13px] leading-relaxed text-ink-3">{n.post.excerpt}</p>}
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
