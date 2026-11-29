import { tag } from "./setup.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { sql, closeDb } from "@aihot/backend/db";
import { upsertMaterial } from "@aihot/backend/content/materials";
import { publishArticle } from "@aihot/backend/publication/publish";
import { buildApp } from "../apps/api/src/app.ts";

import { randomUUID } from "node:crypto";
import { beijingDate, toBeijingIso } from "@aihot/contracts/time";
import { loadActivitySchedulesForItems } from "@aihot/backend/publication/activity";
import { upsertMember, createMemberSession } from "@aihot/backend/member/auth";
let sessionCookie = "";
let expiredCookie = "";
const key=tag();const source=`test-subscription-${key}`;const app=await buildApp();
const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const ids:string[]=[];

test("按日期分页完整，截止提醒跨分页且响应取消，旧分页兼容", async () => {
  const marker = `${key}-columns`;
  const created: string[] = [];
  const deadline = toBeijingIso(Date.now() + 48 * 3600000);
  const baseDate = new Date(`${day}T12:00:00+08:00`);
  for (let i = 0; i < 37; i++) {
    const offset = i < 30 ? 1 : i - 28;
    const published = new Date(baseDate.getTime() - offset * 86400000);
    const title = `人工智能讲座${marker}-${i}`;
    const { articleId } = await upsertMaterial({ sourceId: source, url: `https://example.com/${marker}-${i}`, title, bodyText: "private", bodyStatus: "ok", via: "fetch", publishedAt: published });
    const output = i === 36 ? { editorial: { kind: "activity_registration", evidence: "讲座报名", decision: "candidate", activities: [{ name: "人工智能讲座", registrationEnd: { evidence: "截止时间", value: deadline, precision: "second" } }] } } : {};
    await sql`INSERT INTO analyses (article_id,input_revision,origin,relevance,category,title_zh,summary_zh,score,selected,output)
      VALUES (${articleId},1,'rule','pass','academic',${title},'面向全校学生。欢迎参加。',90,true,${sql.json(output)})`;
    await publishArticle(articleId, { releasedAt: published });
    await sql`UPDATE publications SET timeline_at=${published} WHERE article_id=${articleId}`;
    created.push(articleId);
  }
  const payload = { profile: { interests: ['topic:AI/机器学习'] }, lane: 'feed', q: marker, pagination: 'days' };
  const request = (extra = {}) => app.inject({ method: 'POST', headers: { cookie: sessionCookie }, url: '/api/site/subscription-preview', payload: { ...payload, ...extra } });
  try {
    const first = await request({ page: 1 });
    assert.equal(first.statusCode, 200, first.body);
    const a = first.json();
    assert.equal(a.items.length, 34);
    assert.equal(Object.keys(a.dayCounts).length, 5);
    assert.equal(a.dayCounts[beijingDate(baseDate.getTime() - 86400000)], 30);
    assert.equal(a.pageCount, 2);
    assert.deepEqual(a.upcoming.map((x: { item: { id: string } }) => x.item.id), [created[36]]);
    assert.ok(!a.items.some((x: { id: string }) => x.id === created[36]));
    const b = (await request({ page: 2 })).json();
    assert.equal(b.items.length, 3);
    assert.equal(new Set([...a.items, ...b.items].map(x => x.id)).size, 37);
    assert.deepEqual(b.upcoming, a.upcoming);
    assert.equal(b.items.find((x: { id: string }) => x.id === created[36]).activitySchedule.activities[0].registrationEnd.value, deadline);
    assert.equal((await request({ pagination: 'items', page: 1 })).json().items.length, 25);
    const searched = (await request({ q: `${marker}-0` })).json();
    assert.equal(searched.items.length, 1);
    assert.deepEqual(searched.upcoming, []);
    const fallback = (await request({ page: 99 })).json();
    assert.equal(fallback.page, 2);
    assert.deepEqual(fallback.items.map((x: { id: string }) => x.id), b.items.map((x: { id: string }) => x.id));
    const story = await sql<{ id: number }[]>`INSERT INTO stories (public_id, title) VALUES (${randomUUID()}, 'subscription schedule test') RETURNING id`;
    const cancel = { editorial: { kind: 'activity_update', evidence: '活动取消', decision: 'review', update: 'cancelled', activities: [{ name: '人工智能讲座' }] } };
    await sql`UPDATE publications SET story_id=${story[0]!.id} WHERE article_id IN ${sql([created[35]!, created[36]!])}`;
    await sql`UPDATE analyses SET output=${sql.json(cancel)} WHERE article_id=${created[35]!}`;
    const schedules = await loadActivitySchedulesForItems([created[35]!, created[36]!], { channel: 'all', category: null, tag: null }, new Date());
    assert.equal(schedules.get(created[36]!)?.notice, '活动已取消');
    assert.deepEqual((await request()).json().upcoming, []);
  } finally {
    await sql`UPDATE publications SET visibility='withdrawn' WHERE article_id IN ${sql(created)}`;
  }
});

