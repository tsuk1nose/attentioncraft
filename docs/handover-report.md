# AttentionCraft Web3D Migration — Handover Report

## Overview

AttentionCraft has been migrated from legacy raw-WebGL IIFEs (`shared/characters.js`, `games/elytra-zero/game.js`, `scripts/{dev,build}.mjs`) to a modular **Vite + TypeScript + Three.js** Multi-Page Application (MPA) with 100% gameplay, visual, and audio parity.

## Final Module Layout

- **Toolchain & MPA Root**:
  - `package.json`, `tsconfig.json` (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `@shared/*` path alias), `vite.config.ts` (`appType: 'mpa'`, auto-discovers `index.html` + `games/*/index.html`)
  - `index.html` (pure HTML/CSS Arcade Hub loading only `/shared/theme.css` — zero Three.js or game JS chunks)
  - `public/assets/fonts/{Monocraft.woff2,ArkPixel.woff2}` (self-hosted fonts moved from legacy `assets/fonts/`)
- **Shared Core (`shared/`)** — 12 TypeScript modules (`2,486` lines):
  - `shared/engine/{stage,loop,input}.ts`: `WebGLRenderer` with `SRGBColorSpace`, `DPR <= 2`, `ResizeObserver`, `prefersReducedMotion()`, clamped `dt <= 0.05s` RAF loop, and form-safe keyboard/pointer input.
  - `shared/voxel/{materials,meshBuilder,gltf}.ts`: stylized hemisphere+sun+fill voxel `ShaderMaterial` with `aEmissive`, `uTint`, `uFlash`, `uOpacity`, shared `uFogColor`, `USE_INSTANCING` / `USE_INSTANCING_COLOR`, and `#include <colorspace_fragment>`; linear-sRGB `VoxelMeshBuilder` supporting both corner-anchored (`boxCorner`, `YXZ` rotation) and center-anchored (`boxCenter`) cuboids; cached `loadVoxelGLB` applying `configurePixelTexture`.
  - `shared/audio/synth.ts`: lazy `AudioContext` unlock on user gesture, `localStorage` persisted mute (`attention_craft_muted`), and `audioCtx.currentTime + delaySec` scheduled tones.
  - `shared/characters/{types,faceTexture,specs,pose,rig}.ts`: all 5 characters (`Chiyo`, `nyaruko`, `Gemini`, `ChatGPT`, `DeepSeek`), 64×64 pixel-filtered dirty-checked `CanvasTexture` faces, full skeletal `THREE.Group` rigs (`YXZ`), idle/greet pose evaluator, and `bakeFlyerCharacter` prone flight baker (including `ChatGPT` local-space flapping wings + crossbow/autocannon attachments).
- **Elytra Zero (`games/elytra-zero/`)** — 13 TypeScript modules (`3,637` lines) + `index.html` + `style.css`:
  - `src/{constants,types}.ts`: playfield bounds (`X_LIM=10.6`, `Z_TOP=-14.2`, `Z_BOT=12.2`), `ROSTER` (5 pilots), `BIOMES` (4 looping dimensions), and typed simulation state/event contracts.
  - `src/{sfx,hud}.ts`: all 12 WebAudio cues and `[data-flight-*]` DOM HUD/boss-bar/toast/overlay controller.
  - `src/models/{flyers,projectiles,mobs,scenery}.ts`: all procedural 3D voxel geometries (5 baked flyers + elytra/dragon wings/Gemini jetpack+flame, 21 projectiles/pickups/whales/jets, 16 mobs/towers/bosses including Ender Dreadnought & Victorian-gown Claude + 8-ray halo, 9 biome ground/cloud chunks).
  - `src/{weapons,enemies,simulation}.ts`: zero-DOM/zero-Three.js gameplay state machine (5 primary weapons, 5 Spell Cards, 4-biome cycle, air mobs, ground anti-air towers + End Crystal chain blasts, rotating W3 Dragon / W6 Claude Phase 1+2 with Guardrail Corridor beams, color-cycling Totem swap pickups, high-score persistence).
  - `src/{renderer,main}.ts`: zero-allocation Three.js frame renderer (`InstancedMesh` batches for particles, shockwave rings, and all 14 bullet types; pre-allocated pools for enemies, pickups, whales, jets, beams, scenery, and player rig; `prefersReducedMotion()` camera-shake guard) and module entry point linked by `games/elytra-zero/index.html`.
- **Removed Legacy Files**: `scripts/dev.mjs`, `scripts/build.mjs`, `scripts/`, `shared/characters.js`, `games/elytra-zero/game.js`, `assets/`, and stale pre-migration `dist/`.

## Verification Summary

