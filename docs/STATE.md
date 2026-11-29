# Session state

## Last updated

2026-11-29 by Claude

## Current phase

development

## Current milestone

02: AC vs DC + World 2 Components (`milestones/02-components.md`). All automated criteria are done; waiting for the user playtest.

## Last action

Built milestone 02 on top of 01. Covers the full fundamentals syllabus map (6 worlds in `gameplan.md`), W1-9 AC vs DC and W2 1–7 (RC, rectifier, zener, BJT switch, logic-level MOSFET, flyback, LDR night light).
- **Engine:** solver v2 (zener, NPN, MOSFET, sine/GPIO sources, backward-Euler C/L), 3-pin parts, time-mode `LevelSession` (tick/runFor/hold window/scope).
- **Scene:** 3-pin transistor symbols, new part drawings and live probe labels, base-current dots, heat glow.
- **UI:** oscilloscope with speed chips, peak-detect and a freeze-on-failure trigger; LDR slider; part-number picker with the datasheet line; GPIO toggle.
- **Verified:** 91 tests pass, `tsc` and the build are clean. Played the new levels in the browser with real clicks on desktop, plus the phone layout at 375 px. No console errors.

## Next step

User playtests World 1 + World 2 (exit conditions of milestones 01 and 02). Then plan milestone 03, World 3 Analog & Signals: op-amps, filters/Bode, Thevenin, 555/oscillators, ADC sampling.

## Blockers

none

## Notes for next session

- Phaser 4 is in use (docs updated).
- `window.__scene` and `window.__spark.tap(x, y, dir)` exist for QA. `render_game_to_text()` includes `t`, `offCount` and scope stats.
- `preview_start` by name may look in an old scratch folder. Start Vite with `npx vite --port 5174 --strictPort` and open the URL instead.
- To test later levels in the browser, temporarily mark earlier levels done in localStorage key `spark-path-save-v1`, and clear it afterwards.
- W2-5's IRF540N at 3.3 V burns by design. A dead MOSFET is modelled D-S short (0.02 Ω) and G-S 50 Ω.
