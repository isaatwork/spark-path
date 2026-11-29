import Phaser from 'phaser';
import { COLORS } from '../core/constants';
import { LED_SPEC, type Placed } from '../sim/board';

const BAND = [0x1c1c1c, 0x8b4a1c, 0xff2a2a, 0xff8c1a, 0xffe11a, 0x2ecc40, 0x2f7bff, 0xa04bff, 0x9a9a9a, 0xf4f4f4];
const GOLD = 0xd4af37;

export function resistorBands(ohms: number): number[] {
  const e = Math.floor(Math.log10(ohms)) - 1;
  const sig = Math.round(ohms / Math.pow(10, e));
  const d1 = Math.floor(sig / 10);
  const d2 = sig % 10;
  return [BAND[d1], BAND[d2], BAND[Math.max(0, e)], GOLD];
}

function leads(g: Phaser.GameObjects.Graphics, half: number, inner: number, color = COLORS.trace) {
  g.lineStyle(3, color, 0.9);
  g.lineBetween(-half, 0, -inner, 0);
  g.lineBetween(inner, 0, half, 0);
}

function plus(g: Phaser.GameObjects.Graphics, x: number, y: number, s: number, color: number) {
  g.lineStyle(2, color, 1);
  g.lineBetween(x - s, y, x + s, y);
  g.lineBetween(x, y - s, x, y + s);
}

/**
 * Draws a part in local coordinates: terminal a at (-len/2, 0), b at (+len/2, 0).
 * The container is rotated for vertical / flipped parts.
 */
