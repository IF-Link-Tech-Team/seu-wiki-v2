import { useEffect, useMemo, useRef, useState } from "react";
import { smoothScrollTo } from "../../lib/smooth-scroll";

export interface GuideEntry { title: string; slug: string; groups: string[] }
export interface GuideArticle { title: string; slug: string; html: string }

interface Node { name: string; children: Node[]; article?: GuideEntry }

export function GuideContents({ articles }: { articles: GuideEntry[] }) {
  const navRef = useRef<HTMLElement>(null);
  const { tree, ordered } = useMemo(() => {
    const root: Node = { name: "", children: [] };
    const list = [...articles.filter((article) => article.slug !== "cr8aqk"), ...articles.filter((article) => article.slug === "cr8aqk")];
    for (const article of list) {
      let current = root;
      for (const group of article.groups) {
        let next = current.children.find((node) => !node.article && node.name === group);
        if (!next) { next = { name: group, children: [] }; current.children.push(next); }
        current = next;
      }
      current.children.push({ name: article.title, children: [], article });
    }
    return { tree: root.children, ordered: list };
  }, [articles]);

  const [activeSlug, setActiveSlug] = useState<string | null>(ordered[0]?.slug ?? null);

  useEffect(() => {
    const sections = ordered
      .map((a) => ({ slug: a.slug, el: document.getElementById(`guide-${a.slug}`) }))
      .filter((s): s is { slug: string; el: HTMLElement } => !!s.el);
    if (sections.length === 0) return;

    let raf = 0;
    const syncActive = () => {
      raf = 0;
      const offset = 120;
      let current = sections[0]!.slug;
      for (const s of sections) {
        if (s.el.getBoundingClientRect().top <= offset) current = s.slug;
        else break;
      }
      setActiveSlug((prev) => (prev === current ? prev : current));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(syncActive);
    };

    syncActive();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [ordered]);

  useEffect(() => {
    if (!activeSlug || !navRef.current) return;
    const activeLink = navRef.current.querySelector<HTMLAnchorElement>(`a[href="#guide-${activeSlug}"]`);
    if (!activeLink) return;
    let parent = activeLink.parentElement;
    while (parent && parent !== navRef.current) {
      if (parent.tagName === "DETAILS") (parent as HTMLDetailsElement).open = true;
      parent = parent.parentElement;
    }
    const scroller = navRef.current.closest(".overflow-y-auto");
    if (scroller) {
      const linkRect = activeLink.getBoundingClientRect();
      const boxRect = scroller.getBoundingClientRect();
      if (linkRect.top < boxRect.top + 16 || linkRect.bottom > boxRect.bottom - 16) {
        activeLink.scrollIntoView({ block: "nearest" });
      }
    }
  }, [activeSlug]);

  function render(nodes: Node[]) {
    return (
      <ul className="border-l border-line-soft pl-2">
        {nodes.map((node, i) => {
          const slug = node.article?.slug;
          const active = !!slug && slug === activeSlug;
          return (
            <li key={`${node.name}-${i}`}>
              {node.article ? (
                <a
                  href={`#guide-${node.article.slug}`}
                  aria-current={active ? "location" : undefined}
                  className={`block rounded-control px-2 py-2 wrap-anywhere transition-colors duration-150 ${
                    active ? "bg-accent-soft font-semibold text-accent" : "text-ink-3 hover:bg-bg-sunk hover:text-accent"
                  }`}
                >
                  {node.name}
                </a>
              ) : (
                <details open>
                  <summary className="cursor-pointer py-2 font-semibold wrap-anywhere text-ink">{node.name}</summary>
                  {render(node.children)}
                </details>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <nav
      ref={navRef}
      aria-label="生存指南 2.0 目录"
      className="text-sm leading-normal"
      onClick={(event) => {
        const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href^='#guide-']");
        if (!link) return;
        const hash = link.getAttribute("href");
        if (!hash) return;
        const id = hash.slice(1);
        const target = document.getElementById(id);
        const mobileContents = event.currentTarget.closest("details");
        if (mobileContents) mobileContents.open = false;
        if (target) {
          event.preventDefault();
          const slug = id.replace(/^guide-/, "");
          setActiveSlug(slug);
          const targetY = target.getBoundingClientRect().top + window.scrollY - 24;
          smoothScrollTo(targetY, 600);
          window.history.replaceState(null, "", hash);
        }
      }}
    >
      {render(tree)}
      <p className="mt-4 text-[13px] leading-normal text-ink-4">
        东南大学校友编写团队原著，IF.Link 社区经授权非商业转载整理，著作权归原作者团队，禁止商业用途。
        <a className="text-accent hover:underline" href="https://github.com/IF-Link-Tech-Team/seu-survival-guide-2.0">原稿出处</a>
      </p>
    </nav>
  );
}

export function GuideReader({ articles }: { articles: GuideArticle[] }) {
  // 原索引的致谢在序言前；默认从序言阅读，并把致谢放在全文末尾。
  const preface = articles.find((article) => article.slug === "ol2iwr");
  const acknowledgements = articles.find((article) => article.slug === "cr8aqk");
  const ordered = [preface, ...articles.filter((article) => article !== preface && article !== acknowledgements), acknowledgements].filter((article): article is GuideArticle => !!article);
  return (
    <div className="pb-10">
      <h1 className="browse-title pt-6 lg:pt-0">生存指南 2.0（2023）</h1>
      {ordered.map((article) => (
        <article id={`guide-${article.slug}`} key={article.slug} className="scroll-mt-6 border-b border-line-soft py-8 last:border-b-0">
          <h2 className="text-[22px] font-extrabold leading-snug tracking-[-0.02em] wrap-anywhere text-ink md:text-[24px]">{article.title}</h2>
          <div className="prose mt-6" dangerouslySetInnerHTML={{ __html: article.html }} />
        </article>
      ))}
    </div>
  );
}
