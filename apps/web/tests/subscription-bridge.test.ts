import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("production subscription asks the server for the current live window and exposes no trial UI", () => {
  const source = readFileSync(new URL("../app/routes/subscription.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /2026-10-25|DEFAULT_REPLAY_DAY|我的订阅 · 本地测试|本地试验|回放截止日|导出测试反馈|测试方式与遗漏检查/);
  assert.match(source, /pagination:"days"/);
  assert.doesNotMatch(source, /asOf:/);
  const feed = readFileSync(new URL("../app/features/subscription/SubscriptionFeed.tsx", import.meta.url), "utf8");
  assert.match(feed, /全部日期/);
  assert.doesNotMatch(feed, /命中与待核对|item\.reasons|data\.quality/);
  assert.doesNotMatch(source, /查看匹配依据|item\.reasons\.map|data\.quality|条件明确/);
});

test("native subscription onboarding removes the 517KB iframe sandbox and preserves theme contrast", () => {
  assert.equal(
    existsSync(new URL("../app/features/subscription/optimized-profile.html", import.meta.url)),
    false,
    "legacy iframe prototype HTML should be removed",
  );
  const onboarding = readFileSync(new URL("../app/features/subscription/OptimizedOnboarding.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(onboarding, /<iframe|postMessage|srcDoc/);
  assert.match(onboarding, /TopicBubblePicker/);
  assert.match(onboarding, /CollegePicker/);

  const route = readFileSync(new URL("../app/routes/subscription.tsx", import.meta.url), "utf8");
  const feed = readFileSync(new URL("../app/features/subscription/SubscriptionFeed.tsx", import.meta.url), "utf8");
  const account = readFileSync(new URL("../app/routes/account.tsx", import.meta.url), "utf8");

  // Dark mode contrast guard: primary accent buttons must use text-accent-contrast, never hardcoded text-white.
  assert.doesNotMatch(route, /bg-accent[^\n"]*text-white/);
  assert.doesNotMatch(feed, /bg-accent[^\n"]*text-white/);
  assert.doesNotMatch(onboarding, /bg-accent[^\n"]*text-white/);

  // Destructive reset must be guarded by ConfirmDialog in both /subscription and /account.
  assert.match(route, /ConfirmDialog/);
  assert.match(account, /ConfirmDialog/);
  assert.match(route, /hideSearch/);
});
