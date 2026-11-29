/**
 * Tiny Modified-Nodal-Analysis circuit solver.
 *
 * Every element is written in Norton form (conductances, current sources and
 * voltage-controlled current sources), so only node voltages are unknowns.
 * Node 0 is ground. A tiny conductance (GMIN) from every node to ground keeps
 * floating parts solvable. Nonlinear parts (diodes, zeners, transistors) are
 * piecewise-linear and solved by iterating over their discrete states.
 *
 * Element current `i` flows a -> b THROUGH the element (for 'Q': collector -> emitter).
 */

export type El =
  | { kind: 'R'; a: number; b: number; r: number }
  /** Voltage source, a = +, with internal resistance. `v` may be changed between time steps. */
  | { kind: 'V'; a: number; b: number; v: number; rint: number }
  /** Piecewise-linear diode / LED, a = anode. Optional zener breakdown at -vz. */
  | { kind: 'D'; a: number; b: number; vf: number; ron: number; roff: number; vz?: number; rz?: number }
  | { kind: 'C'; a: number; b: number; c: number }
  | { kind: 'L'; a: number; b: number; l: number }
  /**
   * Voltage-controlled switch (MOSFET-as-switch). Off below vth; if vfull is set,
   * "weak" (rweak) between vth and vfull; fully on (ron) above.
   */
  | { kind: 'SW'; a: number; b: number; ctrlP: number; ctrlN: number; vth: number; ron: number; roff: number; vfull?: number; rweak?: number }
  /** NPN BJT: PWL base-emitter diode, CE = β·Ib current source (active) or Vce(sat) (saturated). */
  | { kind: 'Q'; c: number; b: number; e: number; beta: number; vbe: number; rbe: number; vcesat: number; rsat: number };

export interface SolveResult {
  /** node voltages, v[0] = 0 */
  v: number[];
  /** element currents a -> b (Q: Ic), same order as the element list */
  i: number[];
  /** secondary current (Q: base current), 0 for others */
  aux: number[];
  /** discrete state per element: D 0 off/1 fwd/2 zener, SW 0 off/1 weak/2 on, Q 0 off/1 active/2 sat */
  state: number[];
  converged: boolean;
}

export interface Companion {
  dt: number;
  /** capacitor voltage at previous step, per element index */
  vPrev: number[];
  /** inductor current at previous step, per element index */
  iPrev: number[];
}

const GMIN = 1e-9;
const C_OPEN = 1e-12;
const L_SHORT = 1e-3;
const Q_OFF = 1e-9;

class Mat {
  A: number[][];
  rhs: number[];
  n: number;
  constructor(nodes: number) {
    this.n = nodes - 1;
    this.A = Array.from({ length: this.n }, () => new Array(this.n).fill(0));
    this.rhs = new Array(this.n).fill(0);
    for (let k = 0; k < this.n; k++) this.A[k][k] += GMIN;
  }
  /** conductance g between nodes p and q */
  g(p: number, q: number, g: number) {
    const a = p - 1;
    const b = q - 1;
    if (a >= 0) this.A[a][a] += g;
    if (b >= 0) this.A[b][b] += g;
    if (a >= 0 && b >= 0) {
      this.A[a][b] -= g;
      this.A[b][a] -= g;
    }
  }
  /** independent current J flowing p -> q through the element */
  j(p: number, q: number, J: number) {
    if (p > 0) this.rhs[p - 1] -= J;
    if (q > 0) this.rhs[q - 1] += J;
  }
  /** current gm·(V(cp) − V(cn)) flowing p -> q through the element */
  vccs(p: number, q: number, cp: number, cn: number, gm: number) {
    const add = (r: number, c: number, val: number) => {
      if (r > 0 && c > 0) this.A[r - 1][c - 1] += val;
    };
    add(p, cp, gm);
    add(p, cn, -gm);
    add(q, cp, -gm);
    add(q, cn, gm);
  }
}

function gaussSolve(A: number[][], bvec: number[]): number[] {
  const n = bvec.length;
  for (let col = 0; col < n; col++) {
    let piv = col;
    let best = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(A[r][col]);
      if (val > best) {
        best = val;
        piv = r;
      }
    }
    if (best < 1e-300) continue;
    if (piv !== col) {
      [A[col], A[piv]] = [A[piv], A[col]];
      [bvec[col], bvec[piv]] = [bvec[piv], bvec[col]];
    }
    const d = A[col][col];
    for (let r = col + 1; r < n; r++) {
      const f = A[r][col] / d;
      if (f === 0) continue;
      const rowR = A[r];
      const rowC = A[col];
      for (let c = col; c < n; c++) rowR[c] -= f * rowC[c];
      bvec[r] -= f * bvec[col];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = bvec[r];
    for (let c = r + 1; c < n; c++) s -= A[r][c] * x[c];
    x[r] = Math.abs(A[r][r]) < 1e-300 ? 0 : s / A[r][r];
  }
  return x;
}

/** Two-terminal linear model: I(a->b) = g·Vab + J */
function twoTerminal(e: El, st: number, comp: Companion | null, idx: number): { g: number; J: number } | null {
  switch (e.kind) {
    case 'R':
      return { g: 1 / Math.max(e.r, 1e-6), J: 0 };
    case 'V': {
      const g = 1 / Math.max(e.rint, 1e-6);
      return { g, J: -e.v * g };
    }
    case 'D': {
      if (st === 1) return { g: 1 / e.ron, J: -e.vf / e.ron };
      if (st === 2) {
        const rz = e.rz ?? 1;
        return { g: 1 / rz, J: (e.vz ?? 0) / rz };
      }
      return { g: 1 / e.roff, J: 0 };
    }
    case 'SW': {
      const r = st === 2 ? e.ron : st === 1 ? (e.rweak ?? e.ron) : e.roff;
      return { g: 1 / r, J: 0 };
    }
    case 'C': {
      if (!comp) return { g: C_OPEN, J: 0 };
      const g = e.c / comp.dt;
      return { g, J: -g * comp.vPrev[idx] };
    }
    case 'L': {
      if (!comp) return { g: 1 / L_SHORT, J: 0 };
      return { g: comp.dt / e.l, J: comp.iPrev[idx] };
    }
    case 'Q':
      return null;
  }
}

