import { TAG_SYNONYMS } from "@aihot/industry/taxonomy";
import { OPTIMIZED_TOPIC_GROUPS, TOPIC_TAG_CHILDREN } from "@aihot/industry/subscription-onboarding";
import type { SubscriptionEvidence } from "@aihot/contracts/subscription";

export const ANNOTATION_VERSION = "2026-11-29-v5";
// These contextual expressions, not the source or summary, generate topic candidates.
export const TOPIC_PATTERNS: Record<string, RegExp> = {
  "选课与成绩": /选课|退课|选修|成绩(?:查询|复核|公布)|期末考试|四六级|四[、六]六级|大学英语[四六]级|补考|缓考/,
  "学籍与辅修": /学籍|辅修|转专业|休学|复学|退学|双学位.*(?:报名|招生|申请|办理)/,
  "毕业与学位": /毕业(?:及学位)?(?:审核|资格|设计|论文|答辩|离校|手续)|学位(?:申请|授予|审核|论文)|毕设|离校手续/,
  "研究生培养": /研究生培养|培养方案|硕博连读|考博|博士.*(?:招生|招考)|开题(?:答辩|工作|通知)|集中开题|中期考核/,
  "保研": /保研|推免|推荐免试|免试攻读研究生|(?:优秀大学生|研究生招生).*夏令营/,
  "考研": /考研|硕士研究生招生|硕士.*(?:招考|复试)|调剂(?:复试|系统|公告|通知|办法|工作)/,
  "留学": /出国留学|海外留学|境外升学|留学申请|留学.*(?:项目|报名|申请|资助)/,
  "交换与访学": /交换生|交换项目|学生.*(?:交换|访学)|暑期学校|交换与访学|访学.*(?:项目|申请|选拔)/,
  "校园招聘": /校园招聘|招聘会|双选会|秋招|春招|校招|招聘公告|招聘启事|岗位招聘|人才招聘|内推码|内部推荐|招聘.*宣讲|企业.*宣讲/,
  "实习": /实习(?:生|岗位|招聘|申请|安排|经验|项目|计划|通知|证明)|(?:暑期|寒假|暑假|寒期)实习/,
  "选调与公职": /选调生|选调.*(?:招录|报名|公告)|公务员|事业单位.*(?:招聘|招考|考试)/,
  "就业服务": /就业(?:指导|服务|手续|协议|权益|创业)|职业规划|求职(?:指导|技巧|经验)|创业(?:扶持|指导|贷款|孵化)|生涯规划/,
  "互联网与芯片": /互联网|芯片|半导体/,
  "国企与制造": /国企|央企|制造业/,
  "金融与地产": /金融|地产|银行|证券/,
  "SRTP": /\bSRTP\b/i,
  "大创": /大创|大学生创新创业训练(?:计划|项目)|大学生创新训练计划/,
  "实验室与科研助理": /科研助理|实验室.*(?:安全培训|安全教育|安全检查|准入|预约|开放|使用培训)|(?:预约|开放).*实验室/,
  "项目申报与基金": /(?:项目|课题).*(?:申报|征集|立项|结项|结题)|(?:国家自然科学基金|国家社会科学基金|国自然).*(?:申报|申请|指南|评审)|基金.*(?:申报|项目指南)/,
  "论文发表": /论文(?:投稿|发表|出版|征集)|征集论文|征稿|投稿(?:须知|指南|规范)|学术出版|发表.*(?:论文|研究成果)/,
  "学术会议与报告": /学术(?:报告|会议|研讨|讲座)|青年学者讲堂|科研经验.*(?:分享|交流)|学术前沿|学术论坛|研究进展.*报告/,
  "学科竞赛": /学科竞赛|数学建模|数模|电赛|电子设计竞赛|挑战杯|机器人竞赛|机器人大赛|RoboCup|(?:创新)?创业.*(?:大赛|竞赛)|科研竞赛|工程训练.*竞赛/i,
  "AI/机器学习": /人工智能|机器学习|深度学习|大模型|(?:^|[^a-z0-9])AI(?:GC)?(?:$|[^a-z0-9])/i,
  "奖学金": /奖学金|奖助学金/,
  "助学补助": /助学|困难(?:资助|补助)|勤工助学|医保补助/,
  "评优评先": /评优|评先|三好学生|优秀毕业生|优秀学生干部|优秀团员/,
  "学生组织": /(?:学生会|研究生会).*(?:招新|换届|选举|招募|工作|大会)|学生组织/,
  "社团活动": /社团.*(?:招新|活动|招募|成员)|百团大战/,
  "文艺演出": /文艺演出|晚会|音乐会|舞剧|展映|戏剧演出/,
  "体育运动": /体育(?:课|比赛|活动)|体测|运动会|篮球赛|足球赛|羽毛球赛|乒乓球赛/,
  "志愿公益": /志愿(?:者|服务|活动)|公益|支教|社会实践.*(?:招募|报名|通知|项目|活动)/,
  "演讲辩论": /辩论|演讲(?:比赛|训练|大赛)|主持人大赛/,
  "校园服务": /食堂|宿舍|校园网|医保|校园服务/,
  "防诈骗与安全": /反诈|防诈|防诈骗|消防|应急避险|人身安全|财产安全|安全教育/,
  "总务后勤": /停水|停电|供水|供电|维修|施工|校车|后勤|交通管制/,
  "讲座与文化": /人文.*讲座|文化.*(?:讲座|活动|交流)|通识讲座|六朝松.*讲堂|展览/,
  "规章制度": /规章制度|管理办法.*(?:修订|发布|实施)|章程|制度修订/,
  "入党与党团": /入党|党团关系|团务|党课|青马工程|团员.*(?:教育|评议|注册)/,
  "国防与征兵": /征兵|入伍|军训|国防教育/,
  "来华留学": /来华留学|国际学生.*(?:招生|毕业|学位|培养|服务|活动|通知)|留学生.*(?:招生|培养|服务|通知)/,
  "港澳台交流": /港澳台.*(?:交流|项目|事务)|赴(?:港|澳|台).*交流/,
  "国际组织与会议": /国际组织|国际.*会议/,
  "校友活动": /校友.*(?:返校|活动|联络|聚会)|校友会|毕业.*周年.*返校/,
};

