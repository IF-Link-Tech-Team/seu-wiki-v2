import "./layers.css";
import "./app.css";
import { Theme } from "@astryxdesign/core/theme";
import { LinkProvider } from "@astryxdesign/core/Link";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { titled } from "./lib/seo";
import { SITE } from "@aihot/industry/site";
import {
  isRouteErrorResponse, Link, Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData, useLocation, useNavigation, useRouteError, useRouteLoaderData,
  type ShouldRevalidateFunction,
} from "react-router";
import { useEffect, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import type { Route } from "./+types/root";
import { Sidebar } from "./components/shell/Sidebar";
import { MobileTabBar } from "./components/shell/MobileTabBar";
import { BackToTop, NavigationProgress } from "./components/shell/Chrome";
import { RingMark } from "./components/Logo";
import { buttonClass } from "./components/ui/Controls";
import { applyDocumentTheme, THEME_BOOT_SCRIPT, useThemePreference, writeThemeCookie } from "./lib/local-state";
import { apiGet } from "./lib/api.server";
import { getSiteDirectory, type SiteUrls } from "./lib/site-directory.server";
import { useHydratedFlag } from "./lib/hydration";
import { useScrollReveal } from "./lib/scroll-reveal";

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.ico", sizes: "any" },
  { rel: "icon", type: "image/png", href: "/icon.png" },
  { rel: "apple-touch-icon", href: "/apple-icon.png" },
  { rel: "manifest", href: "/manifest.webmanifest" },
  { rel: "alternate", type: "application/rss+xml", title: `${SITE.name} — 精选`, href: "/feed.xml" },
];

interface SiteMeta {
  changelogVersion: string | null;
  memberAuth?: boolean;
  umamiOrigin?: string;
  siteDomains?: string;
  siteUrls?: SiteUrls;
}

export async function loader({ request }: Route.LoaderArgs) {
  const { env, urls } = await getSiteDirectory();
  const umamiOrigin = urls.umami;
  const siteDomains = env === "offline" ? new URL(urls.seu).host : "seu.wiki,www.seu.wiki";
  try {
    const meta = await apiGet<SiteMeta>("/api/site/meta", { signal: request.signal });
    return { ...meta, umamiOrigin, siteDomains, siteUrls: urls } satisfies SiteMeta;
  } catch {
    return { changelogVersion: null, umamiOrigin, siteDomains, siteUrls: urls } satisfies SiteMeta;
  }
}

export const shouldRevalidate: ShouldRevalidateFunction = () => false;

export function Layout({ children }: { children: React.ReactNode }) {
  const rootData = useRouteLoaderData<typeof loader>("root");
  const umamiOrigin = rootData?.umamiOrigin ?? "https://umami.iflink.tech";
  const siteDomains = rootData?.siteDomains ?? "seu.wiki,www.seu.wiki";
  return (
    <html lang={SITE.locale} data-theme="light" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#f1f1f1" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#1b1b1b" />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <script
          defer
          src={`${umamiOrigin}/script.js`}
          data-website-id="1b53b854-a92d-44c6-8b4b-e338a223822d"
          data-domains={siteDomains}
        />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration getKey={(location) => location.key} />
        <Scripts />
      </body>
    </html>
  );
}

/** Only a page nobody matched falls back to this; every page names itself. */
export function meta({ error }: Route.MetaArgs) {
  if (!error) return [];
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  return [{ title: titled(notFound ? "页面不存在" : "暂时无法加载") }, { name: "robots", content: "noindex" }];
}

/** Sidebar, main column and phone tab bar around a page (or an error). */
function SiteShell({
  changelogVersion,
  memberAuth = false,
  siteUrls,
  children,
}: {
  changelogVersion: string | null;
  memberAuth?: boolean;
  siteUrls?: SiteUrls;
  children: ReactNode;
}) {
  const navigation = useNavigation();
  useScrollReveal();
  return (
    <div className="flex min-h-dvh">
      <NavigationProgress active={navigation.state === "loading"} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-control focus:bg-surface focus:px-3 focus:py-2">
        跳到正文
      </a>
      <Sidebar changelogVersion={changelogVersion} memberAuth={memberAuth} siteUrls={siteUrls} />
      {/* Mobile (< 768px): single column with 16px side margins. Tablet (768px–1023px): 32px side margins.
          Desktop (≥ 1024px): sidebar + main area filling up to --page-max-wide. */}
      <main id="main" className="min-w-0 flex-1 pb-[calc(72px+env(safe-area-inset-bottom))] lg:px-8 lg:pb-[72px] lg:pt-6">
        <div className="mx-auto w-full px-4 md:px-8 lg:max-w-[var(--page-max-wide)] lg:px-0">{children}</div>
      </main>
      <MobileTabBar changelogVersion={changelogVersion} />
      <BackToTop />
    </div>
  );
}

