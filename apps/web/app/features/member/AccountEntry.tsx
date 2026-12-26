// 登录/账户管理入口：统一进入 /account；状态请求禁缓存、同源带 cookie，
// pageshow/窗口聚焦时刷新（跨站 SSO 回来后不能还显示旧的匿名状态）。
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { IconUsers } from "../../components/icons";

export type MemberState =
  | { kind: "loading" }
  | { kind: "anonymous" }
  | { kind: "member"; name: string }
  | { kind: "unavailable" };

const MEMBER_HINT_RE = /(?:^|;\s*)seuwiki_member_hint=1(?:$|;)/;
const FOCUS_REVALIDATE_MS = 60_000;

let sharedState: MemberState | null = null;
let lastCheckedAt = 0;
let inflightCheck: Promise<MemberState> | null = null;
const listeners = new Set<(next: MemberState) => void>();

function hasMemberHintCookie(): boolean {
  if (typeof document === "undefined") return false;
  return MEMBER_HINT_RE.test(document.cookie);
}

function publishState(next: MemberState) {
  sharedState = next;
  for (const listener of listeners) listener(next);
}

async function fetchMemberState(force = false): Promise<MemberState> {
  // Anonymous visitors without the non-HttpOnly login hint cookie skip /api/member/me entirely,
  // avoiding a 401 request on every page view and window focus.
  if (!hasMemberHintCookie()) {
    lastCheckedAt = Date.now();
    publishState({ kind: "anonymous" });
    return { kind: "anonymous" };
  }
  const now = Date.now();
  if (!force && sharedState && sharedState.kind === "member" && now - lastCheckedAt < FOCUS_REVALIDATE_MS) {
    return sharedState;
  }
  if (inflightCheck) return inflightCheck;
  inflightCheck = (async (): Promise<MemberState> => {
    try {
      const res = await fetch("/account/session", { cache: "no-store", credentials: "same-origin" });
      lastCheckedAt = Date.now();
      if (!res.ok) {
        publishState({ kind: "unavailable" });
        return { kind: "unavailable" };
      }
      const data = (await res.json()) as {
        authenticated?: boolean;
        unavailable?: boolean;
        member?: { name: string | null; email: string | null } | null;
      };
      if (data.unavailable) {
        publishState({ kind: "unavailable" });
        return { kind: "unavailable" };
      }
      if (!data.authenticated || !data.member) {
        publishState({ kind: "anonymous" });
        return { kind: "anonymous" };
      }
      const next: MemberState = { kind: "member", name: data.member.name ?? data.member.email ?? "已登录" };
      publishState(next);
      return next;
    } catch {
      lastCheckedAt = Date.now();
      publishState({ kind: "unavailable" });
      return { kind: "unavailable" };
    } finally {
      inflightCheck = null;
    }
  })();
  return inflightCheck;
}

export function useMemberState(enabled: boolean): MemberState {
  const [state, setState] = useState<MemberState>(() => (enabled ? (sharedState ?? { kind: "loading" }) : { kind: "anonymous" }));
  const load = useCallback((force = false) => {
    void fetchMemberState(force);
  }, []);
  useEffect(() => {
    if (!enabled) return;
    listeners.add(setState);
    if (sharedState) setState(sharedState);
    load(false);
    const onPageShow = () => load(true);
    const onFocus = () => load(false);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocus);
    return () => {
      listeners.delete(setState);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled, load]);
  return enabled ? state : { kind: "anonymous" };
}

export function AccountEntry({ enabled, compact = false }: { enabled: boolean; compact?: boolean }) {
  const state = useMemberState(enabled);
  const { pathname } = useLocation();
  const isActive = pathname === "/account" || pathname.startsWith("/account/");
  const iconSize = compact ? 14 : 17;
  const iconBox = compact ? "flex w-[16px] shrink-0 justify-center" : "flex w-[22px] shrink-0 justify-center";
  const base = compact
    ? "flex h-8 items-center gap-1.5 rounded-control px-2 text-[12.5px] font-medium transition-colors"
    : "flex h-10 items-center gap-2.5 rounded-tile px-2.5 text-[13.5px] font-medium transition-colors";
  const tone = isActive
    ? "bg-bg-sunk font-semibold text-ink ring-1 ring-inset ring-line"
    : "text-ink-3 hover:bg-bg-sunk hover:text-ink";

  const label = state.kind === "member" ? state.name : "账户管理";
  const badge = state.kind === "member" ? null : enabled && state.kind === "anonymous" ? "登录" : null;

  return (
    <Link to="/account" prefetch="intent" aria-current={isActive ? "page" : undefined} className={`${base} ${tone}`}>
      <span className={`${iconBox} ${isActive || state.kind === "member" ? "text-ink" : "text-ink-4"}`}>
        <IconUsers size={iconSize} />
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge && (
        <span className="shrink-0 text-[11px] font-semibold text-ink-3">
          {badge}
        </span>
      )}
    </Link>
  );
}