before(async()=>{
  process.env.SUBSCRIPTION_EXPERIMENT_ENABLED="true";
  const id=await upsertMember({uuid:randomUUID(),sub:`sub-${key}`,email:null,name:"Test"});
  sessionCookie=`seuwiki_member=${await createMemberSession(id,{sub:`sub-${key}`,sid:null,iat:null},undefined)}`;
  const expiredId=await upsertMember({uuid:randomUUID(),sub:`expired-${key}`,email:null,name:"Expired"});
  expiredCookie=`seuwiki_member=${await createMemberSession(expiredId,{sub:`expired-${key}`,sid:null,iat:null},undefined)}`;
  await sql`UPDATE member_sessions SET expires_at=now()-interval '1 minute' WHERE member_id=${expiredId}`;
  await sql`INSERT INTO sources (id,name,kind,tier,participation_mode,site_fulltext,syndicate_fulltext,next_fetch_at)
    VALUES (${source},'自动化学院','rss','T1','editorial',false,false,'2100-01-01')`;
  for(let i=0;i<4;i++){
    const {articleId}=await upsertMaterial({sourceId:source,url:`https://example.com/sub-${key}-${i}`,title:`人工智能讲座预告${key}-${i}`,bodyText:'PRIVATE BODY MUST NOT LEAK',bodyStatus:'ok',via:'fetch',publishedAt:new Date()});
    await sql`INSERT INTO analyses (article_id,input_revision,origin,relevance,category,title_zh,summary_zh,score,selected)
      VALUES (${articleId},1,'rule','pass','academic',${`人工智能讲座预告${key}-${i}`},'面向全校学生。欢迎参加。',90,true)`;
    await publishArticle(articleId,{releasedAt:new Date(Date.now()-60000)});ids.push(articleId);
  }
  await sql`UPDATE publications SET visibility='withdrawn' WHERE article_id=${ids[1]}`;
  await sql`UPDATE publications SET visible_after=${new Date(Date.now()+86400000)} WHERE article_id=${ids[2]}`;
  await sql`UPDATE publications SET eligible=false WHERE article_id=${ids[3]}`;
});
after(async()=>{delete process.env.SUBSCRIPTION_EXPERIMENT_ENABLED;await app.close();await closeDb();});

