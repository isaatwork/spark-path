import { describe, it, expect } from 'vitest';
import { LEVELS } from '../src/data/levels';
import { LevelSession, STUCK_FAILS } from '../src/core/session';
import { solutionSteps, explainWrong } from '../src/core/help';

describe('"Build it for me" solves every level', () => {
  for (const level of LEVELS) {
    it(`${level.id} ${level.title}`, () => {
      const s = new LevelSession(level, { quiet: true });
      s.applySolution();
      s.setPower(true);
      if (level.time) s.runFor(level.runFor ?? 1, level.script ?? []);
      expect(s.goals.filter((g) => !g.ok).map((g) => g.text)).toEqual([]);
      expect(s.completed).toBe(true);
      expect(s.stars()[2]).toBe(false); // built for you: no clean-run star
    });
    it(`${level.id}: has answer steps and an explanation`, () => {
      expect(solutionSteps(level).length).toBeGreaterThan(1);
      expect(level.explain.length).toBeGreaterThan(40);
    });
    if (level.wrong.length) {
      it(`${level.id}: the common mistake is explained with what fails`, () => {
        const w = explainWrong(level);
        expect(w).not.toBeNull();
        expect(w!.fails.length).toBeGreaterThan(0);
      });
    }
  }
});

describe('stuck detection', () => {
  it('unlocks after failed tries, not before', () => {
    const s = new LevelSession(LEVELS[1], { quiet: true });
    expect(s.stuckReady()).toBe(false);
    for (let k = 0; k < STUCK_FAILS; k++) {
      s.setPower(true);
      s.setPower(false);
    }
    expect(s.stuckReady()).toBe(true);
  });
  it('unlocks after enough time on the level', () => {
    const s = new LevelSession(LEVELS[1], { quiet: true });
    expect(s.stuckReady(s.openedAt + 5 * 60e3)).toBe(true);
  });
  it('applySolution works after the player made a mess (burned parts, wrong parts)', () => {
    const l = LEVELS.find((x) => x.id === 'w1-7')!;
    const s = new LevelSession(l, { quiet: true });
    s.selectTray(l.tray.findIndex((t) => t.type === 'wire'));
    s.tapEdge(1, 0, 'h');
    s.setPower(true);
    s.setPower(false);
    s.applySolution();
    s.setPower(true);
    expect(s.completed).toBe(true);
  });
});
