/**
 * Breadboard model: parts sit on edges between neighbouring grid points.
 * Converts placed parts into solver elements and turns the solution back into
 * per-part readings (V, I, P, brightness) and burn events.
 * Pure TS — no Phaser imports, so it is unit-testable.
 */
import { solveDC, type El } from './solver';

export type PartType = 'wire' | 'battery' | 'resistor' | 'led' | 'lamp' | 'switch';
export type Dir = 'h' | 'v';
export type LedColor = 'red' | 'green' | 'blue';

export interface Placed {
  id: string;
  type: PartType;
  x: number;
  y: number;
  dir: Dir;
  /** swap terminals a/b (polarity) */
  flip?: boolean;
  /** ohms for resistor, volts for battery, rated volts for lamp */
  value?: number;
  /** wattage rating (resistor) or rated power (lamp) */
  watt?: number;
  color?: LedColor;
  closed?: boolean;
  fixed?: boolean;
  /** hidden fault, e.g. a cracked trace / cold solder joint */
  fault?: 'open';
  burned?: boolean;
  /** battery label, e.g. "9V battery" or "USB 5V" */
  label?: string;
  /** index of the tray item it came from */
  tray?: number;
}

export interface Reading {
  part: Placed;
  /** voltage a -> b (a = + / anode side) */
  v: number;
  /** current a -> b through the part (battery: delivered current, positive) */
  i: number;
  /** power dissipated (battery: power delivered) */
  p: number;
  /** 0..1+ for LEDs and lamps */
  brightness: number;
  /** points in the direction conventional current flows */
  flowFromA: boolean;
}

export interface BurnInfo {
  id: string;
  p: number;
  i: number;
}

export interface SimView {
  readings: Map<string, Reading>;
  nodeV: (x: number, y: number) => number | null;
  /** parts that burned out during this solve */
  newlyBurned: string[];
  /** what each burned part saw right before it died */
  burnInfo: BurnInfo[];
  shorted: boolean;
  batteryCurrent: number;
}

export const LED_SPEC: Record<LedColor, { vf: number; ron: number; imax: number; hex: number }> = {
  red: { vf: 1.8, ron: 10, imax: 0.03, hex: 0xff3355 },
  green: { vf: 2.0, ron: 10, imax: 0.03, hex: 0x44ff77 },
  blue: { vf: 2.8, ron: 10, imax: 0.03, hex: 0x4499ff },
};

export const WIRE_R = 0.001;
export const OPEN_R = 1e9;
export const BATTERY_RINT = 0.2;
/** above this a battery is considered short-circuited */
export const SHORT_LIMIT = 1.5;

export function terminals(p: Placed): [[number, number], [number, number]] {
  const a: [number, number] = [p.x, p.y];
  const b: [number, number] = p.dir === 'h' ? [p.x + 1, p.y] : [p.x, p.y + 1];
  return p.flip ? [b, a] : [a, b];
}

export function edgeKey(x: number, y: number, dir: Dir) {
  return `${x},${y},${dir}`;
}

function lampR(p: Placed) {
  const v = p.value ?? 9;
  const w = p.watt ?? 0.9;
  return (v * v) / w;
}

function toElement(p: Placed, a: number, b: number): El {
  const dead = p.burned || p.fault === 'open';
  switch (p.type) {
    case 'wire':
      return { kind: 'R', a, b, r: dead ? OPEN_R : WIRE_R };
    case 'battery':
      return { kind: 'V', a, b, v: p.value ?? 9, rint: BATTERY_RINT };
    case 'resistor':
      return { kind: 'R', a, b, r: dead ? OPEN_R : (p.value ?? 1000) };
    case 'lamp':
      return { kind: 'R', a, b, r: dead ? OPEN_R : lampR(p) };
    case 'switch':
      return { kind: 'R', a, b, r: p.closed && !dead ? WIRE_R : OPEN_R };
    case 'led': {
      const s = LED_SPEC[p.color ?? 'red'];
      if (dead) return { kind: 'R', a, b, r: OPEN_R };
      return { kind: 'D', a, b, vf: s.vf, ron: s.ron, roff: OPEN_R };
    }
  }
}

/** Returns overload ratio (>1 means it burns) */
function overload(r: Reading): number {
  const p = r.part;
  switch (p.type) {
    case 'resistor':
      return r.p / (p.watt ?? 0.25);
    case 'led':
      return Math.max(0, r.i) / LED_SPEC[p.color ?? 'red'].imax;
    case 'lamp':
      return r.p / ((p.watt ?? 0.9) * 1.6);
    default:
      return 0;
  }
}

function solveOnce(parts: Placed[]) {
  const nodeIndex = new Map<string, number>();
  // ground = minus terminal of the first battery
  const battery = parts.find((p) => p.type === 'battery');
  if (battery) nodeIndex.set(terminals(battery)[1].join(','), 0);
  const idx = (pt: [number, number]) => {
    const k = pt.join(',');
    let n = nodeIndex.get(k);
    if (n === undefined) {
      // ground (0) is already taken when there is a battery
      n = nodeIndex.size;
      nodeIndex.set(k, n);
    }
    return n;
  };
  const els = parts.map((p) => {
    const [ta, tb] = terminals(p);
    return toElement(p, idx(ta), idx(tb));
  });
  const res = solveDC(Math.max(nodeIndex.size, 1), els);
  return { res, nodeIndex };
}