test("subscription POST respects publication visibility, eligibility and release, without leaking bodies",async()=>{
  const res=await app.inject({method:'POST',headers:{cookie:sessionCookie},url:'/api/site/subscription-preview',payload:{profile:{interests:['topic:AI/机器学习']},asOf:day,lane:'matched',q:key}});
  assert.equal(res.statusCode,200);assert.equal(res.headers['cache-control'],'private, no-store');
  const data=res.json();assert.deepEqual(data.items.map((x:{id:string})=>x.id),[ids[0]]);
  assert.ok(!res.body.includes('PRIVATE BODY'));assert.equal(data.counts.matched+data.counts.possible+data.counts.excluded,data.total);
  const feed=await app.inject({method:'POST',headers:{cookie:sessionCookie},url:'/api/site/subscription-preview',payload:{profile:{interests:['topic:AI/机器学习']},asOf:day,lane:'feed',q:key}});
  assert.equal(feed.statusCode,200);assert.deepEqual(feed.json().items.map((x:{id:string})=>x.id),[ids[0]]);
});
test("subscription includes messages older than 30 days and reports the database date range",async()=>{
  const oldDate=new Date(Date.now()-90*86400000);
  const oldDay=new Date(oldDate.getTime()+8*3600000).toISOString().slice(0,10);
  const marker=`${key}-archive`;
  const {articleId}=await upsertMaterial({sourceId:source,url:`https://example.com/${marker}`,title:`人工智能讲座${marker}`,bodyText:'Archived item',bodyStatus:'ok',via:'fetch',publishedAt:oldDate});
  await sql`INSERT INTO analyses (article_id,input_revision,origin,relevance,category,title_zh,summary_zh,score,selected)
    VALUES (${articleId},1,'rule','pass','academic',${`人工智能讲座${marker}`},'面向全校学生。欢迎参加。',90,true)`;
  await publishArticle(articleId,{releasedAt:oldDate});
  try {
    const res=await app.inject({method:'POST',headers:{cookie:sessionCookie},url:'/api/site/subscription-preview',payload:{profile:{interests:['topic:AI/机器学习']},lane:'feed',q:marker}});
    assert.equal(res.statusCode,200);
    const data=res.json();
    assert.equal(data.asOf,day);
    assert.equal(data.from,oldDay);
    assert.equal(data.to,day);
    assert.deepEqual(data.items.map((item:{id:string})=>item.id),[articleId]);
  } finally {
    await sql`UPDATE publications SET visibility='withdrawn' WHERE article_id=${articleId}`;
  }
});
test("subscription validates date and normalizes untrusted profile arrays",async()=>{
  const bad=await app.inject({method:'POST',headers:{cookie:sessionCookie},url:'/api/site/subscription-preview',payload:{asOf:'2026-02-30'}});assert.equal(bad.statusCode,400);
  const res=await app.inject({method:'POST',headers:{cookie:sessionCookie},url:'/api/site/subscription-preview',payload:{profile:{interests:[null,{},'evil'],college:'evil'},asOf:day,lane:'excluded',q:key,page:-8}});
  assert.equal(res.statusCode,200);assert.deepEqual(res.json().profile.interests,[]);assert.equal(res.json().page,1);
});

test("newly published database content appears on the next subscription request without restart",async()=>{
  const marker=`${key}-fresh`;
  const request={method:'POST' as const,headers:{cookie:sessionCookie},url:'/api/site/subscription-preview',payload:{profile:{interests:['topic:AI/机器学习']},lane:'feed',q:marker}};
  const before=await app.inject(request);
  assert.equal(before.statusCode,200);
  assert.equal(before.json().items.length,0);
  const {articleId}=await upsertMaterial({sourceId:source,url:`https://example.com/${marker}`,title:`人工智能讲座${marker}`,bodyText:'PRIVATE BODY',bodyStatus:'ok',via:'fetch',publishedAt:new Date()});
  await sql`INSERT INTO analyses (article_id,input_revision,origin,relevance,category,title_zh,summary_zh,score,selected)
    VALUES (${articleId},1,'rule','pass','academic',${`人工智能讲座${marker}`},'面向全校学生。欢迎参加。',90,true)`;
  await publishArticle(articleId,{releasedAt:new Date(Date.now()-1000)});
  try {
    const after=await app.inject(request);
    assert.equal(after.statusCode,200);
    assert.equal(after.headers['cache-control'],'private, no-store');
    assert.deepEqual(after.json().items.map((item:{id:string})=>item.id),[articleId]);
    await sql`UPDATE publications SET visibility='withdrawn' WHERE article_id=${articleId}`;
    const withdrawn=await app.inject(request);
    assert.equal(withdrawn.json().items.length,0);
  } finally { await sql`UPDATE publications SET visibility='withdrawn' WHERE article_id=${articleId}`; }
});

test("production rejects anonymous, forged and expired sessions",async()=>{
  const previous=process.env.NODE_ENV;
  try {
    process.env.NODE_ENV='production';
    for(const request of [{method:'POST' as const,url:'/api/site/subscription-preview',payload:{profile:{degree:'本科生'},asOf:day}},{method:'GET' as const,url:'/api/site/subscription-taxonomy'}]){
      for(const cookie of ["", "seuwiki_member=forged", expiredCookie]){
        const res=await app.inject({...request,headers:{cookie}});
        assert.equal(res.statusCode,401);
        assert.equal(res.headers['cache-control'],'private, no-store');
        assert.equal(res.json().error,'login_required');
      }
      const authenticated=await app.inject({...request,headers:{cookie:sessionCookie}});
      assert.equal(authenticated.statusCode,200);
    }
  } finally {
    if(previous===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous;
  }
});
