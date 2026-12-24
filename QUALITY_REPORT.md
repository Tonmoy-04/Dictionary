# Vocabulary Quality Report

## Status

The 1,000 low-quality seed replacement is not finalized. No legacy `Seed` rows were deleted.

## Current live state

- Legacy seeded entries: 1,000
- Validated Curated Seed entries: 0 staged entries remain
- Replacement finalized: No
- Duplicate count from curation runs: 0 additional known duplicates
- Missing meanings in tested Curated entries: 0
- Weak examples in tested Curated entries: 0
- Gemini model tested: `gemini-3.5-flash-lite`
- Gemini 503 demand responses: observed during chunked curation
- Remaining entries needed before finalization: at least 443

## Safety controls

- The `finalize-curated-seed` endpoint refuses finalization unless at least 800 Curated Seed entries exist.
- The curation endpoint does not overwrite rows whose source is `AI Generated`, `Imported`, or `Curated Seed`.
- Legacy `Seed` rows remain untouched until explicit finalization.
- Learning statuses, favorites, notes, timestamps, test history, and IndexedDB progress have not been modified or deleted.

## Quality audit limitation

The live 357-entry Curated collection is an incomplete staged result. Category and alphabetical distributions were not finalized because there is no complete 800-entry validated collection yet.