export function drawPart(g: Phaser.GameObjects.Graphics, p: Placed, len: number, brightness: number) {
  const half = len / 2 - 10;
  switch (p.type) {
    case 'wire': {
      g.lineStyle(12, COLORS.trace, 0.12);
      g.lineBetween(-half, 0, half, 0);
      g.lineStyle(5, COLORS.trace, 0.95);
      g.lineBetween(-half, 0, half, 0);
      g.lineStyle(1.5, 0xd8fff5, 0.8);
      g.lineBetween(-half, 0, half, 0);
      break;
    }
    case 'resistor': {
      const big = (p.watt ?? 0.25) >= 1;
      const w = big ? 64 : 52;
      const h = big ? 24 : 19;
      leads(g, half, w / 2);
      g.fillStyle(big ? 0x5f86a3 : 0xcdb68a, 1);
      g.fillRoundedRect(-w / 2, -h / 2, w, h, 8);
      g.lineStyle(1.5, 0xffffff, 0.25);
      g.strokeRoundedRect(-w / 2, -h / 2, w, h, 8);
      const bands = resistorBands(p.value ?? 1000);
      const xs = [-w / 2 + 11, -w / 2 + 20, -w / 2 + 29, w / 2 - 11];
      bands.forEach((c, k) => {
        g.fillStyle(c, 1);
        g.fillRect(xs[k] - 2.5, -h / 2 + 1, 5, h - 2);
      });
      if (p.burned) scorch(g, w, h);
      break;
    }
    case 'led': {
      const spec = LED_SPEC[p.color ?? 'red'];
      const b = Math.min(1, brightness);
      leads(g, half, 16);
      // body (dome)
      g.fillStyle(spec.hex, 0.15 + 0.6 * b);
      g.fillCircle(0, 0, 21);
      g.lineStyle(2, spec.hex, 0.9);
      g.strokeCircle(0, 0, 21);
      // diode symbol: triangle points a -> b (anode -> cathode)
      g.fillStyle(b > 0.05 ? 0xffffff : spec.hex, b > 0.05 ? 0.9 : 0.85);
      g.fillTriangle(-10, -11, -10, 11, 9, 0);
      g.lineStyle(3, 0xffffff, 0.9);
      g.lineBetween(10, -12, 10, 12);
      // emission arrows
      g.lineStyle(2, spec.hex, 0.9);
      g.lineBetween(2, -16, 10, -26);
      g.lineBetween(9, -14, 17, -24);
      plus(g, -half + 8, -12, 5, 0xffffff);
      if (p.burned) scorch(g, 42, 42);
      break;
    }
    case 'lamp': {
      const b = Math.min(1, brightness);
      leads(g, half, 22);
      g.fillStyle(0xffc860, 0.08 + 0.75 * b);
      g.fillCircle(0, 0, 22);
      g.lineStyle(2.5, 0xffd890, 0.95);
      g.strokeCircle(0, 0, 22);
      g.lineStyle(2.5, b > 0.1 ? 0xffffff : 0xffd890, 0.95);
      g.lineBetween(-15, -15, 15, 15);
      g.lineBetween(-15, 15, 15, -15);
      if (p.burned) scorch(g, 44, 44);
      break;
    }
    case 'battery': {
      leads(g, half, 9);
      g.lineStyle(4, 0xffffff, 1);
      g.lineBetween(-8, -26, -8, 26); // long plate = +
      g.lineStyle(8, COLORS.amber, 1);
      g.lineBetween(8, -14, 8, 14); // short plate = -
      plus(g, -24, -20, 6, COLORS.amber);
      // minus sign drawn perpendicular to the part axis would rotate with it,
      // so it is drawn as a short tick across the axis instead (reads as "−" when vertical)
      g.lineStyle(2.5, 0x9fd8ff, 1);
      g.lineBetween(24, -26, 24, -14);
      break;
    }
    case 'switch': {
      const closed = !!p.closed;
      leads(g, half, 20);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(-20, 0, 5);
      g.fillCircle(20, 0, 5);
      g.lineStyle(5, closed ? COLORS.scope : COLORS.magenta, 1);
      if (closed) g.lineBetween(-20, 0, 20, 0);
      else g.lineBetween(-20, 0, 14, -22);
      break;
    }
    case 'ac': {
      leads(g, half, 24);
      g.fillStyle(0x101418, 1);
      g.fillCircle(0, 0, 24);
      g.lineStyle(2.5, COLORS.electron, 1);
      g.strokeCircle(0, 0, 24);
      // sine drawn across the axis so it reads correctly when the part is vertical
      g.beginPath();
      for (let k = 0; k <= 24; k++) {
        const u = -13 + (26 * k) / 24;
        const w = -9 * Math.sin((Math.PI * 2 * k) / 24);
        if (k === 0) g.moveTo(w, u);
        else g.lineTo(w, u);
      }
      g.strokePath();
      plus(g, -half + 10, -14, 5, COLORS.electron);
      break;
    }
    case 'gpio': {
      const hi = !!p.high;
      leads(g, half, 18);
      g.fillStyle(0x0b1a22, 1);
      g.fillRect(-18, -20, 36, 40);
      g.lineStyle(2, COLORS.trace, 0.9);
      g.strokeRect(-18, -20, 36, 40);
      // pin "LED": green when HIGH
      g.fillStyle(hi ? COLORS.scope : 0x2a3a36, 1);
      g.fillCircle(0, 0, 8);
      if (hi) {
        g.fillStyle(COLORS.scope, 0.25);
        g.fillCircle(0, 0, 15);
      }
      // chip legs across the axis
      g.lineStyle(3, 0x9aa6a8, 1);
      for (const u of [-12, 0, 12]) {
        g.lineBetween(u, -20, u, -26);
        g.lineBetween(u, 20, u, 26);
      }
      if (p.burned) scorch(g, 36, 40);
      break;
    }
    case 'capacitor': {
      const big = (p.value ?? 1e-4) >= 1e-4;
      leads(g, half, 7);
      const hgt = big ? 30 : 22;
      g.lineStyle(5, 0x9fe8ff, 1);
      g.lineBetween(-7, -hgt, -7, hgt); // + plate
      g.lineStyle(5, 0x5aa9c8, 1);
      g.lineBetween(7, -hgt, 7, hgt);
      if (big) {
        // electrolytic: shaded negative side
        g.fillStyle(0x5aa9c8, 0.25);
        g.fillRect(9, -hgt, 6, hgt * 2);
      }
      plus(g, -20, -hgt + 4, 5, 0x9fe8ff);
      if (p.burned) scorch(g, 30, hgt * 2);
      break;
    }
    case 'diode':
    case 'zener': {
      const zen = p.type === 'zener';
      leads(g, half, 24);
      g.fillStyle(zen ? 0x3a2a18 : 0x1b1b22, 1);
      g.fillRoundedRect(-24, -12, 48, 24, 5);
      // cathode band on the b side
      g.fillStyle(zen ? 0xff9a3c : 0xd8d8e4, 1);
      g.fillRect(12, -12, 6, 24);
      // symbol: anode -> cathode
      g.fillStyle(0xffffff, 0.85);
      g.fillTriangle(-12, -7, -12, 7, 2, 0);
      g.lineStyle(2.5, 0xffffff, 0.85);
      g.lineBetween(3, -8, 3, 8);
      if (zen) {
        g.lineBetween(3, -8, -1, -11);
        g.lineBetween(3, 8, 7, 11);
      }
      if (p.burned) scorch(g, 48, 24);
      break;
    }
    case 'coil': {
      leads(g, half, 34);
      g.lineStyle(10, 0xffb35c, 0.12);
      g.lineBetween(-34, 0, 34, 0);
      g.lineStyle(3.5, 0xffb35c, 1);
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.arc(-25.5 + k * 17, 0, 8.5, Math.PI, 0, false);
        g.strokePath();
      }
      g.lineStyle(2, 0x9aa6a8, 0.7);
      g.lineBetween(-34, 14, 34, 14); // iron core
      g.lineBetween(-34, 18, 34, 18);
      break;
    }
    case 'pot':
    case 'ldr': {
      const light = p.knob ?? 0.5;
      if (p.type === 'pot') {
        leads(g, half, 26);
        g.fillStyle(0x2b6cb0, 1);
        g.fillRoundedRect(-26, -11, 52, 22, 5);
        g.lineStyle(2.5, 0xffffff, 0.9);
        g.lineBetween(-18 + 36 * light, 20, -18 + 36 * light + 8, -22);
      } else {
        leads(g, half, 20);
        g.fillStyle(0xd8783a, 1);
        g.fillCircle(0, 0, 20);
        g.lineStyle(2, 0xffcf9a, 1);
        g.strokeCircle(0, 0, 20);
        // CdS track
        g.lineStyle(2.5, 0x4a1f08, 1);
        g.beginPath();
        g.moveTo(-12, -9);
        g.lineTo(12, -9);
        g.lineTo(12, -3);
        g.lineTo(-12, -3);
        g.lineTo(-12, 3);
        g.lineTo(12, 3);
        g.lineTo(12, 9);
        g.lineTo(-12, 9);
        g.strokePath();
        // incoming light: brighter arrows with more light
        g.lineStyle(2.5, COLORS.electron, 0.2 + 0.8 * light);
        g.lineBetween(-24, -34, -12, -22);
        g.lineBetween(-12, -38, 0, -26);
      }
      if (p.burned) scorch(g, 44, 40);
      break;
    }
  }
}

