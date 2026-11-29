# Roadmap: what to build after World 2

Status: **plan only** (2026-11-29). Nothing here is implemented yet. Milestone files get written when a milestone is picked.

## Sources and what they gave

| Source | Status | What it gave |
|---|---|---|
| YouTube playlist "Beginner Electronics" by CodeNMore (2014), `list=PLah6faXAgguOeMUIxS22ZU4w5nDvCl5gs` | First 15 episodes read from the channel's RSS feed. The playlist page itself was blocked by a consent page, so later episodes are **not confirmed**. | Episode list below. Strong on hands-on bench skills, light on theory. |
| Reddit r/electronics, r/AskElectronics, r/embedded, r/PowerElectronics | **Not read.** Reddit refuses automated fetches from this environment, and opening it in the built-in browser was denied. | Nothing yet. If you paste threads or wiki text, cross-check this plan against them. |
| The game's own syllabus (`gameplan.md` → Curriculum) | Done | Topics for Worlds 3–6. |

The world order below (theory → components → analog → digital/MCU → IoT → power) and the "career layer" follow the standard EE-degree and maker path. They are **not** taken from Reddit. Mark items as confirmed or changed once Reddit input exists.

## Playlist vs the game (episodes 1–15)

| # | Episode | In the game? |
|---|---|---|
| 1 | Introduction | — |
| 2 | AC vs DC | ✅ W1·9 AC vs DC |
| 3 | Closed/Open circuits | ✅ W1·1 First Light |
| 4 | Flow + Resistance | ✅ W1·1–2 |
| 5 | Resistors | ⚠️ Partly. Values and power are covered, **reading the colour code is not**. |
| 6 | LEDs | ✅ W1·7 LED Guardian |
| 7 | How much resistance? | ✅ W1·7 (R = (Vs − Vf) / I) |
| 8 | First circuit | ✅ |
| 9 | Necessities (tools to buy) | ⚠️ Only as Real Bench cards. There is no "starter kit" card set. |
| 10 | Breadboards | ❌ **Gap.** The game uses an abstract grid, not real breadboard rows and rails. |
| 11 | The multimeter | ⚠️ Partly. W1·8 measures across parts. **Not covered:** current mode (meter in series), continuity, and the classic mistake of putting an ammeter across a battery (blown fuse). |
| 12 | Schematic basics | ❌ **Gap.** No schematic ↔ board translation. |
| 13 | Switches | ⚠️ Partly. Only SPST. **Not covered:** SPDT, pushbutton (NO/NC), pull-up with a button. |
| 14 | Design, build, measure | ✅ This is the game's core loop. |
| 15 | Ohm's law | ✅ W1·2 |

**Takeaway:** theory coverage already matches this beginner playlist. The gaps are **practical bench skills**, the stuff you need on day one of a Werkstudent job. That becomes a new track.

## Proposed plan (in build order)

### Milestone 03: Workbench (bench-skills bonus levels, World 1½)
Small engine work, high career value. Uses the existing solver.
1. **Colour Code**: read resistor bands to pick the right part (tray shows bands only, no values). Reinforced with review cards.
2. **Breadboard Rows**: a real breadboard view (5-hole strips, power rails, the centre gap). Find why a part is shorted because both legs sit in one strip.
3. **Meter Modes**: measure voltage in parallel, current in series. Putting the ammeter across the battery blows the meter fuse (short-circuit event). Continuity beeper.
4. **Schematic → Board**: given a schematic, build it on the board. A schematic overlay panel shows the symbols.
5. **Buttons & Pull-ups**: pushbutton (NO), SPDT, why a floating GPIO input reads garbage, and the pull-up/pull-down fix. This also bridges into World 4.

Engine needs:
- meter placed as a part (V mode = 10 MΩ, A mode = 0.1 Ω with a fuse)
- a breadboard strip renderer
- a schematic SVG panel
- pushbutton / SPDT parts
- a "floating input" reading

### Milestone 04: World 3 Analog & Signals
Levels:
- Thevenin & internal resistance (a battery sagging under load)
- RC low-pass filter (cutoff frequency, with a Bode-style sweep)
- RC high-pass / coupling capacitor
- Op-amp comparator (night light with hysteresis)
- Non-inverting amplifier (gain = 1 + Rf/Rg)
- 555 astable blinker
- Transformer + full-wave bridge rectifier

Engine needs:
- an op-amp model (ideal with rails and a slew limit)
- a frequency sweep (AC analysis, or repeated transient + RMS)
- a transformer (coupled inductors, or an ideal ratio source)
- a 555 behavioural block

### Milestone 05: World 4 Digital & Embedded
Levels:
- Logic gates truth tables
- Binary/hex on LEDs
- Button debounce (scope shows the bounce)
- PWM dimming (duty cycle → average)
- ADC reading (resolution, Vref)
- UART frame on the scope
- I²C address and pull-ups
- Interrupt vs polling

Engine needs (largest step):
- a tiny MCU model with a block or pseudo-code "firmware" panel (`digitalWrite`, `analogRead`, `delay`, PWM)
- digital waveform channels on the scope
- protocol decoders (UART / I²C)

Must keep "physics decides": firmware drives GPIO sources in the existing time-domain sim.

### Milestone 06: World 5 IoT
Levels:
- Sensor → MCU → message (MQTT topic/payload)
- Battery budget (mAh, average current, deep sleep → months of runtime)
- Wi-Fi vs BLE vs LoRa trade-off (range/power/data cards)
- Brown-out when the Wi-Fi TX burst sags the supply (cap + regulator fix)
- Level shifting 5 V ↔ 3.3 V

Engine needs:
- current-profile timeline (sleep/wake/TX)
- a mock broker panel (no real network)

### Milestone 07: World 6 Power Electronics
Levels:
- Linear regulator heat (7805 dissipation, heatsink)
- LDO dropout
- Buck converter (duty → Vout, inductor ripple, diode vs sync FET)
- Boost converter
- H-bridge motor direction plus shoot-through (both FETs on = boom)
- Efficiency & thermal budget
- Gate driver / bootstrap (stretch)

Engine needs:
- fast PWM sources
- averaged-model option for long runs
- efficiency meter
- a thermal model with heatsink °C/W

## Career layer (runs through every world)
Each topic below has a level or a Real Bench card. The certificate screen lists them as "skills practised":
- **Datasheet reading:** absolute max vs typical, test conditions.
- **Oscilloscope use:** probes, trigger, time/div.
- **Soldering and through-hole vs SMD.**
- **KiCad schematic/PCB basics.**
- **Safety:** mains, LiPo batteries.
- **German context:** VDE/CE basics; Ausbildung/Werkstudent interview topics such as the voltage divider, transistor switch, flyback diode, RC, and pull-ups.

## Recommended next pick
**Milestone 03 Workbench.** It closes the real gaps the playlist exposed, it's the smallest engine change, and it's the most directly useful for a Werkstudent job. World 3 follows.
