# AI Vocabulary API

All browser application routes and API routes are served by the Cloudflare Worker and Static Assets binding.

## Public endpoints

- `GET /api/health` - service health and current UTC ISO week.
- `GET /api/ai/status` - real weekly job progress and cost summary.
- `GET /api/ai/history` - recent generation jobs.
- `GET /api/ai/settings` - model, batch, retry, and category target settings.
- `GET /api/vocabulary/sync?since=<ISO timestamp>&cursor=<id>&limit=<1-500>` - incremental generated vocabulary.
- `GET /api/vocabulary/by-letter/:letter?limit=<1-500>` - inspect generated words for a letter.
- `POST /api/dictionary/lookup` - local/AI lookup, cache, validate and automatically save a missing word.
- `POST /api/dictionary/save` - explicitly save a previously validated Gemini entry; duplicate normalized words are never overwritten.
- `GET /api/dictionary/lookup/stats` - separate lookup request, cache, token and cost statistics.
- `POST /api/learning/sync` - queued learning-status updates. Request: `{ deviceId, updates }`.

## Administrative endpoints

Administrative endpoints require `Authorization: Bearer <ADMIN_SECRET>` or `X-Admin-Secret: <ADMIN_SECRET>`.

- `POST /api/admin/curate-seed-batch` - protected 20-word Gemini curation batch for the initial curated replacement collection.
- `POST /api/admin/finalize-curated-seed` - remove only legacy `Seed` source rows after at least 800 curated entries are validated.
- `POST /api/admin/generate` - trigger or resume the current weekly job.
- `POST /api/generate/cron` - protected cron entry point.
- `POST /api/vocabulary/register-existing` - register existing/imported vocabulary for duplicate detection. Request: `{ entries: [...] }`.

## Generation data

The generator stores completed and in-progress jobs in D1. Batches, statistics, published words, and learning updates are separate persisted records.

Gemini credentials remain server-only. The frontend contains no API key or provider SDK. The status endpoint also reports Gemini token usage, estimated cost, quota state, and category/A-Z coverage.
