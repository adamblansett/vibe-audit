# Contributing

1. Keep runtime dependencies at **zero** so `npx github:adamblansett/vibe-audit` stays fast and self-contained.
2. Pair every new scanner rule with positive and negative fixture tests in `test/vibe-audit.test.mjs` and a matching `FIX_RECIPES` entry.
3. Run `npm run check && npm test` before submitting a PR.
