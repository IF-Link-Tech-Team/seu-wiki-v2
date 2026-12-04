// 官网导航：与信息广场共用顶栏的常用校内官网入口页，点击顶部「官网导航」站内切换。
import { useLoaderData } from "react-router";
import type { Route } from "./+types/nav";
import type { SourceListResponse, SourceOption } from "@aihot/contracts/site";
import { OFFICIAL_NAV_GROUPS, OFFICIAL_NAV_SITES, type OfficialSite } from "@aihot/industry/official-nav";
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

function SiteCard({ site }: { site: OfficialSite }) {
  return (
    <a
      href={site.url}
      target="_blank"
      rel="noopener noreferrer"
      className="card card-hover group flex h-full flex-col justify-between gap-2.5 px-4 py-3.5"
    >
      <div className="flex items-center gap-2">
        <span className="min-w-0 truncate text-[15px] font-semibold leading-snug tracking-[-0.01em] text-ink transition-colors duration-200 group-hover:text-accent">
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
          className="ml-auto shrink-0 text-ink-4 transition-[color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-[2px] group-hover:-translate-y-[2px] group-hover:text-ink"
        />
      </div>
      <div className="flex items-center">
        <span className="mono inline-flex max-w-full truncate rounded-mark border border-line-soft bg-bg-sunk/80 px-2 py-0.5 text-[11.5px] leading-snug text-ink-3 transition-colors duration-200 group-hover:border-line-strong group-hover:text-ink">
          {site.host}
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
            <ul
              className={`grid gap-2.5 ${
                section.sites.length === 4 ? "sm:grid-cols-2 xl:grid-cols-4" : "sm:grid-cols-2 xl:grid-cols-3"
              }`}
            >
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
