import { useEffect, useRef, useState } from "react";
import { Link, redirect, useLoaderData, useLocation, useNavigate, useRevalidator } from "react-router";
import { apiGet, ApiError } from "../lib/api.server";
import { EmptyState } from "../components/ui/Page";
import type { SourceListResponse, SourceOption } from "@aihot/contracts/site";
import type { SubscriptionPresentation, SubscriptionProfile, SubscriptionResponse } from "@aihot/contracts/subscription";
import { ConfirmDialog } from "../features/subscription/ConfirmDialog";
import { OptimizedOnboarding } from "../features/subscription/OptimizedOnboarding";
import { SubscriptionProfileSummary } from "../features/subscription/SubscriptionProfileSummary";
import { FeedTopBar } from "../features/feed/FeedTopBar";
import { accountLoginHref } from "../features/member/member-return";
import { SubscriptionFeed } from "../features/subscription/SubscriptionFeed";
import { pageMeta } from "../lib/seo";

const emptyProfile = (): SubscriptionProfile => ({
  degree: "",
  college: "",
  enrollmentYear: "",
  international: "",
  interests: [],
  publishers: [],
  types: [],
  identityNotices: true,
});

const secondaryBtn =
  "inline-flex min-h-11 w-full items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-[15px] font-medium text-ink-2 transition-colors hover:border-ink-4 hover:text-ink disabled:opacity-40 md:min-h-10 md:w-auto md:text-[13px]";
const primaryBtn =
  "inline-flex min-h-11 w-full items-center justify-center rounded-full bg-accent px-5 text-[16px] font-semibold text-accent-contrast transition-colors hover:bg-accent-ink disabled:opacity-40 md:min-h-10 md:w-auto md:text-[13.5px]";
const dangerBtn =
  "inline-flex min-h-11 w-full items-center justify-center rounded-full border border-hot/30 bg-hot-soft px-4 text-[15px] font-medium text-hot transition-colors hover:bg-hot/15 disabled:opacity-40 md:min-h-10 md:w-auto md:text-[13px]";

export function meta() {
  return pageMeta({ title: "我的订阅", path: "/subscription", noindex: true });
}
export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export async function loader({ request }: { request: Request }) {
  const sourcesPromise = apiGet<SourceListResponse>("/api/site/sources", { signal: request.signal })
    .then((r) => r.sources)
    .catch((): SourceOption[] => []);
  if (process.env.SUBSCRIPTION_EXPERIMENT_ENABLED !== "true") {
    return {
      enabled: false as const,
      memberId: null,
      profile: null,
      revision: 0,
      csrf: "",
      unavailable: false,
      configured: true,
      sourceOptions: await sourcesPromise,
    };
  }
  try {
    const [data, sourceOptions] = await Promise.all([
      apiGet<{ member: { id: string }; profile: SubscriptionProfile | null; revision: number; csrf: string }>(
        "/api/member/subscription-profile",
        { signal: request.signal, headers: { cookie: request.headers.get("cookie") ?? "" } },
      ),
      sourcesPromise,
    ]);
    if (!data.profile && new URL(request.url).pathname === "/subscription") return redirect("/welcome");
    return {
      enabled: true as const,
      memberId: data.member.id,
      profile: data.profile,
      revision: data.revision,
      csrf: data.csrf,
      unavailable: false,
      configured: true,
      sourceOptions,
    };
  } catch (error) {
    if (request.signal.aborted) throw error;
    const anonymous = error instanceof ApiError && error.status === 401;
    const unconfigured = error instanceof ApiError && error.code === "member_auth_unavailable";
    const disabled = error instanceof ApiError && error.status === 404;
    return {
      enabled: !disabled as boolean,
      memberId: null,
      profile: null,
      revision: 0,
      csrf: "",
      unavailable: !anonymous && !unconfigured && !disabled,
      configured: !unconfigured,
      sourceOptions: await sourcesPromise,
    };
  }
}