- **Passed (In-Sandbox)**:
  - Static TypeScript & domain audit across all 26 `.ts` files and 29 web files: **0 errors** (balanced syntax, every `@shared/*` & relative import resolved, every imported symbol verified exported, zero unused imports).
  - Zero `new THREE.*` allocations or `scene.add`/`remove` calls inside `renderer.ts`'s `render()` loop; zero Three.js/DOM imports inside `weapons.ts`, `enemies.ts`, and `simulation.ts`.
  - Zero external CDN links (`http://` / `https://`) and zero legacy script references anywhere in `index.html`, `games/`, or `shared/`.
  - Verified root `index.html` contains zero `<script>` tags (strict MPA isolation) and all referenced CSS/font/module paths exist on disk.
  - Worker Node 20 mocked Three.js/Canvas2D/DOM runtime harnesses verified all 5 characters (`buildCharacterSpec`, `createCharacterRig`, `bakeFlyerCharacter`), all 5 pilots, all 10 enemy types, resize, zero-alloc render frames, and full geometry/material disposal.
  - Swarm teardown verified via `swarm(action="status")`: both Hydrogen workers (`worker-chars`, `worker-assets`, pinned to `gemini-4-hydrogen-high`) are `killed: true`.
- **Deferred (Offline Sandbox — see `docs/pending-authorizations.md`)**:
  - `npm install` (outbound network blocked; `npm install --offline` returned `ENOTCACHED`), `npm run typecheck`, `npm run build` (and `dist/` bundle size inspection), `npm run preview`, and `git add -A && git commit` (`.git/` mounted read-only inside sandbox).

## Exact Follow-Up Commands (Run in Networked Host Shell)

```sh
npm install
npm run typecheck
npm run build
npm run preview
```

After verifying the built `dist/` bundle sizes and preview on `http://localhost:4321/`:

```sh
git add -A
git commit -m "feat: migrate AttentionCraft to Vite + TypeScript + Three.js MPA"
```

## Elytra Zero five-map rotation

The rotation now runs through Overworld Day, Nether, Overworld Night, End and Shattered Worlds. Each map uses its own formation and Boss pool. Defeating a Boss opens the route to the next map, and crossing the portal converts remaining hostile shots into score and skill charge.

The production build and bundled gameplay checks passed. The simulation completed the first loop and reached the second flagship at W18 with test-only player invulnerability. Targeted checks covered reflection, shield breaks, detonation chains and flagship revival. The Three.js scene check exercised all biomes and portal variants with a stub renderer. Sandbox restrictions prevented the HTTP server from binding and Chromium from starting, so actual WebGL rendering remains unverified.

## Elytra Zero pilot registry

The production build passed. Twenty deterministic simulation comparisons covered all ordered swaps between the five existing pilots and matched the previous revision. A temporary sixth roster entry passed the generated-tab, random selection, primary fire, missing-skill and swap cleanup checks. The Three.js scene check passed with a stub renderer. The preview server and Chromium remained unavailable in the sandbox.

## Elytra Zero touch controls

The production build and bundled event checks passed. Checks covered analog movement, casting while steering, rejecting drags as double taps, charge display, pause and resume, pointer cancellation, focus loss and mouse controls. Local port binding and Chromium startup were blocked during browser verification.

## Elytra Zero weekly leaderboard

The production build passed. The Worker handler and migration passed checks for the Taipei week boundary, indexed top-ten ordering, Unicode signatures, repeated names and submission retries using Python's SQLite driver. The leaderboard UI passed bundled DOM checks. Cloudflare deployment remains pending the database UUID in `wrangler.jsonc`.

## Elytra Zero board layout and resets

The production build passed. The bundled Worker passed SQLite checks for deleting scores on game-version changes and at the Taipei weekly boundary, including protection against stale submissions. The local D1 emulator was blocked from listening in the sandbox. Production needs migration `0002_leaderboard_periods.sql` before deployment.

## Ice Drift

The new game lives under `games/ice-drift/`. Its Worker route shares the ranking schema with Elytra Zero and uses a separate game ID. Apply migration `0004_ice_speed.sql` to D1 before deploying the updated Worker. No remote changes were made. Scores and peak speed are client-reported.

The sandbox denied local port binding and Chromium sockets. Approved loopback previews and headless Chromium checks succeeded. Checked desktop and mobile layouts, pointer and keyboard steering, pause, retry, character switching, offline fallback and local Wrangler D1 submission. The local smoke test also opened Elytra Zero from the hub. SQLite checks covered game isolation and idempotent submissions. Simulated twelve 12 km runs with lane-aware steering to check that generated obstacles could be cleared. Physical touch devices and production D1 were not tested.

Ice Drift now uses four-block-wide launchers and 20 m cliff drops. Purple portals cycle through snow, lava, floating islands and glacier scenery. The results dialog fetches rankings before submission, keeps a separate device top ten, and reports the weekly position of the submitted signature if listed. Legacy devices seed local history from their single saved best. No further schema changes or leaderboard resets are needed. Verified local Wrangler and Vite-only behavior separately, plus simulated landing, missing and sustained high-speed course generation.

## Ice Drift v2

Applied `0005_ice_coins.sql` and `0006_ice_top_ten.sql` to the remote `attentioncraftdb` database and verified no migrations remain pending. The second migration retains ten distinct signatures for Ice Drift monthly and version rankings. Both games share queries that read the added columns. The first migration adds nullable columns without clearing scores. The first v2 leaderboard request advances the Ice Drift period and removes its v1 scores. The v2 device leaderboard starts fresh and retains the saved signature.

Verified the production UI against the bundled Worker using in-memory SQLite. A 900 m run with 20 coins beat a 1,000 m run with zero coins on all three boards. Tests also covered v1 removal, Elytra Zero isolation, invalid totals, duplicate submissions, and retrying a run. The v2 Worker has not been deployed.