function AstryxRouterLink({ to, href, ...props }: ComponentProps<typeof Link> & { href?: string }) {
  const dest = typeof to === "string" ? to : (href ?? "/");
  if (/^(?:https?:|mailto:|tel:|#)/i.test(dest)) {
    return <a href={dest} {...(props as ComponentProps<"a">)} />;
  }
  return <Link to={to ?? href ?? "/"} {...props} />;
}

function subscribeSystemTheme(cb: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function useResolvedMode(): "light" | "dark" {
  const pref = useThemePreference();
  const systemDark = useSyncExternalStore(
    subscribeSystemTheme,
    () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)").matches : false),
    () => false,
  );
  if (pref === "dark") return "dark";
  if (pref === "system") return systemDark ? "dark" : "light";
  return "light";
}

function AstryxProviders({ children }: { children: ReactNode }) {
  const pref = useThemePreference();
  const mode = useResolvedMode();
  useEffect(() => {
    applyDocumentTheme(mode);
    if (pref === "system") writeThemeCookie(mode);
  }, [mode, pref]);
  return (
    <Theme theme={neutralTheme} mode={mode}>
      <LinkProvider component={AstryxRouterLink}>{children}</LinkProvider>
    </Theme>
  );
}

export default function App() {
  const meta = useLoaderData<typeof loader>();
  useHydratedFlag();
  const { pathname } = useLocation();
  // The admin and the org portal have their own chrome.
  if (pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/org" || pathname.startsWith("/org/")) {
    return (
      <AstryxProviders>
        <Outlet />
      </AstryxProviders>
    );
  }
  return (
    <AstryxProviders>
      <SiteShell changelogVersion={meta.changelogVersion} memberAuth={meta.memberAuth} siteUrls={meta.siteUrls}>
        <Outlet />
      </SiteShell>
    </AstryxProviders>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const site = useRouteLoaderData<typeof loader>("root");
  const { pathname } = useLocation();
  const status = isRouteErrorResponse(error) ? error.status : 500;
  const notFound = status === 404;
  const body = (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-16">
      <div className="flex max-w-[65ch] flex-col items-center text-center">
        <RingMark className="mx-auto mb-5 size-10 text-accent" />
        <div className="mono text-[12px] text-ink-4">{status}</div>
        <h1 className="mt-2 text-[20px] font-bold text-ink">{notFound ? "页面不存在" : "页面加载失败"}</h1>
        <p role="alert" className="mt-2 max-w-[65ch] text-[16px] leading-relaxed text-ink-3 md:text-[13.5px]">
          {notFound
            ? "未能找到对应页面，可能链接有误或内容已下架，请返回精选或浏览全部动态。"
            : "服务端暂时无法响应当前请求，已加载的内容不受影响，请刷新重试或返回精选。"}
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2.5 md:flex-row">
          {!notFound && (
            <button type="button" onClick={() => window.location.reload()} className={buttonClass("primary")}>
              刷新重试
            </button>
          )}
          <Link to="/" className={buttonClass(notFound ? "primary" : "secondary")}>
            返回精选
          </Link>
          <Link to="/all" className={buttonClass("secondary")}>
            浏览全部
          </Link>
        </div>
      </div>
    </div>
  );
  // Admin errors stay inside the admin's own chrome; the org portal likewise.
  if (pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/org" || pathname.startsWith("/org/")) {
    return <AstryxProviders>{body}</AstryxProviders>;
  }
  return (
    <AstryxProviders>
      <SiteShell changelogVersion={site?.changelogVersion ?? null} siteUrls={site?.siteUrls}>{body}</SiteShell>
    </AstryxProviders>
  );
}
