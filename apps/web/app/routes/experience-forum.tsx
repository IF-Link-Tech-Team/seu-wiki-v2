// 经验论坛：热门（热榜，置顶优先，全员一致）+ 关注（登录后，关注板块/博主的帖子流）。
// 数据来自 seu-forum（forum.seu.wiki）：热门 SSR 拉取；关注带身份，由浏览器直连论坛。
import { useEffect, useState } from "react";
import { data as withHeaders, Link, useLoaderData, useRouteLoaderData, useSearchParams } from "react-router";
import type { Route } from "./+types/experience-forum";
import type { loader as rootLoader } from "../root";
import { getForumPublicBase, forumGet, ForumError, type ForumFollowingPage, type ForumHotPage, type ForumPostListItem } from "../lib/forum.server";
import { pageMeta } from "../lib/seo";
import { PillTabs } from "../components/ui/Tabs";
import { buttonClass } from "../components/ui/Controls";
import { ForumPostList, LoadMoreHot } from "../features/forum/ForumPostList";
import { EmptyState } from "../components/ui/Page";
import { useMemberState } from "../features/member/AccountEntry";
import { accountLoginHref } from "../features/member/member-return";

export async function loader({ request }: Route.LoaderArgs) {
  try {
    const [hot, forumBase] = await Promise.all([
      forumGet<ForumHotPage>("/api/posts?sort=hot&limit=20", { signal: request.signal }),
      getForumPublicBase(),
    ]);
    return withHeaders({ hot, forumBase }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=30" } });
  } catch (error) {
    if (error instanceof ForumError) throw withHeaders({ message: "unavailable" }, { status: 503 });
    throw error;
  }
}

export function meta() {
  return pageMeta({
    title: "经验论坛",
    description: "东大人的经验社区：保研、考研、留学、竞赛、实习与校园生活的帖子。热门按浏览与互动加权，置顶优先。",
    path: "/experience-forum",
  });
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

/** 关注流：浏览器直连论坛（同站 cookie + 论坛 CORS 白名单），未登录/未开通过论坛给引导。 */
function FollowingFeed({ forumBase, isSiteMember }: { forumBase: string; isSiteMember: boolean }) {
  const [state, setState] = useState<{ kind: "loading" } | { kind: "unauthorized" } | { kind: "error" } | { kind: "ok"; posts: ForumPostListItem[]; suggested: ForumFollowingPage["suggested_tags"] }>({ kind: "loading" });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${forumBase}/api/feed/following?limit=20`, { credentials: "include", headers: { accept: "application/json" } });
        if (cancelled) return;
        if (res.status === 401) return setState({ kind: "unauthorized" });
        if (!res.ok) return setState({ kind: "error" });
        const page = (await res.json()) as ForumFollowingPage;
        setState({ kind: "ok", posts: page.posts, suggested: page.suggested_tags });
      } catch {
        if (!cancelled) setState({ kind: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [forumBase]);

  if (state.kind === "loading") return <p className="py-16 text-center text-[13px] text-ink-4">加载中…</p>;
  if (state.kind === "unauthorized") {
    return (
      <EmptyState
        title="登录后查看关注流"
        action={
          isSiteMember ? (
            <a href={forumBase} className={buttonClass("primary")}>
              同步登录
            </a>
          ) : (
            <Link
              to={accountLoginHref({ tab: "posts", from: "forum-following", redirect: "/experience-forum?tab=following" })}
              className={buttonClass("primary")}
            >
              登录账号
            </Link>
          )
        }
      />
    );
  }
  if (state.kind === "error") {
    return (
      <EmptyState
        title="关注流加载失败"
        action={
          <a href={forumBase} className={buttonClass("secondary")}>
            打开论坛
          </a>
        }
      >
        论坛接口暂时无响应或网络中断，请稍后刷新或直接打开论坛查看。
      </EmptyState>
    );
  }
  if (state.posts.length === 0) {
    return (
      <EmptyState
        title="暂无关注的板块或博主"
        action={
          !state.suggested?.length ? (
            <a href={forumBase} className={buttonClass("secondary")}>
              逛逛论坛
            </a>
          ) : undefined
        }
      >
        {state.suggested && state.suggested.length > 0 ? (
          <span className="mt-1 flex flex-wrap justify-center gap-1.5">
            {state.suggested.map((t) => (
              <a key={t.slug} href={`${forumBase}/tags/${t.slug}`} className="chip hover:text-accent">
                {t.name}（{t.post_count}）
              </a>
            ))}
          </span>
        ) : undefined}
      </EmptyState>
    );
  }
  return <ForumPostList posts={state.posts} forumBase={forumBase} />;
}

export default function ExperienceForum() {
  const { hot, forumBase } = useLoaderData<typeof loader>();
  const memberAuth = useRouteLoaderData<typeof rootLoader>("root")?.memberAuth ?? false;
  const memberState = useMemberState(memberAuth);
  const isSiteMember = memberState.kind === "member";
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "following" ? "following" : "hot";
  const wantsPost = params.get("intent") === "post";
  const setTab = (key: string) => setParams(key === "following" ? { tab: "following" } : {}, { preventScrollReset: true });
  const postLoginHref = accountLoginHref({ tab: "posts", from: "forum-post", redirect: "/experience-forum?intent=post" });
  const postBtnClass = `${buttonClass("primary")} shrink-0`;

  return (
    <div className="pb-6">
      <div className="flex flex-col gap-3 pt-5 md:flex-row md:items-center md:justify-between md:gap-4 lg:pt-0">
        <h1 className="font-serif text-[24px] font-bold text-ink lg:text-[26px]">经验论坛</h1>
        {isSiteMember ? (
          <a href={`${forumBase}/submit-post`} className={postBtnClass}>
            发布帖子
          </a>
        ) : (
          <Link to={postLoginHref} className={postBtnClass}>
            发布帖子
          </Link>
        )}
      </div>
      {wantsPost && isSiteMember && (
        <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-tile border border-accent/30 bg-accent-soft px-4 py-3 text-[13px] text-accent-ink dark:text-accent">
          <span>已登录，可发布新帖。</span>
          <a href={`${forumBase}/submit-post`} className="font-semibold underline underline-offset-2">
            发布帖子 →
          </a>
        </div>
      )}

      <div className="mt-4">
        <PillTabs
          layoutId="experience-forum-tabs"
          label="经验论坛"
          active={tab}
          onSelect={setTab}
          items={[
            { key: "hot", label: "热门" },
            { key: "following", label: "关注" },
          ]}
        />
      </div>

      <div className="mt-4">
        {tab === "hot" ? (
          hot.posts.length === 0 ? (
            <EmptyState
              title="暂无帖子"
              action={
                isSiteMember ? (
                  <a href={`${forumBase}/submit-post`} className={postBtnClass}>
                    发布首帖
                  </a>
                ) : (
                  <Link to={postLoginHref} className={postBtnClass}>
                    发布首帖
                  </Link>
                )
              }
            />
          ) : (
            <>
              <ForumPostList posts={hot.posts} forumBase={forumBase} />
              <LoadMoreHot forumBase={forumBase} initialOffset={hot.next_offset} />
            </>
          )
        ) : (
          <FollowingFeed forumBase={forumBase} isSiteMember={isSiteMember} />
        )}
      </div>
    </div>
  );
}
