import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildIflinkProfileUrl,
  buildIflinkSettingsUrl,
  DEFAULT_IFLINK_PROFILE_BASE,
  normalizeIflinkProfileBase,
} from "@aihot/contracts/iflink-profile";

const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

test("normalizeIflinkProfileBase validates protocol and strips trailing path", () => {
  assert.equal(normalizeIflinkProfileBase(undefined), DEFAULT_IFLINK_PROFILE_BASE);
  assert.equal(normalizeIflinkProfileBase("https://iflink.tech/"), "https://iflink.tech");
  assert.equal(normalizeIflinkProfileBase("https://forum.iflink.tech/custom"), "https://forum.iflink.tech");
  assert.equal(normalizeIflinkProfileBase("http://localhost:3000/"), "http://localhost:3000");
  assert.equal(normalizeIflinkProfileBase("http://evil.example.com"), DEFAULT_IFLINK_PROFILE_BASE);
  assert.equal(normalizeIflinkProfileBase("javascript:alert(1)"), DEFAULT_IFLINK_PROFILE_BASE);
  assert.equal(normalizeIflinkProfileBase("https://user:pass@iflink.tech"), DEFAULT_IFLINK_PROFILE_BASE);
});

test("buildIflinkProfileUrl prefers /@username and falls back to /u/{uuid}", () => {
  assert.equal(
    buildIflinkProfileUrl({ id: VALID_UUID, username: "Alice_01" }),
    "https://iflink.tech/@alice_01",
  );
  assert.equal(
    buildIflinkProfileUrl({ id: VALID_UUID, username: null }, "https://forum.iflink.tech"),
    `https://forum.iflink.tech/u/${VALID_UUID}`,
  );
  assert.equal(
    buildIflinkProfileUrl({ id: VALID_UUID, username: "../bad" }),
    `https://iflink.tech/u/${VALID_UUID}`,
  );
  assert.equal(buildIflinkProfileUrl({ id: "not-a-uuid", username: null }), null);
  assert.equal(buildIflinkProfileUrl(null), null);
});

test("buildIflinkSettingsUrl appends /settings to normalized base", () => {
  assert.equal(buildIflinkSettingsUrl("https://forum.iflink.tech/"), "https://forum.iflink.tech/settings");
  assert.equal(buildIflinkSettingsUrl("javascript:evil"), "https://iflink.tech/settings");
});