const childParent = new Map(Object.entries(TOPIC_TAG_CHILDREN).flatMap(([p, children]) => children.map(c => [c, p] as const)));
export function topicParent(topic: string) { return childParent.get(topic) ?? topic; }
export function literalContains(text: string, word: string) {
  if (/^[a-z0-9/+]+$/i.test(word)) return new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`, "i").test(text);
  return text.toLowerCase().includes(word.toLowerCase());
}
export function topicText(title: string) {
  // Named organisers are not subjects. Preserve the original title in evidence.
  return title.replace(/人工智能学院/g, "学院").replace(/(?:数字医学工程全国重点实验室|吴健雄实验室)(?=青年学者|举办|主办|联合)/g, "主办方")
    .replace(/(?:本次)?(?:不涉及|不包括|不含)[^，。；;]*[，。；;]?/g, "");
}
function contextAllows(topic: string, title: string) {
  const p = topicParent(topic);
  if (["互联网与芯片", "国企与制造", "金融与地产"].includes(p)) return /招聘|求职|实习|就业|职业/.test(title);
  if (p === "论文发表" && /奖学金|校友返校/.test(title)) return false;
  if (p === "毕业与学位" && /毕业.*周年|优秀毕业生|毕业生.*招聘/.test(title)) return false;
  if (p === "留学" && /来华|国际学生|外国留学生/.test(title) && !/出国|境外升学/.test(title)) return false;
  if (p === "校园招聘" && /招生宣讲/.test(title) && !/招聘/.test(title)) return false;
  if (["学科竞赛", "选课与成绩"].includes(p) && /教师.*(?:教学创新大赛|培训成绩|授课竞赛)/.test(title)) return false;
  if (p === "校园服务") return /食堂|宿舍|校园网|医保/.test(title) && !/参观|成果|研究进展/.test(title);
  if (p === "防诈骗与安全" && /实验室安全/.test(title) && !/消防|反诈/.test(title)) return false;
  return true;
}

export function extractTopics(title: string, summary: string | null) {
  const text = topicText(title);
  const evidence: SubscriptionEvidence[] = [];
  const topics = new Set<string>();
  const warnings: string[] = [];
  function add(topic: string, quote: string, rule: string) {
    topics.add(topic);
    evidence.push({ tag: topic, field: "标题", quote, ruleId: rule });
  }
  for (const [topic, pattern] of Object.entries(TOPIC_PATTERNS)) {
    const match = text.match(pattern);
    if (match && contextAllows(topic, text)) add(topic, match[0], `v5:${topic}`);
  }
  for (const [child, parent] of childParent) {
    if (!topics.has(parent)) continue;
    const variants = [child, ...Object.entries(TAG_SYNONYMS).filter(([, c]) => c === child).map(([v]) => v)];
    const word = variants.find(w => literalContains(text, w));
    if (word && !(child === "国奖" && !/国家奖学金/.test(text))) add(child, word, `child:${parent}`);
  }
  // A contradiction is not a new topic and never silently deletes clear title evidence.
  for (const topic of [...topics]) if (summary && [`不涉及${topic}`, `不包括${topic}`].some(w => summary.includes(w))) {
    warnings.push(`标题与摘要的「${topic}」含义冲突，请复核`);
    for (const t of topics) if (topicParent(t) === topicParent(topic)) topics.delete(t);
  }
  if (!topics.size) warnings.push("尚未识别主题，需人工标注");
  for (const e of evidence) if (!topics.has(e.tag) && !e.tag.startsWith("已排除:")) e.field = "标题候选（未生效）";
  const parents = [...topics].filter(t => !childParent.has(t));
  // Content form first; explicitly discussed technical directions remain related topics.
  const primary = parents.filter(t => !["AI/机器学习", "来华留学", "互联网与芯片", "国企与制造", "金融与地产"].includes(t));
  const primaryTopics = primary.length ? primary : parents;
  return { topics: [...topics], primaryTopics, relatedTopics: [...topics].filter(t => !primaryTopics.includes(t)), evidence, warnings };
}

export const topicCatalogue = OPTIMIZED_TOPIC_GROUPS.map(g => ({ id: g.id, label: g.label,
  topics: g.subgroups.flatMap(s => s.tags).map(name => ({ name, pattern: TOPIC_PATTERNS[name]?.source ?? "", children: TOPIC_TAG_CHILDREN[name] ?? [] })) }));
