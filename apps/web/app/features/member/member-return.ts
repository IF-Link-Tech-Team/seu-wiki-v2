export function memberReturnPath(pathname: string, search: string): string {
  return `${pathname}${search}`;
}

/** 仅允许同站相对路径（以单斜杠开头，排除 // 与反斜杠/控制字符），防止开放重定向。 */
export function safeInternalRedirect(raw: string | null | undefined, fallback = "/account"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || /[\\\r\n\0]/.test(trimmed)) return fallback;
  return trimmed;
}

export function accountLoginHref(opts: {
  tab?: "subscription" | "starred" | "posts";
  from?: "subscription" | "forum-post" | "forum-following";
  redirect?: string;
}): string {
  const params = new URLSearchParams();
  if (opts.tab) params.set("tab", opts.tab);
  if (opts.from) params.set("from", opts.from);
  if (opts.redirect) params.set("redirect", safeInternalRedirect(opts.redirect, "/account"));
  const qs = params.toString();
  return qs ? `/account?${qs}` : "/account";
}
