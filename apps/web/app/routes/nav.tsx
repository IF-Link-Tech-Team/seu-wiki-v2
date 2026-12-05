// 官网导航：与信息广场共用顶栏的常用校内官网入口页，点击顶部「官网导航」站内切换。
import type { ReactNode } from "react";
import { useLoaderData } from "react-router";
import type { Route } from "./+types/nav";
import type { SourceListResponse, SourceOption } from "@aihot/contracts/site";
import {
  OFFICIAL_NAV_GROUPS,
  OFFICIAL_NAV_SITES,
  type OfficialSite,
  type OfficialSiteIconKey,
} from "@aihot/industry/official-nav";
import { apiGet } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { FeedTopBar } from "../features/feed/FeedTopBar";
import { IconArrowUpRight } from "../components/icons";

export async function loader({ request }: Route.LoaderArgs) {
  const sourceOptions = await apiGet<SourceListResponse>("/api/site/sources", { signal: request.signal })
    .then((r) => r.sources)
    .catch((): SourceOption[] => []);
  return { sourceOptions };
}

export function meta() {
  return pageMeta({
    title: "官网导航",
    description: "东南大学学生常用官方网站导航：信息门户、办事大厅、教务选课、云课堂、图书馆、SRTP、VPN、软件正版化与就业平台。",
    path: "/nav",
  });
}

export function headers() {
  return { "Cache-Control": "public, max-age=300, s-maxage=300, must-revalidate" };
}

/** 将域名拆为强视觉前缀（如 ehall）与弱化后缀（如 .seu.edu.cn），拉大首尾识别反差。 */
function splitHost(host: string): { head: string; tail: string } {
  const seuIndex = host.indexOf(".seu.edu.cn");
  if (seuIndex > 0) {
    return { head: host.slice(0, seuIndex), tail: host.slice(seuIndex) };
  }
  const match = host.match(/^([^/]+?)(\.(?:org|edu|com|gov|net)\.cn(?:\/.*)?|\.[^./]+(?:\/.*)?)$/);
  if (match && match[1] && match[2]) {
    return { head: match[1], tail: match[2] };
  }
  return { head: host, tail: "" };
}

