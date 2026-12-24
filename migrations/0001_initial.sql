CREATE TABLE IF NOT EXISTS vocabulary (
  id TEXT PRIMARY KEY,
  normalized_word TEXT NOT NULL UNIQUE,
  word TEXT NOT NULL,
  payload TEXT NOT NULL,
  category TEXT,
  difficulty TEXT,
  confidence INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'Seed',
  letter TEXT,
  generation_week TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS learning_status (
  word_id TEXT PRIMARY KEY,
  device_id TEXT,
  status TEXT NOT NULL DEFAULT 'New',
  favorite INTEGER NOT NULL DEFAULT 0,
  easy_count INTEGER NOT NULL DEFAULT 0,
  medium_count INTEGER NOT NULL DEFAULT 0,
  difficult_count INTEGER NOT NULL DEFAULT 0,
  next_review TEXT,
  last_reviewed TEXT,
  learned_at TEXT,
  notes TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS test_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sync_id TEXT UNIQUE,
  device_id TEXT,
  mode TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  total INTEGER NOT NULL,
  correct INTEGER NOT NULL,
  incorrect INTEGER NOT NULL,
  unanswered INTEGER NOT NULL,
  score REAL NOT NULL,
  max_score REAL NOT NULL,
  time_consumed INTEGER NOT NULL,
  answers TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS generation_jobs (
  id TEXT PRIMARY KEY,
  week_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'scheduled',
  target INTEGER NOT NULL,
  generated INTEGER NOT NULL DEFAULT 0,
  validated INTEGER NOT NULL DEFAULT 0,
  rejected INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  provider TEXT NOT NULL DEFAULT 'Gemini',
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  alphabetical_coverage TEXT NOT NULL DEFAULT '{}',
  category_coverage TEXT NOT NULL DEFAULT '{}',
  quota_state TEXT NOT NULL DEFAULT 'ok',
  error TEXT,
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS generation_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL,
  batch_number INTEGER NOT NULL,
  category TEXT,
  letter TEXT,
  requested INTEGER NOT NULL,
  generated INTEGER NOT NULL DEFAULT 0,
  validated INTEGER NOT NULL DEFAULT 0,
  rejected INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  quota_state TEXT,
  failure TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  FOREIGN KEY(job_id) REFERENCES generation_jobs(id)
);

CREATE TABLE IF NOT EXISTS generation_statistics (
  week_id TEXT PRIMARY KEY,
  generated INTEGER NOT NULL DEFAULT 0,
  validated INTEGER NOT NULL DEFAULT 0,
  rejected INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  alphabetical_coverage TEXT NOT NULL DEFAULT '{}',
  category_coverage TEXT NOT NULL DEFAULT '{}',
  provider TEXT NOT NULL DEFAULT 'Gemini',
  quota_state TEXT NOT NULL DEFAULT 'ok',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS lookup_cache (
  normalized_word TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  confidence INTEGER NOT NULL DEFAULT 0,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS lookup_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  normalized_word TEXT NOT NULL,
  cache_hit INTEGER NOT NULL DEFAULT 0,
  success INTEGER NOT NULL DEFAULT 0,
  saved INTEGER NOT NULL DEFAULT 0,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS learning_sync_queue (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  word_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  base_updated_at TEXT,
  updated_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_vocabulary_word ON vocabulary(normalized_word);
CREATE INDEX IF NOT EXISTS idx_vocabulary_letter_week ON vocabulary(letter,generation_week);
CREATE INDEX IF NOT EXISTS idx_vocabulary_category_week ON vocabulary(category,generation_week);
CREATE INDEX IF NOT EXISTS idx_learning_status_updated ON learning_status(updated_at);
CREATE INDEX IF NOT EXISTS idx_test_history_completed ON test_history(completed_at);
