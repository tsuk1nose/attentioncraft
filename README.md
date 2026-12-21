# AttentionCraft

A modular collection of Minecraft-style 3D voxel mini-games featuring AI companions, built as a **Vite + TypeScript + Three.js** Multi-Page Application (MPA) with self-hosted assets and zero heavy UI frameworks.

## Games

- **Elytra Zero** (`/games/elytra-zero/`): Top-down 3D voxel Touhou-style danmaku shooter. Swap between 5 characters (`Chiyo`, `Nyaruko`, `Gemini`, `ChatGPT`, `DeepSeek`) via color-cycling Totems of Undying, cast unique Spell Cards, and battle across 4 looping dimensions (Overworld → Nether → Sky Islands → The End) against Ender Dreadnought and Claude.
- **Ice Drift** (`/games/ice-drift/`) is an endless third-person ice race. Steer with left-button mouse drags, touch drags, A/D or arrow keys. One collision with a rock or ice spire ends the run. Avoid amber gaps and aim for the four-block-wide green launchers and marked cliff landings. Space or Escape pauses a run.

## Ice Drift records

Ice Drift v2 awards one point per whole metre and ten per coin. Local bests and history are separate from v1 distance records. Weekly, monthly and version rankings each show the top ten distinct signatures by total points at `/api/leaderboards/ice-drift` with an independent game ID and release version. Apply `0004_ice_speed.sql`, `0005_ice_coins.sql` and `0006_ice_top_ten.sql` before deploying this Worker. They add peak speed, distance and coin counts, and preserve the top ten across period changes. The first v2 leaderboard request deletes older Ice Drift scores only. Use the local Wrangler steps below to test online scores. Vite alone serves only the game.

## Adding a game

1. Create `games/<slug>/index.html` with a module entry under the same directory. Vite discovers game pages automatically.
2. Link to `/games/<slug>/` from the root `index.html`. Keep game-specific assets in `public/assets/games/<slug>/` and reference them via `/assets/games/<slug>/`.
3. Use `@shared/` for common modules. Keep gameplay code inside its game and record local constraints in its own `AGENTS.md`.
4. Run `npm run check:boundaries` and `npm run build`, then preview both the hub link and the direct game URL.

## Local Development

Use Node.js 24, as specified in `.nvmrc`.

```sh
npm install
npm run dev
```

Opens on `http://localhost:4321`.

## Typecheck, Build & Preview

```sh
npm run check:boundaries  # check literal TypeScript imports in games/ and shared/
npm run typecheck   # tsc --noEmit
npm run build       # tsc --noEmit && vite build
npm run preview     # vite preview --port 4321
```

`npm run build` outputs a static MPA bundle into `dist/`, ready for Cloudflare Pages, GitHub Pages, or any static host. The root Arcade Hub (`dist/index.html`) remains pure HTML/CSS with zero Three.js or game JS chunks.

## Elytra Zero weekly leaderboard

The leaderboard shows the weekly top ten, the monthly top three, and the highest score for the current game version. Weekly and monthly rankings use the best run for each exact signature, with ties going to the earlier submission. Weeks start at midnight Monday and months start at midnight on the first day in UTC+8. The version record survives weekly and monthly resets. Increment `ELYTRA_GAME_VERSION` in `games/elytra-zero/src/version.ts` for a new game release. The next leaderboard request clears the old game version. D1 keeps only scores that can still appear in the current rankings after a period rolls over. Players can sign with 2–32 user-visible characters, including CJK and emoji.

Run Wrangler with Node.js 24. On a remote host, `npx wrangler login --device --browser=false` prints an authorization link you can open in your local browser.

Set `database_id` in `wrangler.jsonc` to the UUID of the existing D1 database named `attentioncraftdb`. The Worker is named `attentioncraft` and serves the Vite build from `dist/`. These commands run the game and API with a local D1 database.

```sh
npm run build
npx wrangler d1 migrations apply attentioncraftdb --local
npx wrangler dev
```

For production, apply pending remote migrations before deploying code that uses them. Then deploy from the repo root or let the existing Workers Builds integration deploy it. Migration `0002_leaderboard_periods.sql` enables game-version resets and `0003_leaderboard_highlights.sql` adds character usage and retention for monthly and version records. Existing rows have no character usage data. Scores already deleted by earlier versions cannot be included in the new rankings.

```sh
npx wrangler d1 migrations apply attentioncraftdb --remote
npm run build
npx wrangler deploy
```

On Workers Builds, use `npm run build` as the build command and `npx wrangler deploy` as the deploy command.

## Structure

```text
attentioncraft/
├── index.html                         # Pure HTML/CSS Arcade Hub
├── package.json                       # Vite + TypeScript + Three.js scripts
├── tsconfig.json                      # Strict TS config with @shared/* alias
├── vite.config.ts                     # MPA config auto-discovering games/*/index.html
├── public/
│   └── assets/fonts/                  # Self-hosted Monocraft & ArkPixel WOFF2 fonts
├── shared/
│   ├── theme.css                      # Shared voxel UI theme
│   ├── audio/synth.ts                 # Lazy WebAudio synth + persisted mute state
│   ├── engine/                        # WebGLRenderer stage, clamped RAF loop, input
│   ├── voxel/                         # Linear-sRGB VoxelMeshBuilder, voxel ShaderMaterial, GLB loader
│   └── characters/                    # 5 voxel character specs, poses, rigs, face textures, flyer baker
└── games/
    └── elytra-zero/                   # Game 01: Elytra Zero
        ├── index.html
        ├── style.css
        └── src/                       # Constants, types, SFX, HUD, voxel models, simulation, renderer, main
```

## Contributing

1. Fork or branch from `main`.
2. Add a new game under `games/<your-game>/index.html` (auto-discovered by `vite.config.ts`) and link it from `index.html`, or extend `games/elytra-zero/`.
3. Run `npm run typecheck` and `npm run build` to verify before opening a PR.
