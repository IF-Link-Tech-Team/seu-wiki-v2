-- Decoupled content fingerprints for cross-source deduplication (website <-> WeChat MP
-- and title-changed reposts) plus derived earliest-origin attribution on facts.

CREATE TABLE IF NOT EXISTS article_fingerprints (
  article_id       text PRIMARY KEY REFERENCES articles (id) ON DELETE CASCADE,
  body_exact_hash  text,
  body_simhash     bigint,
  body_norm_len    integer NOT NULL DEFAULT 0,
  referenced_urls  text[] NOT NULL DEFAULT '{}',
  algorithm        text NOT NULL DEFAULT 'v1',
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS article_fingerprints_exact_idx
  ON article_fingerprints (body_exact_hash)
  WHERE body_exact_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS article_fingerprints_refs_idx
  ON article_fingerprints USING gin (referenced_urls)
  WHERE cardinality(referenced_urls) > 0;

-- Record how each article joined a fact (deterministic fingerprint/ref vs semantic vs manual).
ALTER TABLE fact_articles
  ADD COLUMN IF NOT EXISTS match_kind text,
  ADD COLUMN IF NOT EXISTS match_score numeric(5, 4);

-- Derived earliest-origin article for a fact (recomputed as members arrive; manual wins).
ALTER TABLE facts
  ADD COLUMN IF NOT EXISTS origin_article_id text REFERENCES articles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS origin_method text;

CREATE INDEX IF NOT EXISTS facts_origin_article_idx
  ON facts (origin_article_id)
  WHERE origin_article_id IS NOT NULL;
