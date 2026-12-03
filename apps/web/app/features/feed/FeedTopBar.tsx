// Unified top bar shared across 精选, 订阅, 分类, 全部 and 官网导航 so switching views stays silky with zero jump.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { SourceOption } from "@aihot/contracts/site";
import { IconCompass } from "../../components/icons";
import { Wordmark } from "../../components/Logo";
import { beijingDate, beijingWeekday } from "../../lib/format";
import { CategoryTabs, SelectedSourceChips, UnifiedSearchFilter } from "./Filters";

function TodayLabel() {
  const today = beijingDate(Date.now());
  const [, m, d] = today.split("-").map(Number) as [number, number, number];
  return (
    <span className="text-[12.5px] text-ink-4" suppressHydrationWarning>
      {m}月{d}日 · {beijingWeekday(today).replace("星期", "周")}
    </span>
  );
}

/** 信息广场顶栏独立淡墨绿色「官网导航」入口，与左侧分类 tab 条明显区分，点击站内切换视图。 */
function OfficialNavButton({ active, compact = false }: { active: boolean; compact?: boolean }) {
  return (
    <Link
      to="/nav"
      prefetch="intent"
      preventScrollReset
      aria-current={active ? "page" : undefined}
      className={`inline-flex h-[38px] shrink-0 select-none items-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.98] ${
        compact ? "px-3 text-[12.5px]" : "px-3.5 text-[13px]"
      } ${
        active
          ? "bg-[#2b6552] text-white shadow-[0_0_0_3px_rgba(49,126,100,0.16),0_1px_4px_rgba(49,126,100,0.2)] ring-1 ring-inset ring-white/20 dark:bg-[#286352] dark:text-white dark:shadow-[0_0_0_3px_rgba(52,214,171,0.16)] dark:ring-[#5fe8c8]/45"
          : "bg-[#3a7a65] text-white shadow-[0_1px_2px_rgba(49,126,100,0.16)] ring-1 ring-inset ring-white/15 hover:bg-[#2f6b57] dark:bg-[#1e4b3e] dark:text-[#dff5ec] dark:ring-[#5fe8c8]/25 dark:hover:bg-[#255b4b]"
      }`}
    >
      <IconCompass size={compact ? 14 : 15} className="shrink-0" />
      <span>官网导航</span>
    </Link>
  );
}

export function FeedTopBar({
  active,
  title,
  sourceOptions,
  selectedSources = [],
  searchDefaultValue = "",
  searchKeep = {},
  searchAutoFocus = false,
  sourceTargetPath,
  hideSearch = false,
}: {
  active: string;
  title: string;
  sourceOptions: SourceOption[];
  selectedSources?: string[];
  searchDefaultValue?: string;
  searchKeep?: Record<string, string | null>;
  searchAutoFocus?: boolean;
  /** Kept for compatibility with /all search routes; the unified search box is always visible. */
  showMobileSearchBar?: boolean;
  /** Redirect target when picking a source on a route that doesn't filter by sources itself (e.g. /subscription). */
  sourceTargetPath?: string;
  /** Hide the global feed search box on routes that provide their own scoped search (e.g. /subscription). */
  hideSearch?: boolean;
}) {
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 80);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      data-sticky-topbar={stuck ? "stuck" : "top"}
      className={`mb-4 transition-[background-color,border-color,box-shadow] duration-200 ease-out lg:sticky lg:top-0 lg:z-30 lg:-mx-7 lg:-mt-6 lg:px-7 ${
        stuck
          ? "lg:border-b lg:border-line-soft lg:bg-bg/92 lg:shadow-[0_6px_20px_-14px_rgba(24,62,48,0.22)] lg:backdrop-blur-md dark:lg:bg-bg/90"
          : "lg:border-b lg:border-transparent"
      }`}
    >
      <h1 className="sr-only">{title}</h1>

      {/* Phones: clean brand bar, category strip + standalone 官网导航 button, and unified search+source box below. */}
      <div className="lg:hidden">
        <div className="flex h-13 items-center justify-between">
          <Wordmark size={20} className="text-ink" />
          <TodayLabel />
        </div>
        <div className="mt-1 flex items-center gap-2">
          <CategoryTabs active={active} layoutId="feed-top-tabs-mobile" size="sm" className="min-w-0 flex-1" />
          <OfficialNavButton active={active === "nav"} compact />
        </div>
        {!hideSearch && (
          <div className="mt-2.5">
            <UnifiedSearchFilter
              options={sourceOptions}
              selected={selectedSources}
              defaultValue={searchDefaultValue}
              keep={searchKeep}
              autoFocus={searchAutoFocus}
              targetPath={sourceTargetPath}
            />
          </div>
        )}
        {selectedSources.length > 0 && (
          <div className="mt-2">
            <SelectedSourceChips options={sourceOptions} selected={selectedSources} />
          </div>
        )}
      </div>

      {/* Desktop: sticky navbar that contracts from 80px to 64px over 200ms after scrolling past 80px. */}
      <div className="hidden lg:block">
        <div
          className={`flex items-center justify-between gap-3 transition-[height] duration-200 ease-out ${
            stuck ? "h-[64px]" : "h-[80px]"
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <CategoryTabs active={active} layoutId="feed-top-tabs" size="sm" className="min-w-0 shrink" />
            <OfficialNavButton active={active === "nav"} />
          </div>
          {!hideSearch && (
            <UnifiedSearchFilter
              options={sourceOptions}
              selected={selectedSources}
              defaultValue={searchDefaultValue}
              keep={searchKeep}
              autoFocus={searchAutoFocus}
              targetPath={sourceTargetPath}
              className="w-60 shrink-0 xl:w-72"
            />
          )}
        </div>
        {selectedSources.length > 0 && (
          <div className="pb-3">
            <SelectedSourceChips options={sourceOptions} selected={selectedSources} />
          </div>
        )}
      </div>
    </header>
  );
}
