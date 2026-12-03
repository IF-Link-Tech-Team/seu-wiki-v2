// 可控时长的平滑滚动工具（rAF + ease-out cubic）；用户主动滚轮/触控/按键时立即让出控制权。

let activeRaf = 0;
let cancelListeners: (() => void) | null = null;

function stopActiveScroll() {
  if (activeRaf) {
    cancelAnimationFrame(activeRaf);
    activeRaf = 0;
  }
  if (cancelListeners) {
    cancelListeners();
    cancelListeners = null;
  }
}

export function smoothScrollTo(targetY: number, durationMs: number) {
  if (typeof window === "undefined") return;
  stopActiveScroll();

  const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const goal = Math.min(Math.max(0, targetY), maxY);
  const startY = window.scrollY;
  const delta = goal - startY;

  if (Math.abs(delta) < 1 || durationMs <= 0 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    window.scrollTo(0, goal);
    return;
  }

  const onInterrupt = () => stopActiveScroll();
  const onKeyDown = (e: KeyboardEvent) => {
    if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) {
      stopActiveScroll();
    }
  };
  window.addEventListener("wheel", onInterrupt, { passive: true, once: true });
  window.addEventListener("touchstart", onInterrupt, { passive: true, once: true });
  window.addEventListener("keydown", onKeyDown, { passive: true });
  cancelListeners = () => {
    window.removeEventListener("wheel", onInterrupt);
    window.removeEventListener("touchstart", onInterrupt);
    window.removeEventListener("keydown", onKeyDown);
  };

  const startTime = performance.now();
  const step = (now: number) => {
    const progress = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - Math.pow(1 - progress, 3);
    window.scrollTo(0, startY + delta * eased);
    if (progress < 1) {
      activeRaf = requestAnimationFrame(step);
    } else {
      stopActiveScroll();
    }
  };
  activeRaf = requestAnimationFrame(step);
}
