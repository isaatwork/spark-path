import { BOX_INTERVALS, MAX_BOX, SAVE_KEY } from './constants';

export interface LevelProgress {
  done: boolean;
  /** [goal met, prediction right, clean run] — best ever */
  stars: [boolean, boolean, boolean];
}

export interface CardState {
  box: number;
  due: number;
}

export interface Save {
  levels: Record<string, LevelProgress>;
  srs: Record<string, CardState>;
  muted: boolean;
  reviews: number;
}

function blank(): Save {
  return { levels: {}, srs: {}, muted: false, reviews: 0 };
}

function load(): Save {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return blank();
    return { ...blank(), ...JSON.parse(raw) };
  } catch {
    return blank();
  }
}

export const save: Save = load();

export function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    /* storage full or blocked: game still works this session */
  }
}

export function recordLevel(id: string, stars: [boolean, boolean, boolean]) {
  const prev = save.levels[id];
  const best: [boolean, boolean, boolean] = prev ? [prev.stars[0] || stars[0], prev.stars[1] || stars[1], prev.stars[2] || stars[2]] : stars;
  save.levels[id] = { done: true, stars: best };
  persist();
}

export function starCount(id: string) {
  return save.levels[id]?.stars.filter(Boolean).length ?? 0;
}

/* ---------- Spaced repetition (Leitner boxes) ---------- */

export function addCards(ids: string[], now = Date.now()) {
  ids.forEach((id) => {
    if (!save.srs[id]) save.srs[id] = { box: 1, due: now };
  });
  persist();
}

export function dueCards(now = Date.now()): string[] {
  return Object.entries(save.srs)
    .filter(([, s]) => s.due <= now)
    .sort((a, b) => a[1].box - b[1].box || a[1].due - b[1].due)
    .map(([id]) => id);
}

export function answerCard(id: string, correct: boolean, now = Date.now()) {
  const s = save.srs[id];
  if (!s) return;
  s.box = correct ? Math.min(MAX_BOX, s.box + 1) : 1;
  // a wrong answer comes back in 10 minutes, right answers wait longer each box
  s.due = now + (correct ? BOX_INTERVALS[s.box] : BOX_INTERVALS[1]);
  persist();
}

/** 0..1, how "charged" (well-remembered) the deck is */
export function deckCharge(): number {
  const all = Object.values(save.srs);
  if (!all.length) return 0;
  return all.reduce((s, c) => s + c.box, 0) / (all.length * MAX_BOX);
}

export function nextDueIn(now = Date.now()): number | null {
  const all = Object.values(save.srs);
  if (!all.length) return null;
  return Math.max(0, Math.min(...all.map((c) => c.due)) - now);
}
