import Phaser from 'phaser';
import { CELL, MARGIN, COLORS } from '../core/constants';
import { bus, EV } from '../core/events';
import type { LevelSession } from '../core/session';
import { LED_SPEC, MODELS, fmt, ohms, farads, terminals, pins, wattLabel, isThreePin, hiddenPoints, type Dir, type Placed } from '../sim/board';
import { drawPart, drawThreePin, makeTextures } from './draw';

export function boardSize(cols: number, rows: number) {
  return { w: (cols - 1) * CELL + MARGIN * 2, h: (rows - 1) * CELL + MARGIN * 2 };
}

const pt = (x: number, y: number) => ({ x: MARGIN + x * CELL, y: MARGIN + y * CELL });

export class BoardScene extends Phaser.Scene {
  session: LevelSession | null = null;
  private bg!: Phaser.GameObjects.Graphics;
  private slots!: Phaser.GameObjects.Graphics;
  private partLayer!: Phaser.GameObjects.Container;
  private flow!: Phaser.GameObjects.Graphics;
  private glow!: Phaser.GameObjects.Graphics;
  private zones: Phaser.GameObjects.Zone[] = [];
  private hover: { x: number; y: number; dir: Dir } | null = null;
  private smoke!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private t = 0;
  private ghosts: Phaser.GameObjects.Container[] = [];
  private probeTexts: { t: Phaser.GameObjects.Text; x: number; y: number; label: string; last: string }[] = [];
  private offs: (() => void)[] = [];

  constructor() {
    super('board');
  }

