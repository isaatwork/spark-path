import type { Level, GoalLine, CheckCtx } from '../data/types';
import {
  simulate,
  simulateStep,
  SimMemory,
  edgeKey,
  occupied,
  fmt,
  partName,
  wattLabel,
  LED_SPEC,
  MODELS,
  type Dir,
  type Placed,
  type SimView,
  type BurnInfo,
} from '../sim/board';
import { ScopeData } from './scope';
import { bus, EV } from './events';

let nextId = 1;
const MAX_STEPS_PER_TICK = 400;

/** Solution unlocks after this many failed attempts... */
export const STUCK_FAILS = 3;
/** ...or after this long on the level (ms) */
export const STUCK_MS = 4 * 60e3;

/** One attempt at a level: the board state plus everything the UI needs. */
export class LevelSession {
  level: Level;
  parts: Placed[] = [];
  tray: number[] = [];
  selectedTray: number | null = null;
  selectedPart: string | null = null;
  powered = false;
  view: SimView | null = null;
  goals: GoalLine[] = [];
  prediction: { choice: number; correct: boolean } | null = null;
  burnedEver = false;
  shortedEver = false;
  lastShortAmps = 0;
  replacementsLeft = 0;
  wastedReplacement = false;
  completed = false;
  message: { text: string; kind: 'info' | 'warn' | 'good' } | null = null;

  /* time-domain */
  readonly timeMode: boolean;
  mem = new SimMemory();
  scope: ScopeData | null = null;
  speedMul = 1;
  offCount = 0;
  private okSince: number | null = null;
  private stepDebt = 0;

  /* help / stuck tracking */
  readonly quiet: boolean;
  /** failed tries: powered off without success, burns, shorts */
  fails = 0;
  openedAt = Date.now();
  hintUsed = false;
  /** player opened the solution (ghost shown) */
  solutionShown = false;
  /** player let the game build the solution */
  solutionUsed = false;

  constructor(level: Level, opts: { quiet?: boolean } = {}) {
    this.quiet = !!opts.quiet;
    this.level = level;
    this.timeMode = !!level.time;
    if (level.scope) this.scope = new ScopeData(level.scope.channels, level.scope.window, level.scope.thresholds);
    this.reset(true);
  }

  reset(initial = false) {
    this.parts = this.level.fixed.map((p) => ({ ...p }));
    this.tray = this.level.tray.map((t) => t.count);
    this.selectedTray = null;
    this.selectedPart = null;
    this.powered = false;
    this.view = null;
    this.replacementsLeft = this.level.repair?.replacements ?? 0;
    this.message = null;
    this.offCount = 0;
    this.mem.reset();
    this.scope?.reset();
    if (!initial) this.completed = false;
    this.update();
  }

  partAt(x: number, y: number, dir: Dir) {
    const k = edgeKey(x, y, dir);
    return this.parts.find((p) => occupied(p).includes(k));
  }

  getPart(id: string | null) {
    return id ? this.parts.find((p) => p.id === id) : undefined;
  }

  selectTray(i: number | null) {
    this.selectedTray = i !== null && this.tray[i] > 0 ? (this.selectedTray === i ? null : i) : null;
    if (this.selectedTray !== null) this.selectedPart = null;
    this.emit();
  }

