import { fmt, type Placed, type SimView, type Reading, type PartType, type LedColor } from '../sim/board';
import type { ScopeData, ChannelDef } from '../core/scope';

export interface GoalLine {
  text: string;
  ok: boolean;
}

export interface TrayItem {
  type: PartType;
  count: number;
  value?: number;
  watt?: number;
  color?: LedColor;
  model?: string;
}

export interface Card {
  id: string;
  q: string;
  options: string[];
  answer: number;
  why: string;
}

/** Extra context for goal checks (time levels, scenario checks). */
export interface CheckCtx {
  /** simulated seconds since power-on (0 in DC levels) */
  t: number;
  scope: ScopeData | null;
  /** how often a GPIO went HIGH -> LOW while powered */
  offCount: number;
  /** DC-solve a copy of the board after `mutate` (e.g. dark vs bright LDR); burns are not kept */
  simWith: (mutate: (parts: Placed[]) => void) => SimView;
}

export interface Level {
  id: string;
  world: number;
  num: number;
  title: string;
  concept: string;
  /** mission text (HTML allowed) */
  intro: string;
  /** one-line "law" to remember, shown big */
  law: string;
  cols: number;
  rows: number;
  fixed: Placed[];
  tray: TrayItem[];
  goals: string[];
  check: (v: SimView, ctx: CheckCtx) => GoalLine[];
  predict: { q: string; options: string[]; answer: number; why: string };
  explain: string;
  bench: { title: string; text: string; parts: string[] };
  hint: string;
  cards: Card[];
  /** named probe points shown on the board */
  probes?: { x: number; y: number; label: string }[];
  /** repair level: fixed parts can be inspected and replaced */
  repair?: { replacements: number };
  /** time-domain level: fixed step dt (s), speed (sim s per real s), goals must hold `hold` sim seconds */
  time?: { dt: number; speed: number; hold: number };
  /** oscilloscope channels; window in sim seconds; thresholds for crossing-time capture */
  scope?: { channels: ChannelDef[]; window: number; thresholds?: Record<string, number>; note?: string };
  /** for tests: parts that solve the level (added to fixed) */
  solution: Omit<Placed, 'id'>[];
  /** for tests: a build that must NOT pass */
  wrong: Omit<Placed, 'id'>[];
  /** for tests: actions during the run (time levels), e.g. toggle a GPIO at t */
  script?: { at: number; toggle: string }[];
  /** for tests: sim seconds to run before checking */
  runFor?: number;
}

/* ---------- helpers ---------- */
export const all = (v: SimView, t: PartType): Reading[] => [...v.readings.values()].filter((r) => r.part.type === t);
export const anyBurned = (v: SimView) => [...v.readings.values()].some((r) => r.part.burned);
export const mA = (a: number) => fmt(a, 'A');
export const inRange = (x: number, lo: number, hi: number) => x >= lo && x <= hi;

let uid = 0;
export const F = (p: Omit<Placed, 'id' | 'fixed'>, id?: string): Placed => ({ id: id ?? `f${uid++}`, fixed: true, ...p });
export const wire = (x: number, y: number, dir: 'h' | 'v') => F({ type: 'wire', x, y, dir });
export const bat = (x: number, y: number, value: number, label: string) => F({ type: 'battery', x, y, dir: 'v', value, label }, 'BAT');

export const noBurnLine = (v: SimView): GoalLine => ({ text: 'Nothing burned out', ok: !anyBurned(v) });
