/**
 * Breadboard model. Two-pin parts sit on an edge between neighbouring grid
 * points; three-pin parts (transistors) occupy a T of three edges:
 *
 *        top (C / D)  = (x, y)
 *   ctrl (B / G) ── body = (x, y+1)   ctrl = (x-1, y+1)
 *        bottom (E / S) = (x, y+2)
 *
 * Converts placed parts into solver elements, runs DC or time-step
 * simulation, and turns results into per-part readings and burn events.
 * Pure TS — no Phaser imports, so it is unit-testable.
 */
import { solveDC, solveStep, type El, type SolveResult } from './solver';

export type PartType =
  | 'wire'
  | 'battery'
  | 'resistor'
  | 'led'
  | 'lamp'
  | 'switch'
  | 'ac'
  | 'gpio'
  | 'capacitor'
  | 'diode'
  | 'zener'
  | 'coil'
  | 'pot'
  | 'ldr'
  | 'npn'
  | 'nmos';
export type Dir = 'h' | 'v';
export type LedColor = 'red' | 'green' | 'blue';
type Pt = [number, number];

export interface Placed {
  id: string;
  type: PartType;
  x: number;
  y: number;
  dir: Dir;
  /** swap terminals a/b (polarity) */
  flip?: boolean;
  /** ohms (resistor, pot max, coil R), volts (battery, gpio high), Vrms (ac), farads (capacitor), henry (coil L in `henry`) */
  value?: number;
  /** wattage rating (resistor) or rated power (lamp) */
  watt?: number;
  color?: LedColor;
  closed?: boolean;
  fixed?: boolean;
  /** hidden fault, e.g. a cracked trace / cold solder joint */
  fault?: 'open';
  burned?: boolean;
  /** how a burned part fails: open (default) or short (MOSFETs) */
  failShort?: boolean;
  /** battery / source label */
  label?: string;
  /** index of the tray item it came from */
  tray?: number;
  /** real part number for semiconductors, e.g. 2N2222, IRF540N */
  model?: string;
  /** alternative models the player may swap to (from the inspector) */
  models?: string[];
  /** 0..1 knob: pot wiper position, LDR light level */
  knob?: number;
  /** GPIO output state */
  high?: boolean;
  /** AC frequency in Hz */
  freq?: number;
  /** coil inductance */
  henry?: number;
}

export interface Reading {
  part: Placed;
  /** voltage across the main path (a/top -> b/bottom) */
  v: number;
  /** current through the main path (sources: delivered current, positive) */
  i: number;
  /** instantaneous power */
  p: number;
  /** time-averaged power (thermal), equals p in DC mode */
  pAvg: number;
  /** sources: current averaged over ~10 ms (short detection ignores brief inrush) */
  iAvg?: number;
  /** 0..1+ for LEDs and lamps (smoothed in time mode) */
  brightness: number;
  /** conventional current direction along the main path */
  flowFromA: boolean;
  /** base current (npn) or gate-source voltage (nmos) */
  ctrl?: number;
  /** npn: 0 off / 1 active / 2 saturated; nmos: 0 off / 1 weak / 2 on */
  mode?: number;
}

export interface BurnInfo {
  id: string;
  p: number;
  i: number;
  v: number;
  reason: 'power' | 'current' | 'voltage';
}

export interface SimView {
  readings: Map<string, Reading>;
  nodeV: (x: number, y: number) => number | null;
  newlyBurned: string[];
  burnInfo: BurnInfo[];
  shorted: boolean;
  /** current delivered by the main source (first battery / ac) */
  batteryCurrent: number;
  /** simulation time in seconds (0 in DC mode) */
  t: number;
}

/* ---------------- specs ---------------- */

export const LED_SPEC: Record<LedColor, { vf: number; ron: number; imax: number; hex: number }> = {
  red: { vf: 1.8, ron: 10, imax: 0.03, hex: 0xff3355 },
  green: { vf: 2.0, ron: 10, imax: 0.03, hex: 0x44ff77 },
  blue: { vf: 2.8, ron: 10, imax: 0.03, hex: 0x4499ff },
};

