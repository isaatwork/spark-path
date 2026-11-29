# AGENTS.md

> Read this first, every session. Claude users: `CLAUDE.md` points here.

This project follows the `make-game` pipeline. Do not improvise process.

## Project overview

- **Title:** Spark Path
- **Pitch:** Learn electronics by building real circuits on a neon breadboard: predict, power on, and a real MNA solver shows whether the LED glows or the resistor smokes. Goes from basics up to embedded, IoT and power electronics, with spaced-repetition reviews.
- **Genre / type:** educational circuit-building puzzle
- **Engine:** Phaser 4 (board scene) + DOM overlay, Vite
- **Language:** TypeScript
- **Target platform:** Browser (desktop + mobile web)

## Source-of-truth files

- `docs/STATE.md`: last session handoff. Read it first.
- `docs/gameplan.md`: game definition and the full curriculum (world map).
- `docs/tech.md`: stack, layout, conventions.
- `docs/milestones/`: work breakdown with acceptance criteria.
- `docs/architectural-decisions/`: locked decisions (ADR-0001: real solver, Phaser, neon PCB).
- `docs/backlog.md`: deferred ideas.

## Architecture rules

- **Physics decides pass/fail.** Level goals are predicates over solver output (`SimView`), never "is part X in slot Y". Every level needs a `solution` that passes and a `wrong` build that fails in `tests/levels.test.ts`.
- `src/sim/` is pure TS with no Phaser imports, and it is unit-tested.
- Levels are data: World 1 in `src/data/levels.ts`, World 2 (and W1-9 AC vs DC) in `src/data/world2.ts`, shared types/helpers in `src/data/types.ts`. Adding a level means adding content, not engine code.
- **Pins:** 2-pin parts sit on one grid edge. 3-pin parts (`npn`, `nmos`) occupy a T of 3 edges: top pin (x,y) = collector/drain, bottom (x,y+2) = emitter/source, control (x-1,y+1) = base/gate, with a hidden body point at (x,y+1). Always use `pins()` / `occupied()` from `src/sim/board.ts`.
- **Time levels** (`level.time`): `LevelSession.tick(realDt)` is called from `BoardScene.update`, steps the solver at a fixed `dt`, records the scope and emits `sim:tick` (the UI re-renders live bits only, ~8 Hz). Goals must hold for `time.hold` sim seconds. Tests use `session.runFor(level.runFor, level.script)`.
- Burns: resistors/lamps/transistors use time-averaged power (τ 80 ms), LEDs/GPIO instant current, transistors also a voltage limit and fail SHORT. A source short is judged on a 10 ms current average so capacitor inrush is not a short.
- Cross-module events go through `bus` in `src/core/events.ts` (`domain:action`).
- `LevelSession` (`src/core/session.ts`) owns board state. The scene and the DOM UI only render it.
- `window.render_game_to_text()` returns a JSON snapshot. `window.__spark.tap(x, y, dir)` taps a board edge (for QA).
- **Phaser 4 gotcha:** avoid `strokeRoundedRect` near line-only Graphics on the board. It made adjacent wire lines vanish from the batch, so the selection uses line brackets instead.

## Commands

- Dev server: `npm run dev` (or `npx vite --port 5174`)
- Tests: `npm test`
- Build: `npm run build`

## Live iterate (after every code change)

1. Dev server live, console error-free.
2. `render_game_to_text()` matches the change.
3. Screenshot if visual.
4. Smoke-check adjacent levels.
5. Run `npm test`.

## Last regenerated

2026-11-29 by Claude (milestone 02 update).
