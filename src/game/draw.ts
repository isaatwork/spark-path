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
  }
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
