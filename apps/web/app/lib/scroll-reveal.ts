// 全站滚动渐显（IntersectionObserver）：元素进入视口 15% 时从下方 24px 以 400ms 缓出淡入上移，
// 同一组元素依次延迟 80ms，且只播放一次；SSR 首屏保持可见，减少动态偏好下自动跳过动画。
import { useEffect } from "react";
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

  useEffect(() => {
    const root = document.getElementById("main");
    if (!root) return;

    const reduce =
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const cleanupTimers = new Set<ReturnType<typeof setTimeout>>();

    const revealImmediately = (el: HTMLElement) => {
      el.style.transitionDelay = "";
      el.dataset.reveal = "done";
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
          const delay = index * STAGGER_MS;
          el.style.transitionDelay = delay > 0 ? `${delay}ms` : "";
          el.dataset.reveal = "visible";
          const timer = setTimeout(() => {
            cleanupTimers.delete(timer);
            el.style.transitionDelay = "";
            if (el.dataset.reveal === "visible") el.dataset.reveal = "done";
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
        if (el.dataset.reveal === "pending") entering.push(el);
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
      const state = el.dataset.reveal;
      if (state === "pending" || state === "visible" || state === "done") return;
      if (reduce) {
        revealImmediately(el);
        return;
      }
      const rect = el.getBoundingClientRect();
      // 历史回退恢复滚动位置时，视口上方已滚过的元素直接显示，不重播。
      if (rect.bottom < 0) {
        revealImmediately(el);
        return;
      }
      el.dataset.reveal = "pending";
      const observer = rect.height > window.innerHeight * 0.85 ? tallObserver : standardObserver;
      observer?.observe(el);
    };

    const scan = (container: ParentNode) => {
      if (container instanceof HTMLElement && container.hasAttribute("data-reveal")) {
        prepare(container);
      }
      for (const el of container.querySelectorAll<HTMLElement>("[data-reveal]")) {
        prepare(el);
      }
    };

    scan(root);

    const mutation = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLElement) scan(node);
        }
      }
    });
    mutation.observe(root, { childList: true, subtree: true });

    return () => {
      mutation.disconnect();
      standardObserver?.disconnect();
      tallObserver?.disconnect();
      for (const timer of cleanupTimers) clearTimeout(timer);
      cleanupTimers.clear();
    };
  }, [pathname, search]);
}