function solveLinear(nodes: number, els: El[], state: number[], comp: Companion | null) {
  const M = new Mat(nodes);
  els.forEach((e, idx) => {
    if (e.kind === 'Q') {
      const st = state[idx];
      if (st === 0) {
        M.g(e.b, e.e, Q_OFF);
        M.g(e.c, e.e, Q_OFF);
        return;
      }
      const gbe = 1 / e.rbe;
      M.g(e.b, e.e, gbe);
      M.j(e.b, e.e, -e.vbe * gbe);
      if (st === 1) {
        M.vccs(e.c, e.e, e.b, e.e, e.beta * gbe);
        M.j(e.c, e.e, -e.beta * e.vbe * gbe);
        M.g(e.c, e.e, 1e-6);
      } else {
        const g = 1 / e.rsat;
        M.g(e.c, e.e, g);
        M.j(e.c, e.e, -e.vcesat * g);
      }
      return;
    }
    const m = twoTerminal(e, state[idx], comp, idx)!;
    M.g(e.a, e.b, m.g);
    M.j(e.a, e.b, m.J);
  });
  const x = gaussSolve(M.A, M.rhs);
  const v = [0, ...x];
  const aux = els.map(() => 0);
  const i = els.map((e, idx) => {
    if (e.kind === 'Q') {
      const st = state[idx];
      if (st === 0) {
        aux[idx] = Q_OFF * (v[e.b] - v[e.e]);
        return Q_OFF * (v[e.c] - v[e.e]);
      }
      const gbe = 1 / e.rbe;
      const ib = gbe * (v[e.b] - v[e.e]) - e.vbe * gbe;
      aux[idx] = ib;
      if (st === 1) return e.beta * ib + 1e-6 * (v[e.c] - v[e.e]);
      return (v[e.c] - v[e.e] - e.vcesat) / e.rsat;
    }
    const m = twoTerminal(e, state[idx], comp, idx)!;
    return m.g * (v[e.a] - v[e.b]) + m.J;
  });
  return { v, i, aux };
}

function nextState(e: El, st: number, r: { v: number[]; i: number[]; aux: number[] }, idx: number): number {
  const v = r.v;
  switch (e.kind) {
    case 'D': {
      const vab = v[e.a] - v[e.b];
      if (vab > e.vf + 1e-9) return 1;
      if (e.vz !== undefined && vab < -e.vz - 1e-9) return 2;
      return 0;
    }
    case 'SW': {
      const vgs = v[e.ctrlP] - v[e.ctrlN];
      if (vgs <= e.vth) return 0;
      if (e.vfull !== undefined && vgs < e.vfull) return 1;
      return 2;
    }
    case 'Q': {
      const vbe = v[e.b] - v[e.e];
      if (vbe <= e.vbe + 1e-9) return 0;
      const vce = v[e.c] - v[e.e];
      if (st === 2) return r.i[idx] > e.beta * r.aux[idx] ? 1 : 2;
      return vce < e.vcesat ? 2 : 1;
    }
    default:
      return st;
  }
}

function solveIter(nodes: number, els: El[], comp: Companion | null, initial?: number[]): SolveResult {
  let state = initial ? [...initial] : els.map(() => 0);
  let res = solveLinear(nodes, els, state, comp);
  let converged = false;
  for (let iter = 0; iter < 80; iter++) {
    const next = els.map((e, idx) => nextState(e, state[idx], res, idx));
    if (next.every((s, idx) => s === state[idx])) {
      converged = true;
      break;
    }
    if (iter > 40) {
      // damp oscillations: change one element at a time
      const k = next.findIndex((s, idx) => s !== state[idx]);
      state = [...state];
      state[k] = next[k];
    } else state = next;
    res = solveLinear(nodes, els, state, comp);
  }
  return { ...res, state, converged };
}

/** DC operating point: capacitors open, inductors shorted. */
export function solveDC(nodes: number, els: El[], initial?: number[]): SolveResult {
  return solveIter(nodes, els, null, initial);
}

/** One backward-Euler time step with companion models for C and L. */
export function solveStep(nodes: number, els: El[], comp: Companion, initial?: number[]): SolveResult {
  return solveIter(nodes, els, comp, initial);
}

/** Convenience transient runner starting from zero energy (used in tests). */
export class Transient {
  private vPrev: number[];
  private iPrev: number[];
  private state: number[];
  last: SolveResult | null = null;
  time = 0;
  private nodes: number;
  private els: El[];

  constructor(nodes: number, els: El[]) {
    this.nodes = nodes;
    this.els = els;
    this.vPrev = els.map(() => 0);
    this.iPrev = els.map(() => 0);
    this.state = els.map(() => 0);
  }

  step(dt: number): SolveResult {
    const res = solveStep(this.nodes, this.els, { vPrev: this.vPrev, iPrev: this.iPrev, dt }, this.state);
    this.els.forEach((e, idx) => {
      if (e.kind === 'C') this.vPrev[idx] = res.v[e.a] - res.v[e.b];
      if (e.kind === 'L') this.iPrev[idx] = res.i[idx];
    });
    this.state = res.state;
    this.time += dt;
    this.last = res;
    return res;
  }
}