/**
 * 3-pin parts (NPN, N-MOSFET), drawn unrotated around the body point.
 * Top pin (collector/drain) at (0, -cell), bottom (emitter/source) at (0, +cell),
 * control pin (base/gate) at (-cell, 0).
 */
export function drawThreePin(g: Phaser.GameObjects.Graphics, p: Placed, cell: number, heat: number) {
  const r = 30;
  const reach = cell - 10;
  g.lineStyle(3, COLORS.trace, 0.9);
  g.lineBetween(0, -reach, 0, -r + 6);
  g.lineBetween(0, reach, 0, r - 6);
  g.lineBetween(-reach, 0, -r + 4, 0);
  // package halo heats up red with dissipated power
  if (heat > 0.05) {
    g.fillStyle(COLORS.warn, Math.min(0.55, heat * 0.5));
    g.fillCircle(0, 0, r + 10);
  }
  g.fillStyle(0x15151c, 1);
  g.fillCircle(0, 0, r);
  g.lineStyle(2, 0xc9c9d6, 0.9);
  g.strokeCircle(0, 0, r);
  const w = 0xffffff;
  if (p.type === 'npn') {
    g.lineStyle(2.5, w, 0.95);
    g.lineBetween(-r + 4, 0, -10, 0); // base lead in
    g.lineStyle(4, w, 0.95);
    g.lineBetween(-10, -14, -10, 14); // base bar
    g.lineStyle(2.5, w, 0.95);
    g.lineBetween(-10, -6, 0, -18);
    g.lineBetween(0, -18, 0, -r + 6);
    g.lineBetween(-10, 6, 0, 18);
    g.lineBetween(0, 18, 0, r - 6);
    // emitter arrow (points out: conventional current leaves the emitter)
    g.fillStyle(w, 0.95);
    g.fillTriangle(1, 19, -7, 16, -2, 10);
  } else {
    g.lineStyle(2.5, w, 0.95);
    g.lineBetween(-r + 4, 0, -14, 0);
    g.lineStyle(3, w, 0.95);
    g.lineBetween(-14, -13, -14, 13); // gate plate (insulated)
    g.lineBetween(-8, -15, -8, -7); // channel, enhancement type = broken line
    g.lineBetween(-8, -4, -8, 4);
    g.lineBetween(-8, 7, -8, 15);
    g.lineStyle(2.5, w, 0.95);
    g.lineBetween(-8, -11, 0, -11);
    g.lineBetween(0, -11, 0, -r + 6);
    g.lineBetween(-8, 11, 0, 11);
    g.lineBetween(0, 11, 0, r - 6);
    g.lineBetween(-8, 0, 0, 0);
    g.lineBetween(0, 0, 0, 11);
    g.fillStyle(w, 0.95);
    g.fillTriangle(-8, 0, -2, -4, -2, 4); // N-channel arrow points in
  }
  if (p.burned) scorch(g, r * 2, r * 2);
}

function scorch(g: Phaser.GameObjects.Graphics, w: number, h: number) {
  g.fillStyle(0x0a0604, 0.85);
  g.fillEllipse(0, 0, w + 10, h + 8);
  g.lineStyle(3, COLORS.warn, 0.95);
  g.lineBetween(-10, -10, 10, 10);
  g.lineBetween(-10, 10, 10, -10);
}

/** Small round soft dot texture for particles. */
export function makeTextures(scene: Phaser.Scene) {
  if (scene.textures.exists('dot')) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  for (let r = 8; r > 0; r--) {
    g.fillStyle(0xffffff, (1 - r / 8) * 0.35 + 0.05);
    g.fillCircle(8, 8, r);
  }
  g.generateTexture('dot', 16, 16);
  g.clear();
  g.fillStyle(0xffffff, 1);
  g.fillCircle(3, 3, 3);
  g.generateTexture('spark', 6, 6);
  g.destroy();
}
