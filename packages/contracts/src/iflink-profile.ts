export const DEFAULT_IFLINK_PROFILE_BASE = "https://iflink.tech";

export const IFLINK_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const IFLINK_USERNAME_PATTERN = /^[a-z0-9_-]{3,24}$/;

export const IFLINK_RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  "about", "account", "accounts", "activities", "activity", "admin", "api", "app", "auth",
  "blog", "bootstrap", "campus", "competitions", "contact", "dashboard", "docs", "explore",
  "feed", "forum", "forums", "guide", "help", "home", "ifbase", "iflab", "iflink", "internal",
  "invite", "legal", "login", "logout", "me", "media", "members", "messages", "monthly",
  "notifications", "oauth", "openid", "org", "orgs", "people", "post", "posts", "privacy",
  "profile", "profiles", "project", "projects", "register", "root", "search", "security",
  "settings", "share", "signin", "signout", "signup", "static", "status", "submit", "support",
  "system", "tag", "tags", "team", "teams", "terms", "tutorials", "user", "users", "wall",
  "wiki", "www",
]);

export interface MemberActivityItem {
  id: string;
  kind: string;
  kind_label?: string | null;
  title: string;
  excerpt?: string | null;
  url: string;
  at?: string | null;
  metrics?: Record<string, number>;
}

export interface MemberActivityResponseV2 {
  schema_version: 2;
  service: string;
  service_label: string;
  user_id: string;
  linked: boolean;
  totals: Record<string, number>;
  has_more: boolean;
  more_url: string | null;
  items: MemberActivityItem[];
}

/**
 * Validates and normalizes the canonical IF.Link portal base URL.
 * Accepts https: origins (and http://localhost or http://127.0.0.1 for local dev),
 * strips path/query/hash/trailing slash, and falls back to https://iflink.tech.
 */
export function normalizeIflinkProfileBase(raw: string | null | undefined): string {
  if (typeof raw !== "string" || !raw.trim()) return DEFAULT_IFLINK_PROFILE_BASE;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
      return DEFAULT_IFLINK_PROFILE_BASE;
    }
    const isLocalHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    if (parsed.protocol !== "https:" && !isLocalHttp) {
      return DEFAULT_IFLINK_PROFILE_BASE;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_IFLINK_PROFILE_BASE;
  }
}

/**
 * Builds the canonical IF.Link public profile URL (`/@username` when a valid
 * handle is known, otherwise durable `/u/{uuid}` which redirects via 307).
 */
export function buildIflinkProfileUrl(
  target: { id?: string | null; username?: string | null } | null | undefined,
  baseUrl?: string | null,
): string | null {
  if (!target) return null;
  const base = normalizeIflinkProfileBase(baseUrl);
  const rawUsername =
    typeof target.username === "string"
      ? target.username.trim().toLowerCase().replace(/^@+/, "")
      : "";
  if (
    rawUsername &&
    IFLINK_USERNAME_PATTERN.test(rawUsername) &&
    !IFLINK_RESERVED_USERNAMES.has(rawUsername)
  ) {
    return `${base}/@${encodeURIComponent(rawUsername)}`;
  }
  const rawId = typeof target.id === "string" ? target.id.trim() : "";
  if (rawId && IFLINK_UUID_PATTERN.test(rawId)) {
    return `${base}/u/${encodeURIComponent(rawId)}`;
  }
  return null;
}

export function buildIflinkSettingsUrl(baseUrl?: string | null): string {
  return `${normalizeIflinkProfileBase(baseUrl)}/settings`;
}
