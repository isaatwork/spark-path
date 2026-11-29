import { fmt, type Placed } from '../sim/board';
import { all, anyBurned, mA, inRange, F, wire, bat, noBurnLine, type Level } from './types';

const gpio = (x: number, y: number, high: boolean) => F({ type: 'gpio', x, y, dir: 'v', value: 3.3, high, label: 'ESP32 GPIO' }, 'GPIO');
const res = (x: number, y: number, dir: 'h' | 'v', value: number, watt = 0.25, id?: string) => F({ type: 'resistor', x, y, dir, value, watt }, id);

/* ---------- World 1 · 9: AC vs DC ---------- */

export const W1_AC: Level = {
  id: 'w1-9',
  world: 1,
  num: 9,
  title: 'AC vs DC',
  concept: 'Frequency · peak vs RMS',
  law: 'Vrms = Vpeak / √2. An RMS value heats a load like the same DC voltage.',
  intro:
    '<b>DC</b> (direct current) pushes one way all the time, like a battery. <b>AC</b> (alternating current) swings back and forth: in Germany the wall socket reverses <b>50 times a second (50 Hz)</b>. ' +
    'Watch the scope: the left lamp runs on a <b>12 V AC</b> adapter. Its voltage peaks at about 17 V, yet it is called "12 V". ' +
    'Put the DC battery into the right loop that makes the right lamp glow <b>exactly as bright</b> as the AC lamp. Time runs in slow motion so you can see the dots reverse.',
  cols: 6,
  rows: 2,
  fixed: [
    F({ type: 'ac', x: 0, y: 0, dir: 'v', value: 12, freq: 50, label: '12 V AC adapter (50 Hz)' }, 'AC'),
    wire(0, 0, 'h'),
    F({ type: 'lamp', x: 1, y: 0, dir: 'v', value: 12, watt: 1.2 }, 'LAMPA'),
    wire(0, 1, 'h'),
    wire(3, 0, 'h'),
    F({ type: 'lamp', x: 4, y: 0, dir: 'v', value: 12, watt: 1.2 }, 'LAMPB'),
    wire(3, 1, 'h'),
  ],
  tray: [
    { type: 'battery', count: 1, value: 8.5 },
    { type: 'battery', count: 1, value: 12 },
    { type: 'battery', count: 1, value: 17 },
  ],
  time: { dt: 0.0005, speed: 0.08, hold: 0.12 },
  scope: { channels: [{ label: 'AC', x: 0, y: 0, color: '#ffe36b' }], window: 0.06, note: 'Vertical = volts, horizontal = time. One full wave = 20 ms (50 Hz).' },
  goals: ['DC lamp as bright as the AC lamp (±10%)', 'Nothing burned out'],
  check: (v, ctx) => {
    const a = v.readings.get('LAMPA');
    const b = v.readings.get('LAMPB');
    const pa = a?.pAvg ?? 0;
    const pb = b?.part.burned ? 0 : (b?.pAvg ?? 0);
    const settled = ctx.t > 0.25;
    const st = ctx.scope?.stats('AC', 0.04);
    return [
      {
        text: `DC lamp ${fmt(pb, 'W')} vs AC lamp ${fmt(pa, 'W')}${settled ? '' : ' (settling…)'}`,
        ok: settled && pa > 0.1 && inRange(pb, pa * 0.9, pa * 1.1),
      },
      { text: st ? `Scope: peak ${fmt(st.max, 'V')}, RMS ${fmt(st.rms, 'V')}` : 'Scope: power on', ok: !!st && st.max > 1 },
      noBurnLine(v),
    ];
  },
  predict: {
    q: 'A lamp on 12 V AC (RMS) and the same lamp on 12 V DC. Which glows brighter?',
    options: ['Equally bright: RMS is defined that way', 'The AC lamp: its peak is 17 V', 'The DC lamp: AC is off half the time', 'The AC lamp flickers too fast to glow'],
    answer: 0,
    why: 'RMS (root mean square) is the DC value that delivers the same heating power. 12 V RMS AC = 12 V DC in a lamp, even though the AC peak is 12 × √2 ≈ 17 V.',
  },
  explain:
    'The AC adapter swings between +17 V and −17 V. Averaged over time it delivers the same power as 12 V DC, which is why it is labelled 12 V (RMS). ' +
    'The 17 V battery would push twice the power (P = V²/R) and overheat the lamp. Mains voltage works the same way: 230 V RMS means a 325 V peak. ' +
    'The lamp flickers 100 times per second (twice per wave), too fast for your eyes.',
  bench: {
    title: 'Mains: 230 V RMS, 325 V peak',
    text: 'German mains is 230 V RMS at 50 Hz, so capacitors and MOSFETs on the input side must withstand the 325 V PEAK (plus spikes). A normal multimeter assumes a pure sine; for distorted waveforms (dimmers, inverters) you need a "True RMS" meter. On a scope you read peak and period directly: f = 1 / T.',
    parts: ['Fluke 117 True-RMS', '230 V AC · 325 V peak · 50 Hz', 'f = 1 / T'],
  },
  hint: 'RMS means "same heating as DC". Which battery matches the AC adapter\'s rated (RMS) voltage, not its peak?',
  cards: [
    {
      id: 'c-rms',
      q: 'German mains is 230 V RMS. What is its peak voltage?',
      options: ['≈ 325 V', '230 V', '≈ 163 V', '460 V'],
      answer: 0,
      why: 'Vpeak = Vrms × √2 = 230 × 1.414 ≈ 325 V. Parts on the mains side must survive the peak.',
    },
    {
      id: 'c-freq',
      q: 'On a scope one full sine wave lasts 20 ms. What is the frequency?',
      options: ['50 Hz', '20 Hz', '500 Hz', '5 Hz'],
      answer: 0,
      why: 'f = 1/T = 1 / 0.020 s = 50 Hz.',
    },
  ],
  solution: [{ type: 'battery', x: 3, y: 0, dir: 'v', value: 12 }],
  wrong: [{ type: 'battery', x: 3, y: 0, dir: 'v', value: 8.5 }],
  runFor: 0.6,
};

