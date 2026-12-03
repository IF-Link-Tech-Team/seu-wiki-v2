// 信息广场：与首页的信息流共用同一批公开数据，用一个面向访客的落地页呈现
// （主张 + 站点规模 + 最新几条 + 手册入口）。深色底沿用 pen 设计语言。
import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/plaza";
import type { PoolResponse, SiteStats } from "@aihot/contracts/site";
import { CATEGORY_LABELS, type CategoryKey } from "@aihot/contracts/taxonomy";
import { apiGet, loadOr404, queryString } from "../lib/api.server";
import { pageMeta } from "../lib/seo";

export async function loader({ request }: Route.LoaderArgs) {
  const [pool, stats] = await Promise.all([
    loadOr404<PoolResponse>(`/api/site/pool${queryString({ type: "feed" })}`, { signal: request.signal }),
    apiGet<SiteStats>("/api/site/stats", { signal: request.signal }).catch(() => null),
  ]);
  return { pool, stats };
}

export function meta() {
  return pageMeta({
    title: "信息广场",
    description: "东南大学信息站：讲座、通知、竞赛与经验，按时间汇在一处。",
    path: "/plaza",
  });
}

function day(iso: string) {
  return iso.slice(5, 10);
}

const GUIDES = [
  { n: "01", title: "新生入门", desc: "宿舍、食堂、场馆与办事流程。", href: "/handbook" },
  { n: "02", title: "学业与选课", desc: "培养方案、选课和绩点怎么算。", href: "/handbook" },
  { n: "03", title: "科研与竞赛", desc: "SRTP、组队与值得参加的赛事。", href: "/topics" },
  { n: "04", title: "经验论坛", desc: "保研、考研、留学与就业的讨论。", href: "/experience-forum" },
];

export default function Plaza() {
  const { pool, stats } = useLoaderData<typeof loader>();
  const items = pool.items.slice(0, 6);
  const figures = [
    ["收录动态", stats ? stats.items.toLocaleString("en-US") : "—"],
    ["信源", stats ? String(stats.sources) : "—"],
    ["今日更新", stats ? String(stats.day.collected) : "—"],
  ];

  return (
    <div className="rounded-panel bg-[#242021] px-6 py-8 text-[#f5f5f5] sm:px-8">
      <p className="mono text-[11px] tracking-[0.1em] text-[#b1fa63]">SEU WIKI · 东南大学信息站</p>
      <h1 className="mt-3 text-[34px] font-semibold leading-[1.15] tracking-[-0.02em] sm:text-[40px]">
        先查手册，再问人。
      </h1>
      <p className="mt-3 max-w-[520px] text-[15px] leading-relaxed text-white/70">
        信息广场聚合校内的讲座、通知与竞赛；生存指南记录每一届踩过的坑。所有条目由学生维护，随查随新。
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <a
          href="#plaza-feed"
          className="rounded-full bg-[#b1fa63] px-5 py-2.5 text-[14px] font-semibold text-[#242021]"
        >
          浏览信息广场
        </a>
        <Link
          to="/handbook"
          className="rounded-full bg-white/5 px-5 py-2.5 text-[14px] text-[#f5f5f5]"
        >
          生存指南
        </Link>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-3 rounded-card bg-[#1a1818] px-5 py-4 sm:grid-cols-3">
        {figures.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 sm:flex-col sm:items-start">
            <span className="text-[12px] text-white/50">{label}</span>
            <span className="mono text-[18px] text-[#f5f5f5]">{value}</span>
          </div>
        ))}
      </div>

      <section id="plaza-feed" className="mt-8 scroll-mt-6">
        <div className="flex items-center gap-3 pb-3">
          <span className="mono text-[11px] tracking-[0.1em] text-white/30">INFO PLAZA</span>
          <h2 className="text-[20px] font-semibold">信息广场</h2>
          <Link to="/all" className="ml-auto text-[12.5px] text-white/50 hover:text-[#f5f5f5]">
            全部动态 →
          </Link>
        </div>
        <div className="border-t border-white/15">
          {items.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-white/40">暂时没有可展示的动态。</p>
          ) : (
            items.map((item) => (
              <Link
                key={item.id}
                to={`/items/${item.id}`}
                className="flex items-center gap-4 border-b border-white/10 py-3.5"
              >
                <span className="mono w-10 shrink-0 text-[11px] text-white/30">{day(item.timelineAt)}</span>
                <span className="shrink-0 rounded-full bg-[#b1fa63]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#b1fa63]">
                  {CATEGORY_LABELS[item.category as CategoryKey] ?? "动态"}
                </span>
                <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium text-[#f5f5f5]">
                  {item.title}
                </span>
                <span className="hidden shrink-0 text-[12px] text-white/30 sm:block">{item.source.name}</span>
              </Link>
            ))
          )}
        </div>
      </section>

      <section className="mt-8">
        <div className="flex items-center gap-3 pb-3">
          <span className="mono text-[11px] tracking-[0.1em] text-white/30">SURVIVAL GUIDE</span>
          <h2 className="text-[20px] font-semibold">生存指南</h2>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {GUIDES.map((guide) => (
            <Link
              key={guide.n}
              to={guide.href}
              className="rounded-card bg-[#1a1818] px-5 py-4 transition hover:bg-[#1f1c1c]"
            >
              <span className="mono block text-[11px] text-white/30">{guide.n}</span>
              <span className="mt-2 block text-[17px] font-semibold">{guide.title}</span>
              <span className="mt-1 block text-[12.5px] leading-relaxed text-white/50">{guide.desc}</span>
            </Link>
          ))}
        </div>
      </section>

      <p className="mono mt-8 text-[11px] tracking-[0.08em] text-white/30">
        SEU WIKI · MAINTAINED BY STUDENTS
      </p>
    </div>
  );
}