const SITE_ICON_PATHS: Record<OfficialSiteIconKey, ReactNode> = {
  landmark: (
    <>
      <path d="M3 10h18M4 10l8-6 8 6M6 10v8M10 10v8M14 10v8M18 10v8M3 18h18M2 21h20" />
    </>
  ),
  graduation: (
    <>
      <path d="M2.5 9.5L12 5l9.5 4.5L12 14 2.5 9.5z" />
      <path d="M6 11.5v4.5c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5M20 10.5v5.5" />
    </>
  ),
  users: (
    <>
      <path d="M16 20v-1.5a3.5 3.5 0 00-3.5-3.5h-5A3.5 3.5 0 004 18.5V20" />
      <circle cx="10" cy="8" r="3.2" />
      <path d="M20 20v-1.5a3.5 3.5 0 00-2.5-3.3M15.5 4.8a3.2 3.2 0 010 6.4" />
    </>
  ),
  "id-card": (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.2" />
      <circle cx="9" cy="11" r="2" />
      <path d="M6.2 16a3 3 0 015.6 0M14.5 10h3.5M14.5 14h2.5" />
    </>
  ),
  apps: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.4" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.4" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.4" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.4" />
    </>
  ),
  video: (
    <>
      <rect x="3" y="5" width="18" height="13" rx="2.2" />
      <polygon points="10.2 9 15.2 11.5 10.2 14 10.2 9" fill="currentColor" stroke="none" />
      <path d="M8 21h8" />
    </>
  ),
  door: (
    <>
      <path d="M5 20V5a1.5 1.5 0 011.5-1.5h11A1.5 1.5 0 0119 5v15M3 20h18M15 12h.01" />
      <path d="M9 7.5h6v3H9z" />
    </>
  ),
  "calendar-check": (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M8 3v4M16 3v4M3.5 9.5h17M9 14.5l2 2 4-4" />
    </>
  ),
  lightbulb: (
    <>
      <path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.7.5 1 1.2 1 2.1h5c0-.9.3-1.6 1-2.1A6 6 0 0012 3z" />
    </>
  ),
  trophy: (
    <>
      <path d="M7 4h10v5a5 5 0 01-10 0V4zM7 6H4.5a1.5 1.5 0 000 3c0 1.8 1.1 3 2.5 3.3M17 6h2.5a1.5 1.5 0 010 3c0 1.8-1.1 3-2.5 3.3M12 14v5M8.5 19h7" />
    </>
  ),
  sparkles: (
    <>
      <path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8-4.8-1.7 4.8-1.7L12 3z" />
      <path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5a13 13 0 010 17M12 3.5a13 13 0 000 17" />
    </>
  ),
  sprout: (
    <>
      <path d="M12 20v-8M12 12c0-4.2 3-7 7.5-7 0 4.5-2.8 7-7.5 7zM12 14c0-3.4-2.5-5.8-6.5-5.8 0 3.8 2.3 5.8 6.5 5.8zM7 20h10" />
    </>
  ),
  flask: (
    <>
      <path d="M9.5 3.5h5M10.5 3.5v5.2L5.6 17.6A2 2 0 007.4 20.5h9.2a2 2 0 001.8-2.9l-4.9-8.9V3.5M7.8 14.5h8.4" />
    </>
  ),
  scroll: (
    <>
      <path d="M6 4.5h11a2 2 0 012 2v11a2.5 2.5 0 01-2.5 2.5H7.5A2.5 2.5 0 015 17.5V6a1.5 1.5 0 011-1.5z" />
      <path d="M9 9h6M9 12.5h6M9 16h3.5" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2" />
      <path d="M3.5 7l8.5 6 8.5-6" />
    </>
  ),
  cloud: (
    <>
      <path d="M7.5 18.5h9.5a4 4 0 00.7-7.9A5.5 5.5 0 007 9.2 3.8 3.8 0 007.5 18.5z" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3l7.5 3v5.5c0 4.7-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.8-7.5-9.5V6L12 3z" />
      <path d="M9.5 12l1.8 1.8 3.5-3.8" />
    </>
  ),
  "book-open": (
    <>
      <path d="M12 6.5c-2.2-1.6-5.2-2-8-1.5v13c2.8-.5 5.8-.1 8 1.5m0-13c2.2-1.6 5.2-2 8-1.5v13c-2.8-.5-5.8-.1-8 1.5m0-13v13" />
    </>
  ),
  package: (
    <>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
      <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5M8 5.25l8 4.5" />
    </>
  ),
  wifi: (
    <>
      <path d="M4 9.5a12 12 0 0116 0M7.2 13a7.5 7.5 0 019.6 0M10.4 16.5a2.8 2.8 0 013.2 0" />
      <circle cx="12" cy="19.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  bot: (
    <>
      <path d="M12 3.5v2.5M6 11.5h.01M18 11.5h.01" />
      <rect x="4.5" y="6" width="15" height="11" rx="3" />
      <circle cx="9.5" cy="11.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="11.5" r="1" fill="currentColor" stroke="none" />
      <path d="M9 17l-2 3.5L11.5 17" />
    </>
  ),
  cpu: (
    <>
      <rect x="6.5" y="6.5" width="11" height="11" rx="2" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="0.8" />
      <path d="M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3" />
    </>
  ),
  server: (
    <>
      <rect x="3.5" y="4.5" width="17" height="6" rx="1.6" />
      <rect x="3.5" y="13.5" width="17" height="6" rx="1.6" />
      <circle cx="7.5" cy="7.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="7.5" cy="16.5" r="0.9" fill="currentColor" stroke="none" />
      <path d="M11.5 7.5h5M11.5 16.5h5" />
    </>
  ),
  award: (
    <>
      <circle cx="12" cy="9" r="5" />
      <path d="M9 13.2L7.5 20.5 12 18l4.5 2.5-1.5-7.3" />
    </>
  ),
  "list-check": (
    <>
      <path d="M4 7.5l1.5 1.5 2.5-2.5M4 12.5l1.5 1.5 2.5-2.5M4 17.5l1.5 1.5 2.5-2.5M11 7.5h9M11 12.5h9M11 17.5h9" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <polygon points="15.8 8.2 13.7 13.7 8.2 15.8 10.3 10.3 15.8 8.2" />
    </>
  ),
  building: (
    <>
      <path d="M5 20V5.5A1.5 1.5 0 016.5 4h11A1.5 1.5 0 0119 5.5V20M3 20h18M9 8h2M13 8h2M9 12h2M13 12h2M10.5 20v-4h3v4" />
    </>
  ),
  library: (
    <>
      <path d="M4.5 5v14M8.5 5v14M12.5 5v14M16 5.5l3.5 13M3 19.5h18" />
    </>
  ),
  archive: (
    <>
      <rect x="3" y="4.5" width="18" height="4" rx="1" />
      <path d="M4.5 8.5v9.5a2 2 0 002 2h11a2 2 0 002-2V8.5M10 13h4" />
    </>
  ),
  wallet: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.2" />
      <path d="M15 11.5h5.5v3H15a1.5 1.5 0 010-3zM3.5 9.5h17" />
    </>
  ),
  network: (
    <>
      <circle cx="12" cy="5.5" r="2.2" />
      <circle cx="5.5" cy="18" r="2.2" />
      <circle cx="18.5" cy="18" r="2.2" />
      <path d="M12 7.7V12m0 0l-5 4.2M12 12l5 4.2" />
    </>
  ),
  briefcase: (
    <>
      <rect x="3.5" y="7.5" width="17" height="12" rx="2" />
      <path d="M9 7.5V5.5A1.5 1.5 0 0110.5 4h3A1.5 1.5 0 0115 5.5v2M3.5 12.5h17M10.5 12.5v2h3v-2" />
    </>
  ),
};