/* ---------- World 2: Components ---------- */

export const WORLD2: Level[] = [
  {
    id: 'w2-1',
    world: 2,
    num: 1,
    title: 'Capacitor Bucket',
    concept: 'Capacitor · RC time constant',
    law: 'τ = R × C. After one τ a capacitor is 63% charged, after 5τ it is ~full.',
    intro:
      'A <b>capacitor</b> stores charge like a bucket stores water. It cannot fill instantly: current has to flow in through the resistor, and as the bucket fills, the push (and the current) gets smaller. ' +
      'The time it takes is set by <b>τ = R × C</b> (the time constant). This one is <b>1000 µF</b>. Pick the resistor so the capacitor reaches <b>63% of 9 V</b> after about <b>1 second</b>. Watch the curve on the scope.',
    cols: 5,
    rows: 2,
    fixed: [
      bat(0, 0, 9, '9V battery'),
      wire(0, 0, 'h'),
      wire(2, 0, 'h'),
      wire(3, 0, 'h'),
      F({ type: 'capacitor', x: 4, y: 0, dir: 'v', value: 1e-3 }, 'CAP'),
      wire(0, 1, 'h'),
      wire(1, 1, 'h'),
      wire(2, 1, 'h'),
      wire(3, 1, 'h'),
    ],
    probes: [{ x: 4, y: 0, label: 'Vc' }],
    tray: [
      { type: 'resistor', count: 1, value: 100, watt: 0.25 },
      { type: 'resistor', count: 1, value: 1000, watt: 0.25 },
      { type: 'resistor', count: 1, value: 4700, watt: 0.25 },
      { type: 'resistor', count: 1, value: 10000, watt: 0.25 },
    ],
    time: { dt: 0.002, speed: 1, hold: 0.2 },
    scope: { channels: [{ label: 'Vc', x: 4, y: 0, color: '#2ef2c8' }], window: 6, thresholds: { Vc: 9 * 0.632 }, note: 'Dashed line = 63% of 9 V. The time it takes to get there is τ.' },
    goals: ['Capacitor charging', 'τ (time to 63%) between 0.8 s and 1.2 s'],
    check: (v, ctx) => {
      const vc = v.nodeV(4, 0) ?? 0;
      const tau = ctx.scope?.crossT['Vc'] ?? null;
      return [
        { text: `Capacitor charging (Vc = ${fmt(vc, 'V')})`, ok: vc > 0.5 },
        { text: tau === null ? `τ: waiting for 5.69 V… (t = ${ctx.t.toFixed(1)} s)` : `τ measured: ${tau.toFixed(2)} s (target 0.8–1.2 s)`, ok: tau !== null && inRange(tau, 0.8, 1.2) },
      ];
    },
    predict: {
      q: 'With 1 kΩ and 1000 µF, what is the time constant τ = R·C?',
      options: ['1 s', '1 ms', '1000 s', '0.1 s'],
      answer: 0,
      why: 'τ = 1000 Ω × 0.001 F = 1 s. Ω × F really comes out in seconds.',
    },
    explain:
      'τ = R·C = 1 kΩ × 1000 µF = 1 s. The capacitor reaches 63% after 1τ, 86% after 2τ, and ~99% after 5τ. It never jumps: the voltage across a capacitor cannot change instantly. ' +
      'That is exactly why capacitors smooth supplies, filter noise and create delays.',
    bench: {
      title: 'Delays and resets everywhere',
      text: 'The ESP32 EN (reset) pin uses 10 kΩ + 1 µF, giving τ = 10 ms, to hold the chip in reset until the supply is stable. RC networks also debounce buttons, and every IC has a 100 nF "decoupling" capacitor right at its supply pin as a tiny local bucket for current spikes.',
      parts: ['100 nF decoupling (0603 X7R)', 'ESP32 EN: 10 kΩ + 1 µF', 'Electrolytic: watch polarity & voltage'],
    },
    hint: 'τ = R × C. You want τ = 1 s with C = 0.001 F, so R = ?',
    cards: [
      {
        id: 'c-tau',
        q: '10 kΩ and 100 µF: time constant?',
        options: ['1 s', '0.1 s', '10 s', '1 ms'],
        answer: 0,
        why: 'τ = 10 000 × 0.0001 = 1 s.',
      },
      {
        id: 'c-5tau',
        q: 'How long until an RC is considered "fully" charged?',
        options: ['About 5τ (≈ 99%)', 'Exactly 1τ', '2τ (100%)', 'It charges instantly'],
        answer: 0,
        why: '1τ → 63%, 3τ → 95%, 5τ → 99.3%. Engineers use 5τ as "done".',
      },
    ],
    solution: [{ type: 'resistor', x: 1, y: 0, dir: 'h', value: 1000, watt: 0.25 }],
    wrong: [{ type: 'resistor', x: 1, y: 0, dir: 'h', value: 4700, watt: 0.25 }],
    runFor: 2,
  },

  {
    id: 'w2-2',
    world: 2,
    num: 2,
    title: 'Smooth Operator',
    concept: 'Diode · rectifier · ripple',
    law: 'A diode lets current flow one way. Ripple ≈ I / (f × C).',
    intro:
      'Electronics needs DC, but the wall gives AC. A <b>diode</b> is a one-way valve: current flows from anode to cathode only, so it chops off the negative half (a <b>half-wave rectifier</b>). ' +
      'What is left is bumpy. A <b>smoothing capacitor</b> fills up at each peak and feeds the load in between. Get the output\'s <b>ripple below 1 V</b> while it stays above 14 V on average.',
    cols: 5,
    rows: 2,
    fixed: [
      F({ type: 'ac', x: 0, y: 0, dir: 'v', value: 12, freq: 50, label: '12 V AC transformer (50 Hz)' }, 'AC'),
      F({ type: 'diode', x: 0, y: 0, dir: 'h', model: '1N4007' }, 'D1'),
      wire(1, 0, 'h'),
      wire(2, 0, 'h'),
      res(3, 0, 'v', 1000, 0.5, 'RL'),
      wire(0, 1, 'h'),
      wire(1, 1, 'h'),
      wire(2, 1, 'h'),
    ],
    probes: [{ x: 3, y: 0, label: 'Vout' }],
    tray: [
      { type: 'capacitor', count: 1, value: 10e-6 },
      { type: 'capacitor', count: 1, value: 100e-6 },
      { type: 'capacitor', count: 1, value: 1000e-6 },
    ],
    time: { dt: 0.0002, speed: 0.05, hold: 0.06 },
    scope: {
      channels: [
        { label: 'AC in', x: 0, y: 0, color: '#6fa596' },
        { label: 'Vout', x: 3, y: 0, color: '#ffe36b' },
      ],
      window: 0.06,
    },
    goals: ['Ripple < 1 V', 'Average output > 14 V'],
    check: (v, ctx) => {
      const st = ctx.scope?.stats('Vout', 0.04);
      const settled = ctx.t > 0.12;
      const ripple = st ? st.max - st.min : 99;
      return [
        { text: `Ripple ${st ? fmt(ripple, 'V') : '—'} (< 1 V)${settled ? '' : ' settling…'}`, ok: settled && ripple < 1 },
        { text: `Average ${st ? fmt(st.avg, 'V') : '—'} (> 14 V)`, ok: settled && !!st && st.avg > 14 },
        noBurnLine(v),
      ];
    },
    predict: {
      q: 'Without any capacitor, what does the voltage after one diode look like?',
      options: ['Positive bumps with gaps (half the sine missing)', 'A flat 12 V line', 'The full sine, unchanged', 'Nothing: diodes block AC'],
      answer: 0,
      why: 'The diode passes only the positive half-waves. The load sees bumps of 17 V peak with 10 ms gaps in between.',
    },
    explain:
      'The capacitor charges to the peak (17 V − 0.7 V diode drop ≈ 16.3 V) and discharges into the load between peaks. Ripple ≈ I/(f·C) = 16 mA / (50 Hz × 1000 µF) ≈ 0.3 V. ' +
      'A 100 µF capacitor gives ~3 V of ripple. A full-wave bridge (4 diodes) refills twice per cycle and halves the ripple.',
    bench: {
      title: 'Inside every old wall-wart',
      text: 'Classic linear power supplies are transformer → bridge rectifier → big electrolytic → regulator (e.g. 7805). Ripple shows up as 100 Hz hum in audio gear. When choosing the capacitor, check its voltage rating (≥ 1.5 × the peak) and its ripple-current rating. Electrolytics are polarized: reversed, they can burst.',
      parts: ['1N4007 (1 A, 1000 V)', 'GBU406 bridge rectifier', '1000 µF / 25 V electrolytic', 'Ripple ≈ I / (f·C)'],
    },
    hint: 'Ripple ≈ I / (f × C) with I ≈ 16 mA and f = 50 Hz. Which capacitor makes that smaller than 1 V? Put it between the output rail and ground.',
    cards: [
      {
        id: 'c-diode',
        q: 'A silicon diode conducts forward. Roughly what voltage does it drop?',
        options: ['≈ 0.7 V', '≈ 0 V', '≈ 2 V', 'The full supply'],
        answer: 0,
        why: 'Silicon junctions drop ~0.6–0.7 V forward (Schottky diodes ~0.3 V). It is a voltage loss you must budget for.',
      },
      {
        id: 'c-ripple',
        q: 'You double the smoothing capacitor. The ripple…',
        options: ['halves', 'doubles', 'stays the same', 'disappears completely'],
        answer: 0,
        why: 'Ripple ≈ I/(f·C): twice the C gives half the ripple.',
      },
    ],
    solution: [{ type: 'capacitor', x: 2, y: 0, dir: 'v', value: 1000e-6 }],
    wrong: [{ type: 'capacitor', x: 2, y: 0, dir: 'v', value: 100e-6 }],
    runFor: 0.3,
  },

  {
    id: 'w2-3',
    world: 2,
    num: 3,
    title: 'Zener Guard',
    concept: 'Zener diode regulator · derating',
    law: 'A zener in reverse holds Vz. The series resistor drops the rest: R = (Vin − Vz) / I.',
    intro:
      'A <b>zener diode</b> is a diode built to break down at an exact reverse voltage, here <b>5.1 V</b>, and to <i>hold</i> it there. Put it reverse-biased (cathode, the band, toward +) and it clamps the rail. ' +
      'Make a <b>5 V rail</b> from 12 V for a 1 kΩ load. The <b>series resistor</b> takes the extra 6.9 V. Keep the zener carrying a few mA, and keep that resistor at ≤ 50% of its power rating.',
    cols: 5,
    rows: 2,
    fixed: [
      bat(0, 0, 12, '12V supply'),
      wire(0, 0, 'h'),
      wire(2, 0, 'h'),
      F({ type: 'zener', x: 2, y: 0, dir: 'v', flip: true, model: 'BZX55C5V1' }, 'Z1'),
      res(3, 0, 'v', 1000, 0.25, 'RL'),
      wire(0, 1, 'h'),
      wire(1, 1, 'h'),
      wire(2, 1, 'h'),
    ],
    probes: [{ x: 2, y: 0, label: '5V rail' }],
    tray: [
      { type: 'resistor', count: 1, value: 47, watt: 0.25 },
      { type: 'resistor', count: 1, value: 220, watt: 0.25 },
      { type: 'resistor', count: 1, value: 470, watt: 0.25 },
      { type: 'resistor', count: 1, value: 4700, watt: 0.25 },
    ],
    goals: ['Rail 4.9–5.3 V', 'Zener current ≥ 2 mA', 'Series resistor ≤ 50% of rating'],
    check: (v) => {
      const out = v.nodeV(2, 0) ?? 0;
      const z = v.readings.get('Z1');
      const iz = z ? Math.abs(z.i) : 0;
      const rs = all(v, 'resistor').filter((r) => !r.part.fixed);
      const load = rs.length ? Math.max(...rs.map((r) => r.pAvg / (r.part.watt ?? 0.25))) : 0;
      return [
        { text: `Rail ${fmt(out, 'V')} (4.9–5.3 V)`, ok: inRange(out, 4.9, 5.3) },
        { text: `Zener current ${mA(iz)} (≥ 2 mA)`, ok: iz >= 0.002 },
        { text: `Series resistor at ${Math.round(load * 100)}% of rating (≤ 50%)`, ok: rs.length > 0 && load <= 0.5 },
        noBurnLine(v),
      ];
    },
    predict: {
      q: 'Where do the "extra" 6.9 V (12 V − 5.1 V) go?',
      options: ['Across the series resistor, as heat', 'Into the zener, which stores it', 'Back into the battery', 'They vanish: the zener lowers the battery voltage'],
      answer: 0,
      why: 'KVL: 12 V = V_R + 5.1 V, so the resistor drops 6.9 V and turns it into heat (P = V²/R).',
    },
    explain:
      'With 470 Ω: I = 6.9 V / 470 Ω ≈ 14.6 mA. The load takes 5.1 mA and the zener takes the remaining ~9.5 mA, which is how it holds the voltage. ' +
      '220 Ω also regulates, but its resistor runs at 85% of ¼ W, too hot for a real design. 4.7 kΩ cannot even feed the load, so the rail collapses.',
    bench: {
      title: 'References and clamps',
      text: 'Zener regulators waste power, so they are used for voltage references and protection, not as power supplies. You will see zeners and TVS diodes clamping inputs, and the TL431 "programmable zener" sits in the feedback loop of almost every phone charger.',
      parts: ['BZX55C5V1 (500 mW)', 'TL431 shunt reference', 'SMBJ TVS diode', 'Derate to ≤ 50%'],
    },
    hint: 'R = (12 − 5.1) V / (load 5.1 mA + zener ~5–10 mA). Then check P = V²/R against ¼ W × 50%.',
    cards: [
      {
        id: 'c-zener',
        q: 'How is a zener diode normally connected in a regulator?',
        options: ['Reverse-biased (cathode to +) with a series resistor', 'Forward-biased with no resistor', 'In series with the load', 'Across the battery directly'],
        answer: 0,
        why: 'It works in reverse breakdown, and the series resistor limits the current so the zener does not burn.',
      },
      {
        id: 'c-zener-r',
        q: '9 V in, 5.1 V zener, 10 mA total current. Series resistor?',
        options: ['390 Ω', '510 Ω', '900 Ω', '39 Ω'],
        answer: 0,
        why: 'R = (9 − 5.1)/0.01 = 390 Ω.',
      },
    ],
    solution: [{ type: 'resistor', x: 1, y: 0, dir: 'h', value: 470, watt: 0.25 }],
    wrong: [{ type: 'resistor', x: 1, y: 0, dir: 'h', value: 220, watt: 0.25 }],
  },

  {
    id: 'w2-4',
    world: 2,
    num: 4,
    title: 'Transistor Switch',
    concept: 'BJT · base resistor · forced β',
    law: 'Saturate a BJT switch with Ib ≈ Ic / 10 (forced β = 10).',
    intro:
      'An ESP32 pin gives 3.3 V and only a few mA, but the lamp needs <b>12 V and 50 mA</b>. A <b>BJT transistor</b> (2N2222) is a current amplifier: a small <b>base</b> current lets a big <b>collector</b> current flow (Ic = β·Ib, with β ≈ 100). ' +
      'As a switch, you push it into <b>saturation</b> (fully on, Vce ≈ 0.2 V). Pick the <b>base resistor</b>: enough base current for a safety margin (Ib ≥ Ic/10), but not so much that it hurts the GPIO pin. Tap the GPIO to switch the lamp.',
    cols: 5,
    rows: 3,
    fixed: [
      bat(4, 0, 12, '12V supply'),
      wire(4, 1, 'v'),
      F({ type: 'lamp', x: 3, y: 0, dir: 'h', value: 12, watt: 0.6 }, 'LAMP'),
      F({ type: 'npn', x: 3, y: 0, dir: 'v', model: '2N2222' }, 'Q1'),
      wire(3, 2, 'h'),
      gpio(0, 1, true),
      wire(0, 1, 'h'),
      wire(0, 2, 'h'),
      wire(1, 2, 'h'),
      wire(2, 2, 'h'),
    ],
    tray: [
      { type: 'resistor', count: 1, value: 100000, watt: 0.25 },
      { type: 'resistor', count: 1, value: 2200, watt: 0.25 },
      { type: 'resistor', count: 1, value: 470, watt: 0.25 },
      { type: 'resistor', count: 1, value: 47, watt: 0.25 },
    ],
    goals: ['Lamp ≥ 90%', 'Transistor saturated', 'Ib ≥ Ic / 10', 'GPIO ≤ 20 mA'],
    check: (v) => {
      const lamp = v.readings.get('LAMP');
      const q = v.readings.get('Q1');
      const g = v.readings.get('GPIO');
      const ib = q?.ctrl ?? 0;
      const ic = q?.i ?? 0;
      return [
        { text: `Lamp ${Math.round((lamp?.brightness ?? 0) * 100)}% (≥ 90%)`, ok: (lamp?.brightness ?? 0) >= 0.9 },
        { text: `Saturated: Vce = ${fmt(q?.v ?? 0, 'V')} (< 0.3 V)`, ok: q?.mode === 2 && (q?.v ?? 9) < 0.3 },
        { text: `Ib ${mA(ib)} ≥ Ic/10 = ${mA(ic / 10)}`, ok: ic > 0.01 && ib >= ic / 10 },
        { text: `GPIO current ${mA(Math.abs(g?.i ?? 0))} (≤ 20 mA)`, ok: Math.abs(g?.i ?? 1) <= 0.02 },
        noBurnLine(v),
      ];
    },
    predict: {
      q: '2.2 kΩ base resistor from a 3.3 V pin. Base current ≈ ? (Vbe ≈ 0.7 V)',
      options: ['≈ 1.2 mA', '≈ 1.5 mA', '≈ 0.3 mA', '≈ 12 mA'],
      answer: 0,
      why: 'Ib = (3.3 − 0.7) V / 2.2 kΩ ≈ 1.2 mA. Remember to subtract the base-emitter drop!',
    },
    explain:
      'Ic ≈ 12 V / 240 Ω ≈ 50 mA, so forced β = 10 asks for Ib ≈ 5 mA, and Rb = (3.3 − 0.7)/5 mA ≈ 520 Ω, so 470 Ω. ' +
      '2.2 kΩ "works" on this bench because this 2N2222 has β = 100, but datasheets only guarantee a minimum β, which drops when the part is cold or at high current. Engineers design with forced β ≈ 10 so the switch saturates every time. 47 Ω would pull ~36 mA from the GPIO pin.',
    bench: {
      title: 'Driving loads from a microcontroller',
      text: 'Relays, buzzers and LED strips are driven from GPIOs through a transistor, never directly. BC547 / 2N2222 for small loads, MOSFETs for big ones. Also check the transistor\'s Ic(max) and power (Vce × Ic) for the load.',
      parts: ['2N2222 / BC547 NPN', 'Forced β = 10 rule', 'ESP32 GPIO: ≤ 20 mA recommended'],
    },
    hint: 'Ic ≈ 50 mA → Ib should be ≥ 5 mA. Rb = (3.3 − 0.7) / Ib. Put it in the empty slot between the GPIO and the base.',
    cards: [
      {
        id: 'c-bjt-sat',
        q: 'A BJT used as a switch should be driven into…',
        options: ['Saturation (Vce ≈ 0.2 V, minimal heat)', 'The active region (Ic = β·Ib)', 'Breakdown', 'Cut-off while ON'],
        answer: 0,
        why: 'Saturated means fully on with a tiny Vce, so P = Vce × Ic stays small. In the active region it acts like a resistor and heats up.',
      },
      {
        id: 'c-forced-beta',
        q: 'Load needs Ic = 200 mA. Design base current with forced β = 10?',
        options: ['20 mA', '2 mA', '200 mA', '0.2 mA'],
        answer: 0,
        why: 'Ib = Ic/10 = 20 mA. That is too much for a GPIO pin directly, a hint to use a MOSFET or a Darlington instead.',
      },
    ],
    solution: [{ type: 'resistor', x: 1, y: 1, dir: 'h', value: 470, watt: 0.25 }],
    wrong: [{ type: 'resistor', x: 1, y: 1, dir: 'h', value: 2200, watt: 0.25 }],
  },

  {
    id: 'w2-5',
    world: 2,
    num: 5,
    title: 'Logic-Level MOSFET',
    concept: 'MOSFET · Vgs(th) · Rds(on)',
    law: 'Read Rds(on) at YOUR gate voltage. Vgs(th) is where it barely starts to conduct.',
    intro:
      'For big loads (here a <b>12 V, 1 A</b> LED strip) a <b>MOSFET</b> beats a BJT: the gate draws no steady current, and once fully on it behaves like a tiny resistor (<b>Rds(on)</b>). ' +
      'But it has to be driven hard enough. The board came with an <b>IRF540N</b>, a classic part, driven from the ESP32\'s 3.3 V. Select it and read its datasheet line in the inspector. Will it work? If not, <b>swap the part number</b> before you power on. (You can also power on and learn it the smoky way, but that costs the clean-run star.)',
    cols: 5,
    rows: 3,
    fixed: [
      bat(4, 0, 12, '12V supply'),
      wire(4, 1, 'v'),
      F({ type: 'lamp', x: 3, y: 0, dir: 'h', value: 12, watt: 12, label: 'LED strip 12 V 1 A' }, 'LAMP'),
      F({ type: 'nmos', x: 3, y: 0, dir: 'v', model: 'IRF540N', models: ['IRF540N', 'AO3400A'] }, 'Q1'),
      wire(3, 2, 'h'),
      gpio(0, 1, true),
      wire(0, 1, 'h'),
      res(1, 1, 'h', 100, 0.25, 'RG'),
      res(2, 1, 'v', 10000, 0.25, 'RPD'),
      wire(0, 2, 'h'),
      wire(1, 2, 'h'),
      wire(2, 2, 'h'),
    ],
    tray: [],
    goals: ['Load ≥ 90%', 'MOSFET alive', 'MOSFET heat < 0.5 W'],
    check: (v) => {
      const lamp = v.readings.get('LAMP');
      const q = v.readings.get('Q1');
      return [
        { text: `Load ${Math.round((lamp?.brightness ?? 0) * 100)}% (≥ 90%)`, ok: (lamp?.brightness ?? 0) >= 0.9 },
        { text: `MOSFET alive${q?.part.burned ? ': DEAD (failed short)' : ''}`, ok: !!q && !q.part.burned },
        { text: `MOSFET heat ${fmt(q?.pAvg ?? 0, 'W')} (< 0.5 W), Vgs = ${fmt(q?.ctrl ?? 0, 'V')}`, ok: !!q && !q.part.burned && q.pAvg < 0.5 },
      ];
    },
    predict: {
      q: 'IRF540N datasheet: Vgs(th) = 2–4 V, Rds(on) = 44 mΩ at Vgs = 10 V. At Vgs = 3.3 V it is…',
      options: ['Only partly on: high resistance, it gets hot', 'Fully on at 44 mΩ', 'Completely off', 'Destroyed by the gate voltage'],
      answer: 0,
      why: 'Vgs(th) is where conduction BEGINS (at ~250 µA). The 44 mΩ only holds at 10 V. At 3.3 V it is a lossy resistor.',
    },
    explain:
      'P = I²·R: at 3.3 V the IRF540N acts like ~10 Ω, so ~0.55 A × 0.55 A × 10 Ω ≈ 3 W in a TO-220 with no heatsink. It cooks and fails SHORT, leaving the strip stuck ON. ' +
      'The AO3400A specifies Rds(on) < 48 mΩ at only 2.5 V ("logic level"): 1 A² × 0.048 Ω ≈ 0.05 W. The 100 Ω gate resistor tames ringing, and the 10 kΩ pull-down keeps the MOSFET off while the MCU boots.',
    bench: {
      title: 'The #1 maker mistake',
      text: 'Forum classic: "my IRF540 gets hot with an Arduino/ESP32". Always find the Rds(on) row at a Vgs you can actually supply. Logic-level choices: AO3400A (SOT-23), IRLB8721, IRLZ44N (specified at 4–5 V: OK for 5 V Arduino, marginal at 3.3 V). Otherwise use a gate driver.',
      parts: ['AO3400A (Rds 48 mΩ @ 2.5 V)', 'IRF540N (44 mΩ @ 10 V)', 'Gate: 100 Ω series, 10 kΩ pull-down'],
    },
    hint: 'Select the MOSFET on the board, then use the model picker in the inspector.',
    cards: [
      {
        id: 'c-vth',
        q: 'What does Vgs(th) on a MOSFET datasheet tell you?',
        options: ['The gate voltage where it JUST starts to conduct', 'The voltage where it is fully on', 'The max drain voltage', 'The voltage that destroys the gate'],
        answer: 0,
        why: 'Vgs(th) is tested at a tiny current (≈ 250 µA). For a switch, look at Rds(on) at your actual Vgs.',
      },
      {
        id: 'c-mos-loss',
        q: '2 A through a MOSFET with Rds(on) = 50 mΩ. Conduction loss?',
        options: ['0.2 W', '0.1 W', '2 W', '0.05 W'],
        answer: 0,
        why: 'P = I² × R = 4 × 0.05 = 0.2 W.',
      },
    ],
    solution: [{ type: 'nmos', x: 3, y: 0, dir: 'v', model: 'AO3400A' }],
    wrong: [],
  },

  {
    id: 'w2-6',
    world: 2,
    num: 6,
    title: 'Flyback!',
    concept: 'Inductor · back-EMF · flyback diode',
    law: 'An inductor fights changes in current: V = L × di/dt. Give its current a path when you switch off.',
    intro:
      'A relay or motor <b>coil</b> is an <b>inductor</b>: it stores energy in a magnetic field and refuses to stop its current instantly. Cut the current off fast and it produces a huge voltage spike (<b>V = L·di/dt</b>) that kills the MOSFET. ' +
      'Add a <b>flyback diode</b> across the coil so the current has a safe loop (mind its direction: the band, the cathode, goes to +12 V). Then power on and <b>tap the GPIO</b> to switch the coil on and off 3 times. Curious what happens without the diode? Try it, but the smoke costs the clean-run star.',
    cols: 5,
    rows: 4,
    fixed: [
      bat(0, 0, 12, '12V supply'),
      wire(0, 1, 'v'),
      wire(0, 2, 'v'),
      wire(0, 0, 'h'),
      wire(1, 0, 'h'),
      wire(2, 0, 'h'),
      wire(3, 0, 'h'),
      F({ type: 'coil', x: 3, y: 0, dir: 'v', value: 120, henry: 1, label: 'Relay coil 12 V' }, 'COIL'),
      wire(3, 1, 'h'),
      F({ type: 'nmos', x: 3, y: 1, dir: 'v', model: 'AO3400A' }, 'Q1'),
      gpio(1, 2, false),
      res(1, 2, 'h', 100, 0.25, 'RG'),
      res(2, 2, 'v', 10000, 0.25, 'RPD'),
      wire(0, 3, 'h'),
      wire(1, 3, 'h'),
      wire(2, 3, 'h'),
    ],
    tray: [{ type: 'diode', count: 1, model: '1N4007' }],
    time: { dt: 0.00005, speed: 0.02, hold: 0 },
    scope: {
      channels: [
        { label: 'Drain V', x: 3, y: 1, color: '#ff3ea5' },
        { label: 'Coil I', part: 'COIL', color: '#2ef2c8', unit: 'A' },
      ],
      window: 0.06,
      thresholds: { 'Coil I': 0.09 },
      note: 'Slow motion ×50. Watch the drain voltage at the moment you switch OFF.',
    },
    goals: ['Coil pulls in (≥ 90 mA)', 'Switch OFF 3 times', 'MOSFET survives'],
    check: (v, ctx) => {
      const q = v.readings.get('Q1');
      const pulled = ctx.scope?.crossT['Coil I'] != null;
      return [
        { text: `Coil pulled in (≥ 90 mA)${pulled ? '' : `, now ${mA(v.readings.get('COIL')?.i ?? 0)}`}`, ok: pulled },
        { text: `Switched OFF ${Math.min(ctx.offCount, 3)}/3 times`, ok: ctx.offCount >= 3 },
        { text: `MOSFET survived${q?.part.burned ? ': DEAD (spike)' : ''}`, ok: !!q && !q.part.burned },
      ];
    },
    predict: {
      q: 'You switch a running relay coil OFF with no diode. The MOSFET\'s drain voltage…',
      options: ['Spikes far above 12 V', 'Drops to 0 V', 'Stays at 12 V', 'Goes slightly negative'],
      answer: 0,
      why: 'V = L·di/dt: forcing the current to zero in microseconds makes di/dt enormous, so the coil generates hundreds of volts.',
    },
    explain:
      'When the MOSFET turns off, the coil current keeps flowing through the diode and dies away gently (τ = L/R). The drain only rises to 12 V + 0.7 V. ' +
      'Without the diode the spike far exceeds the AO3400A\'s 30 V rating. Reversed, the diode shorts the supply the moment the MOSFET turns on.',
    bench: {
      title: 'Every relay module has one',
      text: 'Look at any relay board: a 1N4148 or 1N4007 sits across the coil. Motor drivers use body diodes or Schottkys, and automotive designs add TVS diodes for load dump. Forgetting the flyback diode is a classic field failure: random MCU resets and dead transistors.',
      parts: ['1N4007 / 1N4148 flyback', 'SS34 Schottky (fast)', 'TVS diode for clamping'],
    },
    hint: 'Place the diode in the slot on the right, between the +12 V rail and the drain. Then select it and Flip it so the band (cathode) points up to +12 V. Tap the GPIO to toggle.',
    cards: [
      {
        id: 'c-flyback',
        q: 'Which way does a flyback diode go across a relay coil?',
        options: ['Cathode to +V, anode to the switch side (reverse-biased normally)', 'Anode to +V', 'In series with the coil', 'Either way works'],
        answer: 0,
        why: 'Normally it is reverse-biased and idle. At switch-off the coil voltage flips and the diode conducts, recirculating the current.',
      },
      {
        id: 'c-inductor',
        q: 'An inductor resists sudden changes in…',
        options: ['Current', 'Voltage', 'Resistance', 'Frequency'],
        answer: 0,
        why: 'V = L·di/dt. Capacitors resist sudden voltage changes; inductors resist sudden current changes.',
      },
    ],
    solution: [{ type: 'diode', x: 4, y: 0, dir: 'v', model: '1N4007', flip: true }],
    wrong: [],
    script: [
      { at: 0.0, toggle: 'GPIO' },
      { at: 0.05, toggle: 'GPIO' },
      { at: 0.07, toggle: 'GPIO' },
      { at: 0.12, toggle: 'GPIO' },
      { at: 0.14, toggle: 'GPIO' },
      { at: 0.19, toggle: 'GPIO' },
    ],
    runFor: 0.22,
  },

  {
    id: 'w2-7',
    world: 2,
    num: 7,
    title: 'Night Light',
    concept: 'Sensors · LDR divider',
    law: 'A resistive sensor + a fixed resistor = a divider whose output tracks the world.',
    intro:
      'An <b>LDR</b> (light-dependent resistor) has ~1 kΩ in bright light and ~200 kΩ in the dark. Put it in a <b>voltage divider</b> and the ADC voltage follows the light. ' +
      'Build a sensor for an automatic night light: the ADC must read <b>high (> 2.3 V) when dark</b> and <b>low (< 1.0 V) when bright</b>. Select the LDR and drag its light slider to test.',
    cols: 4,
    rows: 3,
    fixed: [bat(0, 0, 3.3, '3.3V rail'), wire(0, 1, 'v'), wire(0, 0, 'h'), wire(1, 0, 'h'), wire(2, 0, 'h'), wire(0, 2, 'h'), wire(1, 2, 'h'), wire(2, 2, 'h')],
    probes: [{ x: 3, y: 1, label: 'ADC' }],
    tray: [
      { type: 'ldr', count: 1 },
      { type: 'resistor', count: 1, value: 1000, watt: 0.25 },
      { type: 'resistor', count: 1, value: 10000, watt: 0.25 },
      { type: 'resistor', count: 1, value: 220000, watt: 0.25 },
    ],
    goals: ['Bright: ADC < 1.0 V', 'Dark: ADC > 2.3 V'],
    check: (v, ctx) => {
      const has = all(v, 'ldr').length > 0;
      const at = (light: number) =>
        ctx
          .simWith((ps: Placed[]) =>
            ps.forEach((p) => {
              if (p.type === 'ldr') p.knob = light;
            }),
          )
          .nodeV(3, 1) ?? 0;
      const bright = has ? at(1) : 0;
      const dark = has ? at(0) : 0;
      const now = v.nodeV(3, 1);
      return [
        { text: `LDR in the divider${now !== null ? ` (ADC now ${fmt(now, 'V')})` : ''}`, ok: has },
        { text: `Bright room: ${fmt(bright, 'V')} (< 1.0 V)`, ok: has && bright < 1.0 },
        { text: `Dark room: ${fmt(dark, 'V')} (> 2.3 V)`, ok: has && dark > 2.3 },
        { text: 'Nothing burned out', ok: !anyBurned(v) },
      ];
    },
    predict: {
      q: 'What happens to an LDR\'s resistance when it gets dark?',
      options: ['It rises a lot (to ~200 kΩ)', 'It drops to ~0 Ω', 'It stays the same', 'It becomes negative'],
      answer: 0,
      why: 'Fewer photons means fewer free charge carriers in the CdS film, so the resistance goes UP in the dark.',
    },
    explain:
      'With 10 kΩ on top and the LDR below: bright → 3.3 × 1k/11k ≈ 0.3 V; dark → 3.3 × 200k/210k ≈ 3.1 V. ' +
      'Swap them and the logic inverts. The fixed resistor should sit near the geometric middle of the sensor\'s range (√(1k·200k) ≈ 14 kΩ) for the biggest swing. NTC thermistors and potentiometers work exactly the same way.',
    bench: {
      title: 'Sensor dividers in products',
      text: '3D printers read their hotend with a 100 kΩ NTC thermistor + 4.7 kΩ divider into an ADC. Streetlights use LDRs, and joysticks are potentiometers feeding a divider straight into an ADC. Modern designs often use digital sensors (BH1750 light over I²C), but the divider is still everywhere.',
      parts: ['GL5528 LDR', 'NTC 10 kΩ B3950', '10 kΩ potentiometer', 'BH1750 (I²C)'],
    },
    hint: 'For "dark = high", the LDR must be the BOTTOM resistor (ADC to ground). Try the fixed resistor on top.',
    cards: [
      {
        id: 'c-ldr',
        q: 'LDR on the bottom of a divider, fixed R on top. Light gets brighter, so the ADC voltage…',
        options: ['falls', 'rises', 'stays the same', 'oscillates'],
        answer: 0,
        why: 'Brighter → LDR resistance falls → it takes a smaller share of the voltage → ADC goes down.',
      },
      {
        id: 'c-ntc',
        q: 'What does NTC stand for in an NTC thermistor?',
        options: ['Negative Temperature Coefficient: R falls as it heats', 'No Thermal Change', 'Nominal Ten-kilo Component', 'Negative Transistor Current'],
        answer: 0,
        why: 'NTC resistance drops as temperature rises, so read it in a divider just like an LDR.',
      },
    ],
    solution: [
      { type: 'resistor', x: 3, y: 0, dir: 'v', value: 10000, watt: 0.25 },
      { type: 'ldr', x: 3, y: 1, dir: 'v', knob: 0.5 },
    ],
    wrong: [
      { type: 'ldr', x: 3, y: 0, dir: 'v', knob: 0.5 },
      { type: 'resistor', x: 3, y: 1, dir: 'v', value: 10000, watt: 0.25 },
    ],
  },
];
