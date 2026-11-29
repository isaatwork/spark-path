# Backlog

- [ ] World 2 Components: capacitor/RC (transient, scope trace), diode & bridge rectifier, flyback diode, BJT and MOSFET switches (3-terminal parts on the board), inductor, relay, LDR/NTC sensors.
- [ ] World 3 Embedded: GPIO, pull-ups, debounce, PWM (scope view), ADC, UART/I2C/SPI waveform decoding, interrupts, register bit-mask puzzles.
- [ ] World 4 IoT: sensor → MCU → MQTT pipeline, protocol choice, power budget / deep sleep / battery life calculator levels.
- [ ] World 5 Power: linear vs buck efficiency, buck/boost duty-cycle tuning with ripple, H-bridge motor direction, thermal losses.
- [ ] Oscilloscope panel (time plots) shared by RC, PWM and power levels.
- [ ] Optional German language toggle.
- [ ] Warm-up: offer 1–2 due review cards when starting a level.
- [ ] Drag-and-drop placement in addition to tap-to-place.

## 2026-11-29 (milestone 02 session)
- [ ] Clean-run star: a burn anywhere in an attempt costs star 3 until the level is reopened (`reset()` keeps `burnedEver`). W2-5/W2-6 intros now say the smoky experiment costs the star. Consider an explicit "sandbox: try to break it" mode that does not count.
- [ ] Board labels use `¼W`/`Ω` at 13–14 px; on small screens `470Ω` can read like `4700`. Consider a bigger label font or `470 Ω` with a space.
- [ ] Half-wave → full-wave bridge rectifier level (4 diodes) as an optional W2 bonus.
- [ ] Code-split Phaser to drop the >500 kB chunk warning.

## 2026-11-29 (roadmap research)
- [ ] Roadmap written in `docs/roadmap.md` (plan only). Next milestone to pick: 03 Workbench (colour code, breadboard rows, meter modes, schematic→board, buttons & pull-ups).
- [ ] Cross-check `docs/roadmap.md` against Reddit (r/electronics, r/AskElectronics wiki, r/embedded, r/PowerElectronics). Not fetchable from this environment; needs pasted threads.
- [ ] Confirm the CodeNMore "Beginner Electronics" playlist beyond episode 15 (feed only shows 15).
