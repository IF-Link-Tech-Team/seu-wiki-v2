import { useEffect, useState } from "react";
import { Link, useLoaderData, useRevalidator, useSearchParams } from "react-router";
import type { SubscriptionProfile } from "@aihot/contracts/subscription";
import { IconUsers } from "../components/icons";
import { EmptyState } from "../components/ui/Page";
import { PillTabs } from "../components/ui/Tabs";
import { ForumPostsPanel } from "../features/account/ForumPostsPanel";
import { StarredPanel } from "../features/account/StarredPanel";
import { safeInternalRedirect } from "../features/member/member-return";
import { ConfirmDialog } from "../features/subscription/ConfirmDialog";
import { OptimizedOnboarding } from "../features/subscription/OptimizedOnboarding";
import { ProfileDialog } from "../features/subscription/ProfileDialog";
import { SubscriptionProfileSummary } from "../features/subscription/SubscriptionProfileSummary";
import { apiGet, ApiError } from "../lib/api.server";
import { getForumPublicBase } from "../lib/forum.server";
import { pageMeta } from "../lib/seo";

type AccountTab = "subscription" | "starred" | "posts";

const REASON_COPY: Record<string, string> = {
  subscription: "请登录 IF.Link 账号以配置订阅偏好。",
  "forum-post": "请登录 IF.Link 账号后前往经验论坛发帖。",
  "forum-following": "请登录 IF.Link 账号以查看关注流。",
};

function parseTab(raw: string | null, from: string | null): AccountTab {
  if (raw === "subscription" || raw === "starred" || raw === "posts") return raw;
  if (from === "forum-post" || from === "forum-following") return "posts";
  return "subscription";
}

