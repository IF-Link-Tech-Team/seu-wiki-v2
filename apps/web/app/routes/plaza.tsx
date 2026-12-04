// 信息广场导览：与首页的信息流共用同一批公开数据，使用 Astryx Neutral 组件呈现
// （主张 + 站点规模 + 最新几条 + 手册入口），与全局浅色/深色模式无缝统一。
import {
  Badge,
  Button,
  Card,
  ClickableCard,
  Divider,
  EmptyState,
  Heading,
  HStack,
  Text,
  VStack,
} from "@astryxdesign/core";
import { useLoaderData } from "react-router";
import type { Route } from "./+types/plaza";
import type { PoolResponse, SiteStats } from "@aihot/contracts/site";
import { CATEGORY_LABELS, type CategoryKey } from "@aihot/contracts/taxonomy";
import { apiGet, loadOr404, queryString } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { IconArrowRight } from "../components/icons";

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
    ["收录动态", stats ? stats.items.toLocaleString("en-US") : "—", "ENTRIES"],
    ["信源", stats ? String(stats.sources) : "—", "SOURCES"],
    ["今日更新", stats ? String(stats.day.collected) : "—", "TODAY"],
  ] as const;

  return (
    <VStack gap={6} className="pb-10 pt-4 lg:pt-0">
      <Card padding={6} className="plaza-hero">
        <VStack gap={4} className="relative z-10">
          <HStack gap={2} align="center" wrap="wrap">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--if-signal-border)] bg-surface/90 px-3 py-1 text-[11.5px] font-medium tracking-[0.05em] text-ink-2 backdrop-blur-[2px]">
              <span className="if-signal-dot" aria-hidden="true" />
              <span className="mono">SEU WIKI · 东南大学信息站</span>
            </span>
          </HStack>

          <Heading level={1} type="display-2" weight="bold">
            先查手册，再问人。
          </Heading>

          <Text as="p" type="large" color="secondary" className="max-w-[540px]">
            信息广场聚合校内的讲座、通知与竞赛；生存指南记录每一届踩过的坑。所有条目由学生维护，随查随新。
          </Text>

          <HStack gap={3} wrap="wrap">
            <Button variant="primary" size="lg" label="浏览信息广场" href="#plaza-feed" />
            <Button variant="secondary" size="lg" label="生存指南" href="/handbook" />
            <Button variant="secondary" size="lg" label="进入完整精选" endContent={<IconArrowRight size={15} />} href="/" />
          </HStack>

          <Divider />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {figures.map(([label, value, code]) => (
              <div
                key={label}
                className="flex flex-col gap-1.5 rounded-card border border-line bg-surface/90 px-4 py-3.5 shadow-[var(--card-shadow)] backdrop-blur-[2px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <Text type="supporting" color="secondary">
                    {label}
                  </Text>
                  <span className="mono text-[10.5px] uppercase tracking-[0.08em] text-ink-4">
                    {code}
                  </span>
                </div>
                <Text type="display-3" weight="bold" hasTabularNumbers className="num tracking-[-0.03em]">
                  {value}
                </Text>
              </div>
            ))}
          </div>
        </VStack>
      </Card>

      <section id="plaza-feed" className="scroll-mt-6">
        <HStack justify="between" align="center" gap={3} className="mb-3">
          <HStack gap={2} align="center">
            <Heading level={2}>信息广场</Heading>
            <Badge variant="neutral" label="INFO PLAZA" />
          </HStack>
          <Button variant="ghost" size="sm" label="全部动态 →" href="/all" />
        </HStack>

        <Card padding={0}>
          {items.length === 0 ? (
            <EmptyState
              title="暂时没有可展示的动态"
              description="稍后再来看看，或前往全部动态浏览历史收录。"
              isCompact
            />
          ) : (
            <VStack gap={0}>
              {items.map((item, idx) => (
                <div key={item.id}>
                  {idx > 0 && <Divider />}
                  <ClickableCard
                    variant="transparent"
                    padding={4}
                    label={item.title}
                    href={`/items/${item.id}`}
                  >
                    <HStack gap={3} align="center" justify="between">
                      <Text type="code" color="secondary" hasTabularNumbers className="w-12 shrink-0">
                        {day(item.timelineAt)}
                      </Text>
                      <Badge
                        variant="neutral"
                        label={CATEGORY_LABELS[item.category as CategoryKey] ?? "动态"}
                      />
                      <Text type="body" weight="medium" maxLines={1} className="min-w-0 flex-1">
                        {item.title}
                      </Text>
                      <Text type="supporting" color="secondary" className="hidden shrink-0 sm:inline">
                        {item.source.name}
                      </Text>
                    </HStack>
                  </ClickableCard>
                </div>
              ))}
            </VStack>
          )}
        </Card>
      </section>

      <section>
        <HStack gap={2} align="center" className="mb-3">
          <Heading level={2}>生存指南</Heading>
          <Badge variant="neutral" label="SURVIVAL GUIDE" />
        </HStack>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {GUIDES.map((guide) => (
            <ClickableCard
              key={guide.n}
              label={`${guide.title} — ${guide.desc}`}
              href={guide.href}
              padding={5}
            >
              <VStack gap={1.5}>
                <Text type="code" color="secondary" hasTabularNumbers>
                  {guide.n}
                </Text>
                <Heading level={3}>{guide.title}</Heading>
                <Text as="p" type="supporting" color="secondary">
                  {guide.desc}
                </Text>
              </VStack>
            </ClickableCard>
          ))}
        </div>
      </section>

      <Text as="p" type="supporting" color="secondary" className="mono tracking-[0.06em]">
        SEU WIKI · MAINTAINED BY STUDENTS
      </Text>
    </VStack>
  );
}
