import { useEffect, useRef, useState } from "react";
import { IconArrowUp } from "../icons";
import { smoothScrollTo } from "../../lib/smooth-scroll";

/** A thin accent line while a navigation is in flight (shown only if it takes a moment). */
export function NavigationProgress({ active }: { active: boolean }) {
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (active) timer.current = setTimeout(() => setVisible(true), 150);
    else {
      if (timer.current) clearTimeout(timer.current);
      setVisible(false);
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [active]);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2px] overflow-hidden" aria-hidden="true">
      <div
        className="h-full origin-left bg-accent"
        style={{
          transform: `scaleX(${visible ? 0.85 : active ? 0 : 1})`,
          opacity: visible ? 1 : 0,
          transition: visible ? "transform 2.4s cubic-bezier(0.1, 0.7, 0.2, 1), opacity 120ms" : "transform 200ms, opacity 300ms 120ms",
        }}
      />
    </div>
  );
}

/** 滚动超过一屏后在右下角 24px 处淡入 48px 圆形回顶按钮，悬停轻浮，点击 500ms 平滑滚回顶部。 */
export function BackToTop() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > window.innerHeight);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  return (
    <button
      type="button"
      aria-label="回到顶部"
      onClick={() => smoothScrollTo(0, 500)}
      className={`glass-dock fixed bottom-[calc(84px+env(safe-area-inset-bottom))] right-4 z-30 flex size-12 items-center justify-center rounded-full text-accent transition-[opacity,transform,background-color,color,box-shadow] duration-200 ease-out hover:-translate-y-1 hover:bg-accent hover:text-accent-contrast md:right-8 lg:bottom-6 lg:right-6 ${
        shown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0"
      }`}
    >
      <IconArrowUp size={20} />
    </button>
  );
}
