ALTER TABLE ai_vocabulary
  ADD COLUMN IF NOT EXISTS letter text,
  ADD COLUMN IF NOT EXISTS generation_week text,
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'Gemini';

ALTER TABLE generation_jobs
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'Gemini',
  ADD COLUMN IF NOT EXISTS prompt_tokens bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS output_tokens bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_tokens bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS estimated_cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS alphabetical_coverage jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS category_coverage jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS quota_state text NOT NULL DEFAULT 'ok';

ALTER TABLE generation_batches
  ADD COLUMN IF NOT EXISTS letter text,
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'Gemini',
  ADD COLUMN IF NOT EXISTS prompt_tokens bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS output_tokens bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_tokens bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS estimated_cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS quota_state text;

ALTER TABLE generation_statistics
  ADD COLUMN IF NOT EXISTS prompt_tokens bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS output_tokens bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_tokens bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS estimated_cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS alphabetical_coverage jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS category_coverage jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'Gemini',
  ADD COLUMN IF NOT EXISTS quota_state text NOT NULL DEFAULT 'ok';

CREATE INDEX IF NOT EXISTS ai_vocabulary_letter_week_idx ON ai_vocabulary(letter, generation_week);
CREATE INDEX IF NOT EXISTS ai_vocabulary_category_week_idx ON ai_vocabulary(category, generation_week);

CREATE TABLE IF NOT EXISTS generation_cache (
  cache_key text PRIMARY KEY,
  provider text NOT NULL,
  payload jsonb NOT NULL,
  confidence integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
