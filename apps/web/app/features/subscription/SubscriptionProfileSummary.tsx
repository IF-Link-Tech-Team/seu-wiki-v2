import type { SubscriptionProfile } from "@aihot/contracts/subscription";
import { OPTIMIZED_TOPIC_GROUPS } from "@aihot/industry/subscription-onboarding";
import { SUBSCRIPTION_TAXONOMY as TAX } from "@aihot/industry/subscription-v2";

const tags = TAX.tags as readonly { id: string; label: string; dimension: string; reserved: boolean }[];
const tagLabel = (id: string) => tags.find((t) => t.id === id)?.label ?? id;
const groupLabel = (id: string) => OPTIMIZED_TOPIC_GROUPS.find((g) => g.id === id)?.label ?? id;

export function SubscriptionProfileSummary({ profile }: { profile: SubscriptionProfile }) {
  const identityParts = [
    profile.degree,
    profile.college,
    profile.enrollmentYear ? `${profile.enrollmentYear} 级` : "",
  ].filter(Boolean);
  const focusColumns = (profile.presentation?.columns ?? []).filter((col) => col.topics.length > 0);
  const excludedTypes = (profile.excludedTypes ?? []).map(tagLabel);
  const excludedLocations = (profile.excludedLocations ?? []).map((id) =>
    id.startsWith("location:") ? `${id.slice("location:".length)}校区` : id,
  );

  return (
    <dl className="space-y-2 text-[13.5px] leading-relaxed">
      <div className="flex flex-wrap gap-x-2">
        <dt className="text-ink-4">身份与学院：</dt>
        <dd className="text-ink">{identityParts.join(" · ") || "尚未填写"}</dd>
      </div>
      {!!profile.followColleges?.length && (
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-ink-4">额外关注学院：</dt>
          <dd className="text-ink">{profile.followColleges.join("、")}</dd>
        </div>
      )}
      {!!profile.topicGroups?.length && (
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-ink-4">整组关注方向：</dt>
          <dd className="text-ink">{profile.topicGroups.map(groupLabel).join("、")}</dd>
        </div>
      )}
      <div className="flex flex-wrap gap-x-2">
        <dt className="text-ink-4">关注具体主题：</dt>
        <dd className="text-ink">
          {profile.interests.length
            ? profile.interests.map(tagLabel).join("、")
            : profile.topicGroups?.length
              ? "已按整组订阅"
              : "尚未选择"}
        </dd>
      </div>
      {focusColumns.length > 0 && (
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-ink-4">重点置顶分栏：</dt>
          <dd className="text-ink">{focusColumns.map((col) => col.name).join(" → ")}</dd>
        </div>
      )}
      {profile.publishers.length > 0 && (
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-ink-4">额外关注部门：</dt>
          <dd className="text-ink">{profile.publishers.map(tagLabel).join("、")}</dd>
        </div>
      )}
      {(excludedTypes.length > 0 || excludedLocations.length > 0) && (
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-ink-4">已开启降噪排除：</dt>
          <dd className="text-ink">{[...excludedTypes, ...excludedLocations].join("、")}</dd>
        </div>
      )}
    </dl>
  );
}
