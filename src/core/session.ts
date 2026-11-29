import type { Level, GoalLine } from '../data/levels';
import { simulate, edgeKey, fmt, partName, wattLabel, LED_SPEC, type Dir, type Placed, type SimView } from '../sim/board';
import { bus, EV } from './events';

let nextId = 1;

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

  constructor(level: Level) {
    this.level = level;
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
    if (!initial) this.completed = false;
    this.update();
  }

  partAt(x: number, y: number, dir: Dir) {
    const k = edgeKey(x, y, dir);
    return this.parts.find((p) => edgeKey(p.x, p.y, p.dir) === k);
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
        this.flash('That spot is locked. Pick an empty slot.', 'warn');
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
        closed: t.type === 'switch' ? false : undefined,
        tray: this.selectedTray,
      };
      this.parts.push(p);
      this.tray[this.selectedTray]--;
      if (this.tray[this.selectedTray] <= 0) this.selectedTray = null;
      this.selectedPart = p.id;
      this.update();
      bus.emit(EV.placed, p);
      return 'placed';
    }
    if (existing) {
      if (existing.type === 'switch' && this.selectedPart === existing.id) {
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
  }

  remove(id: string) {
    const p = this.getPart(id);
    if (!p || p.fixed) return;
    this.returnToTray(p);
    this.selectedPart = null;
    this.update();
  }

  flip(id: string) {
    const p = this.getPart(id);
    if (!p || p.fixed) return;
    p.flip = !p.flip;
    this.update();
  }

  toggle(id: string) {
    const p = this.getPart(id);
    if (!p || p.type !== 'switch') return;
    p.closed = !p.closed;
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
    this.update();
  }

  setPower(on: boolean) {
    this.powered = on;
    if (on) this.message = null;
    this.update();
  }

  flash(text: string, kind: 'info' | 'warn' | 'good' = 'info') {
    this.message = { text, kind };
  }

  update() {
    if (this.powered) {
      const v = simulate(this.parts);
      this.view = v;
      if (v.newlyBurned.length) {
        this.burnedEver = true;
        const lines = v.burnInfo.map((b) => {
          const p = this.getPart(b.id)!;
          if (p.type === 'led')
            return `💥 ${partName(p)} burned out: ${fmt(b.i, 'A')} tried to flow, max is ${fmt(LED_SPEC[p.color ?? 'red'].imax, 'A')}. Something must limit the current.`;
          if (p.type === 'resistor')
            return `💥 ${partName(p)} burned out: it had to turn ${fmt(b.p, 'W')} into heat, but it is rated ${wattLabel(p.watt ?? 0.25)} (P = V × I).`;
          return `💥 ${partName(p)} burned out: ${fmt(b.p, 'W')} is far above its rating.`;
        });
        this.flash(`${lines.join(' ')} Select it → Remove to get a fresh one.`, 'warn');
        bus.emit(EV.burned, v.newlyBurned);
      }
      if (v.shorted) {
        this.shortedEver = true;
        this.lastShortAmps = Math.abs(v.batteryCurrent);
        this.powered = false;
        this.view = null;
        this.flash(
          `SHORT CIRCUIT! ${this.lastShortAmps.toFixed(0)} A tried to flow through a path with almost no resistance. Power was cut. A real battery would get hot fast.`,
          'warn',
        );
        bus.emit(EV.shorted, this.lastShortAmps);
      }
    } else this.view = null;

    if (this.view) this.goals = this.level.check(this.view);
    else this.goals = this.level.goals.map((text) => ({ text, ok: false }));

    const allOk = !!this.view && this.goals.length > 0 && this.goals.every((g) => g.ok);
    if (allOk && !this.completed) {
      this.completed = true;
      bus.emit(EV.levelComplete, this);
    }
    this.emit();
  }

  stars(): [boolean, boolean, boolean] {
    return [this.completed, !!this.prediction?.correct, !this.burnedEver && !this.shortedEver && !this.wastedReplacement];
  }

  emit() {
    bus.emit(EV.sessionChanged, this);
  }
}
