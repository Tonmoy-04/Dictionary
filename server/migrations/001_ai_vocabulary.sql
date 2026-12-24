CREATE TABLE IF NOT EXISTS ai_vocabulary (
  stable_id text PRIMARY KEY,
  normalized_word text NOT NULL UNIQUE,
  word text NOT NULL,
  payload jsonb NOT NULL,
  category text NOT NULL,
  difficulty text NOT NULL,
  confidence integer NOT NULL,
  source text NOT NULL DEFAULT 'AI Generated',
  generation_date timestamptz NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS generation_jobs (
  id text PRIMARY KEY,
  week_id text NOT NULL,
  status text NOT NULL,
  target integer NOT NULL,
  generated integer NOT NULL DEFAULT 0,
  validated integer NOT NULL DEFAULT 0,
  rejected integer NOT NULL DEFAULT 0,
  duplicate integer NOT NULL DEFAULT 0,
  published integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS generation_jobs_week_unique ON generation_jobs(week_id);

CREATE TABLE IF NOT EXISTS generation_batches (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job_id text NOT NULL REFERENCES generation_jobs(id) ON DELETE CASCADE,
  batch_number integer NOT NULL,
  category text NOT NULL,
  requested integer NOT NULL,
  generated integer NOT NULL DEFAULT 0,
  validated integer NOT NULL DEFAULT 0,
  rejected integer NOT NULL DEFAULT 0,
  duplicate integer NOT NULL DEFAULT 0,
  cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  failure text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS generation_statistics (
  week_id text PRIMARY KEY,
  generated integer NOT NULL DEFAULT 0,
  validated integer NOT NULL DEFAULT 0,
  rejected integer NOT NULL DEFAULT 0,
  duplicate integer NOT NULL DEFAULT 0,
  published integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS learning_updates (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  device_id text NOT NULL,
  word_id text NOT NULL,
  status text NOT NULL,
  favorite boolean,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(device_id, word_id, received_at)
);

CREATE TABLE IF NOT EXISTS generator_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
