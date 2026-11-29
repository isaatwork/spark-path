import { describe, it, expect } from 'vitest';
import { solveDC, Transient, type El } from '../src/sim/solver';

// Node 0 is ground in every test.
describe('MNA solver — DC', () => {
  it('Ohm: 9 V across 1 kΩ gives 9 mA', () => {
    const els: El[] = [
      { kind: 'V', a: 1, b: 0, v: 9, rint: 1e-6 },
      { kind: 'R', a: 1, b: 0, r: 1000 },
    ];
    const r = solveDC(2, els);
    expect(r.v[1]).toBeCloseTo(9, 3);
    expect(r.i[1]).toBeCloseTo(0.009, 6);
    // source current a->b is negative (it delivers current out of +)
    expect(r.i[0]).toBeCloseTo(-0.009, 6);
  });

  it('voltage divider 5 V, 4.7k over 10k = 3.40 V', () => {
    const els: El[] = [
      { kind: 'V', a: 1, b: 0, v: 5, rint: 1e-6 },
      { kind: 'R', a: 1, b: 2, r: 4700 },
      { kind: 'R', a: 2, b: 0, r: 10000 },
    ];
    const r = solveDC(3, els);
    expect(r.v[2]).toBeCloseTo((5 * 10000) / 14700, 3);
  });

  it('series resistors share current, parallel share voltage', () => {
    const series = solveDC(3, [
      { kind: 'V', a: 1, b: 0, v: 9, rint: 1e-6 },
      { kind: 'R', a: 1, b: 2, r: 1000 },
      { kind: 'R', a: 2, b: 0, r: 2200 },
    ]);
    // equal up to the GMIN leak (nanoamps)
    expect(series.i[1]).toBeCloseTo(series.i[2], 7);
    expect(series.i[1]).toBeCloseTo(9 / 3200, 6);

    const par = solveDC(2, [
      { kind: 'V', a: 1, b: 0, v: 9, rint: 1e-6 },
      { kind: 'R', a: 1, b: 0, r: 90 },
      { kind: 'R', a: 1, b: 0, r: 90 },
    ]);
    expect(par.i[0]).toBeCloseTo(-0.2, 4);
  });

  it('LED with 220 Ω on 5 V: forward current ≈ 13.9 mA', () => {
    const r = solveDC(3, [
      { kind: 'V', a: 1, b: 0, v: 5, rint: 1e-6 },
      { kind: 'R', a: 1, b: 2, r: 220 },
      { kind: 'D', a: 2, b: 0, vf: 1.8, ron: 10, roff: 1e9 },
    ]);
    expect(r.i[2]).toBeCloseTo(3.2 / 230, 5);
  });

  it('reversed LED blocks current', () => {
    const r = solveDC(3, [
      { kind: 'V', a: 1, b: 0, v: 5, rint: 1e-6 },
      { kind: 'R', a: 1, b: 2, r: 220 },
      { kind: 'D', a: 0, b: 2, vf: 1.8, ron: 10, roff: 1e9 },
    ]);
    expect(Math.abs(r.i[2])).toBeLessThan(1e-6);
  });

  it('floating parts do not break the solve', () => {
    const r = solveDC(5, [
      { kind: 'V', a: 1, b: 0, v: 9, rint: 0.2 },
      { kind: 'R', a: 1, b: 0, r: 1000 },
      { kind: 'R', a: 3, b: 4, r: 1000 }, // not connected to anything
    ]);
    expect(Number.isFinite(r.v[3])).toBe(true);
    expect(Math.abs(r.i[2])).toBeLessThan(1e-9);
  });

  it('short circuit current is limited by battery internal resistance', () => {
    const r = solveDC(2, [
      { kind: 'V', a: 1, b: 0, v: 9, rint: 0.2 },
      { kind: 'R', a: 1, b: 0, r: 0.001 },
    ]);
    expect(-r.i[0]).toBeCloseTo(9 / 0.201, 1);
  });

  it('MOSFET-style switch turns on above threshold', () => {
    const base: El[] = [
      { kind: 'V', a: 1, b: 0, v: 12, rint: 1e-6 },
      { kind: 'R', a: 1, b: 2, r: 100 },
      { kind: 'SW', a: 2, b: 0, ctrlP: 3, ctrlN: 0, vth: 2, ron: 0.05, roff: 1e9 },
    ];
    const off = solveDC(4, [...base, { kind: 'V', a: 3, b: 0, v: 0, rint: 1e-6 }]);
    const on = solveDC(4, [...base, { kind: 'V', a: 3, b: 0, v: 3.3, rint: 1e-6 }]);
    expect(Math.abs(off.i[2])).toBeLessThan(1e-6);
    expect(on.i[2]).toBeCloseTo(12 / 100.05, 3);
  });
});

describe('MNA solver — transient', () => {
  it('RC charging reaches 63% after one time constant', () => {
    // 5 V, 1 kΩ, 1 mF -> tau = 1 s
    const els: El[] = [
      { kind: 'V', a: 1, b: 0, v: 5, rint: 1e-6 },
      { kind: 'R', a: 1, b: 2, r: 1000 },
      { kind: 'C', a: 2, b: 0, c: 1e-3 },
    ];
    const t = new Transient(3, els);
    for (let k = 0; k < 1000; k++) t.step(1e-3);
    expect(t.last!.v[2]).toBeGreaterThan(5 * 0.62);
    expect(t.last!.v[2]).toBeLessThan(5 * 0.645);
  });

  it('RL current rises toward V/R with tau = L/R', () => {
    const els: El[] = [
      { kind: 'V', a: 1, b: 0, v: 10, rint: 1e-6 },
      { kind: 'R', a: 1, b: 2, r: 10 },
      { kind: 'L', a: 2, b: 0, l: 1 }, // tau = 0.1 s
    ];
    const t = new Transient(3, els);
    for (let k = 0; k < 100; k++) t.step(1e-3);
    expect(t.last!.i[2]).toBeGreaterThan(0.62);
    expect(t.last!.i[2]).toBeLessThan(0.645);
  });
});
