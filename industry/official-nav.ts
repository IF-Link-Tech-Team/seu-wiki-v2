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
  description: string;
  group: OfficialSiteGroupKey;
  /** 凡需连接校园网/VPN 或仅限校外访问的网站均显式标记。 */
  networkTag?: OfficialSiteNetworkTag;
}

export interface OfficialSiteGroup {
  key: OfficialSiteGroupKey;
  name: string;
  blurb: string;
}

export const OFFICIAL_NAV_GROUPS: readonly OfficialSiteGroup[] = [
  { key: "featured", name: "精选常用", blurb: "日常最高频的学校主站、教务、学工、门户、办事大厅与云课堂" },
  { key: "study", name: "学业发展", blurb: "教室查借、选课、SRTP、第二课堂、国际交流、劳动实践、实验与毕设" },
  { key: "tools", name: "工具资源", blurb: "邮箱云盘、VPN、数字教材、正版软件、校园网与校内 AI / 算力" },
  { key: "graduate", name: "研究生专区", blurb: "研究生院、研究生选课与研究生招生入口" },
  { key: "other", name: "其他", blurb: "后勤、图书馆、档案馆、缴费、网信中心与就业服务" },
];

export const OFFICIAL_NAV_SITES: readonly OfficialSite[] = [
  // ── 分组一：精选常用 ───────────────────────────────────────────────────────────────────
  {
    name: "东南大学官网",
    url: "https://www.seu.edu.cn/",
    host: "www.seu.edu.cn",
    description: "学校主页、院系导航与校历",
    group: "featured",
  },
  {
    name: "教务处",
    url: "https://jwc.seu.edu.cn/",
    host: "jwc.seu.edu.cn",
    description: "选课、竞赛、国际交流、校历、办事流程",
    group: "featured",
  },
  {
    name: "学生处（学工部）",
    url: "https://xsc.seu.edu.cn/",
    host: "xsc.seu.edu.cn",
    description: "资助、宿舍、心理与评优通知",
    group: "featured",
  },
  {
    name: "个人信息门户",
    url: "https://i.seu.edu.cn/",
    host: "i.seu.edu.cn",
    description: "基本信息维护、资助服务、奖惩服务、综合服务大厅入口",
    group: "featured",
  },
  {
    name: "网上办事大厅",
    url: "https://ehall.seu.edu.cn/",
    host: "ehall.seu.edu.cn",
    description: "评教、课表、成绩、第二课堂、奖助学金、体育成绩等",
    group: "featured",
  },
  {
    name: "东大云课堂",
    url: "https://cvs.seu.edu.cn/",
    host: "cvs.seu.edu.cn",
    description: "课程回放、课件下载与在线作业",
    group: "featured",
  },

  // ── 分组二：学业发展 ───────────────────────────────────────────────────────────────────
  {
    name: "教室查借系统",
    url: "https://its.seu.edu.cn/its/crb/front/#/its/crb/front/classroom/home",
    host: "its.seu.edu.cn",
    description: "空教室查询与教室借用",
    group: "study",
  },
  {
    name: "选课系统（本科）",
    url: "https://newxk.urp.seu.edu.cn/",
    host: "newxk.urp.seu.edu.cn",
    description: "本科生每学期选课",
    group: "study",
  },
  {
    name: "SRTP / 大创平台",
    url: "https://cxcy.seu.edu.cn/",
    host: "cxcy.seu.edu.cn",
    description: "大学生创新创业训练计划",
    group: "study",
  },
  {
    name: "课外研学 / 学科竞赛",
    url: "https://srtp.seu.edu.cn/",
    host: "srtp.seu.edu.cn",
    description: "课外研学学分、学科竞赛报名与成绩",
    group: "study",
  },
  {
    name: "第二课堂",
    url: "https://dekt.seu.edu.cn/",
    host: "dekt.seu.edu.cn",
    description: "志愿服务时长、社会实践",
    group: "study",
    networkTag: "campus",
  },
  {
    name: "国际合作处",
    url: "https://oic.seu.edu.cn/",
    host: "oic.seu.edu.cn",
    description: "出国交流与海外交换项目",
    group: "study",
  },
  {
    name: "劳动教育平台",
    url: "https://labor.seu.edu.cn/",
    host: "labor.seu.edu.cn",
    description: "劳动教育课程与实践认定",
    group: "study",
  },
  {
    name: "物理实验中心",
    url: "https://phylab.seu.edu.cn/",
    host: "phylab.seu.edu.cn",
    description: "大学物理实验预约、预习、讲义下载与成绩查询",
    group: "study",
    networkTag: "campus",
  },
  {
    name: "毕业设计管理系统",
    url: "https://bysj.seu.edu.cn/",
    host: "bysj.seu.edu.cn",
    description: "本科毕设选题、过程管理与论文提交",
    group: "study",
  },

  // ── 分组三：工具资源 ───────────────────────────────────────────────────────────────────
  {
    name: "东大邮箱",
    url: "https://mail.seu.edu.cn/",
    host: "mail.seu.edu.cn",
    description: "学校官方邮箱",
    group: "tools",
  },
  {
    name: "东大云盘",
    url: "https://pan.seu.edu.cn/",
    host: "pan.seu.edu.cn",
    description: "文件存储与共享",
    group: "tools",
  },
  {
    name: "零信任 VPN",
    url: "https://vpn.seu.edu.cn/",
    host: "vpn.seu.edu.cn",
    description: "校外访问校园网与图书馆数据库（aTrust，校园网内无法打开）",
    group: "tools",
    networkTag: "off-campus",
  },
  {
    name: "数字教材云平台",
    url: "https://zsdn.seu.edu.cn/",
    host: "zsdn.seu.edu.cn",
    description: "电子教材在线阅读",
    group: "tools",
  },
  {
    name: "软件正版化平台",
    url: "https://software.seu.edu.cn/",
    host: "software.seu.edu.cn",
    description: "正版软件下载与激活（Office、Windows、MATLAB、Adobe、WPS 等）",
    group: "tools",
  },
  {
    name: "校园网自助服务",
    url: "https://selfservice.seu.edu.cn/Self",
    host: "selfservice.seu.edu.cn/Self",
    description: "查流量、改套餐、充网费、解绑设备",
    group: "tools",
    networkTag: "campus",
  },
  {
    name: "ChatSEU",
    url: "https://chatseu.seu.edu.cn/chat",
    host: "chatseu.seu.edu.cn/chat",
    description: "校内 AI 对话助手（网信中心提供）",
    group: "tools",
  },
  {
    name: "昇腾算力平台",
    url: "https://aiuconsole.seu.edu.cn/#/",
    host: "aiuconsole.seu.edu.cn",
    description: "校内国产算力资源申请",
    group: "tools",
  },
  {
    name: "AI 训推一体化智能管理平台",
    url: "https://aicloud.seu.edu.cn/",
    host: "aicloud.seu.edu.cn",
    description: "校内 AI 训练与推理云端算力平台",
    group: "tools",
    networkTag: "campus",
  },

  // ── 分组四：研究生专区 ─────────────────────────────────────────────────────────────────
  {
    name: "研究生院",
    url: "https://seugs.seu.edu.cn/",
    host: "seugs.seu.edu.cn",
    description: "研究生培养、学位、奖助与通知",
    group: "graduate",
  },
  {
    name: "研究生选课系统",
    url: "https://yjsxk.urp.seu.edu.cn/",
    host: "yjsxk.urp.seu.edu.cn",
    description: "研究生每学期选课",
    group: "graduate",
  },
  {
    name: "研究生招生网",
    url: "https://yzb.seu.edu.cn/",
    host: "yzb.seu.edu.cn",
    description: "保研推免、考研简章、复试与录取公示",
    group: "graduate",
  },

  // ── 分组五：其他 ───────────────────────────────────────────────────────────────────────
  {
    name: "总务处",
    url: "https://zwc.seu.edu.cn/",
    host: "zwc.seu.edu.cn",
    description: "后勤、校车、物业与报修通知",
    group: "other",
  },
  {
    name: "图书馆",
    url: "https://lib.seu.edu.cn/",
    host: "lib.seu.edu.cn",
    description: "文献搜索、图书借阅、研讨间预约（校外下载数据库需 VPN）",
    group: "other",
  },
  {
    name: "档案馆",
    url: "https://archives.seu.edu.cn/",
    host: "archives.seu.edu.cn",
    description: "成绩单翻译、学位论文提交、档案去向查询",
    group: "other",
  },
  {
    name: "缴费平台",
    url: "https://caiwuchu.seu.edu.cn/",
    host: "caiwuchu.seu.edu.cn",
    description: "学费、住宿费、体检费、重修费缴纳",
    group: "other",
  },
  {
    name: "网络与信息中心",
    url: "https://nic.seu.edu.cn/",
    host: "nic.seu.edu.cn",
    description: "校园网服务指南、信息化资源与通知",
    group: "other",
  },
  {
    name: "就业服务管理平台",
    url: "https://seu.91job.org.cn/",
    host: "seu.91job.org.cn",
    description: "宣讲会、招聘会、实习校招与就业手续",
    group: "other",
  },
];
