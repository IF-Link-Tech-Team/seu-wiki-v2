// Site navigation, one place for the desktop sidebar, the mobile tab bar and the mobile "更多" page.
import type { ReactNode } from "react";
import {
  IconApps, IconBolt, IconBook, IconCompass, IconGrid, IconHeart, IconHistory, IconMessage, IconPen, IconPlug,
} from "../icons";

export interface NavItem {
  to: string;
  label: string;
  icon: (p: { size?: number }) => ReactNode;
  /** Match the path exactly (the home page). */
  end?: boolean;
  /** Extra top-level paths that belong to this nav item (e.g. 订阅 / 全部 under 信息广场). */
  also?: string[];
  /** Shows the unread dot while the changelog has news. */
  changelog?: boolean;
}

const MODULES: NavItem[] = [
  {
    to: "/",
    label: "信息广场",
    icon: IconBolt,
    end: true,
    also: ["/subscription", "/welcome", "/all", "/for-you", "/hot", "/topics", "/items", "/story", "/search-busy"],
  },
  { to: "/handbook", label: "生存指南", icon: IconBook },
  { to: "/experience-forum", label: "经验论坛", icon: IconPen },
];

export const SIDEBAR: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "内容",
    items: [
      ...MODULES,
      { to: "/nav", label: "官网导航", icon: IconGrid },
      { to: "/plaza", label: "广场导览", icon: IconCompass },
    ],
  },
  {
    title: "更多",
    items: [
      { to: "/feedback", label: "问题反馈", icon: IconMessage },
      { to: "/changelog", label: "更新日志", icon: IconHistory, changelog: true },
      { to: "/agent", label: "Agent 接入", icon: IconPlug },
      { to: "/about", label: "关于我们", icon: IconHeart },
    ],
  },
];

export const TABBAR: NavItem[] = [
  {
    ...MODULES[0],
    also: [...(MODULES[0].also ?? []), "/nav", "/plaza"],
  },
  MODULES[1],
  MODULES[2],
  { to: "/more", label: "更多", icon: IconApps, changelog: true },
];

/** Pages reached from the mobile "更多" tab keep that tab highlighted. */
export const MORE_PATHS = ["/more", "/account", "/starred", "/agent", "/about", "/changelog", "/feedback", "/terms", "/privacy"];

export function tabIsActive(item: NavItem, pathname: string): boolean {
  if (item.also?.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return true;
  if (item.end) return pathname === item.to;
  if (item.to === "/more") return MORE_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}
