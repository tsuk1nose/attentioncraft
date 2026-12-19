# Elytra Zero

Start at `/games/elytra-zero/`. Source paths below are relative to `src/`.

- `main.ts` wires input, touch controls, simulation, HUD and rendering. For control changes, check both keyboard and touch input and reset held input when overlays open.
- `simulation.ts` owns run state and progression. Trace projectile collisions in `battle.ts`, attacks in `weapons.ts` and pilot-specific behavior in `pilots/`. Keep damage and scoring independent of rendering.
- `renderer.ts` and `models/` handle presentation. Check `hud.ts` and `guide.ts` when changing player-facing mechanics.
- Both `leaderboard.ts` and the Worker import `version.ts`. Only bump `ELYTRA_GAME_VERSION` for an intentional release. A bump resets version rankings on the next leaderboard request.

For design background, consult `docs/elytra-zero-design.md` or `docs/elytra-zero-map-rotation-plan.md` at the repository root as needed. Verify current behavior against the implementation.
