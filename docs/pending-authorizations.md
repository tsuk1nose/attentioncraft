# Pending Authorizations & Sandbox Notes

Commands that could not complete inside the offline execution sandbox, along with the fallback applied so autonomous migration and verification could continue without blocking.

| Exact Command | Purpose | Offline Fallback Used |
| --- | --- | --- |
| `npm install` | Install `three`, `vite`, `typescript`, `@types/three`, and `@types/node` from npm registry | Sandbox blocks outbound network (`ENOTCACHED` in `--offline` mode). Wrote clean `package.json`, `tsconfig.json`, and `vite.config.ts` without injecting conflicting ambient `declare module` shims; performed static TypeScript/import/export/bundle-contract audit via Node script. Run `npm install && npm run build` in a networked shell to compile and emit `dist/`. |
| `npm run preview` | Bind local port `4321` to serve built `dist/` MPA pages | Deferred until `npm install && npm run build` completes outside the offline sandbox; verified HTML/CSS/font/asset path integrity statically. |
| `git add -A && git commit` | Commit Stage 0–3 migration changes to `main` | Sandbox mounts `.git/` read-only (`Unable to create '.git/index.lock': Read-only file system`). All migrated files are staged cleanly in the working tree for a single user commit after `npm install && npm run build`. |
| `npm run dev -- --host 127.0.0.1 --port 4393 --strictPort` | Serve Elytra Zero for a browser smoke test | Port binding returned `EPERM`. Built production assets and verified gameplay with a bundled Node simulation instead. |
| `node /tmp/elytra-browser-check.cjs` | Load the build in Chromium through a debugging pipe without a listening port | Chromium exited during sandbox startup with `shutdown: Operation not permitted`. Exercised scene creation, updates and disposal with real Three.js objects and a stub renderer. |
| `npm run preview -- --host 127.0.0.1 --port 4173` | Serve the production build for the pilot registry checks | Port binding returned `EPERM`. Compared bundled simulations against the previous revision and exercised generated tabs with a DOM stub. |
| `node /tmp/attentioncraft-pilot-check.GHYt8J/browser.cjs` | Check pilot tabs and skill activation in Chromium via a debugging pipe | The pipe reset because Chromium could not start in the sandbox. Verified Three.js scene traversal and geometry disposal with a stub renderer. |
| `npm run dev -- --host 127.0.0.1` | Serve the game for a mobile browser check | Port binding returned `EPERM`. Built production assets and tested touch events, the HUD and gameplay together in Node. |
| `timeout 20s node /tmp/attentioncraft-touch-browser.cjs` | Check the production game in Chromium mobile emulation through a debugging pipe | The debugging pipe returned `ECONNRESET` during startup. The mobile browser layout remains unverified. |
| `node /tmp/attentioncraft-leaderboard.GukE3y/verify.cjs` | Exercise the leaderboard Worker against SQLite with the migration applied | Node's synchronous Python subprocess returned `EPERM`. A Python driver ran SQLite directly and exchanged SQL queries with the Worker harness over stdin and stdout. The checks passed. |
