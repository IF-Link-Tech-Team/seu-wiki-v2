import assert from "node:assert/strict";
import { test } from "node:test";
import { annotateSubscription as annotate, matchSubscription, normalizeSubscriptionProfile } from "@aihot/backend/publication/subscription-rules";
import { extractTopics, topicCatalogue } from "@aihot/backend/publication/subscription-topics";
import { TOPIC_BOUNDARIES } from "@aihot/industry/subscription-boundaries";

const a=(title:string,summary="",source="自动化学院")=>annotate({title,summary,source},true);
test("v5 catalogue has executable and readable boundaries for all 43 parent topics",()=>{
  const topics=topicCatalogue.flatMap(g=>g.topics);assert.equal(topics.length,43);
  for(const t of topics){assert.ok(t.pattern);assert.ok(TOPIC_BOUNDARIES[t.name]);}
});
test("four lecture titles are academic, not laboratory recruitment",()=>{
  for(const title of ["吴健雄实验室青年学者讲堂（第90期）——陈巍教授科研经验分享交流会","吴健雄实验室青年学者讲堂（第89期）举办史文研究员科研经验分享交流会","吴健雄实验室青年学者讲堂（第90期）陈巍教授科研经验分享交流","吴健雄实验室青年学者讲堂（第89期）——史文研究员科研经验分享交流会"]){
    const result=a(title,"数字医学工程全国重点实验室联合举办讲堂，教授介绍AI研究。", "重点实验室");
    assert.ok(result.topics.includes("学术会议与报告"));
    assert.ok(!result.topics.includes("实验室与科研助理"));
    assert.ok(!result.topics.includes("AI/机器学习"));
  }
});
test("scholarship, alumni and contest reports do not inherit biography or incidental words",()=>{
  const scholarship=a("喜报：博士生获校长奖学金","发表学术论文12篇，曾参加数学建模竞赛。");
  assert.deepEqual(scholarship.topics,["奖学金"]);assert.deepEqual(scholarship.types,["新闻报道"]);assert.deepEqual(scholarship.audience.degrees,[]);
  assert.deepEqual(a("毕业三十周年校友返校活动举行").topics,["校友活动"]);
  const contest=a("创新创业竞赛获奖喜报");assert.ok(contest.topics.includes("学科竞赛"));assert.ok(!contest.topics.includes("大创"));assert.ok(!contest.topics.includes("就业服务"));
});
test("summary cannot introduce topics or child labels; original title wins over rewritten title",()=>{
  assert.deepEqual(a("重要通知","国家奖学金开始申报，请参加数学建模。").topics,[]);
  const result=a("奖学金申报通知","国家奖学金申报开始");assert.ok(!result.topics.includes("国家奖学金"));
  const original=annotate({title:"大模型讲座",originalTitle:"青年学者讲堂",summary:"AI报告",source:"人工智能学院"},true);
  assert.ok(!original.topics.includes("AI/机器学习"));assert.ok(original.topics.includes("学术会议与报告"));
  assert.deepEqual(a("人工智能学院奖学金评审通知").topics,["奖学金"]);
});
test("legitimate opportunities and related subjects remain reachable",()=>{
  assert.ok(a("实验室安全培训报名通知").topics.includes("实验室与科研助理"));
  assert.ok(a("科研助理岗位招聘").topics.includes("科研助理"));
  const ai=a("大模型技术学术报告");for(const t of ["学术会议与报告","AI/机器学习","大模型"])assert.ok(ai.topics.includes(t));
  const project=a("人工智能+教学教改研究专项课题申报工作的通知");for(const t of ["项目申报与基金","AI/机器学习"])assert.ok(project.topics.includes(t));
  assert.ok(!a("毕业生校园招聘会").topics.includes("毕业与学位"));
  assert.ok(!a("硕士招生宣讲会").topics.includes("校园招聘"));
});
test("explicit audience still filters and comma-separated degrees remain parallel",()=>{
  for(const degree of ["本科生","硕士生","博士生"]){
    const p=normalizeSubscriptionProfile({degree,interests:["topic:AI/机器学习"]});
    assert.notEqual(matchSubscription(a("人工智能讲座预告","面向本科生，硕士生和博士生均可参加。"),p,"2026-11-29").lane,"excluded");
  }
  assert.equal(matchSubscription(a("研究生困难资助申请"),normalizeSubscriptionProfile({degree:"本科生",interests:["topic:助学补助"]}),"2026-11-29").lane,"excluded");
});
test("reported participants are not eligibility and conflicting summary candidates await review",()=>{
  assert.deepEqual(a("学术会议成功举办","面向博士生开展科研交流，取得圆满成功。").audience.degrees,[]);
  const conflict=a("奖学金与助学补助申报","本次不涉及奖学金，请核对更正原文。");
  assert.ok(!conflict.topics.includes("奖学金"));assert.ok(conflict.topics.includes("助学补助"));
  assert.ok(conflict.warnings.some(w=>w.includes("含义冲突")));
});