export function meta() {
  return pageMeta({ title: "账户管理", description: "统一管理 IF.Link 登录状态、个性化订阅偏好、我的收藏与经验论坛动态。", path: "/account", noindex: true });
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export async function loader({ request }: { request: Request }) {
  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const initialTab = parseTab(url.searchParams.get("tab"), from);
  const redirectTarget = safeInternalRedirect(url.searchParams.get("redirect"), "/account");
  const subscriptionEnabled = process.env.SUBSCRIPTION_EXPERIMENT_ENABLED === "true";
  const cookie = request.headers.get("cookie") ?? "";

  let member: { id: string; name: string | null; email: string | null } | null = null;
  let csrf = "";
  let configured = true;
  let unavailable = false;

  try {
    const me = await apiGet<{ member: { id: string; name?: string | null; email?: string | null }; csrf?: string }>("/api/member/me", {
      signal: request.signal,
      headers: { cookie },
    });
    member = { id: me.member.id, name: me.member.name ?? null, email: me.member.email ?? null };
    csrf = me.csrf ?? "";
  } catch (error) {
    if (request.signal.aborted) throw error;
    if (error instanceof ApiError && error.code === "member_auth_unavailable") {
      configured = false;
    } else if (!(error instanceof ApiError && error.status === 401)) {
      unavailable = true;
    }
  }

  let profile: SubscriptionProfile | null = null;
  let revision = 0;
  let subscriptionUnavailable = false;

  if (member && subscriptionEnabled) {
    try {
      const sub = await apiGet<{ profile: SubscriptionProfile | null; revision: number; csrf: string }>("/api/member/subscription-profile", {
        signal: request.signal,
        headers: { cookie },
      });
      profile = sub.profile;
      revision = sub.revision;
      csrf = sub.csrf || csrf;
    } catch (error) {
      if (request.signal.aborted) throw error;
      if (!(error instanceof ApiError && error.status === 404)) {
        subscriptionUnavailable = true;
      }
    }
  }

  const forumBase = await getForumPublicBase();

  return {
    member,
    csrf,
    configured,
    unavailable,
    subscriptionEnabled,
    profile,
    revision,
    subscriptionUnavailable,
    forumBase,
    initialTab,
    from,
    redirectTarget,
  };
}

export default function AccountPage() {
  const data = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const [params, setParams] = useSearchParams();
  const activeTab = parseTab(params.get("tab"), params.get("from") ?? data.from);

  const [profile, setProfile] = useState<SubscriptionProfile | null>(data.profile);
  const [revision, setRevision] = useState(data.revision);
  const [editingProfile, setEditingProfile] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [saving, setSaving] = useState(false);
  const [subError, setSubError] = useState("");
  const [subNotice, setSubNotice] = useState("");

  useEffect(() => {
    setProfile(data.profile);
    setRevision(data.revision);
  }, [data.profile, data.revision]);

  useEffect(() => {
    const refresh = () => {
      void revalidator.revalidate();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [revalidator.revalidate]);

  const setTab = (next: string) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set("tab", next);
    setParams(nextParams, { preventScrollReset: true });
  };

  const signInHref = `/api/logto/sign-in?redirect=${encodeURIComponent(data.redirectTarget)}`;
  const reasonBanner = !data.member && data.from ? REASON_COPY[data.from] : null;

  async function saveProfile(draft: SubscriptionProfile) {
    setSaving(true);
    setSubError("");
    setSubNotice("");
    try {
      const response = await fetch("/api/member/subscription-profile", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": data.csrf },
        body: JSON.stringify({ profile: draft, revision }),
      });
      if (response.status === 401) {
        throw new Error("保存偏好失败：登录状态已失效（草稿已暂存），请刷新页面重新登录后保存。");
      }
      if (response.status === 409) throw new Error("保存偏好失败：设置已在其他页面更新导致版本冲突，请刷新后再修改。");
      if (!response.ok) {
        const problem = (await response.json().catch(() => null)) as { detail?: string } | null;
        throw new Error(problem?.detail ?? "保存偏好失败：服务端未能写入变更，请检查网络后重试保存。");
      }
      const stored = (await response.json()) as { profile: SubscriptionProfile; revision: number };
      setProfile(stored.profile);
      setRevision(stored.revision);
      setEditingProfile(false);
      setSubNotice("订阅偏好已更新。");
    } finally {
      setSaving(false);
    }
  }

  async function resetProfile() {
    if (saving) return;
    setSaving(true);
    setSubError("");
    setSubNotice("");
    try {
      const response = await fetch("/api/member/subscription-profile", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": data.csrf },
        body: JSON.stringify({ revision }),
      });
      if (response.status === 409) throw new Error("清除画像失败：设置已在其他页面更新导致版本冲突，请刷新后再清除。");
      if (!response.ok) throw new Error("清除画像失败：服务端未能删除偏好配置，请刷新页面后重试清除。");
      setProfile(null);
      setRevision(0);
      setConfirmReset(false);
      setSubNotice("已清除订阅画像。");
    } catch (e) {
      setConfirmReset(false);
      setSubError(e instanceof Error ? e.message : "清除画像失败：网络请求中断，请检查连接后重试清除。");
    } finally {
      setSaving(false);
    }
  }

  const displayName = data.member?.name || data.member?.email || "已登录用户";
  const secondaryBtn = "inline-flex min-h-11 w-full items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-[15px] font-medium text-ink-2 transition-[transform,opacity] duration-150 hover:border-ink-4 hover:text-ink active:scale-[0.96] disabled:opacity-40 md:min-h-10 md:w-auto md:text-[13px]";
  const primaryBtn = "inline-flex min-h-11 w-full items-center justify-center rounded-full bg-accent px-4 text-[16px] font-semibold text-accent-contrast transition-[transform,opacity] duration-150 hover:opacity-88 active:scale-[0.96] disabled:opacity-40 md:min-h-10 md:w-auto md:text-[13.5px]";
  const dangerBtn = "inline-flex min-h-11 w-full items-center justify-center rounded-full border border-hot/30 bg-hot-soft px-4 text-[15px] font-medium text-hot transition-[transform,opacity] duration-150 hover:opacity-88 active:scale-[0.96] disabled:opacity-40 md:min-h-10 md:w-auto md:text-[13px]";

  return (
    <div className="mx-auto max-w-[var(--page-max-reading)] pb-12">
      <header className="editorial-masthead mb-5 pt-5 lg:pt-1">
        <h1 className="browse-title">账户管理</h1>
      </header>

      {reasonBanner && (
        <div role="status" className="mb-4 max-w-[65ch] rounded-tile border border-accent/30 bg-accent-soft px-4 py-3 text-[16px] text-accent-ink md:text-[13.5px] dark:text-accent">
          {reasonBanner}
        </div>
      )}

      <section className="card p-4 md:p-5">
        {data.member ? (
          <div className="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-center md:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
                <IconUsers size={20} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[16px] font-semibold text-ink">{displayName}</span>
                  <span className="chip border-accent/30 bg-accent-soft text-accent">IF.Link 已登录</span>
                </div>
                {data.member.email && <p className="mt-0.5 truncate text-[13px] text-ink-3">{data.member.email}</p>}
              </div>
            </div>
            <form method="post" action="/api/logto/sign-out" className="w-full md:w-auto">
              <button type="submit" className={secondaryBtn}>
                退出登录
              </button>
            </form>
          </div>
        ) : (
          <div className="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-center md:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-bg-sunk text-ink-3">
                <IconUsers size={20} />
              </span>
              <div className="min-w-0">
                <h2 className="text-[16px] font-semibold text-ink">IF.Link 账号</h2>
                <p className="mt-1 max-w-[65ch] text-[16px] leading-relaxed text-ink-3 md:text-[13px]">
                  {!data.configured
                    ? "当前环境未配置账号服务，暂无法登录，请使用本机收藏。"
                    : data.unavailable
                      ? "登录状态校验失败，认证服务暂时无响应，请刷新页面重试。"
                      : "登录后同步管理订阅偏好与论坛发帖。"}
                </p>
              </div>
            </div>
            {data.configured ? (
              <a href={signInHref} className={primaryBtn}>
                登录账号
              </a>
            ) : (
              <button type="button" disabled className={secondaryBtn}>
                暂未开放登录
              </button>
            )}
          </div>
        )}
      </section>

      <div className="mt-5">
        <PillTabs
          layoutId="account-tabs"
          label="账户管理模块"
          active={activeTab}
          onSelect={setTab}
          items={[
            { key: "subscription", label: "订阅设置" },
            { key: "starred", label: "我的收藏" },
            { key: "posts", label: "我的帖子" },
          ]}
        />
      </div>

      <div className="mt-5">
        {activeTab === "subscription" && (
          <div>
            {!data.subscriptionEnabled ? (
              <EmptyState title="订阅尚未开放" action={<Link to="/" className={secondaryBtn}>浏览广场</Link>} />
            ) : !data.member ? (
              <EmptyState
                title="登录后配置订阅"
                action={
                  data.configured ? (
                    <a href={`/api/logto/sign-in?redirect=${encodeURIComponent(data.redirectTarget === "/account" ? "/subscription" : data.redirectTarget)}`} className={primaryBtn}>
                      登录订阅
                    </a>
                  ) : (
                    <Link to="/" className={secondaryBtn}>
                      返回精选
                    </Link>
                  )
                }
              />
            ) : data.subscriptionUnavailable ? (
              <EmptyState
                title="订阅设置加载失败"
                action={
                  <button type="button" className={primaryBtn} onClick={() => void revalidator.revalidate()}>
                    重试加载
                  </button>
                }
              >
                服务端暂时无法读取你的订阅画像，请点击重试加载或稍后刷新页面。
              </EmptyState>
            ) : (
              <div className="space-y-4">
                {subNotice && (
                  <p role="status" className="max-w-[65ch] rounded-tile border border-accent/25 bg-accent-soft px-4 py-3 text-[13px] text-accent-ink dark:text-accent">
                    {subNotice}
                  </p>
                )}
                {subError && (
                  <p role="alert" className="max-w-[65ch] rounded-tile border border-hot/25 bg-hot-soft px-4 py-3 text-[13px] text-hot">
                    {subError}
                  </p>
                )}

                {profile ? (
                  <div className="card space-y-4 p-4 md:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-[16px] font-semibold text-ink">当前订阅画像</h2>
                      <Link
                        to="/subscription"
                        className="inline-flex min-h-11 items-center rounded-full px-3 text-[13px] font-medium text-accent transition-[transform,opacity] duration-150 hover:bg-accent-softer hover:text-accent-ink active:scale-[0.96]"
                      >
                        查看订阅
                      </Link>
                    </div>
                    <div className="border-t border-line-soft pt-3">
                      <SubscriptionProfileSummary profile={profile} />
                    </div>
                    <div className="flex flex-col gap-2.5 pt-2 md:flex-row md:flex-wrap">
                      <button type="button" className={primaryBtn} onClick={() => setEditingProfile(true)}>
                        修改偏好
                      </button>
                      <button type="button" className={dangerBtn} disabled={saving} onClick={() => setConfirmReset(true)}>
                        清除画像
                      </button>
                    </div>
                  </div>
                ) : (
                  <EmptyState
                    title="尚未配置订阅偏好"
                    action={
                      <button type="button" className={primaryBtn} onClick={() => setEditingProfile(true)}>
                        配置偏好
                      </button>
                    }
                  />
                )}

                {editingProfile && (
                  <ProfileDialog
                    title={profile ? "修改订阅偏好" : "配置订阅偏好"}
                    onCancel={() => setEditingProfile(false)}
                  >
                    <OptimizedOnboarding initialProfile={profile} compact onComplete={saveProfile} />
                  </ProfileDialog>
                )}

                {confirmReset && (
                  <ConfirmDialog
                    title="确认清除所有订阅偏好？"
                    description="清除后将移除你已选择的学院、关注方向、重点分栏与降噪规则。"
                    confirmLabel="清除画像"
                    danger
                    busy={saving}
                    onConfirm={() => void resetProfile()}
                    onCancel={() => setConfirmReset(false)}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "starred" && <StarredPanel forumBase={data.forumBase} isSignedIn={!!data.member} />}

        {activeTab === "posts" && (
          <ForumPostsPanel
            forumBase={data.forumBase}
            isSignedIn={!!data.member}
            configured={data.configured}
            signInHref={`/api/logto/sign-in?redirect=${encodeURIComponent(data.redirectTarget === "/account" ? "/account?tab=posts" : data.redirectTarget)}`}
          />
        )}
      </div>
    </div>
  );
}