export interface SemiModel {
  kind: 'npn' | 'nmos' | 'diode' | 'zener';
  desc: string;
  beta?: number;
  vth?: number;
  vfull?: number;
  rweak?: number;
  ron?: number;
  vmax?: number;
  pmax: number;
  imax?: number;
  vz?: number;
  vf?: number;
}

export const MODELS: Record<string, SemiModel> = {
  '2N2222': { kind: 'npn', desc: 'NPN · 40 V · 600 mA · hFE ≈ 100 · 0.5 W (TO-92)', beta: 100, pmax: 0.5, imax: 0.8, vmax: 40 },
  IRF540N: { kind: 'nmos', desc: 'N-MOSFET · 100 V · Rds(on) 44 mΩ @ Vgs = 10 V · Vgs(th) 2–4 V', vth: 3.0, vfull: 8, rweak: 10, ron: 0.044, vmax: 100, pmax: 2 },
  AO3400A: { kind: 'nmos', desc: 'N-MOSFET · 30 V · Rds(on) < 48 mΩ @ Vgs = 2.5 V · Vgs(th) ≈ 1 V', vth: 1.0, vfull: 2.5, rweak: 3, ron: 0.048, vmax: 30, pmax: 1.4 },
  '1N4007': { kind: 'diode', desc: 'Rectifier diode · 1000 V · 1 A · Vf ≈ 0.7 V', vf: 0.7, pmax: 1.5, imax: 1.5 },
  BZX55C5V1: { kind: 'zener', desc: 'Zener 5.1 V · 500 mW', vf: 0.7, vz: 5.1, pmax: 0.5 },
};

export const WIRE_R = 0.001;
export const OPEN_R = 1e9;
export const BATTERY_RINT = 0.2;
export const GPIO_RINT = 25;
export const GPIO_IMAX = 0.04;
/** above this a supply is considered short-circuited */
export const SHORT_LIMIT = 1.5;
const THERMAL_TAU = 0.08;
const GLOW_TAU = 0.04;
const SHORT_TAU = 0.01;
/** AC adapters/transformers have winding resistance; it limits capacitor inrush */
export const AC_RINT = 1.5;

export const isThreePin = (t: PartType) => t === 'npn' || t === 'nmos';
export const isSource = (t: PartType) => t === 'battery' || t === 'ac' || t === 'gpio';

/* ---------------- geometry ---------------- */

export function edgeKey(x: number, y: number, dir: Dir) {
  return `${x},${y},${dir}`;
}

/** All pins: 2-pin parts [a, b]; 3-pin parts [top, bottom, ctrl]. */
export function pins(p: Placed): Pt[] {
  if (isThreePin(p.type)) return [[p.x, p.y], [p.x, p.y + 2], [p.x - 1, p.y + 1]];
  const a: Pt = [p.x, p.y];
  const b: Pt = p.dir === 'h' ? [p.x + 1, p.y] : [p.x, p.y + 1];
  return p.flip ? [b, a] : [a, b];
}

/** Main current path [a, b]. */
export function terminals(p: Placed): [Pt, Pt] {
  const ps = pins(p);
  return [ps[0], ps[1]];
}

/** Edge keys a part occupies. */
export function occupied(p: Placed): string[] {
  if (isThreePin(p.type)) return [edgeKey(p.x, p.y, 'v'), edgeKey(p.x, p.y + 1, 'v'), edgeKey(p.x - 1, p.y + 1, 'h')];
  return [edgeKey(p.x, p.y, p.dir)];
}

/** Grid points covered by a part body (no pad there). */
export function hiddenPoints(parts: Placed[]): Set<string> {
  const s = new Set<string>();
  parts.forEach((p) => {
    if (isThreePin(p.type)) s.add(`${p.x},${p.y + 1}`);
  });
  return s;
}

/* ---------------- element building ---------------- */

export function ldrOhms(light: number) {
  // 200 kΩ in the dark, 1 kΩ in bright light (log scale, like a GL5528)
  return Math.pow(10, 5.3 - 2.3 * Math.min(1, Math.max(0, light)));
}

export function potOhms(p: Placed) {
  return Math.max(10, (p.value ?? 10000) * (p.knob ?? 0.5));
}

function lampR(p: Placed) {
  const v = p.value ?? 9;
  const w = p.watt ?? 0.9;
  return (v * v) / w;
}

