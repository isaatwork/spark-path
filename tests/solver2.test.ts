import { describe, it, expect } from 'vitest';
import { solveDC, solveStep, type El } from '../src/sim/solver';

describe('zener diode', () => {
  it('clamps reverse voltage at Vz (12 V, 470 Ω, 5.1 V zener)', () => {
    // zener cathode on node 2 (a = anode at ground)
    const r = solveDC(3, [
      { kind: 'V', a: 1, b: 0, v: 12, rint: 1e-6 },
      { kind: 'R', a: 1, b: 2, r: 470 },
      { kind: 'D', a: 0, b: 2, vf: 0.7, ron: 0.5, roff: 1e9, vz: 5.1, rz: 2 },
    ]);
    expect(r.v[2]).toBeGreaterThan(5.1);
    expect(r.v[2]).toBeLessThan(5.15);
    // zener current = (12 - 5.1)/470 ≈ 14.7 mA flowing cathode -> anode (negative a->b)
    expect(-r.i[2]).toBeCloseTo((12 - 5.1) / 472, 3);
  });

  it('below Vz the zener blocks', () => {
    const r = solveDC(3, [
      { kind: 'V', a: 1, b: 0, v: 3.3, rint: 1e-6 },
      { kind: 'R', a: 1, b: 2, r: 470 },
      { kind: 'D', a: 0, b: 2, vf: 0.7, ron: 0.5, roff: 1e9, vz: 5.1, rz: 2 },
    ]);
    expect(r.v[2]).toBeCloseTo(3.3, 3);
  });
});

describe('NPN BJT', () => {
  // nodes: 1 = Vcc, 2 = collector, 3 = base drive, 4 = base
  const circuit = (vin: number, rb: number, rc: number): El[] => [
    { kind: 'V', a: 1, b: 0, v: 12, rint: 1e-6 },
    { kind: 'R', a: 1, b: 2, r: rc },
    { kind: 'V', a: 3, b: 0, v: vin, rint: 1e-6 },
    { kind: 'R', a: 3, b: 4, r: rb },
    { kind: 'Q', c: 2, b: 4, e: 0, beta: 100, vbe: 0.7, rbe: 1, vcesat: 0.2, rsat: 0.5 },
  ];

  it('active region: Ic = β·Ib', () => {
    const r = solveDC(5, circuit(3.3, 100_000, 240));
    const ib = r.aux[4];
    expect(ib).toBeCloseTo((3.3 - 0.7) / 100_001, 6);
    // plus a tiny Early-effect leak (1 µS × Vce)
    expect(r.i[4]).toBeCloseTo(100 * ib, 4);
    expect(r.state[4]).toBe(1);
  });

  it('saturation: Vce ≈ 0.2 V, Ic limited by the load', () => {
    const r = solveDC(5, circuit(3.3, 470, 240));
    expect(r.state[4]).toBe(2);
    expect(r.v[2]).toBeLessThan(0.3);
    expect(r.i[4]).toBeCloseTo((12 - 0.2) / 240.5, 3);
  });

  it('no base drive: off', () => {
    const r = solveDC(5, circuit(0, 470, 240));
    expect(Math.abs(r.i[4])).toBeLessThan(1e-6);
    expect(r.v[2]).toBeCloseTo(12, 3);
  });
});

describe('MOSFET with weak region', () => {
  const circuit = (vgs: number): El[] => [
    { kind: 'V', a: 1, b: 0, v: 12, rint: 1e-6 },
    { kind: 'R', a: 1, b: 2, r: 12 },
    { kind: 'V', a: 3, b: 0, v: vgs, rint: 1e-6 },
    { kind: 'SW', a: 2, b: 0, ctrlP: 3, ctrlN: 0, vth: 3, vfull: 8, rweak: 10, ron: 0.044, roff: 1e9 },
  ];
  it('off below Vth, weak between Vth and Vfull, fully on above', () => {
    expect(Math.abs(solveDC(4, circuit(2)).i[3])).toBeLessThan(1e-6);
    expect(solveDC(4, circuit(3.3)).i[3]).toBeCloseTo(12 / 22, 3);
    expect(solveDC(4, circuit(10)).i[3]).toBeCloseTo(12 / 12.044, 3);
  });
});

describe('time-varying source', () => {
  it('sine across a resistor: mean power = Vrms²/R', () => {
    const els: El[] = [
      { kind: 'V', a: 1, b: 0, v: 0, rint: 1e-6 },
      { kind: 'R', a: 1, b: 0, r: 100 },
    ];
    const vpk = 12 * Math.SQRT2;
    const dt = 1e-4;
    let e = 0;
    for (let k = 0; k < 200; k++) {
      (els[0] as { v: number }).v = vpk * Math.sin(2 * Math.PI * 50 * k * dt);
      const r = solveStep(2, els, { dt, vPrev: [0, 0], iPrev: [0, 0] });
      e += r.v[1] * r.i[1] * dt;
    }
    expect(e / 0.02).toBeCloseTo((12 * 12) / 100, 2);
  });
});
