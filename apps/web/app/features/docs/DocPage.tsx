// 长文阅读页（手册与经验共用）：宋体标题、文首署名/时间/来源信息块、桌面左侧目录树、
// 移动端顶部锚点、文末上一篇/下一篇连续阅读。
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import type { DocDetail, SurvivalPartView } from "@aihot/contracts/site";
import { IconChevronLeft, IconChevronRight } from "../../components/icons";
import { smoothScrollTo } from "../../lib/smooth-scroll";

function docHref(slug: string) {
  return `/${slug}`;
}

/** 目录树（桌面左侧）：篇 → 组 → 条目。 */
export function DocTree({ parts, activeSlug }: { parts: SurvivalPartView[]; activeSlug: string | null }) {
  return (
    <nav className="space-y-3 text-sm leading-normal" aria-label="手册目录">
      {parts.map((part) => (
        <details key={part.key} open={activeSlug ? part.groups.some((g) => g.items.some((i) => i.slug === activeSlug)) : part.key === "preface"}>
          <summary className="cursor-pointer select-none py-2 font-semibold text-ink">{part.label}</summary>
          <div className="space-y-2 border-l border-line-soft pl-2">
            {part.groups.map((g) => (
              <div key={g.key}>
                <div className="space-y-0.5">
                  {g.items.map((it) => (
                    <Link
                      key={it.slug}
                      to={docHref(it.slug)}
                      aria-current={it.slug === activeSlug ? "page" : undefined}
                      className={`block rounded-control px-2 py-2 wrap-anywhere ${it.slug === activeSlug ? "bg-accent-soft font-medium text-accent" : "text-ink-3 hover:bg-bg-sunk hover:text-ink"}`}
                    >
                      {it.title}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </details>
      ))}
    </nav>
  );
}

function useActiveHeading(ids: string[]) {
  const [activeId, setActiveId] = useState<string | null>(ids[0] ?? null);
  useEffect(() => {
    const targets = ids
      .map((id) => ({ id, el: document.getElementById(id) }))
      .filter((t): t is { id: string; el: HTMLElement } => !!t.el);
    if (targets.length === 0) return;
    let raf = 0;
    const sync = () => {
      raf = 0;
      let current = targets[0]!.id;
      for (const t of targets) {
        if (t.el.getBoundingClientRect().top <= 120) current = t.id;
        else break;
      }
      setActiveId((prev) => (prev === current ? prev : current));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(sync);
    };
    sync();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [ids]);
  return [activeId, setActiveId] as const;
}

function scrollToHeading(id: string, onSelect?: (id: string) => void) {
  const target = document.getElementById(id);
  if (!target) return false;
  onSelect?.(id);
  smoothScrollTo(target.getBoundingClientRect().top + window.scrollY - 24, 600);
  window.history.replaceState(null, "", `#${id}`);
  return true;
}

/** 移动端顶部锚点：章内小节平滑跳转与当前章节高亮。 */
function AnchorBar({ headings, activeId, onSelect }: { headings: DocDetail["headings"]; activeId: string | null; onSelect: (id: string) => void }) {
  if (headings.length < 2) return null;
  return (
    <div className="scrollbar-none -mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 md:-mx-8 md:px-8 lg:hidden">
      {headings.map((h) => {
        const active = h.id === activeId;
        return (
          <a
            key={h.id}
            href={`#${h.id}`}
            aria-current={active ? "location" : undefined}
            onClick={(e) => {
              if (scrollToHeading(h.id, onSelect)) e.preventDefault();
            }}
            className={`chip shrink-0 ${active ? "border-accent/30 bg-accent-soft font-medium text-accent" : ""}`}
          >
            {h.text.length > 14 ? `${h.text.slice(0, 14)}…` : h.text}
          </a>
        );
      })}
    </div>
  );
}

/** 桌面端本页章节目录：点击 600ms 平滑滚动到锚点，滚动时自动高亮当前章节。 */
function SectionToc({ headings, activeId, onSelect }: { headings: DocDetail["headings"]; activeId: string | null; onSelect: (id: string) => void }) {
  if (headings.length < 2) return null;
  return (
    <nav aria-label="本页章节目录" className="mb-5 border-b border-line-soft pb-4 text-sm leading-normal">
      <div className="mb-1.5 px-2 text-[11.5px] font-semibold text-ink-4">本页目录</div>
      <ul className="space-y-0.5 border-l border-line-soft pl-2">
        {headings.map((h) => {
          const active = h.id === activeId;
          return (
            <li key={h.id}>
              <a
                href={`#${h.id}`}
                aria-current={active ? "location" : undefined}
                onClick={(e) => {
                  if (scrollToHeading(h.id, onSelect)) e.preventDefault();
                }}
                className={`block rounded-control px-2 py-1.5 text-[13px] wrap-anywhere transition-colors duration-150 ${
                  h.depth >= 3 ? "pl-4" : ""
                } ${active ? "bg-accent-soft font-semibold text-accent" : "text-ink-3 hover:bg-bg-sunk hover:text-accent"}`}
              >
                {h.text}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function MetaLine({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2 text-[12.5px] leading-relaxed">
      <span className="shrink-0 text-ink-4">{label}</span>
      <span className="min-w-0 text-ink-3">{children}</span>
    </div>
  );
}

export function DocPage({ doc, parts }: { doc: DocDetail; parts?: SurvivalPartView[] }) {
  const headings = useMemo(() => doc.headings.filter((h) => h.depth <= 3), [doc.headings]);
  const headingIds = useMemo(() => headings.map((h) => h.id), [headings]);
  const [activeId, setActiveId] = useActiveHeading(headingIds);
  const showAside = !!parts || headings.length >= 2;
  return (
    <div className={showAside ? "lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8" : ""}>
      {showAside && (
        <aside className="hidden lg:block">
          <div className="sticky top-6 max-h-[calc(100dvh-48px)] overflow-y-auto pb-6 pr-1">
            {parts && (
              <Link to="/handbook" className="mb-3 block text-[12.5px] text-ink-4 hover:text-accent">
                ← 东大生存指南
              </Link>
            )}
            <SectionToc headings={headings} activeId={activeId} onSelect={setActiveId} />
            {parts && <DocTree parts={parts} activeSlug={doc.slug} />}
          </div>
        </aside>
      )}
      <article className="mx-auto w-full min-w-0 max-w-[760px] pb-10">
        <AnchorBar headings={headings} activeId={activeId} onSelect={setActiveId} />
        <h1 className="font-serif text-[26px] font-bold leading-snug tracking-tight text-ink lg:text-[30px]">{doc.title}</h1>
        <div className="mt-3 space-y-1 rounded-panel bg-bg-sunk px-4 py-3">
          {doc.author && <MetaLine label="作者">{doc.author}</MetaLine>}
          {doc.occurredAt && <MetaLine label={doc.kind === "experience" ? "经历时间" : "原文时间"}>{doc.occurredAt}</MetaLine>}
          <MetaLine label="说明">长期内容以 Git 为编辑真源；时效注记（“更新：……”）保留在正文原处。{doc.kind === "experience" ? "个人经历不作为现行规则。" : ""}</MetaLine>
          {doc.sourceUrl && (
            <MetaLine label="来源">
              <a href={doc.sourceUrl} target="_blank" rel="noreferrer" className="break-all text-accent hover:underline">
                {doc.sourceUrl.includes("github.com") ? "编辑真源（GitHub）" : doc.sourceUrl}
              </a>
            </MetaLine>
          )}
        </div>
        {/* eslint-disable-next-line react/no-danger */}
        <div className="prose mt-6" dangerouslySetInnerHTML={{ __html: doc.html }} />
        <nav className="mt-10 flex items-stretch gap-3 border-t border-line pt-5" aria-label="连续阅读">
          {doc.prev ? (
            <Link to={docHref(doc.prev.slug)} className="group flex min-w-0 flex-1 items-center gap-2 rounded-panel px-3 py-2.5 ring-1 ring-line hover:ring-line-strong">
              <IconChevronLeft size={16} className="shrink-0 text-ink-4 group-hover:text-accent" />
              <span className="min-w-0">
                <span className="block text-[11.5px] text-ink-4">上一篇</span>
                <span className="block truncate text-[13px] text-ink-2 group-hover:text-ink">{doc.prev.title}</span>
              </span>
            </Link>
          ) : (
            <span className="flex-1" />
          )}
          {doc.next ? (
            <Link to={docHref(doc.next.slug)} className="group flex min-w-0 flex-1 items-center justify-end gap-2 rounded-panel px-3 py-2.5 text-right ring-1 ring-line hover:ring-line-strong">
              <span className="min-w-0">
                <span className="block text-[11.5px] text-ink-4">下一篇</span>
                <span className="block truncate text-[13px] text-ink-2 group-hover:text-ink">{doc.next.title}</span>
              </span>
              <IconChevronRight size={16} className="shrink-0 text-ink-4 group-hover:text-accent" />
            </Link>
          ) : (
            <span className="flex-1" />
          )}
        </nav>
      </article>
    </div>
  );
}
