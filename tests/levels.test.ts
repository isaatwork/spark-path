import { describe, it, expect } from 'vitest';
import { LEVELS, type Level } from '../src/data/levels';
import { simulate, edgeKey, type Placed } from '../src/sim/board';

function build(level: Level, extra: Omit<Placed, 'id'>[]): Placed[] {
  const parts: Placed[] = level.fixed.map((p) => ({ ...p }));
  extra.forEach((p, k) => {
    // a part on an occupied edge replaces the fixed one (repair levels)
    const key = edgeKey(p.x, p.y, p.dir);
    const at = parts.findIndex((q) => edgeKey(q.x, q.y, q.dir) === key);
    if (at >= 0) parts.splice(at, 1);
    parts.push({ ...p, id: `t${k}` });
  });
  return parts;
}

const passes = (level: Level, extra: Omit<Placed, 'id'>[]) => level.check(simulate(build(level, extra))).every((g) => g.ok);

describe('every level is solvable by physics, not by slot-matching', () => {
  for (const level of LEVELS) {
    it(`${level.id} ${level.title}: solution passes`, () => {
      expect(passes(level, level.solution)).toBe(true);
    });
    if (level.wrong.length) {
      it(`${level.id} ${level.title}: wrong build fails`, () => {
        expect(passes(level, level.wrong)).toBe(false);
      });
    }
    it(`${level.id}: unsolved board does not pass`, () => {
      expect(passes(level, [])).toBe(false);
    });
    it(`${level.id}: prediction answer index is valid`, () => {
      expect(level.predict.options[level.predict.answer]).toBeDefined();
      level.cards.forEach((c) => expect(c.options[c.answer]).toBeDefined());
    });
  }
});

describe('physical consequences', () => {
  it('LED with only a wire on 5 V burns out', () => {
    const l = LEVELS.find((x) => x.id === 'w1-7')!;
    const parts = build(l, [
      { type: 'led', x: 1, y: 0, dir: 'h', color: 'red' },
      { type: 'wire', x: 1, y: 1, dir: 'h' },
    ]);
    const v = simulate(parts);
    expect(v.newlyBurned.length).toBe(1);
  });

  it('¼ W 220 Ω on 12 V burns, 1 W survives', () => {
    const l = LEVELS.find((x) => x.id === 'w1-6')!;
    const small = simulate(build(l, [{ type: 'resistor', x: 3, y: 0, dir: 'v', value: 220, watt: 0.25 }]));
    expect(small.newlyBurned.length).toBe(1);
    const big = simulate(build(l, [{ type: 'resistor', x: 3, y: 0, dir: 'v', value: 220, watt: 1 }]));
    expect(big.newlyBurned.length).toBe(0);
  });

  it('wire across the battery is detected as a short', () => {
    const l = LEVELS.find((x) => x.id === 'w1-2')!;
    const v = simulate(build(l, [{ type: 'wire', x: 1, y: 1, dir: 'h' }]));
    expect(v.shorted).toBe(true);
  });

  it('open wire in the detective level carries the full supply voltage', () => {
    const l = LEVELS.find((x) => x.id === 'w1-8')!;
    const v = simulate(build(l, []));
    const vf = Math.abs(v.readings.get("FAULT")!.v);
    expect(vf).toBeGreaterThan(6.5); // 9 V minus the LED knee
  });
});
