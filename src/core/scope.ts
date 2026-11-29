/** Oscilloscope recorder: fixed-capacity ring of samples per channel (sim time). */
export interface ChannelDef {
  label: string;
  /** node probe (voltage to ground) */
  x?: number;
  y?: number;
  /** or the current through a part, in amps */
  part?: string;
  color: string;
  unit?: 'V' | 'A';
}

export interface Stats {
  now: number;
  min: number;
  max: number;
  avg: number;
  rms: number;
}

export class ScopeData {
  defs: ChannelDef[];
  window: number;
  private cap = 600;
  t: number[] = [];
  ch: number[][];
  /** first time each channel crossed its tracked threshold */
  crossT: Record<string, number | null> = {};
  private lastT = -Infinity;
  /** peak-detect: the most extreme value per channel since the last stored sample */
  private pend: (number | null)[] = [];
  /** single-shot trigger: stop recording after this sim time (frozen display) */
  frozenAt: number | null = null;
  private stopAt = Infinity;
  private thresholds: Record<string, number>;

  constructor(defs: ChannelDef[], window: number, thresholds: Record<string, number> = {}) {
    this.defs = defs;
    this.window = window;
    this.ch = defs.map(() => []);
    this.thresholds = thresholds;
    defs.forEach((d) => (this.crossT[d.label] = null));
  }

  reset() {
    this.t = [];
    this.ch = this.defs.map(() => []);
    this.lastT = -Infinity;
    this.pend = [];
    this.frozenAt = null;
    this.stopAt = Infinity;
    this.defs.forEach((d) => (this.crossT[d.label] = null));
  }

  /** Freeze the trace a little after `t` so an event (a spike, a burn) stays on screen. */
  trigger(t: number) {
    if (this.frozenAt !== null) return;
    this.frozenAt = t;
    this.stopAt = t + this.window * 0.3;
  }

  push(t: number, values: number[]) {
    values.forEach((v, k) => {
      const lbl = this.defs[k].label;
      const th = this.thresholds[lbl];
      if (th !== undefined && this.crossT[lbl] === null && v >= th) this.crossT[lbl] = t;
    });
    if (t > this.stopAt) return;
    values.forEach((v, k) => {
      const p = this.pend[k];
      if (p === null || p === undefined || Math.abs(v) > Math.abs(p)) this.pend[k] = v;
    });
    if (t - this.lastT < this.window / this.cap) return;
    this.lastT = t;
    this.t.push(t);
    this.pend.forEach((v, k) => this.ch[k].push(v ?? values[k]));
    this.pend = values.map(() => null);
    if (this.t.length > this.cap * 1.2) {
      const cut = this.t.length - this.cap;
      this.t.splice(0, cut);
      this.ch.forEach((c) => c.splice(0, cut));
    }
  }

  /** stats over the last `span` seconds (default: the whole window) */
  stats(label: string, span = this.window): Stats {
    const k = this.defs.findIndex((d) => d.label === label);
    const c = k >= 0 ? this.ch[k] : [];
    if (!c.length) return { now: 0, min: 0, max: 0, avg: 0, rms: 0 };
    const tEnd = this.t[this.t.length - 1];
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let sq = 0;
    let n = 0;
    for (let j = c.length - 1; j >= 0 && tEnd - this.t[j] <= span; j--) {
      const v = c[j];
      min = Math.min(min, v);
      max = Math.max(max, v);
      sum += v;
      sq += v * v;
      n++;
    }
    return { now: c[c.length - 1], min, max, avg: sum / n, rms: Math.sqrt(sq / n) };
  }

  /** seconds of data recorded */
  span() {
    return this.t.length ? this.t[this.t.length - 1] - this.t[0] : 0;
  }
}