  /** Board tap on an edge: place the selected tray part or select what is there. */
  tapEdge(x: number, y: number, dir: Dir): 'placed' | 'selected' | 'toggled' | 'blocked' | 'none' {
    const existing = this.partAt(x, y, dir);
    if (this.selectedTray !== null) {
      if (existing && existing.fixed) {
        this.flash('That spot is taken by a locked part. Pick an empty slot.', 'warn');
        this.emit();
        return 'blocked';
      }
      if (existing) this.returnToTray(existing);
      const t = this.level.tray[this.selectedTray];
      const p: Placed = {
        id: `p${nextId++}`,
        type: t.type,
        x,
        y,
        dir,
        value: t.value,
        watt: t.watt,
        color: t.color,
        model: t.model,
        closed: t.type === 'switch' ? false : undefined,
        knob: t.type === 'ldr' || t.type === 'pot' ? 0.5 : undefined,
        tray: this.selectedTray,
      };
      this.parts.push(p);
      this.tray[this.selectedTray]--;
      if (this.tray[this.selectedTray] <= 0) this.selectedTray = null;
      this.selectedPart = p.id;
      this.freshRun();
      this.update();
      this.fire(EV.placed, p);
      return 'placed';
    }
    if (existing) {
      // GPIO pins toggle on every tap (it is the "button" of the level)
      if (existing.type === 'gpio') {
        this.selectedPart = existing.id;
        this.toggle(existing.id);
        return 'toggled';
      }
      // switches flip on every tap, like a real one (no hidden select-first step)
      if (existing.type === 'switch') {
        this.selectedPart = existing.id;
        this.toggle(existing.id);
        return 'toggled';
      }
      this.selectedPart = existing.id;
      this.emit();
      return 'selected';
    }
    this.selectedPart = null;
    this.emit();
    return 'none';
  }

  private returnToTray(p: Placed) {
    this.parts = this.parts.filter((q) => q !== p);
    if (p.tray !== undefined) this.tray[p.tray]++;
    this.mem.capV.delete(p.id);
    this.mem.indI.delete(p.id);
  }

  remove(id: string) {
    const p = this.getPart(id);
    if (!p || p.fixed) return;
    this.returnToTray(p);
    this.selectedPart = null;
    this.freshRun();
    this.update();
  }

  flip(id: string) {
    const p = this.getPart(id);
    if (!p || p.fixed) return;
    p.flip = !p.flip;
    this.freshRun();
    this.update();
  }

  toggle(id: string) {
    const p = this.getPart(id);
    if (!p) return;
    if (p.type === 'switch') p.closed = !p.closed;
    else if (p.type === 'gpio') {
      if (p.high && this.powered) this.offCount++;
      p.high = !p.high;
    } else return;
    this.update();
  }

  setKnob(id: string, v: number) {
    const p = this.getPart(id);
    if (!p) return;
    p.knob = Math.min(1, Math.max(0, v));
    this.update();
  }

  setModel(id: string, model: string) {
    const p = this.getPart(id);
    if (!p || !p.models?.includes(model)) return;
    p.model = model;
    p.burned = false;
    p.failShort = false;
    this.flash(`Swapped in a fresh ${model}.`, 'good');
    this.freshRun();
    this.update();
  }

  /** Repair levels: swap a fixed part for a fresh one. */
  replace(id: string) {
    const p = this.getPart(id);
    if (!p || !this.level.repair || this.replacementsLeft <= 0) return;
    this.replacementsLeft--;
    if (!p.fault && !p.burned) {
      this.wastedReplacement = true;
      this.flash('Replaced a part that was fine. Measure first, it saves spares!', 'warn');
    } else this.flash('Fresh part soldered in.', 'good');
    p.fault = undefined;
    p.burned = false;
    p.failShort = false;
    this.freshRun();
    this.update();
  }

  /** Time levels: a board edit while powered restarts the clock, so goals like τ are measured on the new circuit. */
  private freshRun() {
    if (!this.timeMode || !this.powered) return;
    this.mem.reset();
    this.scope?.reset();
    this.okSince = null;
    this.offCount = 0;
  }

  /** Stuck = enough failed tries, a long time on the level, or a hint plus failures. */
  stuckReady(now = Date.now()) {
    return this.fails >= STUCK_FAILS || now - this.openedAt >= STUCK_MS || (this.hintUsed && this.fails >= 2);
  }

  /** What is still needed before the solution unlocks (for the button label). */
  stuckProgress(now = Date.now()) {
    return { tries: Math.max(0, STUCK_FAILS - this.fails), ms: Math.max(0, STUCK_MS - (now - this.openedAt)) };
  }

