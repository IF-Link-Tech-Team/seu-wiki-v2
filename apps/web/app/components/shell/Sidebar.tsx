import { SITE } from "@aihot/industry/site";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import type { SiteUrls } from "../../lib/site-directory.server";
import { Wordmark } from "../Logo";
import { useChangelogSeen } from "../../lib/local-state";
import { EcosystemSwitcher } from "./EcosystemSwitcher";
import { SIDEBAR, tabIsActive, type NavItem } from "./nav";
import { ThemeSwitch } from "./ThemeSwitch";
import { AccountEntry } from "../../features/member/AccountEntry";

/** True while the changelog has an entry newer than the one this reader last opened. */
export function useChangelogDot(latestVersion: string | null): boolean {
  const seen = useChangelogSeen();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || !latestVersion) return false;
  return !seen || seen < latestVersion;
}

function SideLink({ item, dot }: { item: NavItem; dot: boolean }) {
  const { pathname } = useLocation();
  const isActive = tabIsActive(item, pathname);
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      prefetch="intent"
      aria-current={isActive ? "page" : undefined}
      className={`flex h-9 items-center gap-2.5 rounded-tile px-3 text-[13.5px] transition-colors duration-150 ${
        isActive
          ? "bg-bg-sunk font-semibold text-ink ring-1 ring-inset ring-line"
          : "font-medium text-ink-3 hover:bg-bg-sunk/60 hover:text-ink"
      }`}
    >
      <span className={`flex w-[20px] shrink-0 justify-center ${isActive ? "text-ink" : "text-ink-4"}`}>
        <Icon size={16} />
      </span>
      <span className="min-w-0 truncate">{item.label}</span>
      {(isActive || (dot && item.changelog)) && (
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {dot && item.changelog && <span className="size-1.5 rounded-full bg-hot" aria-label="有新的更新" />}
          {isActive && <span className="if-signal-dot" aria-hidden="true" />}
        </span>
      )}
    </Link>
  );
}

export function Sidebar({
  changelogVersion,
  memberAuth = false,
  siteUrls,
}: {
  changelogVersion: string | null;
  memberAuth?: boolean;
  siteUrls?: SiteUrls;
}) {
  const dot = useChangelogDot(changelogVersion);
  return (
    <aside className="sticky top-0 z-40 hidden h-dvh w-[192px] shrink-0 flex-col overflow-visible border-r border-line bg-sidebar text-ink lg:flex">
      <div className="flex min-h-0 flex-1 flex-col px-3 pt-5">
        <div className="mb-3 flex h-[44px] items-center justify-between gap-1 pl-1.5 pr-0.5">
          <Link to="/" className="flex min-w-0 items-center" aria-label={`${SITE.name} 首页`}>
            <Wordmark size={21} />
          </Link>
          <EcosystemSwitcher siteUrls={siteUrls} />
        </div>
        <nav className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 scrollbar-none" aria-label="主导航">
          {SIDEBAR.map((section) => (
            <div key={section.title}>
              <div className="px-3 pb-1 pt-3 text-[11px] font-semibold tracking-[0.08em] text-ink-4">{section.title}</div>
              <div className="flex flex-col gap-0.5">
                {section.items.map((item) => (
                  <SideLink key={item.to} item={item} dot={dot} />
                ))}
              </div>
            </div>
          ))}
        </nav>
      </div>

      <div className="shrink-0 border-t border-line bg-surface-2/60 px-2.5 pb-2.5 pt-2">
        <div className="space-y-1.5">
          <AccountEntry enabled={memberAuth} compact />
          <ThemeSwitch compact />
        </div>
        {SITE.icp && (
          <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer" className="mt-1.5 block px-1.5 text-[9.5px] leading-tight text-ink-4 hover:text-ink-2">
            {SITE.icp}
          </a>
        )}
      </div>
    </aside>
  );
}
