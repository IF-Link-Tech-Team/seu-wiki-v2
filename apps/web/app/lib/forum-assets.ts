/** Resolve media references against the forum origin that owns them.
 *
 * The forum API may return either an absolute asset URL or a path such as
 * `/api/media/...`. A path is relative to the API's origin, not the page that
 * happens to render the post (the wiki site and forum are separate origins).
 */
export function resolveForumAssetUrl(assetUrl: string, forumBase: string): string {
  try {
    return new URL(assetUrl, `${forumBase.replace(/\/+$/, "")}/`).toString();
  } catch {
    // Keep the original value so one malformed asset cannot break the whole list.
    return assetUrl;
  }
}

/**
 * Resolves a forum image/avatar URL strictly to https: (or local http: when
 * forumBase is localhost/127.0.0.1), rejecting data:/javascript:/malformed URLs.
 */
export function resolveSafeForumImageUrl(assetUrl: string | null | undefined, forumBase: string): string | null {
  if (typeof assetUrl !== "string" || !assetUrl.trim()) return null;
  try {
    const base = new URL(`${forumBase.replace(/\/+$/, "")}/`);
    const resolved = new URL(assetUrl.trim(), base);
    if (resolved.username || resolved.password) return null;
    if (resolved.protocol === "https:") return resolved.toString();
    const isLocalHttp =
      resolved.protocol === "http:" &&
      (resolved.hostname === "localhost" || resolved.hostname === "127.0.0.1");
    if (isLocalHttp && base.protocol === "http:") return resolved.toString();
    return null;
  } catch {
    return null;
  }
}
