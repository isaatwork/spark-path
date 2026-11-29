import { fmt, type Placed, type SimView, type Reading, type PartType, type LedColor } from '../sim/board';

export interface GoalLine {
  text: string;
  ok: boolean;
}

export interface TrayItem {
  type: PartType;
  count: number;
  value?: number;
  watt?: number;
  color?: LedColor;
}

export interface Card {
  id: string;
  q: string;
  options: string[];
  answer: number;
  why: string;
}

export interface Level {
  id: string;
  world: number;
  num: number;
  title: string;
  concept: string;
  /** mission text (HTML allowed) */
  intro: string;
  /** one-line "law" to remember, shown big */
  law: string;
  cols: number;
  rows: number;
  fixed: Placed[];
  tray: TrayItem[];
  goals: string[];
  check: (v: SimView) => GoalLine[];
  predict: { q: string; options: string[]; answer: number; why: string };
  explain: string;
  bench: { title: string; text: string; parts: string[] };
  hint: string;
  cards: Card[];
  /** named probe points shown on the board */
  probes?: { x: number; y: number; label: string }[];
  /** repair level: fixed parts can be inspected and replaced */
  repair?: { replacements: number };
  /** for tests: parts that solve the level (added to fixed) */
  solution: Omit<Placed, 'id'>[];
  /** for tests: a build that must NOT pass */
  wrong: Omit<Placed, 'id'>[];
}

/* ---------- helpers ---------- */
const all = (v: SimView, t: PartType): Reading[] => [...v.readings.values()].filter((r) => r.part.type === t);
const anyBurned = (v: SimView) => [...v.readings.values()].some((r) => r.part.burned);
const mA = (a: number) => fmt(a, 'A');
const inRange = (x: number, lo: number, hi: number) => x >= lo && x <= hi;

let uid = 0;
const F = (p: Omit<Placed, 'id' | 'fixed'>, id?: string): Placed => ({ id: id ?? `f${uid++}`, fixed: true, ...p });
const wire = (x: number, y: number, dir: 'h' | 'v') => F({ type: 'wire', x, y, dir });
const bat = (x: number, y: number, value: number, label: string) => F({ type: 'battery', x, y, dir: 'v', value, label }, 'BAT');

const noBurnLine = (v: SimView): GoalLine => ({ text: 'Nothing burned out', ok: !anyBurned(v) });

/* ---------- World 1: Basics ---------- */

