# Milestone 02: AC vs DC + World 2 Components

Depends on: 01 (done)

## Objective
Finish the fundamentals syllabus for DC/AC and discrete components, so the player knows how capacitors, diodes, zeners, BJTs, MOSFETs, inductors and sensors behave, and can design the standard circuits built from them. This needs three engine upgrades: a time-domain simulation (with an oscilloscope), 3-pin parts (transistors), and adjustable parts (sliders and part-variant swaps).

## Scope
- Solver: zener breakdown, NPN BJT (active/saturation), MOSFET with off/weak/on Rds vs Vgs, time-varying sources (sine 50 Hz, GPIO high/low).
- Board: a pin abstraction (parts may have 3 pins and occupy 3 edges), multi-element parts (coil = R + L), state carried over by part id.
- Session: a pure-TS time loop (`tick`), thermal (time-averaged) burn for resistors/lamps/transistors, instant burn for LED overcurrent and MOSFET overvoltage (fails short), goals that must hold through a settle window.
- UI: oscilloscope canvas, slider inspector (pot / LDR light), part-variant swap (e.g. IRF540N ↔ AO3400A), tap the GPIO to toggle it.
- Content: W1-9 AC vs DC, and W2 levels 1–7 (RC, rectifier, zener, BJT, MOSFET, flyback, night light), each with predictions, Real Bench cards and review cards.
- Map: 6 worlds with the syllabus table from the gameplan.

## Acceptance criteria
- [x] Solver tests: zener clamps at Vz, BJT Ic = β·Ib (active) and Vce ≈ 0.2 V (saturation), MOSFET off/weak/on, sine source RMS.
- [x] World 1 tests stay green (45/45 before the new tests are added).
- [x] Every new level: solution passes after N simulated seconds, and the wrong build fails (vitest, headless `LevelSession.tick`).
- [x] User powers on AC vs DC → sees the sine on the scope and the lamp pulsing in slow motion → picks the DC battery whose lamp matches.
- [x] User builds the RC level → sees the capacitor curve on the scope → τ readout matches R·C.
- [x] User toggles the GPIO in Flyback! without a diode → MOSFET dies (fails short); with the diode → it survives 3 cycles.
- [x] User drags the LDR light slider → ADC voltage changes live.
- [x] Transistors render as 3-pin symbols, are selectable and measurable (Vce/Vds, Ic, Ib/Vgs).
- [x] No console errors, phone layout usable, scope readable at 375 px.
- [ ] Feel verified by user playtest. (Claude played W1-9 and W2-1, 2, 4, 5, 6, 7 with real clicks; W2-3 Zener is verified by tests only.)

## Exit condition
User finishes AC vs DC and all World 2 levels in the browser, sees stars on the map, and their new concept cards show up in Memory Charge.

## Notes (2026-11-29)
- Tests run every level through `LevelSession` (91 tests). Extra physics checks: AC 17 V peak / 12 V RMS, RC τ = 1.00 s, no-cap ripple > 10 V, flyback without diode kills the MOSFET and a reversed diode fails, IRF540N at 3.3 V burns while AO3400A stays < 0.2 W, LDR output follows light, a wire across the AC source is still a short.
- Scope: peak-detect sampling (spikes are never dropped) and a single-shot trigger that freezes the trace when a part fails, with the peak labelled.
- Parts hotter than 50 % of their rating glow red on the board.
