# Shared modules

- Search for consumers of the affected export before changing its signature, defaults or behavior. Include the hub and Worker where relevant.
- Keep game rules, tuning and scene state in the owning game. Pass game-specific behavior into shared helpers through parameters or callbacks.
- `leaderboard.ts` is a browser/Worker contract. Keep it free of DOM and rendering dependencies. Check both ends when changing validation or payloads.
- Run `npm run check:boundaries` and `npm run build` after shared TypeScript changes. Smoke-test affected games for behavior changes.