export const LEVELS: Level[] = [
  {
    id: 'w1-1',
    world: 1,
    num: 1,
    title: 'First Light',
    concept: 'Closed loop · switch',
    law: 'Current only flows in a CLOSED loop.',
    intro:
      'A battery is an electron <b>pump</b>: it pushes charge out of <b>+</b> and pulls it back in at <b>−</b>. ' +
      'The lamp only glows while charge flows <i>through</i> it, which needs an unbroken path all the way around. ' +
      'This loop has a gap. Close it with the <b>switch</b>, then tap the switch to turn it on and off. ' +
      'The glowing dots show <b>conventional current</b>, drawn from + to − by convention. The actual electrons drift the opposite way.',
    cols: 4,
    rows: 2,
    fixed: [
      bat(0, 0, 9, '9V battery'),
      wire(0, 0, 'h'),
      wire(1, 0, 'h'),
      wire(2, 0, 'h'),
      F({ type: 'lamp', x: 3, y: 0, dir: 'v', value: 9, watt: 0.9 }, 'LAMP'),
      wire(0, 1, 'h'),
      wire(2, 1, 'h'),
    ],
    tray: [
      { type: 'switch', count: 1 },
      { type: 'wire', count: 1 },
    ],
    goals: ['Light the lamp using the switch (closed)'],
    check: (v) => {
      const lamp = v.readings.get('LAMP');
      const sw = all(v, 'switch')[0];
      return [
        { text: 'Switch placed in the loop', ok: !!sw },
        { text: `Lamp glowing${lamp ? ` (${Math.round(lamp.brightness * 100)}%)` : ''}`, ok: !!lamp && lamp.brightness > 0.8 && !!sw && sw.part.closed === true },
      ];
    },
    predict: {
      q: 'The loop is closed and the switch is ON. What does the lamp do?',
      options: ['Glows: charge can flow all the way around', 'Nothing: the battery is too far away', 'Flickers once, then stops forever', 'Glows only on the + side'],
      answer: 0,
      why: 'A closed loop lets the battery push charge through every part continuously. Distance does not matter, the loop does.',
    },
    explain:
      'An open switch is just a deliberate gap in the loop. No loop means no current, and that holds at every voltage. ' +
      'Every light switch, button and relay you will ever meet works this way: it opens or closes a loop.',
    bench: {
      title: 'Continuity check',
      text: 'On the job, "nothing works" usually means an open loop: a broken wire, an unplugged connector, a blown fuse. The first tool is the multimeter continuity beeper (Fluke 117, UNI-T UT61E). It beeps when there is a closed path.',
      parts: ['Tactile switch 6×6 mm', 'Toggle switch SPDT', 'Fluke 117 multimeter'],
    },
    hint: 'Select the switch in the tray, then tap the empty slot in the bottom wire. Tap the placed switch to flip it ON.',
    cards: [
      {
        id: 'c-loop',
        q: 'Why does an open switch stop the current everywhere in a simple loop, not just at the switch?',
        options: ['Current needs a complete loop; one gap stops the whole loop', 'The switch absorbs the electrons', 'Current only stops near the switch', 'The battery turns itself off'],
        answer: 0,
        why: 'Charge cannot pile up. If it cannot get back to the battery, it cannot flow anywhere in that loop.',
      },
      {
        id: 'c-battery',
        q: 'What does a battery actually do?',
        options: ['Pushes charge around a loop (it supplies voltage)', 'Stores electrons that get used up', 'Creates current even with no loop', 'Only works with lamps'],
        answer: 0,
        why: 'A battery is a pump: it keeps a voltage between + and −. Current only appears once a loop exists.',
      },
    ],
    solution: [{ type: 'switch', x: 1, y: 1, dir: 'h', closed: true }],
    wrong: [{ type: 'switch', x: 1, y: 1, dir: 'h', closed: false }],
  },

  {
    id: 'w1-2',
    world: 1,
    num: 2,
    title: "Ohm's Law",
    concept: 'V = I × R',
    law: 'I = V / R. More resistance means less current.',
    intro:
      '<b>Voltage</b> (V, volts) is the push. <b>Resistance</b> (R, ohms Ω) is how hard the path resists. <b>Current</b> (I, amps) is how much charge flows. ' +
      'They are locked together: <b>I = V / R</b>. Pick a resistor so that exactly <b>9 mA</b> flows from the 9 V battery. ' +
      'Try the wire too and see why engineers fear a "short".',
    cols: 4,
    rows: 2,
    fixed: [bat(0, 0, 9, '9V battery'), wire(0, 0, 'h'), wire(1, 0, 'h'), wire(2, 0, 'h'), wire(3, 0, 'v'), wire(0, 1, 'h'), wire(2, 1, 'h')],
    tray: [
      { type: 'resistor', count: 1, value: 100, watt: 0.25 },
      { type: 'resistor', count: 1, value: 470, watt: 0.25 },
      { type: 'resistor', count: 1, value: 1000, watt: 0.25 },
      { type: 'resistor', count: 1, value: 10000, watt: 0.25 },
      { type: 'wire', count: 1 },
    ],
    goals: ['Current between 8 and 10 mA', 'No short circuit, nothing burned'],
    check: (v) => [
      { text: `Current 8–10 mA (now ${mA(v.batteryCurrent)})`, ok: inRange(v.batteryCurrent, 0.008, 0.01) },
      { text: 'No short, nothing burned', ok: !v.shorted && !anyBurned(v) },
    ],
    predict: {
      q: 'With a 1 kΩ resistor on 9 V, how much current flows?',
      options: ['9 mA', '9 A', '0.9 mA', '111 mA'],
      answer: 0,
      why: 'I = V / R = 9 V / 1000 Ω = 0.009 A = 9 mA.',
    },
    explain:
      'I = 9 V / 1 kΩ = 9 mA. Rearranged, the same law gives V = I·R (the voltage across a part) and R = V/I (the resistor you need). ' +
      'A bare wire has almost 0 Ω, so the current is limited only by the battery itself. That is a short circuit.',
    bench: {
      title: 'Shunt current sensing',
      text: 'Ohm\'s law is how real boards measure current: a tiny "shunt" resistor (e.g. 0.1 Ω) sits in the path, and a chip reads the voltage across it. I = V/R gives the current. You will find this in every battery pack, motor driver and power supply.',
      parts: ['INA219 current sensor', '0.1 Ω 1% shunt (2512)', 'Resistor E12 series: 1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2'],
    },
    hint: '9 V ÷ 9 mA = ? Ω. Write the mA as 0.009 A.',
    cards: [
      {
        id: 'c-ohm',
        q: '12 V across 4.7 kΩ: what current flows?',
        options: ['≈ 2.6 mA', '≈ 56 mA', '≈ 0.39 mA', '≈ 26 mA'],
        answer: 0,
        why: 'I = V/R = 12 / 4700 ≈ 0.00255 A ≈ 2.6 mA.',
      },
      {
        id: 'c-short',
        q: 'What limits the current in a short circuit (wire straight across a battery)?',
        options: ['Only the battery\'s internal resistance, so it is huge', 'The wire color', 'Nothing flows because a wire has no resistor', 'The battery voltage halves'],
        answer: 0,
        why: 'With ~0 Ω outside, I = V / R_internal, which can be tens of amps. Wires get hot, batteries swell, fuses blow.',
      },
      {
        id: 'c-ohm-r',
        q: 'You need 20 mA from a 5 V supply through a plain resistor. Which value?',
        options: ['250 Ω', '100 Ω', '4 kΩ', '25 Ω'],
        answer: 0,
        why: 'R = V/I = 5 / 0.02 = 250 Ω.',
      },
    ],
    solution: [{ type: 'resistor', x: 1, y: 1, dir: 'h', value: 1000, watt: 0.25 }],
    wrong: [{ type: 'resistor', x: 1, y: 1, dir: 'h', value: 470, watt: 0.25 }],
  },

  {
    id: 'w1-3',
    world: 1,
    num: 3,
    title: 'Series Road',
    concept: 'Series resistors add',
    law: 'Series: R_total = R1 + R2. Same current, voltage splits.',
    intro:
      'Parts in <b>series</b> sit one after another on a single path, so the same current flows through all of them. Their resistances <b>add up</b>. ' +
      'Build a loop with <b>two resistors in series</b> that lets about <b>3 mA</b> flow from 9 V. Fill the remaining gaps with wires. ' +
      'Then tap each resistor and compare the voltage across it with the current through it.',
    cols: 5,
    rows: 2,
    fixed: [bat(0, 0, 9, '9V battery'), wire(0, 0, 'h'), wire(4, 0, 'v'), wire(0, 1, 'h')],
    tray: [
      { type: 'resistor', count: 2, value: 1000, watt: 0.25 },
      { type: 'resistor', count: 1, value: 2200, watt: 0.25 },
      { type: 'resistor', count: 1, value: 4700, watt: 0.25 },
      { type: 'wire', count: 6 },
    ],
    goals: ['2 resistors carrying current', 'Current 2.7–3.1 mA'],
    check: (v) => {
      const active = all(v, 'resistor').filter((r) => Math.abs(r.i) > 1e-5);
      return [
        { text: `Two resistors in the loop (${active.length})`, ok: active.length >= 2 },
        { text: `Current 2.7–3.1 mA (now ${mA(v.batteryCurrent)})`, ok: inRange(v.batteryCurrent, 0.0027, 0.0031) },
      ];
    },
    predict: {
      q: '1 kΩ and 2.2 kΩ in series on 9 V. Which resistor has MORE voltage across it?',
      options: ['The 2.2 kΩ (bigger R takes the bigger share)', 'The 1 kΩ', 'Both get 9 V', 'Both get 4.5 V'],
      answer: 0,
      why: 'The same current flows through both, and V = I·R, so the bigger resistor drops more: 2.8 V vs 6.2 V.',
    },
    explain:
      '1 kΩ + 2.2 kΩ = 3.2 kΩ, and 9 V / 3.2 kΩ ≈ 2.8 mA through both. Their voltages (2.8 V + 6.2 V) add back up to the battery\'s 9 V. That is Kirchhoff\'s voltage law: the voltages around a loop sum to zero.',
    bench: {
      title: 'Resistor stacks',
      text: 'High-voltage boards (inverters, EV chargers) put several resistors in series so each one only sees part of the voltage. A single 1206 resistor is often rated for only ~200 V. The series "string" also adds up the resistance precisely.',
      parts: ['1206 SMD resistor (200 V max)', 'Kirchhoff\'s voltage law (KVL)'],
    },
    hint: 'You need about 9 V ÷ 3 mA = 3 kΩ total. Which two values add up close to that?',
    cards: [
      {
        id: 'c-series',
        q: 'Three 1 kΩ resistors in series: total resistance?',
        options: ['3 kΩ', '333 Ω', '1 kΩ', '1/3 kΩ'],
        answer: 0,
        why: 'In series resistances simply add: 1k + 1k + 1k = 3 kΩ.',
      },
      {
        id: 'c-kvl',
        q: 'In a series loop on 9 V, R1 drops 2.8 V. What does R2 drop?',
        options: ['6.2 V', '9 V', '2.8 V', '11.8 V'],
        answer: 0,
        why: 'KVL: the drops add to the source voltage. 9 − 2.8 = 6.2 V.',
      },
    ],
    solution: [
      { type: 'resistor', x: 1, y: 0, dir: 'h', value: 1000, watt: 0.25 },
      { type: 'resistor', x: 2, y: 0, dir: 'h', value: 2200, watt: 0.25 },
      { type: 'wire', x: 3, y: 0, dir: 'h' },
      { type: 'wire', x: 1, y: 1, dir: 'h' },
      { type: 'wire', x: 2, y: 1, dir: 'h' },
      { type: 'wire', x: 3, y: 1, dir: 'h' },
    ],
    wrong: [
      { type: 'resistor', x: 1, y: 0, dir: 'h', value: 1000, watt: 0.25 },
      { type: 'resistor', x: 2, y: 0, dir: 'h', value: 1000, watt: 0.25 },
      { type: 'wire', x: 3, y: 0, dir: 'h' },
      { type: 'wire', x: 1, y: 1, dir: 'h' },
      { type: 'wire', x: 2, y: 1, dir: 'h' },
      { type: 'wire', x: 3, y: 1, dir: 'h' },
    ],
  },

  {
    id: 'w1-4',
    world: 1,
    num: 4,
    title: 'Parallel Lights',
    concept: 'Parallel branches',
    law: 'Parallel: same voltage across each branch, currents add.',
    intro:
      'Two 9 V lamps, one 9 V battery. Wire them in a chain (series) and each gets only half the voltage, so it glows dim. ' +
      'In <b>parallel</b> each lamp gets its own branch straight across the battery. Make <b>both lamps glow at full brightness</b>. ' +
      'Experiment: try series first and look at the brightness.',
    cols: 4,
    rows: 2,
    fixed: [bat(0, 0, 9, '9V battery')],
    tray: [
      { type: 'lamp', count: 2, value: 9, watt: 0.9 },
      { type: 'wire', count: 7 },
    ],
    goals: ['Both lamps ≥ 90% brightness'],
    check: (v) => {
      const lamps = all(v, 'lamp');
      const b = lamps.map((l) => Math.round(l.brightness * 100));
      return [
        { text: `Two lamps placed (${lamps.length})`, ok: lamps.length === 2 },
        { text: `Both lamps ≥ 90% (${b.join('% / ') || '-'}${b.length ? '%' : ''})`, ok: lamps.length === 2 && lamps.every((l) => l.brightness >= 0.9) },
      ];
    },
    predict: {
      q: 'Two identical lamps in SERIES on 9 V: how bright is each compared with one lamp alone?',
      options: ['About ¼ of the power, so dim', 'Exactly the same', 'Half as bright', 'Twice as bright'],
      answer: 0,
      why: 'Each lamp gets 4.5 V and half the current. P = V·I, so each gets ¼ of the power.',
    },
    explain:
      'In parallel, every lamp sees the full 9 V, and the battery delivers the SUM of the branch currents (0.1 A + 0.1 A = 0.2 A). ' +
      'Adding branches lowers the total resistance: two 90 Ω in parallel = 45 Ω. Parallel resistance formula: 1/R = 1/R1 + 1/R2.',
    bench: {
      title: 'Why your house is wired in parallel',
      text: 'Every socket and lamp in a building is in parallel across 230 V, so each device gets full voltage and works independently. The downside is that currents add up, which is why circuit breakers (16 A B-type in Germany) protect each circuit.',
      parts: ['B16 circuit breaker', 'LED strip segments (parallel)', '1/R = 1/R1 + 1/R2'],
    },
    hint: 'Run a top rail and a bottom rail of wires, then stand each lamp vertically between the rails.',
    cards: [
      {
        id: 'c-parallel-r',
        q: 'Two 1 kΩ resistors in parallel: total resistance?',
        options: ['500 Ω', '2 kΩ', '1 kΩ', '0 Ω'],
        answer: 0,
        why: '1/R = 1/1000 + 1/1000 → R = 500 Ω. Two equal resistors in parallel give half the value.',
      },
      {
        id: 'c-parallel-i',
        q: 'Three lamps in parallel each draw 0.1 A. What current does the battery deliver?',
        options: ['0.3 A', '0.1 A', '0.033 A', '0.9 A'],
        answer: 0,
        why: 'Kirchhoff\'s current law: branch currents add at the junction.',
      },
    ],
    solution: [
      { type: 'wire', x: 0, y: 0, dir: 'h' },
      { type: 'wire', x: 1, y: 0, dir: 'h' },
      { type: 'wire', x: 0, y: 1, dir: 'h' },
      { type: 'wire', x: 1, y: 1, dir: 'h' },
      { type: 'lamp', x: 1, y: 0, dir: 'v', value: 9, watt: 0.9 },
      { type: 'lamp', x: 2, y: 0, dir: 'v', value: 9, watt: 0.9 },
    ],
    wrong: [
      { type: 'lamp', x: 0, y: 0, dir: 'h', value: 9, watt: 0.9 },
      { type: 'lamp', x: 1, y: 0, dir: 'h', value: 9, watt: 0.9 },
      { type: 'wire', x: 2, y: 0, dir: 'v' },
      { type: 'wire', x: 0, y: 1, dir: 'h' },
      { type: 'wire', x: 1, y: 1, dir: 'h' },
    ],
  },

  {
    id: 'w1-5',
    world: 1,
    num: 5,
    title: 'Divider for the ESP32',
    concept: 'Voltage divider',
    law: 'Vout = Vin × R2 / (R1 + R2)',
    intro:
      'A 5 V sensor signal must go into an <b>ESP32</b> pin that tolerates at most ~3.6 V. Two resistors in series split the voltage: that is a <b>voltage divider</b>. ' +
      'Build one so the <b>ADC</b> point sits between <b>3.0 and 3.45 V</b>. Also keep the divider current <b>under 1 mA</b> so you don\'t waste battery.',
    cols: 4,
    rows: 3,
    fixed: [
      bat(0, 0, 5, 'USB 5V'),
      wire(0, 1, 'v'),
      wire(0, 0, 'h'),
      wire(1, 0, 'h'),
      wire(2, 0, 'h'),
      wire(0, 2, 'h'),
      wire(1, 2, 'h'),
      wire(2, 2, 'h'),
    ],
    probes: [{ x: 3, y: 1, label: 'ADC' }],
    tray: [
      { type: 'resistor', count: 1, value: 1000, watt: 0.25 },
      { type: 'resistor', count: 1, value: 2200, watt: 0.25 },
      { type: 'resistor', count: 1, value: 4700, watt: 0.25 },
      { type: 'resistor', count: 1, value: 10000, watt: 0.25 },
      { type: 'resistor', count: 1, value: 22000, watt: 0.25 },
    ],
    goals: ['ADC voltage 3.0–3.45 V', 'Divider current < 1 mA'],
    check: (v) => {
      const adc = v.nodeV(3, 1);
      return [
        { text: `ADC 3.0–3.45 V (now ${adc === null ? '—' : fmt(adc, 'V')})`, ok: adc !== null && inRange(adc, 3.0, 3.45) },
        { text: `Current < 1 mA (now ${mA(v.batteryCurrent)})`, ok: v.batteryCurrent > 1e-5 && v.batteryCurrent < 0.001 },
      ];
    },
    predict: {
      q: 'Two EQUAL resistors as a divider from 5 V. What is Vout?',
      options: ['2.5 V', '5 V', '0 V', '1.25 V'],
      answer: 0,
      why: 'Equal resistors take equal shares: Vout = 5 × R/(R+R) = 2.5 V.',
    },
    explain:
      'Vout = 5 V × R2/(R1+R2). With 4.7 kΩ on top and 10 kΩ below: 5 × 10/14.7 = 3.40 V. ' +
      'The small resistors (1k/2.2k) give the right ratio but waste 1.6 mA, so ratio and current are two separate design choices. ' +
      'Note: a divider is for signals only. It cannot power a load, because the load changes the ratio.',
    bench: {
      title: 'Battery monitor on every IoT board',
      text: 'ESP32 dev boards measure their LiPo battery (up to 4.2 V) through a 100k/100k divider into an ADC pin. Microcontrollers also use dividers for 5 V → 3.3 V level shifting of slow signals, and voltage regulators set their output with a feedback divider.',
      parts: ['ESP32-WROOM ADC (max ~3.3 V)', 'AMS1117 adj. regulator (feedback divider)', '100k/100k battery divider'],
    },
    hint: 'Put one resistor between the top rail and ADC, the other between ADC and the bottom rail. You want R2 about twice R1.',
    cards: [
      {
        id: 'c-div',
        q: 'Divider from 12 V with R1 = 10 kΩ (top) and R2 = 2.2 kΩ (bottom). Vout ≈ ?',
        options: ['2.2 V', '9.8 V', '6 V', '1.2 V'],
        answer: 0,
        why: '12 × 2.2/12.2 ≈ 2.16 V.',
      },
      {
        id: 'c-div-load',
        q: 'Why can\'t you power a motor from a voltage divider?',
        options: ['The load current changes the ratio and the resistors waste power', 'Dividers only work with AC', 'Motors need exactly 5 V', 'Resistors cannot carry current'],
        answer: 0,
        why: 'The load sits in parallel with R2 and drags Vout down. Use a regulator for power, and dividers for signals.',
      },
    ],
    solution: [
      { type: 'resistor', x: 3, y: 0, dir: 'v', value: 4700, watt: 0.25 },
      { type: 'resistor', x: 3, y: 1, dir: 'v', value: 10000, watt: 0.25 },
    ],
    wrong: [
      { type: 'resistor', x: 3, y: 0, dir: 'v', value: 1000, watt: 0.25 },
      { type: 'resistor', x: 3, y: 1, dir: 'v', value: 2200, watt: 0.25 },
    ],
  },

  {
    id: 'w1-6',
    world: 1,
    num: 6,
    title: 'Too Hot to Handle',
    concept: 'Power & wattage rating',
    law: 'P = V × I = I²R = V²/R. Stay below the rating.',
    intro:
      'Resistors turn electrical energy into <b>heat</b>. Power is <b>P = V × I</b>, in watts. Every resistor has a <b>power rating</b>, and above it the part smokes. ' +
      'Build a little <b>heater</b> on 12 V that turns at least <b>0.5 W</b> into heat <b>without burning anything</b>. Read the wattage on each part carefully.',
    cols: 4,
    rows: 2,
    fixed: [bat(0, 0, 12, '12V supply'), wire(0, 0, 'h'), wire(1, 0, 'h'), wire(2, 0, 'h'), wire(0, 1, 'h'), wire(1, 1, 'h'), wire(2, 1, 'h')],
    tray: [
      { type: 'resistor', count: 2, value: 220, watt: 0.25 },
      { type: 'resistor', count: 2, value: 1000, watt: 0.25 },
      { type: 'resistor', count: 1, value: 220, watt: 1 },
    ],
    goals: ['Heat ≥ 0.5 W', 'Nothing burned'],
    check: (v) => {
      const heat = all(v, 'resistor').reduce((s, r) => s + (r.part.burned ? 0 : r.p), 0);
      return [{ text: `Heat ≥ 0.5 W (now ${fmt(heat, 'W')})`, ok: heat >= 0.5 }, noBurnLine(v)];
    },
    predict: {
      q: 'A 220 Ω resistor across 12 V turns how much power into heat?',
      options: ['≈ 0.65 W', '≈ 2.6 W', '≈ 0.05 W', '≈ 6.5 W'],
      answer: 0,
      why: 'P = V²/R = 144 / 220 ≈ 0.65 W, which is too much for a ¼ W part.',
    },
    explain:
      'P = V²/R = 12²/220 ≈ 0.65 W, which is over 2× the rating of a ¼ W resistor, so only the 1 W version survives. ' +
      'Real designs keep resistors below about 50% of their rating (derating), because heat ages parts and nearby components.',
    bench: {
      title: 'Footprint = power rating',
      text: 'SMD resistor size sets its power: 0402 ≈ 1/16 W, 0603 ≈ 1/10 W, 0805 ≈ 1/8 W, 1206 ≈ 1/4 W, 2512 ≈ 1 W. In design reviews you will be asked "what is the dissipation and what is the rating?" Motor drives use big brake resistors (100 W+) to burn off energy.',
      parts: ['0603 / 0805 / 1206 / 2512 SMD', 'Brake resistor 100 W', 'Derating: use ≤ 50% of rating'],
    },
    hint: 'Calculate P = V²/R for each part. Which one is both hot enough and rated high enough?',
    cards: [
      {
        id: 'c-power',
        q: '50 mA through a 100 Ω resistor. Power?',
        options: ['0.25 W', '5 W', '0.05 W', '2.5 W'],
        answer: 0,
        why: 'P = I²R = 0.05² × 100 = 0.25 W, right at a ¼ W limit, so pick a bigger part.',
      },
      {
        id: 'c-derate',
        q: 'A resistor dissipates 0.2 W. Which rating should you choose?',
        options: ['½ W (keep ~50% margin)', '¼ W (it fits)', '⅛ W', 'Any, rating is optional'],
        answer: 0,
        why: 'Derating: run parts at about half their rating for reliability and lower temperature.',
      },
    ],
    solution: [{ type: 'resistor', x: 3, y: 0, dir: 'v', value: 220, watt: 1 }],
    wrong: [
      { type: 'resistor', x: 3, y: 0, dir: 'v', value: 1000, watt: 0.25 },
      { type: 'resistor', x: 2, y: 0, dir: 'v', value: 1000, watt: 0.25 },
    ],
  },

  {
    id: 'w1-7',
    world: 1,
    num: 7,
    title: 'LED Guardian',
    concept: 'LED series resistor · polarity',
    law: 'R = (Vsupply − Vf) / I_LED. LEDs need a resistor and the right direction.',
    intro:
      'An <b>LED</b> is a diode: current only passes from <b>anode (+, long leg)</b> to <b>cathode (−, flat side)</b>. Once on, it holds about <b>Vf ≈ 2 V</b> (red), and any extra voltage would push a huge current through it. ' +
      'A <b>series resistor</b> limits that current. Light the red LED from 5 V at <b>5–20 mA</b>. The triangle in the symbol points the way current flows. Use <i>Flip</i> if it is backwards.',
    cols: 4,
    rows: 2,
    fixed: [bat(0, 0, 5, 'USB 5V'), wire(0, 0, 'h'), wire(2, 0, 'h'), wire(3, 0, 'v'), wire(0, 1, 'h'), wire(2, 1, 'h')],
    tray: [
      { type: 'led', count: 1, color: 'red' },
      { type: 'resistor', count: 1, value: 22, watt: 0.25 },
      { type: 'resistor', count: 1, value: 220, watt: 0.25 },
      { type: 'resistor', count: 1, value: 10000, watt: 0.25 },
      { type: 'wire', count: 1 },
    ],
    goals: ['LED current 5–20 mA', 'Nothing burned'],
    check: (v) => {
      const led = all(v, 'led')[0];
      const i = led && !led.part.burned ? led.i : 0;
      return [{ text: `LED current 5–20 mA (now ${mA(i)})`, ok: inRange(i, 0.005, 0.02) }, noBurnLine(v)];
    },
    predict: {
      q: 'Red LED (Vf ≈ 2 V) + 220 Ω on 5 V. LED current ≈ ?',
      options: ['≈ 14 mA', '≈ 23 mA', '≈ 9 mA', '≈ 140 mA'],
      answer: 0,
      why: 'The resistor sees 5 − 2 = 3 V (a bit more in this sim, since Vf is 1.8 V), so I ≈ 3.2 V / 230 Ω ≈ 14 mA.',
    },
    explain:
      'R = (5 V − 2 V) / 15 mA = 200 Ω, so the next standard value is 220 Ω. The LED takes its ~2 V and the resistor takes the rest. ' +
      'With 22 Ω the current shoots past the 30 mA max and the LED dies. Blue/white LEDs have Vf ≈ 3 V, so they need a smaller resistor.',
    bench: {
      title: 'The first thing on every PCB',
      text: 'Every status LED on a board has a resistor next to it. From a 3.3 V GPIO pin: (3.3 − 2.0)/0.005 ≈ 270 Ω, and 330 Ω is common. Modern LEDs are bright at 2–5 mA. Datasheets give Vf at a test current, e.g. "Vf = 2.0 V @ 20 mA".',
      parts: ['Kingbright 5 mm red LED (Vf 2.0 V)', 'GPIO + 330 Ω status LED', 'WS2812B (has its own driver)'],
    },
    hint: 'Current flows clockwise here: along the top from left to right. Put the LED on top with its triangle pointing right, and the resistor in the bottom gap.',
    cards: [
      {
        id: 'c-led-r',
        q: 'Green LED (Vf 2.0 V) from 3.3 V at 5 mA. Resistor ≈ ?',
        options: ['260 Ω → use 270 Ω', '660 Ω', '400 Ω', '26 Ω'],
        answer: 0,
        why: 'R = (3.3 − 2.0)/0.005 = 260 Ω, so use the nearest standard value, 270 Ω.',
      },
      {
        id: 'c-led-pol',
        q: 'Which LED leg goes toward + ?',
        options: ['Anode (the longer leg)', 'Cathode (flat side)', 'Either, LEDs are not polar', 'The one with the bigger bump inside'],
        answer: 0,
        why: 'Current flows anode → cathode. Reversed, the LED blocks (and can be damaged above ~5 V reverse).',
      },
      {
        id: 'c-led-nor',
        q: 'Why does an LED with NO resistor on 5 V burn out?',
        options: ['Above Vf its resistance is tiny, so current explodes', 'LEDs are rated for 3 V AC only', '5 V is reversed', 'It doesn\'t, it just glows bright'],
        answer: 0,
        why: 'A diode\'s current rises steeply above Vf. Nothing limits it except the supply, so it overheats in milliseconds.',
      },
    ],
    solution: [
      { type: 'led', x: 1, y: 0, dir: 'h', color: 'red' },
      { type: 'resistor', x: 1, y: 1, dir: 'h', value: 220, watt: 0.25 },
    ],
    wrong: [
      { type: 'led', x: 1, y: 0, dir: 'h', color: 'red', flip: true },
      { type: 'resistor', x: 1, y: 1, dir: 'h', value: 220, watt: 0.25 },
    ],
  },

  {
    id: 'w1-8',
    world: 1,
    num: 8,
    title: 'Bench Detective',
    concept: 'Debugging with a multimeter',
    law: 'An open in a loop has (almost) the FULL supply voltage across it.',
    intro:
      'A customer board came back: "LED never lights." The design is correct, so something on the board is broken. ' +
      'Power it on and <b>tap parts to measure them</b> with the multimeter. Find the faulty part and <b>replace</b> it. You only have <b>2 spare parts</b>, so measure before you swap.',
    cols: 5,
    rows: 2,
    repair: { replacements: 2 },
    fixed: [
      bat(0, 0, 9, '9V battery'),
      wire(0, 0, 'h'),
      F({ type: 'resistor', x: 1, y: 0, dir: 'h', value: 470, watt: 0.25 }),
      wire(2, 0, 'h'),
      F({ type: 'led', x: 3, y: 0, dir: 'h', color: 'green' }),
      wire(4, 0, 'v'),
      wire(3, 1, 'h'),
      F({ type: 'wire', x: 2, y: 1, dir: 'h', fault: 'open' }, 'FAULT'),
      wire(1, 1, 'h'),
      wire(0, 1, 'h'),
    ],
    tray: [],
    goals: ['Find & replace the broken part', 'LED lit (> 5 mA)'],
    check: (v) => {
      const led = all(v, 'led')[0];
      return [{ text: `LED current > 5 mA (now ${mA(led?.i ?? 0)})`, ok: !!led && led.i > 0.005 && !led.part.burned }];
    },
    predict: {
      q: 'In a series loop with one broken (open) wire, the voltage across the broken wire is…',
      options: ['Almost the full 9 V', '0 V, like every wire', 'Half the battery', 'Impossible to measure'],
      answer: 0,
      why: 'No current flows, so the resistor and wires drop 0 V (V = I·R = 0). Nearly the whole supply appears across the gap. Here it is ~7 V, because the LED still holds its ~2 V knee while the meter draws a tiny current.',
    },
    explain:
      'With no current, every intact resistor and wire has V = I·R = 0, so (almost) the whole supply shows up across the one open spot, minus the LED\'s ~2 V knee. ' +
      'Walking the loop with a voltmeter finds it in seconds. That is the core of hardware debugging: measure, don\'t guess.',
    bench: {
      title: 'How technicians find faults',
      text: 'Cracked traces, cold solder joints and broken crimps are the most common field failures. Technicians measure voltage across each element with power on (or continuity with power off) and use "half-splitting": test the middle, then halve the search area each time.',
      parts: ['Cold solder joint', 'Half-split method', 'Measure across parts, not to ground (here)'],
    },
    hint: 'Power on, then tap each wire. A healthy wire shows ~0 V across it. Which part shows the whole 9 V?',
    cards: [
      {
        id: 'c-open-v',
        q: 'Series loop, one part open. Voltage across a GOOD resistor in that loop?',
        options: ['0 V, because no current means no drop', 'Full supply', 'Half supply', 'It reads negative'],
        answer: 0,
        why: 'V = I × R and I = 0, so the drop is 0 V. Only the open spot has voltage across it.',
      },
      {
        id: 'c-halfsplit',
        q: 'What is "half-splitting" in debugging?',
        options: ['Test the middle of the chain, then search only the failing half', 'Cutting the PCB in half', 'Using half the supply voltage', 'Replacing half the parts'],
        answer: 0,
        why: 'Each measurement halves the search space: 16 suspects → 4 measurements.',
      },
    ],
    solution: [{ type: 'wire', x: 2, y: 1, dir: 'h' }],
    wrong: [],
  },
];

