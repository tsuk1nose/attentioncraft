# AttentionCraft

A modular collection of Minecraft-style 3D voxel mini-games featuring AI companions, built as a **Vite + TypeScript + Three.js** Multi-Page Application (MPA) with self-hosted assets and zero heavy UI frameworks.

## Games

- **Elytra Zero** (`/games/elytra-zero/`): Top-down 3D voxel Touhou-style danmaku shooter. Swap between 5 characters (`Chiyo`, `Nyaruko`, `Gemini`, `ChatGPT`, `DeepSeek`) via color-cycling Totems of Undying, cast unique Spell Cards, and battle across 4 looping dimensions (Overworld → Nether → Sky Islands → The End) against Ender Dreadnought and Claude.

## Local Development

Use Node.js 24, as specified in `.nvmrc`.

```sh
npm install
npm run dev
```

Opens on `http://localhost:4321`.

## Typecheck, Build & Preview

```sh
npm run typecheck   # tsc --noEmit
npm run build       # tsc --noEmit && vite build
npm run preview     # vite preview --port 4321
```

`npm run build` outputs a static MPA bundle into `dist/`, ready for Cloudflare Pages, GitHub Pages, or any static host. The root Arcade Hub (`dist/index.html`) remains pure HTML/CSS with zero Three.js or game JS chunks.

## Elytra Zero weekly leaderboard

The public board shows the top ten runs and rolls over at midnight Monday in Taipei (UTC+8). Players can sign a finished run with 2–32 user-visible characters, including CJK and emoji. The board accepts duplicate names and multiple runs per player. A purely static host still serves the game and its local high score. Use the Cloudflare Worker to enable online submissions.

Run Wrangler with Node.js 24. On a remote host, `npx wrangler login --device --browser=false` prints an authorization link you can open in your local browser.

Set `database_id` in `wrangler.jsonc` to the UUID of the existing D1 database named `attentioncraftdb`. The Worker is named `attentioncraft` and serves the Vite build from `dist/`. These commands run the game and API with a local D1 database.

```sh
npm run build
npx wrangler d1 migrations apply attentioncraftdb --local
npx wrangler dev
```

For production, apply the migration once to the remote database before the first leaderboard deployment. Then deploy from the repo root or let the existing Workers Builds integration deploy it.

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
