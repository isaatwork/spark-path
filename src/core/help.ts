import type { Level } from '../data/types';
import { occupied, partName, type Placed } from '../sim/board';
import { LevelSession } from './session';

/** Human steps for a level's solution (the "answer"). */
export function solutionSteps(level: Level): string[] {
  const steps: string[] = [];
  for (const sp of level.solution) {
    const keys = occupied({ ...sp, id: 'x' } as Placed);
    const fixed = level.fixed.find((q) => q.type === sp.type && occupied(q).some((k) => keys.includes(k)));
    if (fixed && sp.model && sp.model !== fixed.model) {
      steps.push(`Select the ${partName(fixed)} on the board and change its part number to <b>${sp.model}</b>.`);
      continue;
    }
    if (fixed) {
      steps.push(`Replace the faulty <b>${partName(fixed)}</b> on the highlighted spot (select it → 🔧 Replace part).`);
      continue;
    }
    let t = `Place <b>${partName(sp)}</b> on the highlighted slot`;
    if (sp.flip) t += `, then select it and press <b>⇄ Flip</b> (${sp.type === 'diode' || sp.type === 'zener' ? 'the band, the cathode, must point to +' : 'its + side must face the other way'})`;
    if (sp.type === 'switch' && sp.closed) t += ', then tap it so it shows <b>ON</b>';
    if (sp.type === 'ldr') t += ' (then drag its light slider to test)';
    steps.push(t + '.');
  }
  if (level.script?.length) {
    const n = level.script.filter((_, k) => k % 2 === 1).length;
    steps.push(`Press <b>⚡ POWER ON</b>, then tap the GPIO pin to switch it ON and OFF ${n} times (wait for the coil to pull in each time).`);
  } else if (level.time) steps.push('Press <b>⚡ POWER ON</b> and let the simulation run for a moment; watch the scope.');
  else steps.push('Press <b>⚡ POWER ON</b>.');
  return steps;
}

export interface WrongStory {
  /** what the wrong build is, e.g. "Resistor 2.2kΩ ¼W" */
  build: string;
  /** goals it misses, plus any smoke message */
  fails: string[];
}

/** Run the level's typical wrong build headless and report what goes wrong. */
export function explainWrong(level: Level): WrongStory | null {
  const parts = level.wrong.length ? level.wrong : null;
  const s = new LevelSession(level, { quiet: true });
  const placed: Placed[] = s.parts;
  (parts ?? []).forEach((sp, k) => {
    const np = { ...sp, id: `w${k}` } as Placed;
    const keys = occupied(np);
    const at = placed.findIndex((q) => occupied(q).some((e) => keys.includes(e)));
    if (at >= 0) {
      np.id = placed[at].id;
      np.fixed = placed[at].fixed;
      np.models = placed[at].models;
      placed.splice(at, 1);
    }
    placed.push(np);
  });
  s.setPower(true);
  if (level.time) s.runFor(level.runFor ?? 1, level.script ?? []);
  if (s.completed) return null;
  const fails = s.goals.filter((g) => !g.ok).map((g) => g.text);
  if (s.message?.kind === 'warn') fails.unshift(s.message.text);
  const build = parts ? parts.map((p) => partName(p) + (p.flip ? ' (flipped)' : '') + (p.type === 'switch' ? (p.closed ? ' ON' : ' left OFF') : '')).join(' + ') : 'Leaving the board as it is';
  return { build, fails };
}
