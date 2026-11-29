# Milestone 01: Solver, map and World 1 Basics

## Objective
Deliver a playable game: a world map, a breadboard level scene driven by a real MNA solver, all 8 Basics levels, predictions, results with Real Bench cards, Memory Charge reviews, saving and SFX.

## Scope
- MNA solver (R, V source, diode/LED PWL, switch, C/L transient, VC switch) with unit tests
- Breadboard scene: place/rotate/remove parts, power on, electron flow, glow, burn, probe
- DOM overlay: map, mission, predict, result, review
- 8 Basics levels + concept cards
- localStorage save, Leitner SRS, Web Audio SFX, responsive layout

## Acceptance criteria
- [ ] Solver tests pass: divider, LED current, series/parallel, RC tau, burn detection
- [ ] Every Basics level has a known solution that passes its goal and a known wrong build that fails (vitest)
- [ ] Player can complete level 1 in the browser with no console errors
- [ ] Prediction modal appears before the first power-on and is scored
- [ ] Finishing a level adds review cards; the review shows due cards and moves them between boxes
- [ ] Progress survives reload
- [ ] Layout usable on a 375px-wide phone screen
- [ ] Juice/feel verified by user playtest

## Exit condition
User opens the game → plays Basics levels 1-8 → sees stars saved on the map → does a Memory Charge review.
