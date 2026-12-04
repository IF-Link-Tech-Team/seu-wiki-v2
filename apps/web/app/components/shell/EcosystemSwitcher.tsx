import { useEffect, useId, useRef, useState } from "react";
import type { SiteUrls } from "../../lib/site-directory.server";
import { IconArrowUpRight, IconNineDots } from "../icons";

interface EcosystemSite {
  key: string;
  name: string;
  desc: string;
  href: string;
  current?: boolean;
}

function fallbackUrls(): Pick<SiteUrls, "website" | "forum" | "accounts" | "seu" | "seuForum" | "futuremap" | "token" | "lobby"> {
  const isOffline =
    typeof window !== "undefined" &&
    (window.location.hostname === "dev.w33d.xyz" || window.location.hostname.endsWith(".dev.w33d.xyz"));
  if (isOffline) {
    return {
      website: "https://dev.w33d.xyz",
      forum: "https://forum.dev.w33d.xyz",
      accounts: "https://accounts.dev.w33d.xyz",
      seu: "https://seu.dev.w33d.xyz",
      seuForum: "https://seu-forum.dev.w33d.xyz",
      futuremap: "https://futuremap.dev.w33d.xyz",
      token: "https://token.dev.w33d.xyz",
      lobby: "https://lobby.dev.w33d.xyz",
    };
  }
  return {
    website: "https://iflink.tech",
    forum: "https://forum.iflink.tech",
    accounts: "https://accounts.iflink.tech",
    seu: "https://seu.wiki",
    seuForum: "https://forum.seu.wiki",
    futuremap: "https://futuremap.seu.wiki",
    token: "https://token.iflink.tech",
    lobby: "https://lobby.iflink.tech",
  };
}

export function EcosystemSwitcher({ siteUrls }: { siteUrls?: SiteUrls }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const urls = siteUrls ?? fallbackUrls();
  const sites: EcosystemSite[] = [
    { key: "website", name: "IF.Link 官网", desc: "生态主页与动态", href: urls.website },
    { key: "forum", name: "IF.Base 社区", desc: "综合交流社区", href: urls.forum },
    { key: "accounts", name: "账户中心", desc: "统一身份与安全", href: urls.accounts },
    { key: "seu", name: "SEU Wiki", desc: "东大信息与手册", href: urls.seu, current: true },
    { key: "seuForum", name: "SEU 论坛", desc: "校园经验讨论", href: urls.seuForum },
    { key: "futuremap", name: "FutureMap", desc: "毕业去向与规划", href: urls.futuremap },
    { key: "token", name: "词来 Token", desc: "AI 模型与额度", href: urls.token },
    { key: "lobby", name: "IF.Platform Lobby", desc: "服务与站点导航", href: urls.lobby },
  ];

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="menu"
        aria-label="切换 IF.Link 生态站点"
        title="IF.Link 生态"
        className={`grid size-8 place-items-center rounded-control transition-colors duration-150 ${
          open
            ? "bg-bg-sunk text-ink ring-1 ring-inset ring-line"
            : "text-ink-3 hover:bg-bg-sunk hover:text-ink"
        }`}
      >
        <IconNineDots size={15} />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="IF.Link 生态导航"
          className="anim-drop-in absolute left-0 top-[calc(100%+8px)] z-50 w-[304px] rounded-panel border border-line bg-surface p-2 text-ink shadow-[var(--shadow-pop)]"
        >
          <div className="flex items-center justify-between px-2 pb-1.5 pt-1">
            <span className="text-[11px] font-semibold tracking-[0.06em] text-ink-4">IF.LINK 生态</span>
            <span className="text-[10.5px] text-ink-4">跨站直达</span>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {sites.map((site) =>
              site.current ? (
                <a
                  key={site.key}
                  href={site.href}
                  role="menuitem"
                  aria-current="page"
                  onClick={() => setOpen(false)}
                  className="flex flex-col justify-between gap-0.5 rounded-tile bg-bg-sunk px-2.5 py-2 text-left ring-1 ring-inset ring-line transition-colors"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="min-w-0 truncate text-[12.5px] font-semibold text-ink">{site.name}</span>
                    <span className="shrink-0 rounded-full bg-accent px-1.5 py-[1px] text-[10px] font-semibold leading-tight text-accent-contrast">
                      当前
                    </span>
                  </div>
                  <span className="truncate text-[11px] text-ink-3">{site.desc}</span>
                </a>
              ) : (
                <a
                  key={site.key}
                  href={site.href}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="group flex flex-col justify-between gap-0.5 rounded-tile px-2.5 py-2 text-left transition-colors hover:bg-bg-sunk"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="min-w-0 truncate text-[12.5px] font-semibold text-ink transition-colors group-hover:text-accent">
                      {site.name}
                    </span>
                    <IconArrowUpRight
                      size={12}
                      className="shrink-0 text-ink-4 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                    />
                  </div>
                  <span className="truncate text-[11px] text-ink-4 transition-colors group-hover:text-ink-3">
                    {site.desc}
                  </span>
                </a>
              ),
            )}
          </div>
        </div>
      )}
    </div>
  );
}