  /** Fresh board with the level's solution built on it (power is left off). */
  applySolution() {
    this.reset();
    for (const sp of this.level.solution) {
      const np: Placed = { ...sp, id: `p${nextId++}` } as Placed;
      const keys = occupied(np);
      const fixedSame = this.parts.find((q) => q.fixed && q.type === np.type && occupied(q).some((k) => keys.includes(k)));
      if (fixedSame) {
        // model swap / repair: change the locked part in place
        if (np.model) fixedSame.model = np.model;
        if (np.flip !== undefined) fixedSame.flip = np.flip;
        if (np.closed !== undefined) fixedSame.closed = np.closed;
        if (np.value !== undefined) fixedSame.value = np.value;
        fixedSame.fault = undefined;
        fixedSame.burned = false;
        fixedSame.failShort = false;
        continue;
      }
      const ti = this.level.tray.findIndex(
        (t, k) => this.tray[k] > 0 && t.type === np.type && (t.value === undefined || t.value === np.value) && (t.watt === undefined || t.watt === np.watt),
      );
      if (ti >= 0) {
        this.tray[ti]--;
        np.tray = ti;
      }
      if ((np.type === 'ldr' || np.type === 'pot') && np.knob === undefined) np.knob = 0.5;
      this.parts.push(np);
    }
    this.solutionUsed = true;
    this.solutionShown = true;
    this.flash('Solution built. Press ⚡ POWER ON and watch why it works.', 'good');
    this.update();
  }

  setPower(on: boolean) {
    if (!on && this.powered && !this.completed) this.fails++;
    this.powered = on;
    if (on) {
      this.message = null;
      // reproducible start: discharged caps, no coil current, fresh scope
      this.mem.reset();
      this.scope?.reset();
      this.okSince = null;
      this.offCount = 0;
    }
    this.update();
  }

  flash(text: string, kind: 'info' | 'warn' | 'good' = 'info') {
    this.message = { text, kind };
  }

  ctx(): CheckCtx {
    return {
      t: this.mem.t,
      scope: this.scope,
      offCount: this.offCount,
      simWith: (mutate) => {
        const copy = this.parts.map((p) => ({ ...p }));
        mutate(copy);
        return simulate(copy);
      },
    };
  }

  /* ---------- simulation ---------- */

  private burnMessage(list: BurnInfo[]) {
    return list
      .map((b) => {
        const p = this.getPart(b.id)!;
        const name = partName(p);
        if (p.type === 'led') return `💥 ${name} burned out: ${fmt(b.i, 'A')} tried to flow, max is ${fmt(LED_SPEC[p.color ?? 'red'].imax, 'A')}.`;
        if (p.type === 'resistor') return `💥 ${name} burned out: it had to turn ${fmt(b.p, 'W')} into heat, but it is rated ${wattLabel(p.watt ?? 0.25)} (P = V × I).`;
        if (p.type === 'gpio') return `💥 GPIO pin damaged: it had to source ${fmt(Math.abs(b.i), 'A')}. ESP32 pins survive ~40 mA max; design for ≤ 20 mA.`;
        if ((p.type === 'nmos' || p.type === 'npn') && b.reason === 'voltage')
          return `💥 ${name} destroyed by a voltage spike: the drain shot past its ${MODELS[p.model ?? '']?.vmax ?? '?'} V rating (heading for ${fmt(Math.abs(b.v), 'V')}). It failed SHORT, so the load is now stuck ON.`;
        if (p.type === 'nmos' || p.type === 'npn')
          return `💥 ${name} overheated: ${fmt(b.p, 'W')} of heat, max ≈ ${MODELS[p.model ?? '']?.pmax ?? '?'} W without a heatsink. It failed SHORT, so the load is now stuck ON.`;
        if (p.type === 'capacitor') return `💥 ${name} popped: ${fmt(Math.abs(b.v), 'V')} across a 25 V capacitor.`;
        return `💥 ${name} burned out: ${fmt(b.p, 'W')} is far above its rating.`;
      })
      .join(' ');
  }