  create() {
    makeTextures(this);
    this.bg = this.add.graphics();
    this.slots = this.add.graphics();
    this.glow = this.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    this.partLayer = this.add.container(0, 0);
    this.flow = this.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    this.smoke = this.add.particles(0, 0, 'dot', {
      speed: { min: 8, max: 30 },
      angle: { min: 240, max: 300 },
      scale: { start: 1.2, end: 4 },
      alpha: { start: 0.55, end: 0 },
      tint: [0x555555, 0x333333, 0x777777],
      lifespan: 1800,
      gravityY: -25,
      emitting: false,
    });
    this.sparks = this.add.particles(0, 0, 'spark', {
      speed: { min: 80, max: 320 },
      scale: { start: 1, end: 0 },
      lifespan: { min: 200, max: 600 },
      tint: [0xffe36b, 0xffffff, 0xffb020],
      blendMode: Phaser.BlendModes.ADD,
      gravityY: 300,
      emitting: false,
    });

    this.offs.push(
      bus.on(EV.sessionChanged, () => this.rebuild()),
      bus.on(EV.burned, (ids: string[]) => ids.forEach((id) => this.burnFx(id))),
      bus.on(EV.shorted, () => this.shortFx()),
      bus.on(EV.placed, (p: Placed) => this.placeFx(p)),
      bus.on(EV.levelComplete, () => this.winFx()),
    );
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.offs.forEach((f) => f()));
    this.input.on('pointerout', () => {
      this.hover = null;
      this.drawSlots();
    });
    if (this.session) this.loadSession(this.session);
  }

  loadSession(s: LevelSession) {
    this.session = s;
    if (!this.bg) return; // create() will call back
    const { w, h } = boardSize(s.level.cols, s.level.rows);
    this.cameras.main.setSize(w, h);
    this.drawBackground(w, h);
    this.buildZones();
    this.rebuild();
  }

  private edges() {
    const s = this.session!;
    const out: { x: number; y: number; dir: Dir }[] = [];
    for (let y = 0; y < s.level.rows; y++)
      for (let x = 0; x < s.level.cols; x++) {
        if (x < s.level.cols - 1) out.push({ x, y, dir: 'h' });
        if (y < s.level.rows - 1) out.push({ x, y, dir: 'v' });
      }
    return out;
  }

  private drawBackground(w: number, h: number) {
    const g = this.bg;
    g.clear();
    g.fillStyle(COLORS.board, 1);
    g.fillRoundedRect(4, 4, w - 8, h - 8, 22);
    g.lineStyle(2, COLORS.boardEdge, 1);
    g.strokeRoundedRect(4, 4, w - 8, h - 8, 22);
    // fine dot matrix
    g.fillStyle(COLORS.grid, 1);
    for (let x = 26; x < w - 20; x += 26) for (let y = 26; y < h - 20; y += 26) g.fillCircle(x, y, 1.3);
    // mounting holes
    [
      [22, 22],
      [w - 22, 22],
      [22, h - 22],
      [w - 22, h - 22],
    ].forEach(([x, y]) => {
      g.lineStyle(3, COLORS.pad, 0.6);
      g.strokeCircle(x, y, 8);
      g.fillStyle(0x000000, 1);
      g.fillCircle(x, y, 5);
    });
    // silkscreen
    this.children.getAll().filter((o) => o.getData && o.getData('silk')).forEach((o) => o.destroy());
    const silk = this.add
      .text(w - 40, h - 14, `SPARK PATH · ${this.session!.level.id.toUpperCase()} · REV A`, {
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: '11px',
        color: '#2b6b5a',
      })
      .setOrigin(1, 1)
      .setData('silk', true);
    this.children.sendToBack(silk);
    this.children.sendToBack(this.bg);
  }

  private buildZones() {
    this.zones.forEach((z) => z.destroy());
    this.zones = [];
    for (const e of this.edges()) {
      const a = pt(e.x, e.y);
      const cx = e.dir === 'h' ? a.x + CELL / 2 : a.x;
      const cy = e.dir === 'h' ? a.y : a.y + CELL / 2;
      const zw = e.dir === 'h' ? CELL * 0.78 : 52;
      const zh = e.dir === 'h' ? 52 : CELL * 0.78;
      const z = this.add.zone(cx, cy, zw, zh).setInteractive({ useHandCursor: true });
      z.on('pointerdown', () => bus.emit(EV.edgeTapped, e));
      z.on('pointerover', () => {
        this.hover = e;
        this.drawSlots();
      });
      this.zones.push(z);
    }
  }

  private drawSlots() {
    const s = this.session;
    if (!s) return;
    const g = this.slots;
    g.clear();
    const placing = s.selectedTray !== null;
    for (const e of this.edges()) {
      if (s.partAt(e.x, e.y, e.dir)) continue;
      const a = pt(e.x, e.y);
      const b = e.dir === 'h' ? pt(e.x + 1, e.y) : pt(e.x, e.y + 1);
      const isHover = this.hover && this.hover.x === e.x && this.hover.y === e.y && this.hover.dir === e.dir;
      const alpha = placing ? (isHover ? 0.95 : 0.45) : 0.16;
      g.lineStyle(isHover && placing ? 4 : 2, COLORS.slot, alpha);
      const n = 9;
      for (let k = 0; k < n; k++) {
        const t0 = (k + 0.25) / n;
        const t1 = (k + 0.7) / n;
        g.lineBetween(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0, a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1);
      }
    }
    // pads (not under a transistor body)
    const hidden = hiddenPoints(s.parts);
    for (let y = 0; y < s.level.rows; y++)
      for (let x = 0; x < s.level.cols; x++) {
        if (hidden.has(`${x},${y}`)) continue;
        const p = pt(x, y);
        g.fillStyle(COLORS.pad, 1);
        g.fillCircle(p.x, p.y, 10);
        g.fillStyle(COLORS.padHole, 1);
        g.fillCircle(p.x, p.y, 4);
      }
  }

  rebuild() {
    const s = this.session;
    if (!s || !this.partLayer) return;
    this.ghosts.forEach((g) => this.tweens.killTweensOf(g));
    this.ghosts = [];
    this.partLayer.removeAll(true);
    this.drawSlots();

    this.probeTexts = [];
    for (const p of s.parts) {
      if (isThreePin(p.type)) {
        this.buildThreePin(p);
        continue;
      }
      const [ta, tb] = terminals({ ...p, flip: false });
      const A = pt(ta[0], ta[1]);
      const B = pt(tb[0], tb[1]);
      const cx = (A.x + B.x) / 2;
      const cy = (A.y + B.y) / 2;
      const c = this.add.container(cx, cy);
      c.angle = (p.dir === 'h' ? 0 : 90) + (p.flip ? 180 : 0);
      const g = this.add.graphics();
      const r = s.view?.readings.get(p.id);
      drawPart(g, p, CELL, r?.brightness ?? 0);
      // Selection ring goes in the SAME Graphics (local coords). A separate Graphics
      // drawn right after a wire made Phaser 4 drop the wire from the batch.
      if (s.selectedPart === p.id) {
        // corner brackets (plain lines; rounded-rect strokes misbehaved in the Phaser 4 batch)
        const hx = (CELL - 26) / 2;
        const hy = 32;
        const k = 14;
        g.lineStyle(3, COLORS.amber, 1);
        for (const [sx, sy] of [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ]) {
          g.lineBetween(sx * hx, sy * hy, sx * (hx - k), sy * hy);
          g.lineBetween(sx * hx, sy * hy, sx * hx, sy * (hy - k));
        }
      }
      c.add(g);
      this.partLayer.add(c);

      // value label
      const label = this.labelFor(p);
      if (label) {
        // vertical parts: compact two-line label on the right; fits inside the margin
        // and never collides with a part in the next column
        const vert = p.dir === 'v';
        const off = vert ? { x: 22, y: 0 } : { x: 0, y: -34 };
        const t = this.add
          .text(cx + off.x, cy + off.y, vert ? label.replace(' ', '\n') : label, {
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: vert ? '13px' : '14px',
            color: p.burned ? '#ff6050' : '#cfeee5',
            backgroundColor: '#06120fcc',
            padding: { x: 4, y: 1 },
          })
          .setOrigin(vert ? 0 : 0.5, 0.5)
          .setResolution(2);
        this.partLayer.add(t);
      }
    }

    // solution ghost: where the answer goes (after the player unlocked the solution)
    if (s.solutionShown && !s.solutionUsed) for (const sp of s.level.solution) this.buildGhost({ ...sp, id: 'ghost' } as Placed);

    // probe points
    for (const pr of s.level.probes ?? []) {
      const p = pt(pr.x, pr.y);
      const v = s.view?.nodeV(pr.x, pr.y);
      const left = pr.x === s.level.cols - 1;
      const dirX = left ? -1 : 1;
      const g = this.add.graphics();
      g.lineStyle(2, COLORS.scope, 1);
      g.strokeCircle(p.x, p.y, 16);
      g.lineBetween(p.x + 16 * dirX, p.y, p.x + 30 * dirX, p.y);
      this.partLayer.add(g);
      const t = this.add
        .text(p.x + 34 * dirX, p.y, `${pr.label}${v !== null && v !== undefined ? `  ${fmt(v, 'V')}` : ''}`, {
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: '15px',
          color: '#7dff6a',
          backgroundColor: '#06120fdd',
          padding: { x: 5, y: 2 },
        })
        .setOrigin(left ? 1 : 0, 0.5)
        .setResolution(2);
      this.partLayer.add(t);
      this.probeTexts.push({ t, x: pr.x, y: pr.y, label: pr.label, last: '' });
    }
  }

  private buildGhost(p: Placed) {
    const pulse = this.add.graphics();
    let c: Phaser.GameObjects.Container;
    if (isThreePin(p.type)) {
      const body = pt(p.x, p.y + 1);
      c = this.add.container(body.x, body.y);
      drawThreePin(pulse, p, CELL, 0);
    } else {
      const [ta, tb] = terminals({ ...p, flip: false });
      const A = pt(ta[0], ta[1]);
      const B = pt(tb[0], tb[1]);
      c = this.add.container((A.x + B.x) / 2, (A.y + B.y) / 2);
      c.angle = (p.dir === 'h' ? 0 : 90) + (p.flip ? 180 : 0);
      pulse.lineStyle(14, COLORS.amber, 0.18);
      pulse.lineBetween(-CELL / 2 + 14, 0, CELL / 2 - 14, 0);
      drawPart(pulse, p, CELL, 0);
    }
    c.add(pulse);
    c.setAlpha(0.55);
    this.tweens.add({ targets: c, alpha: { from: 0.25, to: 0.7 }, duration: 700, yoyo: true, repeat: -1 });
    this.partLayer.add(c);
    this.ghosts.push(c);
  }

  private buildThreePin(p: Placed) {
    const s = this.session!;
    const body = pt(p.x, p.y + 1);
    const c = this.add.container(body.x, body.y);
    const g = this.add.graphics();
    drawThreePin(g, p, CELL, 0);
    if (s.selectedPart === p.id) {
      const h = 44;
      const k = 14;
      g.lineStyle(3, COLORS.amber, 1);
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        g.lineBetween(sx * h, sy * h, sx * (h - k), sy * h);
        g.lineBetween(sx * h, sy * h, sx * h, sy * (h - k));
      }
    }
    c.add(g);
    this.partLayer.add(c);
    const style = { fontFamily: 'JetBrains Mono, monospace', fontSize: '12px', color: '#8fb8ad' };
    const names = p.type === 'npn' ? ['C', 'E', 'B'] : ['D', 'S', 'G'];
    const at = [
      [body.x + 7, body.y - 62],
      [body.x + 7, body.y + 50],
      [body.x - 62, body.y - 18],
    ];
    names.forEach((n, k) => this.partLayer.add(this.add.text(at[k][0], at[k][1], n, style).setResolution(2)));
    const t = this.add
      .text(body.x + 38, body.y, `${p.model ?? ''}${p.burned ? '\nDEAD' : ''}`, {
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: '13px',
        color: p.burned ? '#ff6050' : '#cfeee5',
        backgroundColor: '#06120fcc',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0, 0.5)
      .setResolution(2);
    this.partLayer.add(t);
  }

  private labelFor(p: Placed): string {
    switch (p.type) {
      case 'resistor':
        return `${ohms(p.value ?? 1000)} ${wattLabel(p.watt ?? 0.25)}`;
      case 'battery':
        return `${p.value}V`;
      case 'led':
        return p.burned ? 'DEAD' : '';
      case 'lamp':
        return p.burned ? 'DEAD' : '';
      case 'switch':
        return p.closed ? 'ON' : 'OFF';
      case 'ac':
        return `${p.value}V~ ${p.freq ?? 50}Hz`;
      case 'gpio':
        return p.burned ? 'DEAD' : p.high ? '3.3V HIGH' : '0V LOW';
      case 'capacitor':
        return farads(p.value ?? 1e-4);
      case 'diode':
        return p.burned ? 'DEAD' : (p.model ?? '1N4007');
      case 'zener':
        return p.burned ? 'DEAD' : `${MODELS[p.model ?? 'BZX55C5V1']?.vz ?? 5.1}V zener`;
      case 'coil':
        return `${ohms(p.value ?? 120)} ${p.henry ?? 1}H`;
      case 'ldr':
        return `LDR ${Math.round((p.knob ?? 0.5) * 100)}%light`;
      case 'pot':
        return `${ohms(p.value ?? 10000)} pot`;
      default:
        return '';
    }
  }

  private centerOf(p: Placed) {
    const [ta, tb] = terminals(p);
    const A = pt(ta[0], ta[1]);
    const B = pt(tb[0], tb[1]);
    return { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
  }

  private burnFx(id: string) {
    const p = this.session?.getPart(id);
    if (!p) return;
    const c = this.centerOf(p);
    this.sparks.explode(40, c.x, c.y);
    this.cameras.main.shake(220, 0.012);
    this.cameras.main.flash(120, 255, 120, 60);
    let n = 0;
    this.time.addEvent({
      delay: 120,
      repeat: 22,
      callback: () => {
        if (n++ < 22) this.smoke.explode(2, c.x + Phaser.Math.Between(-8, 8), c.y);
      },
    });
  }

  private shortFx() {
    const bat = this.session?.parts.find((p) => p.type === 'battery' || p.type === 'ac');
    this.cameras.main.shake(380, 0.02);
    this.cameras.main.flash(200, 255, 40, 40);
    if (bat) {
      const c = this.centerOf(bat);
      this.sparks.explode(70, c.x, c.y);
    }
  }

  private placeFx(p: Placed) {
    const c = this.centerOf(p);
    this.sparks.explode(10, c.x, c.y);
  }

  private winFx() {
    const s = this.session;
    if (!s) return;
    const { w, h } = boardSize(s.level.cols, s.level.rows);
    for (let k = 0; k < 6; k++)
      this.time.delayedCall(k * 140, () => this.sparks.explode(30, Phaser.Math.Between(60, w - 60), Phaser.Math.Between(40, h - 40)));
  }

  update(_time: number, delta: number) {
    const dt = Math.min(0.1, delta / 1000);
    this.t += dt;
    const s = this.session;
    this.flow.clear();
    this.glow.clear();
    if (!s) return;
    s.tick(dt);
    if (!s.view) return;
    for (const pr of this.probeTexts) {
      const v = s.view.nodeV(pr.x, pr.y);
      const txt = `${pr.label}${v !== null ? `  ${fmt(v, 'V')}` : ''}`;
      if (txt !== pr.last) {
        pr.t.setText(txt);
        pr.last = txt;
      }
    }
    for (const r of s.view.readings.values()) {
      const p = r.part;
      const [ta, tb] = terminals(p);
      const A = pt(ta[0], ta[1]);
      const B = pt(tb[0], tb[1]);
      // base current: dots from the control pin into the body
      if (p.type === 'npn' && !p.burned && (r.ctrl ?? 0) > 2e-6) {
        const pc = pins(p)[2];
        this.dots(pt(pc[0], pc[1]), pt(p.x, p.y + 1), r.ctrl!);
      }
      this.heatGlow(r);
      const ai = Math.abs(r.i);
      if (ai > 2e-6 && (!p.burned || p.failShort)) {
        const from = r.flowFromA ? A : B;
        const to = r.flowFromA ? B : A;
        this.dots(from, to, ai);
      }
      if (r.brightness > 0.02 && (p.type === 'led' || p.type === 'lamp')) {
        const c = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
        const b = Math.min(1.3, r.brightness);
        const flicker = 1 + Math.sin(this.t * 40) * 0.015;
        const color = p.type === 'led' ? LED_SPEC[p.color ?? 'red'].hex : 0xffc860;
        for (let k = 3; k >= 1; k--) {
          this.glow.fillStyle(color, 0.1 * b);
          this.glow.fillCircle(c.x, c.y, (18 + k * 22 * b) * flicker);
        }
        this.glow.fillStyle(0xffffff, 0.25 * b);
        this.glow.fillCircle(c.x, c.y, 10);
      }
    }
  }

  /** Conventional-current dots from `from` to `to`; speed and size grow with log(current). */
  private dots(from: { x: number; y: number }, to: { x: number; y: number }, ai: number) {
    const speed = 18 + 55 * Math.log10(1 + ai * 2000);
    const spacing = 22;
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    const offset = (this.t * speed) % spacing;
    const size = 2 + Math.min(2.5, Math.log10(1 + ai * 500));
    for (let d = offset; d < len; d += spacing) {
      const f = d / len;
      const x = from.x + (to.x - from.x) * f;
      const y = from.y + (to.y - from.y) * f;
      this.flow.fillStyle(COLORS.electron, 0.25);
      this.flow.fillCircle(x, y, size * 2.2);
      this.flow.fillStyle(COLORS.electron, 0.95);
      this.flow.fillCircle(x, y, size);
    }
  }

  /** Parts running hot glow red: you can SEE P = I²R before it burns. */
  private heatGlow(r: { part: Placed; pAvg: number }) {
    const p = r.part;
    if (p.burned) return;
    let rating = 0;
    if (p.type === 'resistor') rating = p.watt ?? 0.25;
    else if (p.type === 'npn' || p.type === 'nmos') rating = MODELS[p.model ?? '']?.pmax ?? 0.5;
    else if (p.type === 'diode' || p.type === 'zener') rating = MODELS[p.model ?? '']?.pmax ?? 1;
    if (!rating) return;
    const heat = r.pAvg / rating;
    if (heat < 0.5) return; // below the usual 50 % derating a part is just "warm"
    let c: { x: number; y: number };
    if (isThreePin(p.type)) c = pt(p.x, p.y + 1);
    else {
      const [a, b] = terminals(p);
      const A = pt(a[0], a[1]);
      const B = pt(b[0], b[1]);
      c = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    }
    const k = Math.min(1, (heat - 0.5) / 0.5);
    const wob = 1 + Math.sin(this.t * 9) * 0.06 * k;
    this.glow.fillStyle(COLORS.warn, 0.12 + 0.25 * k);
    this.glow.fillCircle(c.x, c.y, (34 + 22 * k) * wob);
    this.glow.fillStyle(0xff9040, 0.1 + 0.2 * k);
    this.glow.fillCircle(c.x, c.y, 22 * wob);
  }
}
