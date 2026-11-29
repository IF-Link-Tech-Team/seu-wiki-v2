// Decoupled content fingerprinting for cross-source deduplication (website <-> WeChat MP and
// title-changed reposts). Stored in article_fingerprints so raw articles stay untouched and the
// algorithm can evolve or backfill independently.
import { sql, type Db } from "../db.ts";
import { sha256 } from "../lib/ids.ts";
import { normalizeUrl } from "../lib/url.ts";

export const FINGERPRINT_ALGORITHM = "v1";
export const MIN_EXACT_BODY_LEN = 80;
export const MIN_SIMHASH_BODY_LEN = 100;
export const SIMHASH_MAX_HAMMING = 14;

/** Lines typically added by WeChat MP reposters or campus editors that are not core notice body. */
const BOILERPLATE_LINE_RE = new RegExp(
  [
    String.raw`^(?:来源|转载自|转发自|本文转自|原载|编辑|责编|责任编辑|审核|初审|复审|终审|校对|排版|美编|文字|图片|摄影|撰稿|供稿|整理|监制|指导老师|主编|副主编|统筹|制图|封面|素材来源|内容来源|图文来源|文案|推送)\s*[:：]`,
    String.raw`^(?:点击上方|点击下方|长按识别|长按二维码|扫码关注|关注我们|往期推荐|往期回顾|精彩回顾|推荐阅读|延伸阅读|阅读原文|点击阅读原文|点个在看|点赞|在看|分享|收藏|转发周知|欢迎转发|喜欢就点|END|THE END|-+\s*END\s*-+|—+\s*END\s*—+)`,
    String.raw`^(?:东南大学[\u4e00-\u9fa5A-Za-z0-9·]{0,20}(?:微信|公众号|官方微信|融媒体中心|新媒体中心|学生会|研究生会))$`,
  ].join("|"),
  "i",
);

/**
 * Normalizes article body text for content-only matching: removes title-independent repost chrome
 * (source/editor/footer lines), normalizes Unicode width, lowercases, and keeps only CJK/letters/digits.
 */
export function normalizeBodyForFingerprint(bodyText: string | null | undefined): string {
  if (!bodyText) return "";
  const lines = bodyText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !BOILERPLATE_LINE_RE.test(l));
  return lines
    .join("")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{Script=Han}\p{L}\p{N}]+/gu, "");
}

const FNV_OFFSET_64 = 0xcbf29ce484222325n;
const FNV_PRIME_64 = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

function fnv1a64(text: string): bigint {
  let h = FNV_OFFSET_64;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h ^= BigInt(code & 0xff);
    h = (h * FNV_PRIME_64) & MASK_64;
    if (code > 0xff) {
      h ^= BigInt((code >> 8) & 0xff);
      h = (h * FNV_PRIME_64) & MASK_64;
    }
  }
  return h;
}

/** Deterministic 64-bit signed SimHash over 3-character shingles (stored as PostgreSQL bigint). */
export function simhash64(normText: string): bigint | null {
  if (normText.length < MIN_SIMHASH_BODY_LEN) return null;
  const weights = new Int32Array(64);
  const limit = Math.min(normText.length - 2, 4000);
  for (let i = 0; i < limit; i++) {
    const h = fnv1a64(normText.slice(i, i + 3));
    for (let bit = 0; bit < 64; bit++) {
      weights[bit] = weights[bit]! + (((h >> BigInt(bit)) & 1n) === 1n ? 1 : -1);
    }
  }
  let out = 0n;
  for (let bit = 0; bit < 64; bit++) {
    if (weights[bit]! > 0) out |= 1n << BigInt(bit);
  }
  return BigInt.asIntN(64, out);
}

export function hammingDistance64(a: bigint, b: bigint): number {
  let x = (a ^ b) & MASK_64;
  let count = 0;
  while (x !== 0n) {
    x &= x - 1n;
    count += 1;
  }
  return count;
}

function shingleSet(normText: string, k = 4): Set<string> {
  const out = new Set<string>();
  const limit = Math.min(normText.length - k + 1, 5000);
  for (let i = 0; i < limit; i++) out.add(normText.slice(i, i + k));
  return out;
}

export interface BodyOverlap {
  jaccard: number;
  containment: number;
  minLen: number;
  maxLen: number;
}

export function bodyOverlap(normA: string, normB: string): BodyOverlap {
  const minLen = Math.min(normA.length, normB.length);
  const maxLen = Math.max(normA.length, normB.length);
  if (minLen < 12) return { jaccard: 0, containment: 0, minLen, maxLen };
  const a = shingleSet(normA);
  const b = shingleSet(normB);
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let inter = 0;
  for (const s of small) if (large.has(s)) inter += 1;
  const union = a.size + b.size - inter;
  return {
    jaccard: union ? inter / union : 0,
    containment: small.size ? inter / small.size : 0,
    minLen,
    maxLen,
  };
}

export interface BodySimilarityVerdict {
  kind: "exact" | "near" | "candidate" | "none";
  score: number;
}

/**
 * Decides whether two normalized bodies are exact reposts, near-verbatim cross-platform copies
 * (e.g. website notice wrapped in WeChat intro/outro), strong candidates for LLM review, or unrelated.
 */
