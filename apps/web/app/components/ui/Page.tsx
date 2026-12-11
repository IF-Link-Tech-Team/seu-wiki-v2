/** @deprecated Astryx v2 Stage 1 — legacy layout/AsideCard/EmptyState wrappers retained only for unrefactored Stage 2 pages; replace with @astryxdesign/core primitives in Stage 3. */
import type { ReactNode } from "react";
import { Link } from "react-router";
import { IconChevronRight } from "../icons";
import { EmptyPaperArt } from "../PaperArt";

/**
 * The reading template, one of the site's two page widths (the other is the full-width feeds and
 * boards): a main column and an aside (300px, 340px on wide screens) in a container that fills a 16:9
 * screen and centres on wider ones (--page-max-reading); long text keeps its own reading measure
 * inside the main column.
 * On phones the aside follows the main column; the footer closes the whole frame.
 */
export function ReadingLayout({ children, aside, footer, className = "", asideClassName = "" }: { children: ReactNode; aside?: ReactNode; footer?: ReactNode; className?: string; asideClassName?: string }) {
  return (
    <div className={`mx-auto grid max-w-[var(--page-max-reading)] grid-cols-1 gap-8 pb-14 pt-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-10 lg:pt-0 ${className}`}>
      <div className="min-w-0">{children}</div>
      {aside && <aside className={`min-w-0 space-y-4 lg:sticky lg:top-6 lg:self-start ${asideClassName}`}>{aside}</aside>}
      {footer && <div className="min-w-0 lg:col-span-2">{footer}</div>}
    </div>
  );
}

/**
 * Long reads (articles, terms, privacy): single column below 1024px (760px reading measure);
 * from lg (1024px) the right rail sits beside the centred column. `railTop` clears a sticky top bar.
 */
export function ArticleLayout({ children, right, railTop = "top-6" }: { children: ReactNode; left?: ReactNode; right?: ReactNode; railTop?: string }) {
  return (
    <div className="mx-auto grid max-w-[var(--page-max-reading)] grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-x-10">
      <div className="min-w-0">
        <div className="mx-auto max-w-[760px]">{children}</div>
      </div>
      <aside className="hidden lg:block">
        <div className={`sticky ${railTop} ml-auto max-h-[calc(100dvh-3rem)] max-w-[260px] space-y-8 overflow-y-auto overscroll-contain pb-6 scrollbar-thin`}>{right}</div>
      </aside>
    </div>
  );
}

/** A titled block in an article rail: a hairline, a small grey title, then the content; no card. */
export function RailSection({ title, children, className = "" }: { title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`border-t border-line pt-3.5 ${className}`}>
      <h2 className="text-[12px] font-semibold text-ink-3">{title}</h2>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

/** A small titled card in a reading page's aside. */
export function AsideCard({ title, children, className = "" }: { title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** "完整榜单 →" style link used in card headers. */
export function MoreLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="inline-flex items-center gap-0.5 whitespace-nowrap text-[12px] font-semibold text-accent hover:text-accent-ink">
      {children}
      <IconChevronRight size={13} />
    </Link>
  );
}

/** Quiet empty / unavailable state inside a card or list. */
export function EmptyState({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-14 text-center md:px-6">
      <EmptyPaperArt className="mb-3" />
      <div className="text-[17px] font-bold tracking-[-0.01em] text-ink-2 md:text-[16px]">{title}</div>
      {children && <p className="mt-2 max-w-[65ch] text-[16px] leading-relaxed text-ink-4 md:text-[13px]">{children}</p>}
      {action && <div className="mt-4 w-full md:w-auto">{action}</div>}
    </div>
  );
}