interface Built {
  els: El[];
  /** element index ranges per part: [start, count, mainIndex] */
  map: Map<string, { start: number; count: number; main: number }>;
  nodeIndex: Map<string, number>;
  nodes: number;
  sourceId: string | null;
}

function build(parts: Placed[], time: number): Built {
  const nodeIndex = new Map<string, number>();
  const source = parts.find((p) => p.type === 'battery' || p.type === 'ac') ?? parts.find((p) => p.type === 'gpio');
  if (source) nodeIndex.set(pins(source)[1].join(','), 0);
  let internal = 0;
  const idx = (pt: Pt) => {
    const k = pt.join(',');
    let n = nodeIndex.get(k);
    if (n === undefined) {
      n = nodeIndex.size;
      nodeIndex.set(k, n);
    }
    return n;
  };
  const newInternal = () => {
    const k = `__int${internal++}`;
    const n = nodeIndex.size;
    nodeIndex.set(k, n);
    return n;
  };

  const els: El[] = [];
  const map = new Map<string, { start: number; count: number; main: number }>();
  for (const p of parts) {
    const start = els.length;
    const ps = pins(p).map(idx);
    const [a, b] = ps;
    const dead = p.burned || p.fault === 'open';
    const open: El = { kind: 'R', a, b, r: OPEN_R };
    let main = 0;
    if (p.burned && p.failShort) {
      els.push({ kind: 'R', a, b, r: 0.02 });
      if (ps[2] !== undefined) els.push({ kind: 'R', a: ps[2], b, r: 50 });
    } else
      switch (p.type) {
        case 'wire':
          els.push(dead ? open : { kind: 'R', a, b, r: WIRE_R });
          break;
        case 'battery':
          els.push({ kind: 'V', a, b, v: p.value ?? 9, rint: BATTERY_RINT });
          break;
        case 'ac': {
          const vpk = (p.value ?? 12) * Math.SQRT2;
          els.push({ kind: 'V', a, b, v: vpk * Math.sin(2 * Math.PI * (p.freq ?? 50) * time), rint: AC_RINT });
          break;
        }
        case 'gpio':
          els.push(dead ? open : { kind: 'V', a, b, v: p.high ? (p.value ?? 3.3) : 0, rint: GPIO_RINT });
          break;
        case 'resistor':
          els.push(dead ? open : { kind: 'R', a, b, r: p.value ?? 1000 });
          break;
        case 'pot':
          els.push(dead ? open : { kind: 'R', a, b, r: potOhms(p) });
          break;
        case 'ldr':
          els.push(dead ? open : { kind: 'R', a, b, r: ldrOhms(p.knob ?? 0.5) });
          break;
        case 'lamp':
          els.push(dead ? open : { kind: 'R', a, b, r: lampR(p) });
          break;
        case 'switch':
          els.push({ kind: 'R', a, b, r: p.closed && !dead ? WIRE_R : OPEN_R });
          break;
        case 'capacitor':
          els.push(dead ? open : { kind: 'C', a, b, c: p.value ?? 1e-4 });
          break;
        case 'coil': {
          if (dead) {
            els.push(open);
            break;
          }
          const mid = newInternal();
          els.push({ kind: 'R', a, b: mid, r: p.value ?? 120 });
          els.push({ kind: 'L', a: mid, b, l: p.henry ?? 0.1 });
          main = 1;
          break;
        }
        case 'led': {
          const s = LED_SPEC[p.color ?? 'red'];
          els.push(dead ? open : { kind: 'D', a, b, vf: s.vf, ron: s.ron, roff: OPEN_R });
          break;
        }
        case 'diode':
          els.push(dead ? open : { kind: 'D', a, b, vf: 0.7, ron: 0.1, roff: OPEN_R });
          break;
        case 'zener': {
          const m = MODELS[p.model ?? 'BZX55C5V1'];
          els.push(dead ? open : { kind: 'D', a, b, vf: 0.7, ron: 0.5, roff: OPEN_R, vz: m.vz ?? 5.1, rz: 5 });
          break;
        }
        case 'npn': {
          const m = MODELS[p.model ?? '2N2222'];
          if (dead) els.push(open);
          else els.push({ kind: 'Q', c: a, b: ps[2], e: b, beta: m.beta ?? 100, vbe: 0.7, rbe: 1, vcesat: 0.2, rsat: 0.5 });
          break;
        }
        case 'nmos': {
          const m = MODELS[p.model ?? 'IRF540N'];
          if (dead) els.push(open);
          else els.push({ kind: 'SW', a, b, ctrlP: ps[2], ctrlN: b, vth: m.vth ?? 2, vfull: m.vfull, rweak: m.rweak, ron: m.ron ?? 0.05, roff: OPEN_R });
          break;
        }
      }
    map.set(p.id, { start, count: els.length - start, main: start + main });
  }
  return { els, map, nodeIndex, nodes: Math.max(nodeIndex.size, 1), sourceId: source?.id ?? null };
}

