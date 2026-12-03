// One report in a feed. Desktop (≥ 961px): a white card beside the time rail. Mobile: a compact row
// with a divider. One markup, two presentations, as on the original site.
import { memo } from "react";
import { Link } from "react-router";
import { IntentLink } from "../../components/ui/IntentLink";
import type { GroupInfo, FeedItemSummary, TimelineFilters } from "@aihot/contracts/site";
import { CATEGORY_LABELS } from "@aihot/contracts/taxonomy";
import { SelectedBadge } from "../../components/ui/Badge";
import { MediaThumbs, SourceLine, StarButton } from "./parts";
import { GroupDevelopments, GroupSources, LatestDevelopment } from "./ReadingGroup";
import { QuotedLine } from "../item/QuotedPost";
import { ActivityTimes, visibleActivityScheduleCount } from "./ActivityTimes";

export interface FeedItemProps {
  item: FeedItemSummary;
  group?: GroupInfo | null;
  filters?: TimelineFilters;
  read?: boolean;
  onOpen?: (id: string) => void;
  /** Show category and tags under the text (全部动态, topics, search). */
  showTags?: boolean;
  /** 「为你」命中的画像维度，显示为理由 chip。 */
  matchReasons?: string[];
}

export const FeedItem = memo(function FeedItem({ item, group, filters, read = false, onOpen, showTags = false, matchReasons }: FeedItemProps) {
  const isX = item.channel === "x" && !!item.x;
  const open = () => onOpen?.(item.id);
  const showSources = !!group && (group.additionalSourceCount > 0 || (group.developmentCount <= 1 && group.reportCount > 1));
  const showDevelopments = !!group?.story && group.developmentCount > 1;
  const tags = showTags ? item.tags.slice(0, 3) : [];
  const scheduleCount = visibleActivityScheduleCount(item.activitySchedule);
  const showSchedule = scheduleCount > 0;
  const sideSchedule = scheduleCount === 1;

  return (
    <article className="@container/feed relative min-w-0 lg:card lg:card-hover lg:px-4 lg:py-4" data-item-id={item.id}>
      <header className="flex min-h-[18px] items-center gap-2 text-[12.5px] leading-[18px] text-ink-4">
        <SourceLine item={item} className="text-ink-4" />
        {item.selected && (
          <span className="hidden lg:inline-flex">
            <SelectedBadge />
          </span>
        )}
        <span className="-my-1 ml-auto hidden shrink-0 pl-2 lg:inline-flex">
          <StarButton item={item} />
        </span>
      </header>

      <div className={`mt-2.5 min-w-0 ${sideSchedule ? "grid items-start gap-x-6 gap-y-3 lg:@min-[680px]/feed:grid-cols-[fit-content(52%)_minmax(0,1fr)]" : showSchedule ? "space-y-3" : ""}`}>
        <div className={`min-w-0 ${sideSchedule ? "lg:@min-[680px]/feed:pt-1.5" : ""}`}>
          <h3 className={`line-clamp-2 text-[17px] font-bold leading-[1.45] tracking-[-0.015em] wrap-anywhere lg:line-clamp-none ${read ? "text-ink-4" : "text-ink"}`}>
            <IntentLink to={`/items/${item.id}`} onClick={open} className="transition-colors after:absolute after:inset-0 after:content-[''] hover:text-accent">
              {item.title}
            </IntentLink>
          </h3>

          {isX && item.x!.media.length > 0 && <MediaThumbs media={item.x!.media} className="mt-2.5" />}
          {isX && item.x!.quoted?.text && <QuotedLine quoted={item.x!.quoted} />}

          {matchReasons && matchReasons.length > 0 && (
            <div className="relative z-10 mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] text-ink-4">为你放前面：</span>
              {matchReasons.map((r) => (
                <span key={r} className="chip border-accent/50 bg-transparent text-accent">
                  {r}
                </span>
              ))}
            </div>
          )}

          {(tags.length > 0 || (showTags && item.category)) && (
            <div className="relative z-10 mt-2 hidden flex-wrap gap-x-2.5 gap-y-1 text-[12px] text-ink-4 lg:flex">
              {showTags && item.category && (
                <Link to={`/all?category=${item.category}`} className="hover:text-accent">
                  {CATEGORY_LABELS[item.category]}
                </Link>
              )}
              {tags.map((t) => (
                <Link key={t} to={`/all?tag=${encodeURIComponent(t)}`} className="hover:text-accent">
                  #{t}
                </Link>
              ))}
            </div>
          )}
        </div>
        {showSchedule && item.activitySchedule && <ActivityTimes schedule={item.activitySchedule} />}
      </div>

      {group && <LatestDevelopment group={group} />}
      {(showSources || showDevelopments) && (
        <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-1">
          {showSources && <GroupSources group={group!} filters={filters} parentId={item.id} />}
          {showDevelopments && <GroupDevelopments group={{ ...group!, story: group!.story! }} filters={filters} parentId={item.id} />}
        </div>
      )}
    </article>
  );
});
