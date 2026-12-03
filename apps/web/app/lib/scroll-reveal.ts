// 全站滚动渐显（IntersectionObserver）：元素进入视口 15% 时从下方 24px 以 400ms 缓出淡入上移，
// 同一组元素依次延迟 80ms，且只播放一次；SSR 首屏保持可见，减少动态偏好下自动跳过动画。
import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

const THRESHOLD = 0.15;
const DURATION_MS = 400;
const STAGGER_MS = 80;

function compareDomOrder(a: HTMLElement, b: HTMLElement): number {
  if (a === b) return 0;
  return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

export function useScrollReveal() {
  const { pathname, search } = useLocation();
  const scanRef = useRef<(() => void) | null>(null);

  // 单实例常驻监听整个 #main 生命周期，避免路由/参数切换时断开 observer 导致 pending 元素卡在透明状态。
  useEffect(() => {
    const root = document.getElementById("main");
    if (!root) return;

    const reduce =
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const revealed = new WeakSet<HTMLElement>();
    const observing = new WeakSet<HTMLElement>();
    const pendingSet = new Set<HTMLElement>();
    const cleanupTimers = new Set<ReturnType<typeof setTimeout>>();

    const finish = (el: HTMLElement) => {
      pendingSet.delete(el);
      observing.delete(el);
      revealed.add(el);
      el.classList.remove("reveal-pending", "reveal-visible");
      el.style.transitionDelay = "";
    };

    const revealBatch = (elements: HTMLElement[]) => {
      const byGroup = new Map<Element, HTMLElement[]>();
      for (const el of elements) {
        const group = el.closest("[data-reveal-group]") ?? el.parentElement ?? root;
        const list = byGroup.get(group);
        if (list) list.push(el);
        else byGroup.set(group, [el]);
      }

      for (const list of byGroup.values()) {
        list.sort(compareDomOrder);
        list.forEach((el, index) => {
          pendingSet.delete(el);
          observing.delete(el);
          revealed.add(el);
          const delay = index * STAGGER_MS;
          el.style.transitionDelay = delay > 0 ? `${delay}ms` : "";
          el.classList.remove("reveal-pending");
          el.classList.add("reveal-visible");
          const timer = setTimeout(() => {
            cleanupTimers.delete(timer);
            el.style.transitionDelay = "";
            el.classList.remove("reveal-visible");
          }, DURATION_MS + delay + 40);
          cleanupTimers.add(timer);
        });
      }
    };

    const handleEntries = (entries: IntersectionObserverEntry[], observer: IntersectionObserver) => {
      const entering: HTMLElement[] = [];
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        observer.unobserve(el);
        observing.delete(el);
        if (!revealed.has(el)) entering.push(el);
      }
      if (entering.length > 0) revealBatch(entering);
    };

    const standardObserver = reduce
      ? null
      : new IntersectionObserver((entries, obs) => handleEntries(entries, obs), { threshold: THRESHOLD });

    // 超高元素（高度超过视口 85%）可能无法达到 15% 交叉比例，回退到 5% 阈值避免一直不可见。
    const tallObserver = reduce
      ? null
      : new IntersectionObserver((entries, obs) => handleEntries(entries, obs), { threshold: 0.05 });

    const prepare = (el: HTMLElement) => {
      if (revealed.has(el) || observing.has(el)) return;
      if (reduce) {
        finish(el);
        return;
      }
      const rect = el.getBoundingClientRect();
      // 历史回退恢复滚动位置时，视口上方已滚过的元素直接显示，不重播。
      if (rect.height > 0 && rect.bottom < 0) {
        finish(el);
        return;
      }
      el.classList.add("reveal-pending");
      pendingSet.add(el);
      observing.add(el);
      const observer = rect.height > window.innerHeight * 0.85 ? tallObserver : standardObserver;
      observer?.observe(el);
    };

    const scan = (container: ParentNode = root) => {
      if (container instanceof HTMLElement && container.hasAttribute("data-reveal")) {
        prepare(container);
      }
      for (const el of container.querySelectorAll<HTMLElement>("[data-reveal]")) {
        prepare(el);
      }
    };

    scanRef.current = () => scan(root);
    scan(root);

    const mutation = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.removedNodes) {
          if (node instanceof HTMLElement) {
            for (const el of pendingSet) {
              if (!el.isConnected) {
                standardObserver?.unobserve(el);
                tallObserver?.unobserve(el);
                observing.delete(el);
                pendingSet.delete(el);
              }
            }
            break;
          }
        }
        for (const node of record.addedNodes) {
          if (node instanceof HTMLElement) scan(node);
        }
      }
    });
    mutation.observe(root, { childList: true, subtree: true });

    return () => {
      scanRef.current = null;
      mutation.disconnect();
      standardObserver?.disconnect();
      tallObserver?.disconnect();
      for (const timer of cleanupTimers) clearTimeout(timer);
      cleanupTimers.clear();
      // 卸载时兜底清除残留 pending，绝不让任何元素停留在不可见状态。
      for (const el of pendingSet) {
        el.classList.remove("reveal-pending", "reveal-visible");
        el.style.transitionDelay = "";
      }
      pendingSet.clear();
    };
  }, []);

  // 路由或筛选参数变化后，确保新渲染的元素被及时扫描。
  useEffect(() => {
    scanRef.current?.();
    const raf = requestAnimationFrame(() => scanRef.current?.());
    return () => cancelAnimationFrame(raf);
  }, [pathname, search]);
}