/* ---------------- memory for time-step mode ---------------- */

export class SimMemory {
  t = 0;
  /** capacitor voltage per part id, inductor current per part id */
  capV = new Map<string, number>();
  indI = new Map<string, number>();
  /** nonlinear element states keyed "id:k" */
  states = new Map<string, number>();
  pAvg = new Map<string, number>();
  iAvg = new Map<string, number>();
  glow = new Map<string, number>();
  reset() {
    this.t = 0;
    this.capV.clear();
    this.indI.clear();
    this.states.clear();
    this.pAvg.clear();
    this.iAvg.clear();
    this.glow.clear();
  }
}

/* ---------------- simulation ---------------- */

function overload(r: Reading, instantI: number): { ratio: number; reason: BurnInfo['reason'] } {
  const p = r.part;
  const m = p.model ? MODELS[p.model] : undefined;
  switch (p.type) {
    case 'resistor':
      return { ratio: r.pAvg / (p.watt ?? 0.25), reason: 'power' };
    case 'pot':
    case 'ldr':
      return { ratio: r.pAvg / 0.25, reason: 'power' };
    case 'led':
      return { ratio: Math.max(0, instantI) / LED_SPEC[p.color ?? 'red'].imax, reason: 'current' };
    case 'lamp':
      return { ratio: r.pAvg / ((p.watt ?? 0.9) * 1.6), reason: 'power' };
    case 'diode':
      return { ratio: r.pAvg / 1.5, reason: 'power' };
    case 'zener':
      return { ratio: r.pAvg / (m?.pmax ?? 0.5), reason: 'power' };
    case 'gpio':
      return { ratio: Math.abs(instantI) / GPIO_IMAX, reason: 'current' };
    case 'capacitor':
      return { ratio: Math.abs(r.v) / 25, reason: 'voltage' };
    case 'npn':
    case 'nmos': {
      const mm = MODELS[p.model ?? (p.type === 'npn' ? '2N2222' : 'IRF540N')];
      const vr = Math.abs(r.v) / (mm.vmax ?? 40);
      const pr = r.pAvg / mm.pmax;
      return vr > pr ? { ratio: vr, reason: 'voltage' } : { ratio: pr, reason: 'power' };
    }
    default:
      return { ratio: 0, reason: 'power' };
  }
}

