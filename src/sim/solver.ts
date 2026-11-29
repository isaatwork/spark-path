/**
 * Tiny Modified-Nodal-Analysis circuit solver.
 *
 * Every element is written in Norton form (conductance + current source), so
 * only node voltages are unknowns. Node 0 is ground. A tiny conductance (GMIN)
 * from every node to ground keeps floating parts solvable.
 *
 * Element current `i` is always measured flowing from terminal a to terminal b
 * THROUGH the element.
 */

export type El =
  | { kind: 'R'; a: number; b: number; r: number }
  /** Voltage source, a = +, with internal resistance */
  | { kind: 'V'; a: number; b: number; v: number; rint: number }
  /** Piecewise-linear diode / LED, a = anode */
  | { kind: 'D'; a: number; b: number; vf: number; ron: number; roff: number }
  | { kind: 'C'; a: number; b: number; c: number }
  | { kind: 'L'; a: number; b: number; l: number }
  /** Voltage-controlled switch (MOSFET-as-switch): on when V(ctrlP)-V(ctrlN) > vth */
  | { kind: 'SW'; a: number; b: number; ctrlP: number; ctrlN: number; vth: number; ron: number; roff: number };

export interface SolveResult {
  /** node voltages, v[0] = 0 */
  v: number[];
  /** element currents a -> b, same order as the element list */
  i: number[];
  /** final on/off state for nonlinear elements (D, SW), others false */
  on: boolean[];
  converged: boolean;
}

const GMIN = 1e-9;
const C_OPEN = 1e-12; // capacitor in DC = open
const L_SHORT = 1e-3; // inductor in DC = (almost) short, ohms

interface Companion {
  /** capacitor voltage at previous step, per element index */
  vPrev: number[];
  /** inductor current at previous step */
  iPrev: number[];
  dt: number;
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

/** Linear stamp parameters for one element given current nonlinear state. */
function stampParams(e: El, on: boolean, comp: Companion | null, idx: number): { g: number; j: number; jab: number } {
  // I(a->b) = g * Vab - j  +  jab
  //   j   : source pushing current into node a (b -> a inside element)
  //   jab : independent current flowing a -> b
  switch (e.kind) {
    case 'R':
      return { g: 1 / Math.max(e.r, 1e-6), j: 0, jab: 0 };
    case 'V': {
      const r = Math.max(e.rint, 1e-6);
      return { g: 1 / r, j: e.v / r, jab: 0 };
    }
    case 'D':
      return on ? { g: 1 / e.ron, j: e.vf / e.ron, jab: 0 } : { g: 1 / e.roff, j: 0, jab: 0 };
    case 'SW':
      return { g: 1 / (on ? e.ron : e.roff), j: 0, jab: 0 };
    case 'C': {
      if (!comp) return { g: C_OPEN, j: 0, jab: 0 };
      const g = e.c / comp.dt;
      return { g, j: g * comp.vPrev[idx], jab: 0 };
    }
    case 'L': {
      if (!comp) return { g: 1 / L_SHORT, j: 0, jab: 0 };
      return { g: comp.dt / e.l, j: 0, jab: comp.iPrev[idx] };
    }
  }
}

function solveLinear(nodes: number, els: El[], on: boolean[], comp: Companion | null): { v: number[]; i: number[] } {
  const n = nodes - 1; // unknowns: nodes 1..nodes-1
  const A: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const rhs = new Array(n).fill(0);
  for (let k = 0; k < n; k++) A[k][k] += GMIN;

  const params = els.map((e, idx) => stampParams(e, on[idx], comp, idx));
  els.forEach((e, idx) => {
    const { g, j, jab } = params[idx];
    const a = e.a - 1;
    const b = e.b - 1;
    if (a >= 0) A[a][a] += g;
    if (b >= 0) A[b][b] += g;
    if (a >= 0 && b >= 0) {
      A[a][b] -= g;
      A[b][a] -= g;
    }
    const inj = j - jab; // net current injected into a (and drawn from b)
    if (a >= 0) rhs[a] += inj;
    if (b >= 0) rhs[b] -= inj;
  });

  const x = gaussSolve(A, rhs);
  const v = [0, ...x];
  const i = els.map((e, idx) => {
    const { g, j, jab } = params[idx];
    return g * (v[e.a] - v[e.b]) - j + jab;
  });
  return { v, i };
}

function solveWithIteration(nodes: number, els: El[], comp: Companion | null, initial?: boolean[]): SolveResult {
  let on = initial ? [...initial] : els.map(() => false);
  let res = solveLinear(nodes, els, on, comp);
  let converged = false;
  for (let iter = 0; iter < 60; iter++) {
    const next = els.map((e, idx) => {
      if (e.kind === 'D') return res.v[e.a] - res.v[e.b] > e.vf + 1e-9;
      if (e.kind === 'SW') return res.v[e.ctrlP] - res.v[e.ctrlN] > e.vth;
      return on[idx];
    });
    if (next.every((s, idx) => s === on[idx])) {
      converged = true;
      break;
    }
    // On oscillation late in the loop, only flip one element per iteration.
    if (iter > 30) {
      const k = next.findIndex((s, idx) => s !== on[idx]);
      on = [...on];
      on[k] = next[k];
    } else on = next;
    res = solveLinear(nodes, els, on, comp);
  }
  return { ...res, on, converged };
}

/** DC operating point: capacitors open, inductors shorted. */
export function solveDC(nodes: number, els: El[]): SolveResult {
  return solveWithIteration(nodes, els, null);
}

/** Fixed-step backward-Euler transient simulation. Starts from zero energy. */
export class Transient {
  private vPrev: number[];
  private iPrev: number[];
  private on: boolean[];
  last: SolveResult | null = null;
  time = 0;
  private nodes: number;
  private els: El[];

  constructor(nodes: number, els: El[]) {
    this.nodes = nodes;
    this.els = els;
    this.vPrev = els.map(() => 0);
    this.iPrev = els.map(() => 0);
    this.on = els.map(() => false);
  }

  step(dt: number): SolveResult {
    const res = solveWithIteration(this.nodes, this.els, { vPrev: this.vPrev, iPrev: this.iPrev, dt }, this.on);
    this.els.forEach((e, idx) => {
      if (e.kind === 'C') this.vPrev[idx] = res.v[e.a] - res.v[e.b];
      if (e.kind === 'L') this.iPrev[idx] = res.i[idx];
    });
    this.on = res.on;
    this.time += dt;
    this.last = res;
    return res;
  }
}
