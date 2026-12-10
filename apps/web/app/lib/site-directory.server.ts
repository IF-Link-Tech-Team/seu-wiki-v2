export type SiteEnv = "production" | "offline";

export interface SiteUrls {
  website: string;
  forum: string;
  accounts: string;
  token: string;
  lobby: string;
  api: string;
  auth: string;
  logtoAdmin: string;
  seu: string;
  seuForum: string;
  seuWiki: string;
  futuremap: string;
  plane: string;
  umami: string;
}

export const PROD_SITE_URLS: SiteUrls = {
  website: "https://iflink.tech",
  forum: "https://forum.iflink.tech",
  accounts: "https://accounts.iflink.tech",
  token: "https://token.iflink.tech",
  lobby: "https://lobby.iflink.tech",
  api: "https://api.iflink.tech",
  auth: "https://auth.iflink.tech",
  logtoAdmin: "https://logto-admin.iflink.tech",
  seu: "https://seu.wiki",
  seuForum: "https://forum.seu.wiki",
  seuWiki: "https://seuwiki.iflink.tech",
  futuremap: "https://futuremap.seu.wiki",
  plane: "https://plane.iflink.tech",
  umami: "https://umami.iflink.tech",
};

export const OFFLINE_SITE_URLS: SiteUrls = {
  website: "https://dev.w33d.xyz",
  forum: "https://forum.dev.w33d.xyz",
  accounts: "https://accounts.dev.w33d.xyz",
  token: "https://token.dev.w33d.xyz",
  lobby: "https://lobby.dev.w33d.xyz",
  api: "https://api.dev.w33d.xyz",
  auth: "https://auth.dev.w33d.xyz",
  logtoAdmin: "https://logto-admin.dev.w33d.xyz",
  seu: "https://seu.dev.w33d.xyz",
  seuForum: "https://seu-forum.dev.w33d.xyz",
  seuWiki: "https://seuwiki.dev.w33d.xyz",
  futuremap: "https://futuremap.dev.w33d.xyz",
  plane: "https://plane.dev.w33d.xyz",
  umami: "https://umami.dev.w33d.xyz",
};

export function resolveSiteEnv(
  env: Record<string, string | undefined> = process.env,
): SiteEnv {
  const explicit = env.IFLINK_ENV?.trim().toLowerCase();
  if (explicit === "offline" || explicit === "preview") return "offline";
  if (explicit === "production" || explicit === "prod") return "production";
  for (const key of ["SITE_URL", "SITE_DOMAIN", "LOGTO_BASE_URL", "ACCOUNTS_URL"]) {
    if (env[key]?.includes("dev.w33d.xyz")) return "offline";
  }
  return "production";
}

export function getFallbackSiteUrls(env: SiteEnv = resolveSiteEnv()): SiteUrls {
  return env === "offline" ? { ...OFFLINE_SITE_URLS } : { ...PROD_SITE_URLS };
}

const CACHE_TTL_MS = 60_000;
let cached: { env: SiteEnv; urls: SiteUrls; expiresAt: number } | null = null;

export async function getSiteDirectory(): Promise<{ env: SiteEnv; urls: SiteUrls }> {
  const env = resolveSiteEnv();
  const fallback = getFallbackSiteUrls(env);
  if (cached && cached.env === env && Date.now() < cached.expiresAt) {
    return { env, urls: cached.urls };
  }
  const platformUrl =
    process.env.IFLINK_PLATFORM_URL?.trim() ||
    (env === "offline" ? "http://iflink-dev-platform:15334" : "https://api.iflink.tech");
  try {
    const res = await fetch(`${platformUrl.replace(/\/+$/, "")}/api/public/sites?env=${env}`, {
      signal: AbortSignal.timeout(1500),
    });
    if (res.ok) {
      const data = (await res.json()) as { urls?: Partial<SiteUrls> };
      if (data?.urls && typeof data.urls === "object") {
        const merged: SiteUrls = { ...fallback };
        for (const key of Object.keys(fallback) as Array<keyof SiteUrls>) {
          const val = data.urls[key];
          if (typeof val === "string" && /^https?:\/\//.test(val)) {
            merged[key] = val.replace(/\/+$/, "");
          }
        }
        cached = { env, urls: merged, expiresAt: Date.now() + CACHE_TTL_MS };
        return { env, urls: merged };
      }
    }
  } catch {
    // Graceful fallback when IF.Platform is unreachable.
  }
  return { env, urls: fallback };
}