export function classifyBodySimilarity(normA: string, normB: string): BodySimilarityVerdict {
  const minLen = Math.min(normA.length, normB.length);
  const maxLen = Math.max(normA.length, normB.length);
  if (minLen >= MIN_EXACT_BODY_LEN && normA === normB) {
    return { kind: "exact", score: 1 };
  }
  if (minLen < MIN_SIMHASH_BODY_LEN) return { kind: "none", score: 0 };
  const ov = bodyOverlap(normA, normB);
  const score = Math.round(Math.max(ov.jaccard, ov.containment) * 10000) / 10000;
  if (ov.jaccard >= 0.78 || (ov.containment >= 0.88 && minLen >= 160 && maxLen <= minLen * 2.5)) {
    return { kind: "near", score };
  }
  if (ov.jaccard >= 0.5 || (ov.containment >= 0.7 && minLen >= 140 && maxLen <= minLen * 3.0)) {
    return { kind: "candidate", score };
  }
  return { kind: "none", score };
}

const SKIP_REF_HOST_RE = /(?:^|\.)(?:qpic\.cn|qlogo\.cn|mmbiz\.qpic\.cn|res\.wx\.qq\.com|w3\.org|schema\.org)$/i;
const SKIP_REF_EXT_RE = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|css|js|woff2?|ttf|mp4|mp3|zip|rar)(?:$|\?)/i;

/** Extracts normalized http(s) article links cited inside an article's HTML/text (excluding assets & self). */
export function extractReferencedUrls(
  bodyHtml: string | null | undefined,
  bodyText: string | null | undefined,
  selfUrl?: string | null,
): string[] {
  const selfNorm = (() => {
    if (!selfUrl) return null;
    try {
      return normalizeUrl(selfUrl);
    } catch {
      return null;
    }
  })();
  const found = new Set<string>();
  const add = (raw: string) => {
    if (found.size >= 20) return;
    const cleaned = raw.replace(/&amp;/g, "&").replace(/[),.;\]}>"'，。；、》】）]+$/g, "").trim();
    if (!/^https?:\/\//i.test(cleaned)) return;
    try {
      const parsed = new URL(cleaned);
      if (SKIP_REF_HOST_RE.test(parsed.hostname) || SKIP_REF_EXT_RE.test(parsed.pathname)) return;
      if (parsed.pathname === "/" && !parsed.search) return; // Ignore bare domain homepages
      const norm = normalizeUrl(parsed.href);
      if (norm && norm !== selfNorm) found.add(norm);
    } catch {
      // Ignore malformed URLs in upstream body text
    }
  };
  if (bodyHtml) {
    for (const m of bodyHtml.matchAll(/\bhref=["'](https?:\/\/[^"'<>\s]+)["']/gi)) add(m[1]!);
  }
  if (bodyText) {
    for (const m of bodyText.matchAll(/https?:\/\/[^\s<>"'，。；、）》】]+/gi)) add(m[0]!);
  }
  return [...found];
}

export interface ComputedFingerprint {
  bodyExactHash: string | null;
  bodySimhash: bigint | null;
  bodyNormLen: number;
  referencedUrls: string[];
  normalizedBody: string;
}

export function computeFingerprint(input: {
  url?: string | null;
  bodyText?: string | null;
  bodyHtml?: string | null;
}): ComputedFingerprint {
  const normalizedBody = normalizeBodyForFingerprint(input.bodyText);
  const bodyNormLen = normalizedBody.length;
  const bodyExactHash = bodyNormLen >= MIN_EXACT_BODY_LEN ? sha256(normalizedBody) : null;
  const bodySimhash = simhash64(normalizedBody);
  const referencedUrls = extractReferencedUrls(input.bodyHtml, input.bodyText, input.url);
  return { bodyExactHash, bodySimhash, bodyNormLen, referencedUrls, normalizedBody };
}

/** Upserts an article's decoupled content fingerprint without touching the articles row. */
export async function upsertArticleFingerprint(
  articleId: string,
  input: { url?: string | null; bodyText?: string | null; bodyHtml?: string | null },
  db: Db = sql,
): Promise<ComputedFingerprint> {
  const fp = computeFingerprint(input);
  const simhashStr = fp.bodySimhash === null ? null : fp.bodySimhash.toString();
  await db`
    INSERT INTO article_fingerprints (article_id, body_exact_hash, body_simhash, body_norm_len, referenced_urls, algorithm, updated_at)
    VALUES (${articleId}, ${fp.bodyExactHash}, ${simhashStr}::bigint, ${fp.bodyNormLen}, ${fp.referencedUrls}::text[], ${FINGERPRINT_ALGORITHM}, now())
    ON CONFLICT (article_id) DO UPDATE SET
      body_exact_hash = EXCLUDED.body_exact_hash,
      body_simhash = EXCLUDED.body_simhash,
      body_norm_len = EXCLUDED.body_norm_len,
      referenced_urls = EXCLUDED.referenced_urls,
      algorithm = EXCLUDED.algorithm,
      updated_at = now()`;
  return fp;
}
