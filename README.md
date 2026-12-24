# BCS Vocabulary Master

An offline-first English-Bangla vocabulary PWA for BCS and IELTS preparation.

## AI vocabulary backend

The project includes an Express/Google Gemini/PostgreSQL backend under `server/`. The browser never receives `GEMINI_API_KEY`. Configure `DATABASE_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `ADMIN_SECRET`, batch limits, and optional category settings in Render. The default model is `gemini-2.5-flash-lite` for economical free-tier operation.

```powershell
npm run server:start
npm run generation:once
npm test
```

The AI dashboard is available at `/ai-vocabulary`. It retrieves live backend status, history, and settings. Automatic weekly Gemini generation publishes 300 words with a 90/75/60/45/30 category distribution. The dashboard also reports A-Z and rolling four-week coverage.

## AI Dictionary Lookup

In Dictionary, enter an English word and press Search or Enter. The app searches IndexedDB first and makes no Gemini request for an existing word. Missing words call `POST /api/dictionary/lookup`; Gemini results are validated, cached, saved into PostgreSQL, and synchronized incrementally into IndexedDB. Saved words initially have no learning record and therefore appear as New. Search history is stored locally. Lookup throttling is controlled by `LOOKUP_REQUESTS_PER_MINUTE`. Vocabulary sync uses incremental `since` and cursor parameters and adds entries to IndexedDB without overwriting existing records or learning status.

API details are in [API.md](API.md). Render setup is in [DEPLOYMENT.md](DEPLOYMENT.md).

## Technologies

React, TypeScript, Vite, Tailwind CSS, React Router, Lucide, Dexie/IndexedDB, Recharts, and Vite PWA.

## Local development

Requires Node.js 20 or newer.

```powershell
npm install
npm run dev
npm run lint
npm run build
npm run preview
```

Open `http://localhost:5173` for development or `http://localhost:4173` for the production preview.

## Render deployment

The repository includes `render.yaml` configured for:

- A Node Render Web Service serving the PWA and `/api/*` endpoints
- A PostgreSQL database
- A weekly UTC Cron Job at `0 3 * * 0`
- Build command: `npm install && npm run build`
- Start command: `npm run server:start`
- SPA routes fall back to `index.html`
- The service worker, manifest, and hashed assets receive production cache headers

Full steps are available in [DEPLOYMENT.md](DEPLOYMENT.md).

## Android installation

Open the deployed HTTPS URL in Chrome. The app displays an **Install App** button when Chromium provides the install prompt. The browser menu can also be used for Install app or Add to Home screen. Android-installed PWAs open in standalone mode and work offline after the first successful visit.

## iPhone and iPad installation

Open the HTTPS URL in Safari, tap Share, select **Add to Home Screen**, confirm the name, and tap Add. Open the app from the Home Screen. iOS Safari does not provide Android's browser install event, so installation is explained with an in-app guide.

## Offline support and data

The app shell, generated JavaScript/CSS, icons, service worker, seeded vocabulary, and IndexedDB records are intended to remain available offline after the first successful online visit. Learning status, favorites, test history, and settings are stored only in IndexedDB and survive browser refreshes and application updates.

Use Profile > Export backup to download progress and vocabulary. Restore backup accepts the exported JSON or a JSON array of vocabulary entries. Duplicate vocabulary IDs are merged; malformed JSON is rejected.

## GitHub Pages

Set Vite's `base` to `/YOUR_REPOSITORY_NAME/` for repository-subpath deployment and deploy the `dist` directory over HTTPS.

## Known limitations

- iOS installation and many PWA install checks must be verified on a physical device.
- The BCS timer uses 10 minutes for each BCS run; a custom server-backed scoring configuration is not included.
- Test question generation is local and deterministic per available vocabulary pool.
