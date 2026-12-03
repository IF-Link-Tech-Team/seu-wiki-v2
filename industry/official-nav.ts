// 东南大学学生常用官网导航数据（按使用场景分组）。
// 仅收校方或学校官方合作平台的常用入口，不放第三方非官方镜像。

export type OfficialSiteGroupKey = "featured" | "study" | "tools" | "graduate" | "other";

/** 站点访问网络限制标记：campus = 需校园网/VPN；off-campus = 仅校外可用（如零信任 VPN）。 */
export type OfficialSiteNetworkTag = "campus" | "off-campus";

export interface OfficialSite {
  name: string;
  url: string;
  /** 界面展示的精简地址（去掉协议头与尾部斜杠，便于一眼识别域名）。 */
  host: string;
  group: OfficialSiteGroupKey;
  /** 凡需连接校园网/VPN 或仅限校外访问的网站均显式标记。 */
  networkTag?: OfficialSiteNetworkTag;
}

export interface OfficialSiteGroup {
  key: OfficialSiteGroupKey;
  name: string;
}

export const OFFICIAL_NAV_GROUPS: readonly OfficialSiteGroup[] = [
  { key: "featured", name: "精选常用" },
  { key: "study", name: "学业发展" },
  { key: "tools", name: "工具资源" },
  { key: "graduate", name: "研究生专区" },
  { key: "other", name: "其他" },
];

export const OFFICIAL_NAV_SITES: readonly OfficialSite[] = [
  // ── 分组一：精选常用 ───────────────────────────────────────────────────────────────────
  { name: "东南大学官网", url: "https://www.seu.edu.cn/", host: "www.seu.edu.cn", group: "featured" },
  { name: "教务处", url: "https://jwc.seu.edu.cn/", host: "jwc.seu.edu.cn", group: "featured" },
  { name: "学生处（学工部）", url: "https://xsc.seu.edu.cn/", host: "xsc.seu.edu.cn", group: "featured" },
  { name: "个人信息门户", url: "https://i.seu.edu.cn/", host: "i.seu.edu.cn", group: "featured" },
  { name: "网上办事大厅", url: "https://ehall.seu.edu.cn/", host: "ehall.seu.edu.cn", group: "featured" },
  { name: "东大云课堂", url: "https://cvs.seu.edu.cn/", host: "cvs.seu.edu.cn", group: "featured" },

  // ── 分组二：学业发展 ───────────────────────────────────────────────────────────────────
  { name: "教室查借系统", url: "https://its.seu.edu.cn/its/crb/front/#/its/crb/front/classroom/home", host: "its.seu.edu.cn", group: "study" },
  { name: "选课系统（本科）", url: "https://newxk.urp.seu.edu.cn/", host: "newxk.urp.seu.edu.cn", group: "study" },
  { name: "SRTP / 大创平台", url: "https://cxcy.seu.edu.cn/", host: "cxcy.seu.edu.cn", group: "study" },
  { name: "课外研学 / 学科竞赛", url: "https://srtp.seu.edu.cn/", host: "srtp.seu.edu.cn", group: "study" },
  { name: "第二课堂", url: "https://dekt.seu.edu.cn/", host: "dekt.seu.edu.cn", group: "study", networkTag: "campus" },
  { name: "国际合作处", url: "https://oic.seu.edu.cn/", host: "oic.seu.edu.cn", group: "study" },
  { name: "劳动教育平台", url: "https://labor.seu.edu.cn/", host: "labor.seu.edu.cn", group: "study" },
  { name: "物理实验中心", url: "https://phylab.seu.edu.cn/", host: "phylab.seu.edu.cn", group: "study", networkTag: "campus" },
  { name: "毕业设计管理系统", url: "https://bysj.seu.edu.cn/", host: "bysj.seu.edu.cn", group: "study" },

  // ── 分组三：工具资源 ───────────────────────────────────────────────────────────────────
  { name: "东大邮箱", url: "https://mail.seu.edu.cn/", host: "mail.seu.edu.cn", group: "tools" },
  { name: "东大云盘", url: "https://pan.seu.edu.cn/", host: "pan.seu.edu.cn", group: "tools" },
  { name: "零信任 VPN", url: "https://vpn.seu.edu.cn/", host: "vpn.seu.edu.cn", group: "tools", networkTag: "off-campus" },
  { name: "数字教材云平台", url: "https://zsdn.seu.edu.cn/", host: "zsdn.seu.edu.cn", group: "tools" },
  { name: "软件正版化平台", url: "https://software.seu.edu.cn/", host: "software.seu.edu.cn", group: "tools" },
  { name: "校园网自助服务", url: "https://selfservice.seu.edu.cn/Self", host: "selfservice.seu.edu.cn/Self", group: "tools", networkTag: "campus" },
  { name: "ChatSEU", url: "https://chatseu.seu.edu.cn/chat", host: "chatseu.seu.edu.cn/chat", group: "tools" },
  { name: "昇腾算力平台", url: "https://aiuconsole.seu.edu.cn/#/", host: "aiuconsole.seu.edu.cn", group: "tools" },
  { name: "AI 训推一体化智能管理平台", url: "https://aicloud.seu.edu.cn/", host: "aicloud.seu.edu.cn", group: "tools", networkTag: "campus" },

  // ── 分组四：研究生专区 ─────────────────────────────────────────────────────────────────
  { name: "研究生院", url: "https://seugs.seu.edu.cn/", host: "seugs.seu.edu.cn", group: "graduate" },
  { name: "研究生选课系统", url: "https://yjsxk.urp.seu.edu.cn/", host: "yjsxk.urp.seu.edu.cn", group: "graduate" },
  { name: "研究生招生网", url: "https://yzb.seu.edu.cn/", host: "yzb.seu.edu.cn", group: "graduate" },

  // ── 分组五：其他 ───────────────────────────────────────────────────────────────────────
  { name: "总务处", url: "https://zwc.seu.edu.cn/", host: "zwc.seu.edu.cn", group: "other" },
  { name: "图书馆", url: "https://lib.seu.edu.cn/", host: "lib.seu.edu.cn", group: "other" },
  { name: "档案馆", url: "https://archives.seu.edu.cn/", host: "archives.seu.edu.cn", group: "other" },
  { name: "缴费平台", url: "https://caiwuchu.seu.edu.cn/", host: "caiwuchu.seu.edu.cn", group: "other" },
  { name: "网络与信息中心", url: "https://nic.seu.edu.cn/", host: "nic.seu.edu.cn", group: "other" },
  { name: "就业服务管理平台", url: "https://seu.91job.org.cn/", host: "seu.91job.org.cn", group: "other" },
];
