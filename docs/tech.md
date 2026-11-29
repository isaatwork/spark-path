# Tech stack

## Engine / runtime

- **Engine:** Phaser 3 (board scene: rendering, input, particles)
- **Language(s):** TypeScript
- **Target platforms:** Web (desktop + mobile browsers)

## Libraries / frameworks

| Library | Purpose |
|---------|---------|
| phaser  | Breadboard scene: grid, parts, drag/drop, glow, electron particles |
| vite    | Dev server + build |
| vitest  | Unit tests for the circuit solver and level solvability |

## Tooling

- **Package manager:** npm
- **Build:** Vite (`npm run dev`, `npm run build`)
- **Testing:** Vitest (`npm test`). Browser smoke checks run in the in-app browser.
- **Asset / binary storage:** no LFS, all art is code-drawn.

## Project layout

```
src/
  sim/        pure TS circuit solver (MNA), no Phaser imports
  game/       Phaser board scene + part rendering
  ui/         DOM overlay: map, mission panel, predict modal, results, review
  data/       levels, concept cards, part catalog
  core/       EventBus, GameState (save/load localStorage), SRS (Leitner), audio, constants
tests/        vitest specs
docs/
```

## Conventions

- `src/sim` is engine-free and fully unit-tested. Levels are data: allowed parts, fixed parts, goal predicate on solver results, explanation, Real Bench card, prediction question, concept cards.
- Cross-module communication goes through `EventBus` (`domain:action` names). Persistent state lives in `GameState`.
- Colors and sizes come from `src/core/constants.ts`.
- `window.render_game_to_text()` returns a JSON snapshot for agent checks.

## Out-of-scope dependencies

- No React/UI framework (the DOM overlay is small, plain TS).
- No ngspice/WASM SPICE: too heavy, and a custom MNA solver is enough and easy to explain.