function SiteIcon({ icon, size = 18 }: { icon: OfficialSiteIconKey; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {SITE_ICON_PATHS[icon]}
    </svg>
  );
}

function SiteCard({ site }: { site: OfficialSite }) {
  const { head, tail } = splitHost(site.host);
  return (
    <a
      href={site.url}
      target="_blank"
      rel="noopener noreferrer"
      className="card card-hover group flex min-h-11 h-full items-center gap-3.5 px-4 py-3.5 hover:border-accent/40 active:scale-[0.98]"
    >
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-tile bg-accent-softer text-accent ring-1 ring-inset ring-accent/15 transition-colors duration-150 group-hover:bg-accent-soft group-hover:text-accent-ink dark:group-hover:text-accent"
      >
        <SiteIcon icon={site.icon} size={19} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="min-w-0 truncate text-[16px] font-semibold leading-snug text-ink transition-colors group-hover:text-accent md:text-[15px]">
            {site.name}
          </span>
          {site.networkTag === "campus" && (
            <span className="shrink-0 rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-medium leading-tight text-amber-ink">
              需校园网/VPN
            </span>
          )}
          {site.networkTag === "off-campus" && (
            <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium leading-tight text-accent">
              仅校外可用
            </span>
          )}
          <IconArrowUpRight
            size={15}
            className="ml-auto shrink-0 text-ink-4 transition-[color,transform] duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent"
          />
        </div>
        <span className="mono mt-0.5 flex min-w-0 items-baseline overflow-hidden leading-snug" title={site.host}>
          <span className="nav-host-head shrink-0 text-[13.5px] font-semibold tracking-[-0.01em] text-accent-ink transition-colors group-hover:text-accent dark:text-accent">
            {head}
          </span>
          {tail && (
            <span className="min-w-0 truncate text-[12px] font-normal text-ink-4/55 transition-colors group-hover:text-ink-4/85">
              {tail}
            </span>
          )}
        </span>
      </div>
    </a>
  );
}

export default function OfficialNavPage() {
  const { sourceOptions } = useLoaderData<typeof loader>();
  const groups = OFFICIAL_NAV_GROUPS.map((section) => ({
    ...section,
    sites: OFFICIAL_NAV_SITES.filter((s) => s.group === section.key),
  })).filter((section) => section.sites.length > 0);

  return (
    <div className="pb-10">
      <FeedTopBar active="nav" title="官网导航" sourceOptions={sourceOptions} sourceTargetPath="/" />

      <div className="space-y-7 pt-1">
        {groups.map((section) => (
          <section key={section.key} aria-labelledby={`official-nav-${section.key}`}>
            <h2 id={`official-nav-${section.key}`} className="mb-3 text-[20px] font-bold leading-snug tracking-[-0.015em] text-accent">
              {section.name}
            </h2>
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {section.sites.map((site) => (
                <li key={site.url}>
                  <SiteCard site={site} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
