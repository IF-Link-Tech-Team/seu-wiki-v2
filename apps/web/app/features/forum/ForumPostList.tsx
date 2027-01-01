// 经验论坛的帖子卡片与列表。卡片只做摘要与计数，点击跳论坛详情页（生产场景都在论坛完成）。
import { useState } from "react";
import { buildIflinkProfileUrl } from "@aihot/contracts/iflink-profile";
import { IconFlame, IconHeart, IconMessage } from "../../components/icons";
import { monthDayTime } from "../../lib/format";
import { resolveForumAssetUrl } from "../../lib/forum-assets";
import type { ForumPostListItem } from "../../lib/forum.server";

export function ForumPostCard({
  post,
  forumBase,
  iflinkProfileBase,
}: {
  post: ForumPostListItem;
  forumBase: string;
  iflinkProfileBase?: string;
}) {
  const author = post.author?.display_name ?? post.author?.username ?? "匿名";
  const authorProfileUrl = buildIflinkProfileUrl(post.author, iflinkProfileBase);
  const avatarSrc = post.author?.avatar_url ? resolveForumAssetUrl(post.author.avatar_url, forumBase) : null;
  const postHref = `${forumBase}/posts/${post.id}`;

  return (
    <article className="card card-hover relative rounded-panel p-4">
      <div className="flex items-center gap-1.5 text-[12px] text-ink-4">
        {post.pinned_at && <span className="chip relative z-10 border-accent/50 bg-accent-soft text-accent">置顶</span>}
        {authorProfileUrl ? (
          <a
            href={authorProfileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="relative z-10 inline-flex min-w-0 items-center gap-1.5 transition-colors hover:text-accent hover:underline"
          >
            {avatarSrc && (
              <img
                src={avatarSrc}
                alt=""
                loading="lazy"
                decoding="async"
                className="size-4 shrink-0 rounded-full object-cover"
              />
            )}
            <span className="truncate">{author}</span>
          </a>
        ) : (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            {avatarSrc && (
              <img
                src={avatarSrc}
                alt=""
                loading="lazy"
                decoding="async"
                className="size-4 shrink-0 rounded-full object-cover"
              />
            )}
            <span className="truncate">{author}</span>
          </span>
        )}
        <span aria-hidden>·</span>
        <span className="num shrink-0">{monthDayTime(post.created_at)}</span>
      </div>
      <a href={postHref} className="block after:absolute after:inset-0">
        {post.title && <h3 className="mt-1.5 text-[16px] font-semibold leading-snug text-ink md:text-[15px]">{post.title}</h3>}
        <p className="mt-1 line-clamp-3 text-[16px] leading-relaxed text-ink-3 md:text-[13.5px]">{post.content}</p>
      </a>
      {post.images.length > 0 && (
        <div className="mt-2 flex gap-1.5 overflow-hidden">
          {post.images.slice(0, 3).map((img) => (
            <img key={img.id} src={resolveForumAssetUrl(img.asset_url, forumBase)} alt="" loading="lazy" decoding="async" className="size-16 rounded-control object-cover" />
          ))}
        </div>
      )}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-4">
        {post.tags.map((t) => (
          <span key={t.id} className="chip">
            {t.name}
          </span>
        ))}
        <span className="ml-auto inline-flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <IconFlame size={12} />
            <span className="num">{post.views_count}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <IconHeart size={12} />
            <span className="num">{post.likes_count}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <IconMessage size={12} />
            <span className="num">{post.comments_count}</span>
          </span>
        </span>
      </div>
    </article>
  );
}

export function ForumPostList({
  posts,
  forumBase,
  iflinkProfileBase,
}: {
  posts: ForumPostListItem[];
  forumBase: string;
  iflinkProfileBase?: string;
}) {
  return (
    <ul data-reveal-group="" className="space-y-2.5">
      {posts.map((p) => (
        <li key={p.id} data-reveal="">
          <ForumPostCard post={p} forumBase={forumBase} iflinkProfileBase={iflinkProfileBase} />
        </li>
      ))}
    </ul>
  );
}

/** 「加载更多」：热榜 offset 分页，浏览器直连论坛公开读 API。 */
export function LoadMoreHot({
  forumBase,
  initialOffset,
  iflinkProfileBase,
}: {
  forumBase: string;
  initialOffset: number | null;
  iflinkProfileBase?: string;
}) {
  const [offset, setOffset] = useState(initialOffset);
  const [extra, setExtra] = useState<ForumPostListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  if (offset === null && extra.length === 0) return null;
  const load = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`${forumBase}/api/posts?sort=hot&limit=20&offset=${offset}`, { headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(String(res.status));
      const page = (await res.json()) as { posts: ForumPostListItem[]; next_offset: number | null };
      setExtra((prev) => [...prev, ...page.posts]);
      setOffset(page.next_offset);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="mt-2.5">
      <ForumPostList posts={extra} forumBase={forumBase} iflinkProfileBase={iflinkProfileBase} />
      <div className="mt-4 text-center">
        {offset !== null ? (
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-[15px] text-ink-2 transition-colors hover:border-ink-4 disabled:opacity-50 md:min-h-0 md:h-9 md:w-auto md:text-[13.5px]"
          >
            {loading ? "加载中…" : failed ? "加载失败，重试" : "加载更多"}
          </button>
        ) : (
          extra.length > 0 && <span className="text-[12px] text-ink-4">到底了</span>
        )}
      </div>
    </div>
  );
}
