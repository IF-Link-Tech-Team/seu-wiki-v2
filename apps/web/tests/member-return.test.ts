import assert from "node:assert/strict";
import { test } from "node:test";
import { accountLoginHref, memberReturnPath, safeInternalRedirect } from "../app/features/member/member-return.ts";

test("global account entry preserves pathname and query", () => {
  assert.equal(memberReturnPath("/all", "?q=%E4%BF%9D%E7%A0%94&page=2"), "/all?q=%E4%BF%9D%E7%A0%94&page=2");
  assert.equal(memberReturnPath("/items/example", ""), "/items/example");
  assert.equal(memberReturnPath("/subscription", ""), "/subscription");
});

test("safeInternalRedirect allows local paths and blocks open redirects", () => {
  assert.equal(safeInternalRedirect("/subscription"), "/subscription");
  assert.equal(safeInternalRedirect("/experience-forum?intent=post"), "/experience-forum?intent=post");
  assert.equal(safeInternalRedirect("https://evil.example/steal"), "/account");
  assert.equal(safeInternalRedirect("//evil.example/steal"), "/account");
  assert.equal(safeInternalRedirect("/\\evil"), "/account");
  assert.equal(safeInternalRedirect(""), "/account");
});

test("accountLoginHref builds safe account redirect links", () => {
  assert.equal(
    accountLoginHref({ tab: "subscription", from: "subscription", redirect: "/subscription" }),
    "/account?tab=subscription&from=subscription&redirect=%2Fsubscription",
  );
  assert.equal(
    accountLoginHref({ tab: "posts", from: "forum-post", redirect: "https://evil.example" }),
    "/account?tab=posts&from=forum-post&redirect=%2Faccount",
  );
});