function readingsFrom(parts: Placed[], B: Built, res: SolveResult, mem: SimMemory | null, dt: number | null) {
  const v = res.v;
  const map = new Map<string, Reading>();
  const kT = dt ? 1 - Math.exp(-dt / THERMAL_TAU) : 1;
  const kG = dt ? 1 - Math.exp(-dt / GLOW_TAU) : 1;
  const kS = dt ? 1 - Math.exp(-dt / SHORT_TAU) : 1;
  for (const p of parts) {
    const m = B.map.get(p.id)!;
    const ps = pins(p);
    const node = (pt: Pt) => v[B.nodeIndex.get(pt.join(','))!];
    const vab = node(ps[0]) - node(ps[1]);
    let cur = res.i[m.main] ?? 0;
    if (Math.abs(cur) < 1e-9) cur = 0;
    let pw = Math.abs(vab * cur);
    let flowFromA = cur > 0;
    let ctrl: number | undefined;
    let mode: number | undefined;
    if (isSource(p.type)) {
      cur = -cur; // delivered current, out of +
      flowFromA = cur < 0;
      pw = Math.abs(vab * cur);
    }
    if (p.type === 'npn' && !p.burned) {
      ctrl = res.aux[m.main];
      mode = res.state[m.main];
      pw += Math.abs((node(ps[2]) - node(ps[1])) * (ctrl ?? 0));
    }
    if (p.type === 'nmos') {
      ctrl = node(ps[2]) - node(ps[1]);
      mode = p.burned ? 2 : res.state[m.main];
    }
    const prevP = mem?.pAvg.get(p.id) ?? (dt ? 0 : pw);
    const pAvg = prevP + (pw - prevP) * kT;
    let target = 0;
    if (!p.burned) {
      if (p.type === 'led') target = Math.max(0, cur) / 0.02;
      if (p.type === 'lamp') target = pw / (p.watt ?? 0.9);
    }
    const prevG = mem?.glow.get(p.id) ?? (dt ? 0 : target);
    const brightness = prevG + (target - prevG) * kG;
    if (mem) {
      mem.pAvg.set(p.id, pAvg);
      mem.glow.set(p.id, brightness);
    }
    let iAvg: number | undefined;
    if (isSource(p.type)) {
      const prevI = mem?.iAvg.get(p.id) ?? (dt ? 0 : Math.abs(cur));
      iAvg = prevI + (Math.abs(cur) - prevI) * kS;
      mem?.iAvg.set(p.id, iAvg);
    }
    map.set(p.id, { part: p, v: vab, i: cur, p: pw, pAvg, iAvg, brightness, flowFromA, ctrl, mode });
  }
  return map;
}

function makeView(parts: Placed[], B: Built, res: SolveResult, readings: Map<string, Reading>, newlyBurned: string[], burnInfo: BurnInfo[], t: number): SimView {
  let shorted = false;
  for (const r of readings.values()) if ((r.part.type === 'battery' || r.part.type === 'ac') && (r.iAvg ?? Math.abs(r.i)) > SHORT_LIMIT) shorted = true;
  const batteryCurrent = B.sourceId ? (readings.get(B.sourceId)?.i ?? 0) : 0;
  return {
    readings,
    newlyBurned,
    burnInfo,
    shorted,
    batteryCurrent,
    t,
    nodeV: (x, y) => {
      const n = B.nodeIndex.get(`${x},${y}`);
      return n === undefined ? null : res.v[n];
    },
  };
  void parts;
}

function worstOverload(readings: Map<string, Reading>, res: SolveResult, B: Built) {
  let worst: Reading | null = null;
  let worstO = { ratio: 1, reason: 'power' as BurnInfo['reason'] };
  for (const r of readings.values()) {
    if (r.part.burned) continue;
    const m = B.map.get(r.part.id)!;
    const o = overload(r, isSource(r.part.type) ? r.i : (res.i[m.main] ?? 0));
    if (o.ratio > worstO.ratio) {
      worstO = o;
      worst = r;
    }
  }
  return worst ? { r: worst, reason: worstO.reason } : null;
}

function burn(r: Reading, reason: BurnInfo['reason'], newlyBurned: string[], burnInfo: BurnInfo[]) {
  burnInfo.push({ id: r.part.id, p: r.pAvg, i: r.i, v: r.v, reason });
  r.part.burned = true;
  // MOSFETs usually fail short; everything else here fails open
  if (r.part.type === 'nmos' || r.part.type === 'npn') r.part.failShort = true;
  newlyBurned.push(r.part.id);
}

/**
 * DC operating point. Overloaded parts burn out and the board is re-solved so
 * the player sees the consequence. Mutates `burned` on parts.
 */
export function simulate(parts: Placed[]): SimView {
  const newlyBurned: string[] = [];
  const burnInfo: BurnInfo[] = [];
  let B = build(parts, 0);
  let res = solveDC(B.nodes, B.els);
  let readings = readingsFrom(parts, B, res, null, null);
  for (let guard = 0; guard < 6; guard++) {
    const w = worstOverload(readings, res, B);
    if (!w) break;
    burn(w.r, w.reason, newlyBurned, burnInfo);
    B = build(parts, 0);
    res = solveDC(B.nodes, B.els);
    readings = readingsFrom(parts, B, res, null, null);
  }
  return makeView(parts, B, res, readings, newlyBurned, burnInfo, 0);
}

