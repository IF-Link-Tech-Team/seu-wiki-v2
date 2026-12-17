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

export const DEFAULT_OFFLINE_BASE_DOMAIN = "dev.iflink.tech";

export function buildOfflineSiteUrls(baseDomain: string = DEFAULT_OFFLINE_BASE_DOMAIN): SiteUrls {
  const domain = baseDomain.trim().toLowerCase().replace(/^\.+|\.+$/g, "") || DEFAULT_OFFLINE_BASE_DOMAIN;
  return {
    website: `https://${domain}`,
    forum: `https://forum.${domain}`,
    accounts: `https://accounts.${domain}`,
    token: `https://token.${domain}`,
    lobby: `https://lobby.${domain}`,
    api: `https://api.${domain}`,
    auth: `https://auth.${domain}`,
    logtoAdmin: `https://logto-admin.${domain}`,
    seu: `https://seu.${domain}`,
    seuForum: `https://seu-forum.${domain}`,
    seuWiki: `https://seuwiki.${domain}`,
    futuremap: `https://futuremap.${domain}`,
    plane: `https://plane.${domain}`,
    umami: `https://umami.${domain}`,
  };
}

export const OFFLINE_SITE_URLS: SiteUrls = buildOfflineSiteUrls();

const OFFLINE_ENV_KEYS = ["SITE_URL", "SITE_DOMAIN", "LOGTO_BASE_URL", "ACCOUNTS_URL"] as const;

export function resolveOfflineBaseDomain(
  env: Record<string, string | undefined> = process.env,
): string {
  const explicit = env.OFFLINE_BASE_DOMAIN?.trim().toLowerCase();
  if (explicit) return explicit;
  for (const key of OFFLINE_ENV_KEYS) {
    const val = env[key]?.toLowerCase();
    if (!val) continue;
    if (val.includes("dev.iflink.tech")) return "dev.iflink.tech";
    if (val.includes("dev.w33d.xyz")) return "dev.w33d.xyz";
    if (val.includes("iflink.net")) return "iflink.net";
  }
  return DEFAULT_OFFLINE_BASE_DOMAIN;
}

export function resolveSiteEnv(
  env: Record<string, string | undefined> = process.env,
): SiteEnv {
  const explicit = env.IFLINK_ENV?.trim().toLowerCase();
  if (explicit === "offline" || explicit === "preview") return "offline";
  if (explicit === "production" || explicit === "prod") return "production";
  for (const key of OFFLINE_ENV_KEYS) {
    const val = env[key]?.toLowerCase();
    if (val?.includes("dev.iflink.tech") || val?.includes("dev.w33d.xyz") || val?.includes("iflink.net")) return "offline";
  }
  return "production";
}

export function getFallbackSiteUrls(
  env: SiteEnv = resolveSiteEnv(),
  envVars: Record<string, string | undefined> = process.env,
): SiteUrls {
  return env === "offline" ? buildOfflineSiteUrls(resolveOfflineBaseDomain(envVars)) : { ...PROD_SITE_URLS };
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
