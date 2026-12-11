/** @deprecated Astryx v2 Stage 1 — legacy custom Tabs control retained only for unrefactored Stage 2 pages; replace with @astryxdesign/core/TabList in Stage 3. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { IconChevronLeft, IconChevronRight } from "../icons";
import { IntentLink } from "./IntentLink";
import { useEntrance } from "../../lib/hydration";

/** Where each switch's thumb sat when it last left, relative to its track. */
const thumbs = new Map<string, { left: number; width: number; at: number }>();

function placeOf(el: HTMLElement) {
  const tab = el.parentElement!.getBoundingClientRect();
  const track = el.closest("[data-pill-track]")?.getBoundingClientRect();
  return { left: tab.left - (track?.left ?? 0), width: tab.width, at: Date.now() };
}

/**
 * The white thumb inside the chosen option. It is rendered in place (so it is right without
 * JavaScript) and, when the choice moves, glides over from where the previous thumb was.
 */
function Thumb({ id }: { id: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const entrance = useEntrance();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const now = placeOf(el);
    const prev = thumbs.get(id);
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (entrance && !reduce && prev && now.at - prev.at < 1000 && (prev.left !== now.left || prev.width !== now.width) && el.animate) {
      el.animate(
        [{ transform: `translateX(${prev.left - now.left}px)`, width: `${prev.width}px` }, { transform: "translateX(0)", width: `${now.width}px` }],
        { duration: 300, easing: "cubic-bezier(0.25, 1, 0.5, 1)" },
      );
    }
    return () => {
      thumbs.set(id, placeOf(el));
    };
  }, [id, entrance]);
  return <span ref={ref} className="absolute inset-0 rounded-full bg-[var(--nav-active-bg)] shadow-[var(--shadow-thumb)] ring-1 ring-inset ring-[var(--nav-active-border)]" />;
}

export interface TabItem {
  key: string;
  label: ReactNode;
  /** Link target; tabs without one call onSelect. */
  to?: string;
  prefetch?: "intent";
  replace?: boolean;
  count?: number | null;
}

const SIZES = {
  md: "h-9 px-4 text-[14px]",
  sm: "h-8 px-3.5 text-[13px]",
  xs: "h-7 px-3 text-[12.5px]",
} as const;

/**
 * The site's one switch control: a grey pill track with a white thumb that glides to the chosen
 * option. Boards, categories, sources, report kinds, page sections and language all use it, so every
 * switch looks and moves the same. Scrolls sideways when it runs out of room; `fill` spreads the
 * options evenly across the available width.
 */
