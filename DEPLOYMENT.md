# Deploy BCS Vocabulary Master to Render

## 1. Create the PostgreSQL database

Option A: use `render.yaml` Blueprint, which creates `bcs-vocabulary-db` and injects `DATABASE_URL`.

Option A is preferred. Alternatively, in Render create a PostgreSQL database manually, then set `DATABASE_URL` and `DATABASE_SSL=true` on the web and Cron services.

## 2. Configure environment variables

Set these on the web and Cron services:

- `GEMINI_API_KEY`: server-only Google Gemini API key.
- `GEMINI_MODEL`: free-tier economical model, default `gemini-2.5-flash-lite`.
- `GEMINI_REQUEST_LIMIT_PER_JOB=100`
- `GEMINI_MAX_ESTIMATED_COST_USD=0` for free-tier operation.
- `GENERATION_BATCH_SIZE=8`
- `GENERATION_MAX_RETRIES=12`
- `GENERATION_TARGETS_JSON`: 90/75/60/45/30 category distribution.
- `LOOKUP_REQUESTS_PER_MINUTE=10`: backend dictionary lookup throttle.

Migration `003_dictionary_lookup.sql` creates lookup cache and usage tables. Run migrations at web-service startup. Existing PostgreSQL and IndexedDB learning data remain preserved.- `ADMIN_SECRET`: protected manual generation and existing-vocabulary registration.
- `DATABASE_URL`: Render PostgreSQL connection string.
- `DATABASE_SSL=true`
- `GENERATION_BATCH_SIZE=20`
- `GENERATION_MAX_RETRIES=20`
- `GENERATION_TARGETS_JSON`: optional JSON category distribution.

Never commit real keys. Use `.env.example` locally and Render Environment settings in production.

## 3. Deploy the Blueprint

Push the repository to GitHub or GitLab, then open Render and select **New > Blueprint**. Connect the repository. Render creates:

- `bcs-vocabulary-master`: Node Web Service on port `PORT`.
- `bcs-vocabulary-weekly-generator`: Cron Job.
- `bcs-vocabulary-db`: PostgreSQL database.

The web service runs `npm install && npm run build`, starts with `npm run server:start`, serves `dist`, and runs migrations at startup.

## 4. Cron schedule

The cron schedule is `0 3 * * 0`, meaning 03:00 UTC every Sunday. The Cron Job runs `npm run generation:once`.

Because jobs use an ISO-week id and PostgreSQL job rows, reruns do not publish duplicates. A running or completed job is not started again as an independent concurrent job.

## 5. Verify production

Before installing the PWA, verify:

- `/api/health`
- `/api/ai/status`
- `/api/ai/history`
- `/api/ai/settings`
- `/api/vocabulary/sync`
- `/manifest.webmanifest`
- `/icons/icon-192.png`
- `/icons/icon-512.png`
- `/icons/icon-maskable-512.png`
- `/sw.js`

Open `/ai-vocabulary` and confirm status is returned by the backend, not mock data.

## 6. Manual generation

Open `/ai-vocabulary` and choose **Run Generation Now**. Enter `ADMIN_SECRET` in the prompt. The browser sends it only to the protected backend endpoint for that session and does not store it in source code.

## 7. Android and iOS installation

Android: open the Render HTTPS URL in Chrome and use Install App or Chrome's install menu.

iPhone/iPad: open in Safari, tap Share, choose Add to Home Screen, confirm, and tap Add.

## 8. Existing-vocabulary registration

On the initial deployed backend, register an existing/imported dictionary snapshot through the protected `/api/vocabulary/register-existing` endpoint. This prevents generation from duplicating existing/imported headwords. Incremental PWA synchronization uses stable IDs and never overwrites existing IndexedDB records.

## 9. Offline validation

Load once over HTTPS. Open Dictionary and one test mode, then disable the network and reload a deep route such as `/test`. IndexedDB, the cached app shell, and generated vocabulary must remain usable. Learning updates remain queued in IndexedDB and synchronize when connectivity returns.
