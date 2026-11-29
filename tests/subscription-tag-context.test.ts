import assert from "node:assert/strict";
import { test } from "node:test";
import { annotateSubscription, matchSubscription, normalizeSubscriptionProfile } from "@aihot/backend/publication/subscription-rules";

const annotate = (title: string, summary = "") =>
  annotateSubscription({ title, summary, source: "校园通知" }, true);

test("国际本科生毕业审核同时核对培养层次和留学生身份", () => {
  const article = annotate("海外教育学院发布2026年12月批次国际学生本科生毕业及学位审核通知", "相关学生需提交材料。");
  assert.deepEqual(article.audience.degrees, ["本科生"]);
  assert.ok(article.audience.internationalOnly);
  for (const [degree, international, expected] of [
    ["本科生", "no", "excluded"], ["硕士生", "yes", "excluded"],
    ["本科生", "", "possible"], ["本科生", "yes", "matched"],
  ]) {
    const profile = normalizeSubscriptionProfile({ degree, international, interests: ["topic:毕业与学位"] });
    assert.equal(matchSubscription(article, profile, "2026-11-17").lane, expected);
  }
});

test("办理对象与发布机构、分享者、并列对象分别识别", () => {
  assert.deepEqual(annotate("研究生院发布本科生选课通知").audience.degrees, ["本科生"]);
  assert.deepEqual(annotate("家庭经济困难研究生医保补助通知").audience.degrees, ["硕士生", "博士生"]);
  assert.deepEqual(annotate("本科生和博士生选课通知").audience.degrees, []);
  assert.equal(annotate("国际学生代表分享出国留学申请经验", "面向全校学生。").audience.internationalOnly, false);
  assert.ok(annotate("来华留学生与中国学生共同参加毕业交流活动").audience.internationalOnly === false);
});

test("就业服务尾注不提供主题，仍保留真实岗位及其报名条件", () => {
  const article = annotate("暑期实习报名通知", "东南大学重点单位就业信息交流QQ群附选调生资讯。仅限硕士生。报名截止2026年11月20日。");
  assert.ok(article.topics.includes("实习"));
  assert.ok(!article.topics.includes("选调与公职"));
  assert.deepEqual(article.audience.degrees, ["硕士生"]);
  assert.equal(article.deadline, "2026-11-20");
});

test("在标题语境中区分学生兴趣与同名词", () => {
  for (const [title, unwanted] of [
    ["应届高校毕业生招聘公告", "毕业与学位"], ["国际学生招生宣讲会回顾", "校园招聘"],
    ["外国留学生实践活动圆满举办", "留学"], ["青年教师首次开课培训成绩公示", "选课与成绩"],
    ["关于高校教师教学创新大赛参赛教师校内遴选的通知", "学科竞赛"],
  ]) {
    assert.ok(!annotate(title!).topics.includes(unwanted!), title);
  }
  assert.ok(annotate("毕业生离校手续办理通知").topics.includes("毕业与学位"));
  assert.ok(annotate("企业校园招聘宣讲会").topics.includes("校园招聘"));
});
