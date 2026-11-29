# Spark Path

## Pitch

Learn electronics by doing it. Build real circuits on a glowing neon breadboard, predict what will happen, flip the power and watch a real circuit solver show you if the LED glows or the resistor smokes. You start at "what is voltage" and work up to microcontrollers, IoT nodes and buck converters, and spaced-repetition reviews keep it in your head.

## Core gameplay loop

1. **Pick** a level on the world map (worlds unlock in order).
2. **Read** the mission: one concept, one real-world reason it matters.
3. **Build**: drag parts from the tray onto the breadboard grid, rotate/flip, wire them.
4. **Predict**: before the first power-on, answer one question about what will happen (current, brightness, "will it burn?").
5. **Power on**: the MNA circuit solver runs. Electrons flow along wires at a speed that shows the current; LEDs glow by current; overloaded parts smoke and burn out.
6. **Probe**: tap any part to read its voltage, current and power, like a multimeter.
7. **Result**: goal check, the "why" explanation, whether the prediction was right, and a **Real Bench** card (real part numbers, datasheet values, where this shows up at a Werkstudent job).
8. **Memory Charge**: each finished level adds concept cards to a Leitner spaced-repetition deck. Due cards show as a badge on the map, and a review takes about 2 minutes.

## Game rules

- Parts sit on edges between two neighbouring grid points. Wires are parts too.
- Fixed (locked) parts are pre-placed by the level. The tray has limited parts, some with selectable values.
- Pass/fail is decided from **solver output only** (node voltages, branch currents, power), never from "is part X in slot Y". Any working circuit that meets the goal passes.
- Parts have real limits: resistor wattage rating, LED max current, battery internal resistance. Exceeding a limit burns the part (the level can be reset).
- Stars per level: ★ goal met, ★ prediction correct, ★ nothing burned in that level.
- Leitner boxes 1-5 with review intervals 0, 1, 3, 7, 21 days. Correct moves a card up a box, wrong sends it to box 1.

## Win / lose conditions

A level ends when the goal is met. There is no game over: burnt parts are lessons, and pressing reset restores the board. Long-term progression is world unlocks, stars and a growing "charged" memory deck.

## Curriculum (world map)

Goal: finishing the game gives the same foundation as a classic "electronics fundamentals" course or YouTube playlist, plus the embedded/IoT/power layer on top. Every standard topic has a home:

| Standard fundamentals topic | World · level |
|---|---|
| Charge, voltage, current, closed circuit, switches | 1 · First Light |
| Resistance, Ohm's law, short circuit | 1 · Ohm's Law |
| Series circuits, Kirchhoff's voltage law (KVL) | 1 · Series Road |
| Parallel circuits, Kirchhoff's current law (KCL) | 1 · Parallel Lights |
| Voltage divider | 1 · Divider for the ESP32 |
| Power, wattage rating, derating | 1 · Too Hot to Handle |
| LEDs, polarity, series resistor | 1 · LED Guardian |
| Multimeter use, fault finding | 1 · Bench Detective |
| AC vs DC, frequency (50 Hz), peak vs RMS, oscilloscope | 1 · AC vs DC |
| Capacitors, RC time constant | 2 · Capacitor Bucket |
| Diodes, half-wave rectifier, smoothing capacitor, ripple | 2 · Smooth Operator |
| Zener diode voltage regulator | 2 · Zener Guard |
| BJT transistor as a switch, base resistor, forced beta | 2 · Transistor Switch |
| MOSFET, threshold voltage, logic-level gate drive, Rds(on) losses | 2 · Logic-Level MOSFET |
| Inductors, back-EMF, flyback diode (relays, motors) | 2 · Flyback! |
| Sensors: LDR, potentiometer, sensor dividers | 2 · Night Light |
| Thevenin equivalent, internal resistance, max power transfer | 3 (planned) |
| RC low-pass / high-pass filters, cutoff frequency | 3 (planned) |
| Op-amps: comparator, inverting / non-inverting amplifier | 3 (planned) |
| 555 timer, oscillators | 3 (planned) |
| Transformers, full-wave bridge rectifier | 3 (planned) |
| Logic gates, binary/hex, pull-up/down, debounce | 4 (planned) |
| Microcontroller GPIO, PWM, ADC, UART/I²C/SPI, interrupts, registers | 4 (planned) |
| IoT: sensor → MCU → cloud, MQTT, Wi-Fi/BLE/LoRa, power budget, deep sleep | 5 (planned) |
| Linear vs switching regulators, buck, boost, H-bridge, losses and heat | 6 (planned) |

Worlds:
1. **Basics (DC + AC)**
2. **Components**
3. **Analog & Signals**: Thevenin, filters, op-amps, 555, transformers/bridge.
4. **Digital & Embedded**: logic gates, MCU peripherals, protocols.
5. **IoT**
6. **Power Electronics**

Worlds ship one at a time (see milestones). Playable now: Worlds 1–2. Worlds 3–6 are visible with their syllabus. Build order and the new Workbench bench-skills track: see `roadmap.md`.

## Art style

- 2D, top-down view of a PCB/breadboard.
- "Neon PCB / oscilloscope": near-black green-blue board, copper and cyan glowing traces, scope-green readouts, magenta/amber accents for warnings and burns. Monospace + geometric display fonts.
- Juice: electron-dot particles along wires, LED bloom, smoke puffs and a burn flash, screen shake on shorts.
- All art is code-drawn (Phaser Graphics + CSS). No external image assets for v1.

## Audio direction

Procedural Web Audio SFX: a click when placing, a hum when powering on, a zap/pop on burns, a chime on success, a soft tick on correct review answers. Global mute toggle. No music in v1.

## Player goals

- Short term: finish a level in 3-5 minutes with 3 stars.
- Long term: complete all worlds and keep the memory deck charged, ending up able to design an LED driver, read a GPIO register, size a buck converter and explain each one in an interview.

## Anti-goals

- Not a full SPICE/EDA tool. Only the components and features a level needs.
- Not a quiz app with a circuit skin. Building and simulating is the core, quizzes support it.
- No timers or punishment pressure in levels, no accounts, no backend, no ads.

## Input

Mouse and touch (drag-and-drop, tap to rotate/probe). The layout is responsive: side panel on desktop, panel under the board on phones.

## References

- Ohm's-law textbooks and "intuition first" explanations in the style of *The Art of Electronics*.
- Circuit-builder puzzle games in general (the build → simulate → iterate loop).
- The Leitner spaced-repetition system.

## Open questions

- Add a language toggle (English/German) later? English is the default for v1.
- Embedded world: block code, text pseudo-code or register bit toggles? Decide in that world's milestone.
