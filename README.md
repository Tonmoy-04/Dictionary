# BCS Vocabulary Master

Offline-first English-Bangla vocabulary PWA for BCS and IELTS preparation.

## Stack

- React, TypeScript, Vite, Tailwind CSS, Dexie/IndexedDB
- Cloudflare Workers and Static Assets
- Cloudflare D1
- Google Gemini API
- Cloudflare Cron Triggers

## Local development

```powershell
npm install
npm run dev
npm run lint
npm run build
npm test
npm run cf:dev
```

Copy `.dev.vars.example` to `.dev.vars` for local Gemini and admin settings.

## Cloudflare deployment

```powershell
npx wrangler login
npx wrangler d1 create bcs-vocabulary-master
npm run cf:migrate
npm run cf:deploy
```

Copy the D1 database ID into `wrangler.jsonc`. Set secrets:

```powershell
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put ADMIN_SECRET
```

The configured Cron Trigger runs at Sunday 03:00 UTC. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Initial vocabulary seed

The repository includes a 1,000-entry seed JSON at `public/data/vocabulary-1000.json` and an idempotent D1 migration at `migrations/0002_seed_initial_1000.sql`. It is not counted against the 300-word weekly AI generation target.

Category totals: BCS 300, IELTS 250, Academic 180, Confusables 150, Advanced 120. The seed covers all 26 letters and uses `ON CONFLICT(normalized_word) DO NOTHING`.

## AI generation

Automatic generation publishes 300 words weekly: BCS 90, IELTS 75, Academic 60, Synonyms/confusables 45, Advanced English 30. Generation is bounded, resumable, idempotent, and stored in D1. Gemini free-tier availability is not guaranteed.

## AI dictionary lookup

Dictionary searches IndexedDB first. A missing word is looked up through `/api/dictionary/lookup`, validated, automatically saved to D1, and synchronized into IndexedDB. Successful results are cached and lookup requests are throttled.

## Offline data

Learning status, favorites, notes, test history, settings, downloaded words, and AI lookup history remain in IndexedDB. Online synchronization uses timestamps to avoid replacing newer progress with stale remote updates.

## API

See [API.md](API.md).

## Installation

Android: open the deployed HTTPS URL in Chrome and use Install App or the browser install menu.

iPhone/iPad: open in Safari, tap Share, choose Add to Home Screen, confirm, and tap Add.

## Known limitations

- Gemini credentials and D1 are required for live AI generation and lookup.
- Physical iPhone/Android installation requires a deployed HTTPS domain.
- Gemini free-tier quota can pause generation.