  private handle(v: SimView) {
    if (v.newlyBurned.length) {
      this.burnedEver = true;
      this.fails++;
      if (this.timeMode) this.scope?.trigger(v.t);
      const removable = v.newlyBurned.some((id) => !this.getPart(id)?.fixed);
      const fixedSemi = v.newlyBurned.some((id) => {
        const p = this.getPart(id);
        return p?.fixed && p.models?.length;
      });
      this.flash(
        `${this.burnMessage(v.burnInfo)}${removable ? ' Select it → Remove to get a fresh one.' : fixedSemi ? ' Pick a model in the inspector to solder in a fresh one.' : ' Press Reset to try again.'}`,
        'warn',
      );
      this.fire(EV.burned, v.newlyBurned);
    }
    if (v.shorted) {
      this.shortedEver = true;
      this.fails++;
      this.lastShortAmps = Math.abs(v.batteryCurrent);
      this.powered = false;
      this.view = null;
      this.flash(
        `SHORT CIRCUIT! ${this.lastShortAmps.toFixed(0)} A tried to flow through a path with almost no resistance. Power was cut. A real battery would get hot fast.`,
        'warn',
      );
      this.fire(EV.shorted, this.lastShortAmps);
      return false;
    }
    return true;
  }

  private record(v: SimView) {
    if (!this.scope) return;
    const vals = this.scope.defs.map((d) => {
      if (d.part) return v.readings.get(d.part)?.i ?? 0;
      return v.nodeV(d.x!, d.y!) ?? 0;
    });
    this.scope.push(v.t, vals);
  }

  private stepOnce(): boolean {
    const dt = this.level.time!.dt;
    const v = simulateStep(this.parts, this.mem, dt);
    this.view = v;
    this.record(v);
    return this.handle(v);
  }

  /** Called on topology/state changes. */
  update() {
    if (this.powered) {
      if (this.timeMode) this.stepOnce();
      else {
        const v = simulate(this.parts);
        this.view = v;
        this.handle(v);
      }
    } else this.view = null;
    this.evaluate();
    this.emit();
  }

  /** Advance the time-domain simulation by `realDt` seconds of wall-clock time. */
  tick(realDt: number) {
    if (!this.timeMode || !this.powered) return;
    const { dt, speed } = this.level.time!;
    this.stepDebt += (realDt * speed * this.speedMul) / dt;
    let n = Math.floor(this.stepDebt);
    this.stepDebt -= n;
    n = Math.min(n, MAX_STEPS_PER_TICK);
    let burnedOrShort = false;
    for (let k = 0; k < n && this.powered; k++) {
      const before = this.burnedEver;
      if (!this.stepOnce() || this.burnedEver !== before) burnedOrShort = true;
    }
    this.evaluate();
    if (burnedOrShort) this.emit();
    this.fire(EV.tick, this);
  }

  /** Run the simulation headless for `simSeconds` (tests). */
  runFor(simSeconds: number, script: { at: number; toggle: string }[] = []) {
    const { dt } = this.level.time ?? { dt: 0.01 };
    const pending = [...script].sort((a, b) => a.at - b.at);
    const steps = Math.ceil(simSeconds / dt);
    for (let k = 0; k < steps && this.powered; k++) {
      while (pending.length && pending[0].at <= this.mem.t) this.toggle(pending.shift()!.toggle);
      if (this.timeMode) this.stepOnce();
      this.evaluate();
    }
  }

  private evaluate() {
    if (this.view) this.goals = this.level.check(this.view, this.ctx());
    else this.goals = this.level.goals.map((text) => ({ text, ok: false }));
    const allOk = !!this.view && this.goals.length > 0 && this.goals.every((g) => g.ok);
    if (!allOk) {
      this.okSince = null;
      return;
    }
    if (this.timeMode) {
      if (this.okSince === null) this.okSince = this.mem.t;
      if (this.mem.t - this.okSince < this.level.time!.hold) return;
    }
    if (!this.completed) {
      this.completed = true;
      this.fire(EV.levelComplete, this);
    }
  }

  stars(): [boolean, boolean, boolean] {
    return [this.completed, !!this.prediction?.correct, !this.burnedEver && !this.shortedEver && !this.wastedReplacement && !this.solutionUsed];
  }

  emit() {
    this.fire(EV.sessionChanged, this);
  }

  private fire(name: string, payload?: unknown) {
    if (!this.quiet) bus.emit(name, payload);
  }
}
