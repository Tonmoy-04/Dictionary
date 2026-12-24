CREATE TABLE IF NOT EXISTS dictionary_lookup_cache (
  normalized_word text PRIMARY KEY,
  payload jsonb NOT NULL,
  source text NOT NULL DEFAULT 'Gemini',
  confidence integer NOT NULL DEFAULT 0,
  prompt_tokens bigint NOT NULL DEFAULT 0,
  output_tokens bigint NOT NULL DEFAULT 0,
  total_tokens bigint NOT NULL DEFAULT 0,
  estimated_cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dictionary_lookup_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  normalized_word text NOT NULL,
  cache_hit boolean NOT NULL DEFAULT false,
  success boolean NOT NULL DEFAULT false,
  saved boolean NOT NULL DEFAULT false,
  prompt_tokens bigint NOT NULL DEFAULT 0,
  output_tokens bigint NOT NULL DEFAULT 0,
  total_tokens bigint NOT NULL DEFAULT 0,
  estimated_cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dictionary_lookup_usage_created_idx
  ON dictionary_lookup_usage(created_at DESC);
