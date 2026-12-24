# Deploy BCS Vocabulary Master to Cloudflare

## 1. Install and configure Wrangler

```powershell
npm install
npx wrangler login
npx wrangler d1 create bcs-vocabulary-master
```

Copy the returned D1 database ID into `wrangler.jsonc`.

## 2. Apply migrations and the initial 1,000-word seed

```powershell
npm run cf:migrate:local
npm run cf:migrate
npm run seed:d1:local
npm run seed:d1:remote
```

For a one-time existing PostgreSQL export, use `npm run cf:import -- postgres-export.json`, which generates `migrations/import-postgres-data.sql`; review and apply it with `npx wrangler d1 execute bcs-vocabulary-master --remote --file=migrations/import-postgres-data.sql`.

The remote seed migration is idempotent and preserves existing learning and test tables. Verify with:

```powershell
npx wrangler d1 execute bcs-vocabulary-master --remote --command "SELECT COUNT(*) AS total,COUNT(DISTINCT normalized_word) AS unique_words FROM vocabulary;"
```

## 3. Configure secrets

```powershell
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put ADMIN_SECRET
```

Optionally set `GEMINI_MODEL`, lookup throttling, and generation batch limits in `wrangler.jsonc` vars.

## 4. Build and deploy

```powershell
npm run cf:deploy
```

Cloudflare serves the Vite PWA and `/api/*` routes from the same Worker deployment. Static Assets provide SPA fallback.

The Cron Trigger is `0 3 * * 0` (Sunday 03:00 UTC).

## 5. Local development

```powershell
npm run cf:dev
```

Copy `.dev.vars.example` to `.dev.vars` and set local secrets.

## 6. Verify production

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

## 7. Android and iOS installation

Android: open the deployed HTTPS URL in Chrome and use Install App or Chrome's install menu.

iPhone/iPad: open in Safari, tap Share, choose Add to Home Screen, confirm, and tap Add.