export default function Subscription() {
  const { enabled, memberId, profile, revision, csrf, configured, unavailable, sourceOptions } =
    useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const location = useLocation();
  const welcome = location.pathname === "/welcome";

  useEffect(() => {
    if (memberId) return;
    const refresh = () => {
      void revalidator.revalidate();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [memberId, revalidator.revalidate]);

  const topBar = (
    <FeedTopBar
      active="subscription"
      title="我的订阅"
      sourceOptions={sourceOptions}
      sourceTargetPath="/"
    />
  );

  if (!enabled) {
    return (
      <div className="pb-8">
        {topBar}
        <div className="lg:card">
          <EmptyState
            title="订阅尚未开放"
            action={
              <Link to="/" className="font-medium text-accent hover:text-accent-ink">
                返回精选
              </Link>
            }
          >
            个性化订阅仍在小范围试验中，完成产品、隐私和真实登录链路验证后再开放。
          </EmptyState>
        </div>
      </div>
    );
  }

  if (unavailable) {
    return (
      <div className="pb-8">
        {topBar}
        <div className="lg:card">
          <EmptyState
            title="暂时无法载入订阅设置"
            action={
              <button
                type="button"
                className={primaryBtn}
                onClick={() => void revalidator.revalidate()}
              >
                刷新重试
              </button>
            }
          >
            服务器暂时无法读取你的画像。请稍后刷新；系统不会把读取失败误当作首次使用。
          </EmptyState>
        </div>
      </div>
    );
  }

  if (!memberId) {
    return (
      <div className="pb-8">
        {topBar}
        <div className="lg:card">
          <EmptyState
            title="请先登录并定制订阅"
            action={
              configured ? (
                <Link
                  to={accountLoginHref({ tab: "subscription", from: "subscription", redirect: "/subscription" })}
                  className={primaryBtn}
                >
                  前往登录并定制
                </Link>
              ) : (
                <button type="button" disabled className={secondaryBtn}>
                  登录暂未启用
                </button>
              )
            }
          >
            登录后选择你的学院、培养层次和关注兴趣，即可在信息广场开启专属订阅流。
            {!configured && <span className="mt-3 block">账号登录尚未启用，请稍后再试。</span>}
          </EmptyState>
        </div>
      </div>
    );
  }

  return (
    <SubscriptionTrial
      key={`${memberId}:${welcome}`}
      memberId={memberId}
      initialProfile={profile}
      initialRevision={revision}
      csrf={csrf}
      welcome={welcome}
      sourceOptions={sourceOptions}
    />
  );
}

function SubscriptionTrial({
  memberId,
  initialProfile,
  initialRevision,
  csrf,
  welcome,
  sourceOptions,
}: {
  memberId: string;
  initialProfile: SubscriptionProfile | null;
  initialRevision: number;
  csrf: string;
  welcome: boolean;
  sourceOptions: SourceOption[];
}) {
  const navigate = useNavigate();
  const PROFILE_KEY = `seuwiki.subscription.v2.profile:${memberId}`;
  const OLD_PROFILE_KEY = "seuwiki.subscription.v2.profile";

  const [profile, setProfile] = useState<SubscriptionProfile | null>(initialProfile);
  const [revision, setRevision] = useState(initialRevision);
  const [editing, setEditing] = useState(welcome || !initialProfile);
  const [confirmReset, setConfirmReset] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [legacyProfile, setLegacyProfile] = useState<SubscriptionProfile | null>(null);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [data, setData] = useState<SubscriptionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [storageNotice, setStorageNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const requestId = useRef(0);
  const saveLock = useRef(false);
  const retainedPresentation = useRef(initialProfile?.presentation);
  const matchingProfile = JSON.stringify(profile ? { ...profile, presentation: undefined } : null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
    }, query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!profile || editing) return;
    const refresh = () => setRetry((value) => value + 1);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [!!profile, editing]);

  useEffect(() => {
    try {
      if (!initialProfile) {
        const raw = localStorage.getItem(PROFILE_KEY) ?? localStorage.getItem(OLD_PROFILE_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          const candidate = saved.profile ?? saved;
          if (
            Array.isArray(candidate?.interests) &&
            Array.isArray(candidate?.publishers) &&
            Array.isArray(candidate?.types)
          ) {
            setLegacyProfile({ ...emptyProfile(), ...candidate });
          }
        }
      }
    } catch {
      setStorageNotice("浏览器未能恢复旧画像，你仍可重新填写并保存到当前账号。");
    }
  }, []);

  useEffect(() => {
    if (!profile || editing) return;
    const controller = new AbortController();
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    fetch("/api/site/subscription-preview", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profile: JSON.parse(matchingProfile),
        lane: "feed",
        page,
        q: debouncedQuery,
        pagination:"days",
      }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (res.status === 401) {
          throw new Error("登录状态已过期，请刷新页面重新登录。");
        }
        if (!res.ok) throw new Error("订阅加载失败，请稍后重试。");
        return res.json() as Promise<SubscriptionResponse>;
      })
      .then((result) => {
        if (id === requestId.current) setData(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(String(e.message ?? e));
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
    return () => controller.abort();
  }, [matchingProfile, editing, page, debouncedQuery, retry]);

  async function save(draft: SubscriptionProfile, displayOnly = false) {
    if (saveLock.current) throw new Error("正在保存，请稍候再试。");
    saveLock.current = true;
    setSaving(true);
    setError("");
    draft = {
      ...draft,
      ...(retainedPresentation.current && !draft.presentation
        ? { presentation: retainedPresentation.current }
        : {}),
    };
    try {
      const response = await fetch("/api/member/subscription-profile", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ profile: draft, revision }),
      });
      if (response.status === 401) {
        throw new Error("登录已失效（已自动暂存你的设置草稿），请刷新页面重新登录后保存。");
      }
      if (response.status === 409) {
        throw new Error("设置已在另一页面更新。请刷新页面读取最新版本后再修改。");
      }
      if (!response.ok) {
        const problem = (await response.json().catch(() => null)) as { detail?: string } | null;
        throw new Error(problem?.detail ?? "画像未能保存，请重试。");
      }
      const stored = (await response.json()) as { profile: SubscriptionProfile; revision: number };
      setProfile(stored.profile);
      setRevision(stored.revision);
      retainedPresentation.current = stored.profile.presentation;
      if (displayOnly) return;
      setEditing(false);
      setLegacyProfile(null);
      setPage(1);
      setQuery("");
      setDebouncedQuery("");
      setPreferencesOpen(false);
      try {
        localStorage.removeItem(PROFILE_KEY);
        localStorage.removeItem(OLD_PROFILE_KEY);
      } catch {}
      window.scrollTo({ top: 0, behavior: "auto" });
      if (welcome) await navigate("/subscription", { replace: true });
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  async function savePresentation(presentation: SubscriptionPresentation) {
    if (profile) await save({ ...profile, presentation }, true);
  }

  async function importLegacy() {
    if (!legacyProfile) return;
    try {
      await save(legacyProfile);
    } catch (e) {
      setStorageNotice(
        e instanceof Error ? `旧画像未能导入：${e.message}` : "旧画像未能导入，请重新填写。",
      );
    }
  }

  async function reset() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/member/subscription-profile", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ revision }),
      });
      if (response.status === 409) throw new Error("设置已在另一页面更新，请刷新后再清除。");
      if (!response.ok) throw new Error("画像未能清除，请重试。");
      try {
        localStorage.removeItem(PROFILE_KEY);
        localStorage.removeItem(OLD_PROFILE_KEY);
      } catch {
        setStorageNotice("服务器画像已清除，但浏览器中的旧画像未能清除。");
      }
      setConfirmReset(false);
      setProfile(null);
      setRevision(0);
      setLegacyProfile(null);
      setEditing(true);
      setData(null);
    } catch (e) {
      setConfirmReset(false);
      setError(e instanceof Error ? e.message : "画像未能清除，请重试。");
    } finally {
      setSaving(false);
    }
  }

  const cancelEditing = profile && !welcome ? () => setEditing(false) : undefined;
  const topicSummaryCount =
    (profile?.topicGroups?.length ?? 0) + (profile?.interests.length ?? 0);

  return (
    <div className="subscription-page pb-12">
      {!welcome && (
        <FeedTopBar
          active="subscription"
          title="我的订阅"
          sourceOptions={sourceOptions}
          sourceTargetPath="/"
          hideSearch
        />
      )}

      {editing ? (
        <div className="space-y-4">
          {storageNotice && (
            <p
              role="status"
              className="rounded-tile border border-accent/30 bg-accent-soft px-4 py-2.5 text-[13px] text-accent-ink dark:text-accent"
            >
              {storageNotice}
            </p>
          )}
          {!profile && legacyProfile && (
            <div className="card flex flex-wrap items-center justify-between gap-3 p-4 text-[13.5px]">
              <p className="text-ink-2">发现浏览器中保存的旧订阅偏好，可直接一键导入到当前账号。</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={primaryBtn}
                  disabled={saving}
                  onClick={() => void importLegacy()}
                >
                  导入旧偏好
                </button>
                <button
                  type="button"
                  className={secondaryBtn}
                  onClick={() => setLegacyProfile(null)}
                >
                  重新填写
                </button>
              </div>
            </div>
          )}
          <OptimizedOnboarding
            initialProfile={profile}
            welcome={welcome}
            onComplete={(draft) => save(draft)}
            onCancel={cancelEditing}
            onResetRequest={profile ? () => setConfirmReset(true) : undefined}
          />
        </div>
      ) : (
        profile && (
          <>
            <div className="mb-5 flex flex-wrap items-start gap-2.5">
              <div className="card min-w-0 flex-1 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-expanded={preferencesOpen}
                    onClick={() => setPreferencesOpen((v) => !v)}
                    className="flex min-h-8 min-w-0 flex-1 items-center gap-2 text-left text-[13.5px] font-semibold text-ink"
                  >
                    <span className="shrink-0">我的订阅偏好</span>
                    <span className="truncate font-normal text-ink-3">
                      {topicSummaryCount} 个主题 · {profile.college || profile.degree || "按兴趣订阅"}
                    </span>
                    <span className="ml-auto shrink-0 text-xs text-ink-4">
                      {preferencesOpen ? "收起 ▴" : "展开 ▾"}
                    </span>
                  </button>
                  {!preferencesOpen && (
                    <button
                      type="button"
                      onClick={() => setEditing(true)}
                      className="inline-flex min-h-8 shrink-0 items-center rounded-full border border-accent/35 bg-accent-softer px-3 text-[12px] font-semibold text-accent-ink transition-colors hover:bg-accent-soft dark:text-accent"
                    >
                      修改偏好
                    </button>
                  )}
                </div>

                {preferencesOpen && (
                  <div className="mt-3.5 space-y-4 border-t border-line-soft pt-3.5">
                    <SubscriptionProfileSummary profile={profile} />
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        className={primaryBtn}
                        onClick={() => setEditing(true)}
                      >
                        修改偏好
                      </button>
                      <button
                        type="button"
                        className={dangerBtn}
                        disabled={saving}
                        onClick={() => setConfirmReset(true)}
                      >
                        清除偏好
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                className={secondaryBtn}
                disabled={loading}
                onClick={() => {
                  setPage(1);
                  setRetry((value) => value + 1);
                }}
              >
                {loading ? "更新中…" : "刷新"}
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-tile border border-hot/25 bg-hot-soft px-4 py-3 text-[13.5px] text-hot"
              >
                <span>{error}</span>
                <div className="flex flex-wrap gap-2">
                  {error.includes("过期") || error.includes("失效") ? (
                    <button
                      type="button"
                      className={secondaryBtn}
                      onClick={() => window.location.reload()}
                    >
                      刷新重新登录
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={secondaryBtn}
                      onClick={() => setRetry((value) => value + 1)}
                    >
                      重试
                    </button>
                  )}
                </div>
              </div>
            )}

            <SubscriptionFeed
              profile={profile}
              data={data}
              loading={loading}
              saving={saving}
              query={query}
              onQuery={(value) => {
                setQuery(value);
                setPage(1);
              }}
              onPage={(value) => {
                setPage(value);
                window.scrollTo({ top: 0, behavior: "auto" });
              }}
              onSave={savePresentation}
              onEditPreferences={() => setEditing(true)}
            />
          </>
        )
      )}

      {confirmReset && (
        <ConfirmDialog
          title="确认清除所有订阅偏好？"
          description="清除后将移除你已选择的学院、关注方向、重点分栏与降噪规则，并重新进入首次定制流程。"
          confirmLabel="确认清除"
          danger
          busy={saving}
          onConfirm={() => void reset()}
          onCancel={() => setConfirmReset(false)}
        />
      )}
    </div>
  );
}
