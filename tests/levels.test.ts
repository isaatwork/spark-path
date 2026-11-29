import { describe, it, expect } from 'vitest';
import { LEVELS, ALL_CARDS, type Level } from '../src/data/levels';
import { simulate, occupied, type Placed } from '../src/sim/board';
import { LevelSession } from '../src/core/session';

function build(level: Level, extra: Omit<Placed, 'id'>[]): Placed[] {
  const parts: Placed[] = level.fixed.map((p) => ({ ...p }));
  extra.forEach((p, k) => {
    // a part on an occupied edge replaces the fixed one (repair levels, model swaps)
    const np: Placed = { ...p, id: `t${k}` };
    const keys = occupied(np);
    const at = parts.findIndex((q) => occupied(q).some((e) => keys.includes(e)));
    if (at >= 0) {
      // keep the fixed part's id so goal checks (which read by id) still find it
      np.id = parts[at].id;
      np.fixed = parts[at].fixed;
      np.models = parts[at].models;
      parts.splice(at, 1);
    }
    parts.push(np);
  });
  return parts;
}

/** Play the level the way the game does: place parts, power on, run the clock. */
function play(level: Level, extra: Omit<Placed, 'id'>[]) {
  const s = new LevelSession(level);
  s.parts = build(level, extra);
  s.setPower(true);
  if (level.time) s.runFor(level.runFor ?? 1, level.script ?? []);
  return s;
}

const passes = (level: Level, extra: Omit<Placed, 'id'>[]) => play(level, extra).completed;

describe('every level is solvable by physics, not by slot-matching', () => {
  for (const level of LEVELS) {
    it(`${level.id} ${level.title}: solution passes`, () => {
      const s = play(level, level.solution);
      expect(s.goals.filter((g) => !g.ok).map((g) => g.text)).toEqual([]);
      expect(s.completed).toBe(true);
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
  it('every level card can be reviewed (is in ALL_CARDS)', () => {
    for (const c of LEVELS.flatMap((l) => l.cards)) expect(ALL_CARDS.find((x) => x.id === c.id)).toBeDefined();
  });
  it('level ids are unique and card ids are unique', () => {
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
    const cards = LEVELS.flatMap((l) => l.cards.map((c) => c.id));
    expect(new Set(cards).size).toBe(cards.length);
  });
});

describe('physical consequences', () => {
  const L = (id: string) => LEVELS.find((x) => x.id === id)!;

  it('LED with only a wire on 5 V burns out', () => {
    const parts = build(L('w1-7'), [
      { type: 'led', x: 1, y: 0, dir: 'h', color: 'red' },
      { type: 'wire', x: 1, y: 1, dir: 'h' },
    ]);
    expect(simulate(parts).newlyBurned.length).toBe(1);
  });

  it('¼ W 220 Ω on 12 V burns, 1 W survives', () => {
    const l = L('w1-6');
    expect(simulate(build(l, [{ type: 'resistor', x: 3, y: 0, dir: 'v', value: 220, watt: 0.25 }])).newlyBurned.length).toBe(1);
    expect(simulate(build(l, [{ type: 'resistor', x: 3, y: 0, dir: 'v', value: 220, watt: 1 }])).newlyBurned.length).toBe(0);
  });

  it('wire across the battery is detected as a short', () => {
    expect(simulate(build(L('w1-2'), [{ type: 'wire', x: 1, y: 1, dir: 'h' }])).shorted).toBe(true);
  });

  it('open wire in the detective level carries the full supply voltage', () => {
    const v = simulate(build(L('w1-8'), []));
    expect(Math.abs(v.readings.get('FAULT')!.v)).toBeGreaterThan(6.5); // 9 V minus the LED knee
  });

  it('AC scope shows a 17 V peak for 12 V RMS', () => {
    const s = play(L('w1-9'), L('w1-9').solution);
    const st = s.scope!.stats('AC', 0.04);
    expect(st.max).toBeGreaterThan(16);
    expect(st.max).toBeLessThan(17.5);
    expect(st.rms).toBeGreaterThan(11.3);
    expect(st.rms).toBeLessThan(12.5);
  });

  it('17 V DC battery makes the lamp far too bright (or burns it)', () => {
    expect(passes(L('w1-9'), [{ type: 'battery', x: 3, y: 0, dir: 'v', value: 17 }])).toBe(false);
  });

  it('a real short on the AC source is still caught in time mode', () => {
    const s = play(L('w1-9'), [{ type: 'wire', x: 1, y: 0, dir: 'v' }]);
    expect(s.shortedEver).toBe(true);
  });

  it('swapping a part on a powered time level restarts the clock (RC τ measured on the new circuit)', () => {
    const l = L('w2-1');
    const s = new LevelSession(l);
    s.parts = build(l, l.wrong);
    s.setPower(true);
    s.runFor(2);
    expect(s.completed).toBe(false);
    const wrongId = s.parts.find((p) => p.type === 'resistor' && !p.fixed)!.id;
    s.remove(wrongId);
    const k = l.tray.findIndex((t) => t.value === 1000);
    s.tray[k] = 1;
    s.selectTray(k);
    s.tapEdge(1, 0, 'h');
    s.runFor(2);
    expect(s.scope!.crossT['Vc']).toBeGreaterThan(0.9);
    expect(s.scope!.crossT['Vc']).toBeLessThan(1.1);
    expect(s.completed).toBe(true);
  });

  it('RC: 1 kΩ × 1000 µF reaches 63 % at ≈ 1 s', () => {
    const s = play(L('w2-1'), L('w2-1').solution);
    const tau = s.scope!.crossT['Vc']!;
    expect(tau).toBeGreaterThan(0.9);
    expect(tau).toBeLessThan(1.1);
  });

  it('rectifier without a capacitor has huge ripple', () => {
    const s = play(L('w2-2'), []);
    const st = s.scope!.stats('Vout', 0.04);
    expect(st.max - st.min).toBeGreaterThan(10);
  });

  it('flyback without diode kills the MOSFET, reversed diode shorts or fails', () => {
    const l = L('w2-6');
    const none = play(l, []);
    expect(none.parts.find((p) => p.id === 'Q1')!.burned).toBe(true);
    expect(passes(l, [{ type: 'diode', x: 4, y: 0, dir: 'v', model: '1N4007' }])).toBe(false);
  });

  it('IRF540N at 3.3 V gate overheats, AO3400A stays cool', () => {
    const l = L('w2-5');
    const bad = play(l, []);
    expect(bad.burnedEver).toBe(true);
    const good = play(l, l.solution);
    expect(good.view!.readings.get('Q1')!.pAvg).toBeLessThan(0.2);
  });

  it('LDR divider output tracks the light', () => {
    const l = L('w2-7');
    const s = play(l, l.solution);
    const ctx = s.ctx();
    const at = (k: number) => ctx.simWith((ps) => ps.forEach((p) => p.type === 'ldr' && (p.knob = k))).nodeV(3, 1)!;
    expect(at(0)).toBeGreaterThan(at(0.5));
    expect(at(0.5)).toBeGreaterThan(at(1));
  });
});
