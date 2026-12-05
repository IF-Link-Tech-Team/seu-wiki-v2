import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import type { SubscriptionProfile } from "@aihot/contracts/subscription";
import { fromOptimizedProfile, legacyTopicExtras, toOptimizedProfile, type OptimizedProfile } from "@aihot/contracts/subscription-onboarding";
import { columnsForGroups, defaultPresentation } from "@aihot/contracts/subscription-presentation";
import { OPTIMIZED_TOPIC_GROUPS } from "@aihot/industry/subscription-onboarding";
import { CollegePicker } from "./CollegePicker";
import {
  addFollowedCollege,
  CAMPUS_LOCATIONS,
  CONTENT_TYPES,
  DEGREES,
  ENROLLMENT_YEARS,
  PUBLISHER_GROUPS,
  selectOwnCollege,
  subscribedGroupIds,
} from "./onboarding-data";
import { TopicBubblePicker } from "./TopicBubblePicker";

export const SUBSCRIPTION_DRAFT_STORAGE_KEY = "seuwiki.subscription.draft.v1";

function loadDraftFallback(): OptimizedProfile | null {
  try {
    const raw = sessionStorage.getItem(SUBSCRIPTION_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OptimizedProfile>;
    if (!parsed?.userIdentity || !parsed?.subscriptionPreferences) return null;
    return parsed as OptimizedProfile;
  } catch {
    return null;
  }
}

export function clearSavedSubscriptionDraft() {
  try {
    sessionStorage.removeItem(SUBSCRIPTION_DRAFT_STORAGE_KEY);
  } catch {}
}

export function saveSubscriptionDraftSnapshot(draft: OptimizedProfile) {
  try {
    sessionStorage.setItem(SUBSCRIPTION_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {}
}

export function OptimizedOnboarding({
  initialProfile,
  welcome = false,
  compact = false,
  onComplete,
  onCancel,
  onResetRequest,
}: {
  initialProfile?: SubscriptionProfile | null;
  welcome?: boolean;
  compact?: boolean;
  onComplete: (profile: SubscriptionProfile) => Promise<void>;
  onCancel?: () => void;
  onResetRequest?: () => void;
}) {
  const errorId = useId();
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [draft, setDraft] = useState<OptimizedProfile>(() => toOptimizedProfile(initialProfile));
  const [uncommittedCollege, setUncommittedCollege] = useState(false);

  const initialPinned = useMemo(() => {
    const basePresentation = initialProfile?.presentation ?? (initialProfile ? defaultPresentation(initialProfile) : null);
    return (basePresentation?.columns ?? []).flatMap((col) => (col.groupId ? [col.groupId] : []));
  }, [initialProfile]);

  const [pinnedGroups, setPinnedGroups] = useState<string[]>(initialPinned);
  const [pinnedTouched, setPinnedTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const submitLock = useRef(false);

  useEffect(() => {
    const cached = loadDraftFallback();
    if (cached) {
      setDraft(cached);
      setRestoredDraft(true);
      clearSavedSubscriptionDraft();
    }
  }, []);

  const extras = useMemo(() => legacyTopicExtras(draft), [draft]);
  const subscribedGroups = useMemo(
    () =>
      subscribedGroupIds({
        topicGroups: draft.subscriptionPreferences.topicGroups,
        topics: draft.subscriptionPreferences.topics,
      }),
    [draft.subscriptionPreferences.topicGroups, draft.subscriptionPreferences.topics],
  );

  // Keep pinned focus columns aligned with currently subscribed groups once user starts pinning.
  const effectivePinned = useMemo(() => {
    const valid = pinnedGroups.filter((id) => subscribedGroups.includes(id)).slice(0, 2);
    if (pinnedTouched || initialPinned.length > 0) return valid;
    return subscribedGroups.slice(0, 2);
  }, [pinnedGroups, subscribedGroups, pinnedTouched, initialPinned.length]);

  const totalTopicCount =
    draft.subscriptionPreferences.topicGroups.length + draft.subscriptionPreferences.topics.length;
  const totalCollegeCount =
    (draft.userIdentity.college ? 1 : 0) + draft.subscriptionPreferences.followedColleges.length;

  function togglePinned(groupId: string) {
    setPinnedTouched(true);
    setPinnedGroups((current) => {
      const base = current.filter((id) => subscribedGroups.includes(id));
      if (base.includes(groupId)) return base.filter((id) => id !== groupId);
      if (base.length >= 2) return [base[1]!, groupId];
      return [...base, groupId];
    });
  }

  function toggleArrayItem(
    key: "publishers" | "excludedContentTypes" | "excludedLocations",
    item: string,
  ) {
    setDraft((prev) => {
      const list = prev.subscriptionPreferences[key];
      const nextList = list.includes(item) ? list.filter((v) => v !== item) : [...list, item];
      return {
        ...prev,
        subscriptionPreferences: { ...prev.subscriptionPreferences, [key]: nextList },
      };
    });
  }

  async function handleSubmit() {
    if (submitLock.current || submitting) return;
    setError("");
    if (!draft.userIdentity.degree) {
      setError("请先在「校园身份」中选择培养层次（本科生 / 硕士生 / 博士生）。");
      return;
    }
    if (uncommittedCollege) {
      setError("所在学院尚未从候选列表中点选。请点选一个规范学院全称后再保存。");
      return;
    }
    if (!draft.userIdentity.college) {
      setError("请先在「校园身份」中选择所在学院。");
      return;
    }
    if (!draft.userIdentity.enrollmentYear) {
      setError("请先在「校园身份」中选择入学年份。");
      return;
    }

    let nextProfile: SubscriptionProfile;
    try {
      nextProfile = fromOptimizedProfile(draft, initialProfile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "订阅设置格式有误，请检查后重试。");
      return;
    }

    if (pinnedTouched || !initialProfile?.presentation) {
      const view = initialProfile?.presentation?.view ?? "columns";
      nextProfile = {
        ...nextProfile,
        presentation: { view, columns: columnsForGroups(effectivePinned) },
      };
    }

    submitLock.current = true;
    setSubmitting(true);
    try {
      saveSubscriptionDraftSnapshot(draft);
      await onComplete(nextProfile);
      clearSavedSubscriptionDraft();
    } catch (err) {
      setError(err instanceof Error ? err.message : "设置未能保存，请稍后重试。");
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  const groupMeta = (id: string) => OPTIMIZED_TOPIC_GROUPS.find((g) => g.id === id);

  return (
    <section
      aria-label={welcome || !initialProfile ? "首次使用设置" : "修改订阅偏好"}
      className={compact ? "space-y-5 p-4 md:p-5" : "space-y-5"}
    >
      {!compact && (
        <header className="flex flex-col gap-3 border-b border-line pb-3.5 pt-2 md:flex-row md:flex-wrap md:items-center md:justify-between lg:pt-0">
          <h1 className="text-[22px] font-bold tracking-tight text-accent-ink dark:text-accent">
            个性化订阅
          </h1>
          <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row md:flex-wrap md:items-center">
            {onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-[15px] font-medium text-ink-2 transition-colors hover:border-ink-4 hover:text-ink md:min-h-10 md:w-auto md:text-[13px]"
              >
                取消修改，返回订阅流
              </button>
            ) : (
              <Link
                to="/"
                className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-[15px] font-medium text-ink-2 transition-colors hover:border-ink-4 hover:text-ink md:min-h-10 md:w-auto md:text-[13px]"
              >
                暂不设置，先逛精选
              </Link>
            )}
          </div>
        </header>
      )}

      {restoredDraft && (
        <div
          role="status"
          className="rounded-tile border border-accent/30 bg-accent-soft px-4 py-2.5 text-[13px] text-accent-ink dark:text-accent"
        >
          已为你恢复刚才尚未保存的定制草稿，确认无误后点击保存即可生效。
        </div>
      )}

      {error && (
        <div
          id={errorId}
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-tile border border-hot/25 bg-hot-soft px-4 py-3 text-[13.5px] text-hot"
        >
          <span>{error}</span>
          {error.includes("另一页面更新") && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-8 items-center rounded-full border border-hot/35 bg-surface px-3 text-[12.5px] font-medium text-hot hover:bg-hot/10"
            >
              刷新最新设置
            </button>
          )}
        </div>
      )}

      <div className={compact ? "space-y-5" : "grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_328px]"}>
        <div className="space-y-5">
          {/* Module 1: Campus Identity (Plan A) */}
          <section className="card p-4 md:p-5" aria-labelledby="onboarding-identity-heading">
            <div className="mb-4">
              <h2 id="onboarding-identity-heading" className="text-[16px] font-semibold text-ink md:text-[15.5px]">
                校园身份
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-[220px_minmax(0,1fr)_148px]">
              <div>
                <div className="mb-1.5 flex items-baseline justify-between">
                  <span className="text-[12.5px] font-semibold text-ink-2">
                    培养层次 <span className="text-hot">*</span>
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label="培养层次"
                  className="grid grid-cols-3 rounded-control border border-line bg-bg-sunk p-1"
                >
                  {DEGREES.map((degree) => {
                    const active = draft.userIdentity.degree === degree;
                    return (
                      <button
                        key={degree}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => {
                          setError("");
                          setDraft((prev) => ({
                            ...prev,
                            userIdentity: { ...prev.userIdentity, degree },
                          }));
                        }}
                        className={`min-h-8 rounded-mark text-[13px] transition-colors ${
                          active
                            ? "bg-raised font-semibold text-accent-ink shadow-[var(--shadow-thumb)] dark:text-accent"
                            : "text-ink-3 hover:text-ink"
                        }`}
                      >
                        {degree}
                      </button>
                    );
                  })}
                </div>
              </div>

              <CollegePicker
                mode="single"
                label="所在学院"
                required
                value={draft.userIdentity.college}
                invalid={uncommittedCollege}
                errorId={uncommittedCollege ? errorId : undefined}
                onUncommittedChange={setUncommittedCollege}
                onChange={(college) => {
                  setError("");
                  setDraft((prev) => {
                    const updated = selectOwnCollege(college, prev.subscriptionPreferences.followedColleges);
                    return {
                      ...prev,
                      userIdentity: { ...prev.userIdentity, college: updated.college },
                      subscriptionPreferences: {
                        ...prev.subscriptionPreferences,
                        followedColleges: updated.followedColleges,
                      },
                    };
                  });
                }}
              />

              <div>
                <label
                  htmlFor="onboarding-enrollment-year"
                  className="mb-1.5 block text-[12.5px] font-semibold text-ink-2"
                >
                  入学年份 <span className="text-hot">*</span>
                </label>
                <select
                  id="onboarding-enrollment-year"
                  required
                  value={draft.userIdentity.enrollmentYear}
                  onChange={(event) => {
                    setError("");
                    setDraft((prev) => ({
                      ...prev,
                      userIdentity: { ...prev.userIdentity, enrollmentYear: event.target.value },
                    }));
                  }}
                  className="h-10 w-full rounded-control border border-line-strong bg-raised px-3 text-[13.5px] text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"
                >
                  <option value="">请选择年份</option>
                  {ENROLLMENT_YEARS.map((year) => (
                    <option key={year} value={year}>
                      {year} 级
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {draft.userIdentity.college && (
              <label className="mt-4 flex cursor-pointer items-center gap-2.5 rounded-control border border-line-soft bg-surface-2 px-3.5 py-2.5 text-[13px] text-ink-2">
                <input
                  type="checkbox"
                  checked={draft.subscriptionPreferences.followOwnCollege}
                  onChange={(event) =>
                    setDraft((prev) => ({
                      ...prev,
                      subscriptionPreferences: {
                        ...prev.subscriptionPreferences,
                        followOwnCollege: event.target.checked,
                      },
                    }))
                  }
                  className="size-4 accent-[var(--accent)]"
                />
                <span>
                  自动接收「{draft.userIdentity.college}」发布或面向本院的重要通知
                </span>
              </label>
            )}

            <div className="mt-4 border-t border-line-soft pt-4">
              <CollegePicker
                mode="multiple"
                label="额外关注的学院（选填，最多 10 个）"
                values={draft.subscriptionPreferences.followedColleges}
                exclude={draft.userIdentity.college ? [draft.userIdentity.college] : []}
                placeholder="点此浏览或输入简称添加其他学院…"
                onAdd={(college) =>
                  setDraft((prev) => ({
                    ...prev,
                    subscriptionPreferences: {
                      ...prev.subscriptionPreferences,
                      followedColleges: addFollowedCollege(
                        prev.subscriptionPreferences.followedColleges,
                        college,
                        prev.userIdentity.college,
                      ),
                    },
                  }))
                }
                onRemove={(college) =>
                  setDraft((prev) => ({
                    ...prev,
                    subscriptionPreferences: {
                      ...prev.subscriptionPreferences,
                      followedColleges: prev.subscriptionPreferences.followedColleges.filter(
                        (item) => item !== college,
                      ),
                    },
                  }))
                }
              />
            </div>
          </section>

          {/* Module 2: Refined Paper-Craft Topic Bubbles (Plan C) */}
          <section className="card p-4 md:p-5" aria-labelledby="onboarding-topics-heading">
            <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="onboarding-topics-heading" className="text-[15.5px] font-semibold text-ink">
                兴趣主题
              </h2>
              <span className="text-[12px] text-ink-4">
                已选 {draft.subscriptionPreferences.topicGroups.length} 个整组、
                {draft.subscriptionPreferences.topics.length} 个标签
              </span>
            </div>

            <TopicBubblePicker
              value={{
                topicGroups: draft.subscriptionPreferences.topicGroups,
                topics: draft.subscriptionPreferences.topics,
              }}
              legacyExtras={extras}
              onChange={(nextTopics) =>
                setDraft((prev) => ({
                  ...prev,
                  subscriptionPreferences: {
                    ...prev.subscriptionPreferences,
                    topicGroups: nextTopics.topicGroups,
                    topics: nextTopics.topics,
                  },
                }))
              }
            />
          </section>

          {/* Module 3: Departments & Noise Reduction (Collapsible) */}
          <details className="card group p-4 md:p-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
              <div>
                <h2 className="text-[15.5px] font-semibold text-ink">
                  额外盯紧部门与降噪规则（选填）
                </h2>
                <p className="mt-0.5 text-[12.5px] text-ink-3">
                  指定特别关注的校内机构，或屏蔽不想看的内容类型与线下校区。
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-line bg-surface-2 px-3 py-1 text-[12px] font-medium text-ink-3 group-open:border-accent/35 group-open:text-accent-ink dark:group-open:text-accent">
                展开 / 收起
              </span>
            </summary>

            <div className="mt-4 space-y-5 border-t border-line-soft pt-4">
              {/* Subscription scope */}
              <div>
                <div className="mb-2 text-[13px] font-semibold text-ink-2">消息覆盖范围</div>
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {(
                    [
                      [
                        "interest",
                        "按关注方向精准筛选（推荐）",
                        "只看本院通知、所选方向和特别关注部门的消息。",
                      ],
                      [
                        "identity_all",
                        "接收全部与我身份相符的通知",
                        "覆盖全校面向你所在层次的公开通知，仅过滤下方排除项。",
                      ],
                    ] as const
                  ).map(([mode, title, desc]) => {
                    const active = draft.subscriptionPreferences.mode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            subscriptionPreferences: { ...prev.subscriptionPreferences, mode },
                          }))
                        }
                        className={`rounded-card border p-3.5 text-left transition-colors ${
                          active
                            ? "border-accent bg-accent-softer"
                            : "border-line bg-surface-2 hover:border-line-strong"
                        }`}
                      >
                        <div className="text-[13.5px] font-semibold text-ink">{title}</div>
                        <div className="mt-1 text-[12px] leading-relaxed text-ink-3">{desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Publishers */}
              <div className="space-y-3">
                <div className="text-[13px] font-semibold text-ink-2">
                  额外盯紧的学校部门
                  <span className="ml-2 text-[12px] font-normal text-ink-4">
                    这些部门发的新通知会直接进入你的订阅流
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {PUBLISHER_GROUPS.map((group) => (
                    <div
                      key={group.label}
                      className="rounded-tile border border-line-soft bg-surface-2 p-3"
                    >
                      <div className="mb-2 text-[12px] font-semibold text-ink-3">{group.label}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {group.values.map((publisher) => {
                          const active = draft.subscriptionPreferences.publishers.includes(publisher);
                          return (
                            <button
                              key={publisher}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleArrayItem("publishers", publisher)}
                              className={`min-h-8 rounded-full border px-3 py-1 text-[12.5px] transition-colors ${
                                active
                                  ? "border-accent bg-accent-soft font-semibold text-accent-ink dark:text-accent"
                                  : "border-line bg-raised text-ink-2 hover:border-line-strong"
                              }`}
                            >
                              {active ? `✓ ${publisher}` : publisher}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Exclusions */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <div className="mb-2 text-[13px] font-semibold text-ink-2">不看的内容类型</div>
                  <div className="flex flex-wrap gap-1.5">
                    {CONTENT_TYPES.map((type) => {
                      const excluded = draft.subscriptionPreferences.excludedContentTypes.includes(type);
                      return (
                        <button
                          key={type}
                          type="button"
                          aria-pressed={excluded}
                          onClick={() => toggleArrayItem("excludedContentTypes", type)}
                          className={`min-h-9 rounded-full border px-3.5 text-[12.5px] transition-colors ${
                            excluded
                              ? "border-hot/40 bg-hot-soft font-semibold text-hot line-through"
                              : "border-line bg-raised text-ink-2 hover:border-line-strong"
                          }`}
                        >
                          {type}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[13px] font-semibold text-ink-2">
                    不看的线下校区活动
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {CAMPUS_LOCATIONS.map((loc) => {
                      const excluded = draft.subscriptionPreferences.excludedLocations.includes(loc);
                      return (
                        <button
                          key={loc}
                          type="button"
                          aria-pressed={excluded}
                          onClick={() => toggleArrayItem("excludedLocations", loc)}
                          className={`min-h-9 rounded-full border px-3.5 text-[12.5px] transition-colors ${
                            excluded
                              ? "border-hot/40 bg-hot-soft font-semibold text-hot line-through"
                              : "border-line bg-raised text-ink-2 hover:border-line-strong"
                          }`}
                        >
                          {loc}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11.5px] text-ink-4">
                    线上活动或跨校区通知仍会自动保留，不会误屏蔽。
                  </p>
                </div>
              </div>
            </div>
          </details>
        </div>

        {/* Right Sticky Summary & Focus Pinning (Plan A) */}
        <aside className={compact ? "" : "lg:sticky lg:top-5"}>
          <div className="rounded-sheet border border-line bg-surface p-4 shadow-[var(--shadow-card)] md:p-5">
            <div className="border-b border-line-soft pb-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-ink">我的订阅清单</h2>
                <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-accent-ink dark:text-accent">
                  实时预览
                </span>
              </div>
              <p className="mt-1 text-[12.5px] text-ink-3">
                {[
                  draft.userIdentity.degree || "未选层次",
                  draft.userIdentity.college || "未选学院",
                  draft.userIdentity.enrollmentYear ? `${draft.userIdentity.enrollmentYear} 级` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>

            <div className="mt-3.5 grid grid-cols-3 gap-2">
              <div className="rounded-control border border-line-soft bg-bg-sunk/70 px-2.5 py-2">
                <div className="text-[17px] font-bold text-accent-ink dark:text-accent">
                  {totalTopicCount}
                </div>
                <div className="text-[11px] text-ink-3">关注主题</div>
              </div>
              <div className="rounded-control border border-line-soft bg-bg-sunk/70 px-2.5 py-2">
                <div className="text-[17px] font-bold text-accent-ink dark:text-accent">
                  {totalCollegeCount}
                </div>
                <div className="text-[11px] text-ink-3">关注学院</div>
              </div>
              <div className="rounded-control border border-line-soft bg-bg-sunk/70 px-2.5 py-2">
                <div className="text-[17px] font-bold text-accent-ink dark:text-accent">
                  {effectivePinned.length} / 2
                </div>
                <div className="text-[11px] text-ink-3">重点分栏</div>
              </div>
            </div>

            {/* Focus columns linked directly to subscribed groups */}
            <div className="mt-4">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-ink-2">重点置顶分栏（最多 2 个）</span>
                <span className="text-[11px] text-ink-4">仅从已订阅方向中选</span>
              </div>
              {subscribedGroups.length > 0 ? (
                <div className="space-y-1.5">
                  {subscribedGroups.map((groupId) => {
                    const meta = groupMeta(groupId);
                    if (!meta) return null;
                    const rank = effectivePinned.indexOf(groupId);
                    const pinned = rank >= 0;
                    return (
                      <button
                        key={groupId}
                        type="button"
                        aria-pressed={pinned}
                        onClick={() => togglePinned(groupId)}
                        className={`flex min-h-10 w-full items-center justify-between rounded-control border px-3 py-2 text-[13px] transition-colors ${
                          pinned
                            ? "border-[var(--paper-amber-border)] bg-[var(--paper-amber-bg)] font-semibold text-[var(--paper-amber-ink)]"
                            : "border-line bg-surface-2 text-ink-2 hover:border-line-strong"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span aria-hidden="true">{meta.icon}</span>
                          {meta.label}
                        </span>
                        <span className="text-[11.5px]">
                          {pinned ? `★ 第 ${rank + 1} 栏` : "☆ 设为重点"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-control border border-dashed border-line bg-surface-2 px-3 py-2.5 text-[12px] text-ink-4">
                  在左侧点选至少一个主题气泡后，可在这里置顶最多 2 个重点分栏。
                </p>
              )}
            </div>

            <div className="mt-5 space-y-2.5 border-t border-line-soft pt-4">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit()}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-accent px-5 text-[14px] font-semibold text-accent-contrast shadow-[0_6px_16px_-6px_rgba(49,126,100,0.45)] transition-colors hover:bg-accent-ink disabled:opacity-45"
              >
                {submitting
                  ? "正在保存订阅设置…"
                  : welcome || !initialProfile
                    ? "保存并开启我的订阅流"
                    : "保存订阅偏好"}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[12px] text-ink-4">
                <span>修改需点击上方按钮保存</span>
                {onResetRequest && initialProfile && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={onResetRequest}
                    className="font-medium text-hot hover:underline disabled:opacity-40"
                  >
                    清除偏好
                  </button>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