export function PillTabs({
  items, active, onSelect, layoutId, size = "md", label, fill = false, revealActive = false, scrollAffordance = false, className = "",
}: {
  items: TabItem[];
  active: string;
  onSelect?: (key: string) => void;
  /** Unique per control on a page, for the gliding thumb. */
  layoutId: string;
  size?: keyof typeof SIZES;
  label?: string;
  fill?: boolean;
  revealActive?: boolean;
  /** Show smooth edge fade masks and clickable scroll chevrons when tabs overflow horizontally. */
  scrollAffordance?: boolean;
  className?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScroll, setCanScroll] = useState({ left: false, right: false });

  const syncScrollState = useCallback(() => {
    if (!scrollAffordance) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    const left = scroller.scrollLeft > 2;
    const right = scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 2;
    setCanScroll((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, [scrollAffordance]);

  useLayoutEffect(() => {
    if (!revealActive) return;
    const reveal = () => {
      const scroller = scrollRef.current;
      const current = scroller?.querySelector("[aria-current='page'], [aria-selected='true']");
      if (!scroller || !current || !scroller.clientWidth) return;
      const { left, right } = current.getBoundingClientRect();
      const bounds = scroller.getBoundingClientRect();
      const pad = scrollAffordance ? 36 : 3;
      if (left < bounds.left + pad) scroller.scrollLeft += left - bounds.left - pad;
      else if (right > bounds.right - pad) scroller.scrollLeft += right - bounds.right + pad;
      syncScrollState();
    };
    reveal();
    window.addEventListener("resize", reveal);
    return () => window.removeEventListener("resize", reveal);
  }, [active, revealActive, scrollAffordance, syncScrollState]);

  useEffect(() => {
    if (!scrollAffordance) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    syncScrollState();
    const raf = requestAnimationFrame(syncScrollState);
    scroller.addEventListener("scroll", syncScrollState, { passive: true });
    window.addEventListener("resize", syncScrollState);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncScrollState) : null;
    ro?.observe(scroller);
    const track = scroller.firstElementChild;
    if (track && ro) ro.observe(track);
    return () => {
      cancelAnimationFrame(raf);
      scroller.removeEventListener("scroll", syncScrollState);
      window.removeEventListener("resize", syncScrollState);
      ro?.disconnect();
    };
  }, [scrollAffordance, syncScrollState, items.length, active]);

  const scrollByDir = (dir: -1 | 1) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const delta = Math.max(160, Math.round(scroller.clientWidth * 0.55));
    scroller.scrollBy({ left: dir * delta, behavior: "smooth" });
  };

  const links = items.some((t) => t.to);
  const Track = links ? "nav" : "div";
  const trackNode = (
    <Track
      data-pill-track=""
      aria-label={label}
      role={links ? undefined : "tablist"}
      className={`${fill ? "grid w-full" : "inline-flex w-max"} gap-0.5 rounded-full bg-bg-sunk p-[3px] ring-1 ring-inset ring-line-soft ${
        scrollAffordance ? "dark:bg-bg-muted" : "dark:bg-bg-muted/60"
      }`}
      style={fill ? { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } : undefined}
    >
      {items.map((t) => {
        const on = t.key === active;
        const inner = (
          <>
            {on && <Thumb id={layoutId} />}
            <span className="relative inline-flex items-center gap-1">
              {t.label}
              {t.count !== undefined && t.count !== null && <span className={`num text-[0.86em] font-normal ${on ? "text-[var(--nav-active-ink)]/80" : "text-ink-4"}`}>{t.count}</span>}
            </span>
          </>
        );
        const cls = `relative inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-full font-semibold outline-offset-1 transition-colors duration-150 active:scale-[0.98] ${SIZES[size]} ${on ? "text-[var(--nav-active-ink)]" : "text-ink-3 hover:text-ink"}`;
        const TabLink = t.prefetch === "intent" ? IntentLink : Link;
        return t.to ? (
          <TabLink key={t.key} to={t.to} replace={t.replace} preventScrollReset aria-current={on ? "page" : undefined} className={cls}>
            {inner}
          </TabLink>
        ) : (
          <button key={t.key} type="button" role="tab" aria-selected={on} onClick={() => onSelect?.(t.key)} className={cls}>
            {inner}
          </button>
        );
      })}
    </Track>
  );

  if (!scrollAffordance) {
    return (
      <div ref={scrollRef} className={`scrollbar-none max-w-full overflow-x-auto ${fill ? "w-full" : ""} ${className}`}>
        {trackNode}
      </div>
    );
  }

  return (
    <div className={`relative max-w-full overflow-hidden rounded-full ${fill ? "w-full" : ""} ${className}`}>
      <div ref={scrollRef} className="scrollbar-none max-w-full overflow-x-auto">
        {trackNode}
      </div>
      {canScroll.left && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-bg-sunk via-bg-sunk/90 to-transparent dark:from-bg-muted dark:via-bg-muted/90"
          />
          <button
            type="button"
            onClick={() => scrollByDir(-1)}
            aria-label="向左查看更多分类"
            className="absolute left-1 top-1/2 z-20 grid size-7 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface text-ink-2 shadow-[var(--shadow-thumb)] transition-colors duration-150 hover:bg-surface-hover hover:text-ink"
          >
            <IconChevronLeft size={14} />
          </button>
        </>
      )}
      {canScroll.right && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-14 bg-gradient-to-l from-bg-sunk via-bg-sunk/90 to-transparent dark:from-bg-muted dark:via-bg-muted/90"
          />
          <button
            type="button"
            onClick={() => scrollByDir(1)}
            aria-label="向右查看更多分类"
            className="absolute right-1 top-1/2 z-20 grid size-7 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface text-ink-2 shadow-[var(--shadow-thumb)] transition-colors duration-150 hover:bg-surface-hover hover:text-ink"
          >
            <IconChevronRight size={14} />
          </button>
        </>
      )}
    </div>
  );
}