/* ---------- Locked worlds (syllabus shown on map) ---------- */
export const WORLDS = [
  { num: 1, name: 'Basics', tag: 'DC · AC', color: '#2ef2c8', topics: ['Closed loop', "Ohm's law", 'Series & KVL', 'Parallel & KCL', 'Voltage divider', 'Power & wattage', 'LED resistor', 'Multimeter debugging', 'AC vs DC, RMS'] },
  { num: 2, name: 'Components', tag: 'C · D · Q · L', color: '#ffb020', topics: ['Capacitor & RC time', 'Diode & rectifier', 'Smoothing & ripple', 'Zener regulator', 'BJT switch', 'MOSFET logic-level', 'Inductor & flyback', 'Sensors: LDR, pot'] },
  { num: 3, name: 'Analog & Signals', tag: 'Op-amp · 555', color: '#c58bff', topics: ['Thevenin & internal R', 'RC low/high-pass filters', 'Op-amp comparator', 'Inverting / non-inverting amp', '555 timer blinker', 'Transformer & bridge rectifier'] },
  { num: 4, name: 'Digital & Embedded', tag: 'Logic · MCU', color: '#7dff6a', topics: ['Logic gates', 'Binary & hex', 'Pull-up & pull-down', 'Debounce', 'GPIO, PWM, ADC', 'UART / I²C / SPI', 'Interrupts', 'Register bit masks'] },
  { num: 5, name: 'IoT', tag: 'Sense · Send', color: '#4fb3ff', topics: ['Sensor → MCU → cloud', 'MQTT topics', 'Wi-Fi vs BLE vs LoRa', 'Power budget', 'Deep sleep', 'Battery life'] },
  { num: 6, name: 'Power Electronics', tag: 'Buck · Boost', color: '#ff3ea5', topics: ['Linear vs switching', 'Buck converter', 'Boost converter', 'H-bridge', 'Losses & heat', 'Efficiency'] },
];

export const ALL_CARDS: Card[] = LEVELS.flatMap((l) => l.cards);