/**
 * Solve the board. Overloaded parts burn out (become open) and the board is
 * re-solved so the player sees the consequence. Mutates `burned` on parts.
 */
export function simulate(parts: Placed[]): SimView {
  const newlyBurned: string[] = [];
  const burnInfo: BurnInfo[] = [];
  let out = solveOnce(parts);
  let readings = buildReadings(parts, out.res.v, out.res.i, out.nodeIndex);
  for (let guard = 0; guard < 6; guard++) {
    let worst: Reading | null = null;
    let worstRatio = 1;
    for (const r of readings.values()) {
      if (r.part.burned) continue;
      const o = overload(r);
      if (o > worstRatio) {
        worstRatio = o;
        worst = r;
      }
    }
    if (!worst) break;
    burnInfo.push({ id: worst.part.id, p: worst.p, i: worst.i });
    worst.part.burned = true;
    newlyBurned.push(worst.part.id);
    out = solveOnce(parts);
    readings = buildReadings(parts, out.res.v, out.res.i, out.nodeIndex);
  }
  const battery = parts.find((p) => p.type === 'battery');
  const batteryCurrent = battery ? (readings.get(battery.id)?.i ?? 0) : 0;
  const nodeIndex = out.nodeIndex;
  const v = out.res.v;
  return {
    readings,
    newlyBurned,
    burnInfo,
    shorted: Math.abs(batteryCurrent) > SHORT_LIMIT,
    batteryCurrent,
    nodeV: (x, y) => {
      const n = nodeIndex.get(`${x},${y}`);
      return n === undefined ? null : v[n];
    },
  };
}

function buildReadings(parts: Placed[], v: number[], i: number[], nodeIndex: Map<string, number>) {
  const map = new Map<string, Reading>();
  parts.forEach((p, k) => {
    const [ta, tb] = terminals(p);
    const va = v[nodeIndex.get(ta.join(','))!];
    const vb = v[nodeIndex.get(tb.join(','))!];
    let cur = i[k];
    let vab = va - vb;
    if (Math.abs(cur) < 1e-7) cur = 0;
    let pw = Math.abs(vab * cur);
    let flowFromA = cur > 0;
    if (p.type === 'battery') {
      cur = -cur; // delivered current, out of +
      flowFromA = cur < 0; // inside the battery current flows - -> +
      pw = Math.abs(vab * cur);
    }
    let brightness = 0;
    if (!p.burned) {
      if (p.type === 'led') brightness = Math.max(0, cur) / 0.02;
      if (p.type === 'lamp') brightness = pw / (p.watt ?? 0.9);
    }
    map.set(p.id, { part: p, v: vab, i: cur, p: pw, brightness, flowFromA });
  });
  return map;
}

/* ---------- formatting helpers (shared by UI and level text) ---------- */

export function fmt(value: number, unit: string): string {
  const a = Math.abs(value);
  if (a === 0) return `0 ${unit}`;
  const steps: [number, string][] = [
    [1e6, 'M'],
    [1e3, 'k'],
    [1, ''],
    [1e-3, 'm'],
    [1e-6, 'µ'],
    [1e-9, 'n'],
  ];
  for (const [s, pre] of steps) {
    if (a >= s * 0.9995) {
      const n = value / s;
      const str = Math.abs(n) >= 100 ? n.toFixed(0) : Math.abs(n) >= 10 ? n.toFixed(1) : n.toFixed(2);
      return `${str} ${pre}${unit}`;
    }
  }
  return `${(value / 1e-9).toFixed(2)} n${unit}`;
}

export function ohms(r: number): string {
  if (r >= 1e6) return `${+(r / 1e6).toFixed(2)}MΩ`;
  if (r >= 1e3) return `${+(r / 1e3).toFixed(2)}kΩ`;
  return `${+r.toFixed(2)}Ω`;
}

export function wattLabel(w: number): string {
  if (w === 0.25) return '¼W';
  if (w === 0.5) return '½W';
  if (w === 0.125) return '⅛W';
  return `${w}W`;
}

export function partName(p: Pick<Placed, 'type' | 'value' | 'watt' | 'color' | 'label'>): string {
  switch (p.type) {
    case 'wire':
      return 'Wire';
    case 'battery':
      return p.label ?? `${p.value ?? 9}V supply`;
    case 'resistor':
      return `Resistor ${ohms(p.value ?? 1000)} ${wattLabel(p.watt ?? 0.25)}`;
    case 'led':
      return `${(p.color ?? 'red')[0].toUpperCase()}${(p.color ?? 'red').slice(1)} LED`;
    case 'lamp':
      return `Lamp ${p.value ?? 9}V ${p.watt ?? 0.9}W`;
    case 'switch':
      return 'Switch';
  }
}
