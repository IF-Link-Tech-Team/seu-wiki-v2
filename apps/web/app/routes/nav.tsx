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
      className="card card-hover group flex h-full flex-col gap-1.5 bg-surface p-4 transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-[1px] hover:border-accent/40"
    >
      <div className="flex items-start gap-2">
        <span className="min-w-0 text-[15px] font-semibold leading-snug text-ink transition-colors group-hover:text-accent">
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
          className="ml-auto mt-0.5 shrink-0 text-ink-4 transition-[color,transform] duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent"
        />
      </div>
      <span className="mono truncate text-[12px] text-accent/90 transition-colors group-hover:text-accent">
        {site.host}
      </span>
      <p className="mt-0.5 flex-1 text-[13px] leading-relaxed text-ink-3">{site.description}</p>
    </a>
  );
}

export default function OfficialNavPage() {
  const { sourceOptions } = useLoaderData<typeof loader>();

  return (
    <div className="pb-10">
      <FeedTopBar active="nav" title="官网导航" sourceOptions={sourceOptions} sourceTargetPath="/" />

      <div className="space-y-6">
        {OFFICIAL_NAV_GROUPS.map((section) => {
          const sites = OFFICIAL_NAV_SITES.filter((s) => s.group === section.key);
          return (
            <section key={section.key} aria-labelledby={`official-nav-${section.key}`}>
              <div className="mb-2.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h2 id={`official-nav-${section.key}`} className="text-[15.5px] font-bold text-accent">
                  {section.name}
                </h2>
                <span className="num text-[12px] text-ink-4">{sites.length}</span>
                <p className="text-[12.5px] text-ink-4">{section.blurb}</p>
              </div>
              <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {sites.map((site) => (
                  <li key={site.url}>
                    <SiteCard site={site} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