/** One backward-Euler time step. State lives in `mem`, keyed by part id. */
export function simulateStep(parts: Placed[], mem: SimMemory, dt: number): SimView {
  const newlyBurned: string[] = [];
  const burnInfo: BurnInfo[] = [];
  mem.t += dt;
  const B = build(parts, mem.t);
  const vPrev = B.els.map(() => 0);
  const iPrev = B.els.map(() => 0);
  const init = B.els.map(() => 0);
  for (const p of parts) {
    const m = B.map.get(p.id)!;
    for (let k = 0; k < m.count; k++) {
      const e = B.els[m.start + k];
      if (e.kind === 'C') vPrev[m.start + k] = mem.capV.get(p.id) ?? 0;
      if (e.kind === 'L') iPrev[m.start + k] = mem.indI.get(p.id) ?? 0;
      init[m.start + k] = mem.states.get(`${p.id}:${k}`) ?? 0;
    }
  }
  const res = solveStep(B.nodes, B.els, { dt, vPrev, iPrev }, init);
  for (const p of parts) {
    const m = B.map.get(p.id)!;
    for (let k = 0; k < m.count; k++) {
      const e = B.els[m.start + k];
      const j = m.start + k;
      if (e.kind === 'C') mem.capV.set(p.id, res.v[e.a] - res.v[e.b]);
      if (e.kind === 'L') mem.indI.set(p.id, res.i[j]);
      mem.states.set(`${p.id}:${k}`, res.state[j]);
    }
  }
  const readings = readingsFrom(parts, B, res, mem, dt);
  const w = worstOverload(readings, res, B);
  if (w) {
    burn(w.r, w.reason, newlyBurned, burnInfo);
    // a dead inductor path loses its current; a dead cap loses its charge
    mem.indI.delete(w.r.part.id);
    mem.capV.delete(w.r.part.id);
  }
  return makeView(parts, B, res, readings, newlyBurned, burnInfo, mem.t);
}

/* ---------- formatting helpers (shared by UI and level text) ---------- */

export function fmt(value: number, unit: string): string {
  const a = Math.abs(value);
  if (a < 1e-9) return `0 ${unit}`; // solver noise below 1 n-unit reads as zero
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

export function farads(c: number): string {
  // parts are marked in µF up to 10 000 µF (nobody writes "1 mF" on a can)
  if (c >= 0.0099) return `${+(c * 1e3).toFixed(2)}mF`;
  if (c >= 1e-6) return `${+(c * 1e6).toFixed(2)}µF`;
  return `${+(c * 1e9).toFixed(2)}nF`;
}

export function wattLabel(w: number): string {
  if (w === 0.25) return '¼W';
  if (w === 0.5) return '½W';
  if (w === 0.125) return '⅛W';
  return `${w}W`;
}

export function partName(p: Pick<Placed, 'type' | 'value' | 'watt' | 'color' | 'label' | 'model' | 'henry'>): string {
  switch (p.type) {
    case 'wire':
      return 'Wire';
    case 'battery':
      return p.label ?? `${p.value ?? 9}V supply`;
    case 'ac':
      return p.label ?? `${p.value ?? 12}V AC`;
    case 'gpio':
      return p.label ?? 'GPIO pin';
    case 'resistor':
      return `Resistor ${ohms(p.value ?? 1000)} ${wattLabel(p.watt ?? 0.25)}`;
    case 'pot':
      return `Potentiometer ${ohms(p.value ?? 10000)}`;
    case 'ldr':
      return 'LDR (light sensor)';
    case 'led':
      return `${(p.color ?? 'red')[0].toUpperCase()}${(p.color ?? 'red').slice(1)} LED`;
    case 'lamp':
      return `Lamp ${p.value ?? 9}V ${p.watt ?? 0.9}W`;
    case 'switch':
      return 'Switch';
    case 'capacitor':
      return `Capacitor ${farads(p.value ?? 1e-4)}`;
    case 'diode':
      return `Diode ${p.model ?? '1N4007'}`;
    case 'zener':
      return `Zener ${p.model ?? 'BZX55C5V1'}`;
    case 'coil':
      return p.label ?? `Coil ${ohms(p.value ?? 120)}`;
    case 'npn':
      return `NPN ${p.model ?? '2N2222'}`;
    case 'nmos':
      return `MOSFET ${p.model ?? 'IRF540N'}`;
  }
}
