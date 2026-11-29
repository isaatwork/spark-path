import type { PartType, LedColor } from '../sim/board';
import { resistorBands } from '../game/draw';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const LED_HEX: Record<LedColor, string> = { red: '#ff3355', green: '#44ff77', blue: '#4499ff' };

/** Tiny inline SVG for a tray item (matches the board drawings). */
export function partIcon(type: PartType, opts: { value?: number; watt?: number; color?: LedColor } = {}): string {
  const lead = '<line x1="2" y1="20" x2="62" y2="20" stroke="#2ef2c8" stroke-width="2.5"/>';
  switch (type) {
    case 'wire':
      return `<svg viewBox="0 0 64 40"><line x1="4" y1="20" x2="60" y2="20" stroke="#2ef2c8" stroke-width="5" stroke-linecap="round"/></svg>`;
    case 'resistor': {
      const big = (opts.watt ?? 0.25) >= 1;
      const bands = resistorBands(opts.value ?? 1000).map(hex);
      const w = big ? 40 : 32;
      const x0 = 32 - w / 2;
      const xs = [x0 + 7, x0 + 13, x0 + 19, x0 + w - 7];
      return `<svg viewBox="0 0 64 40">${lead}<rect x="${x0}" y="${big ? 11 : 13}" width="${w}" height="${big ? 18 : 14}" rx="6" fill="${big ? '#5f86a3' : '#cdb68a'}"/>${bands
        .map((c, k) => `<rect x="${xs[k] - 1.75}" y="${big ? 12 : 14}" width="3.5" height="${big ? 16 : 12}" fill="${c}"/>`)
        .join('')}</svg>`;
    }
    case 'led': {
      const c = LED_HEX[opts.color ?? 'red'];
      return `<svg viewBox="0 0 64 40">${lead}<circle cx="32" cy="20" r="13" fill="${c}" fill-opacity=".35" stroke="${c}" stroke-width="2"/><polygon points="26,13 26,27 37,20" fill="#fff"/><line x1="38" y1="12" x2="38" y2="28" stroke="#fff" stroke-width="2.5"/></svg>`;
    }
    case 'lamp':
      return `<svg viewBox="0 0 64 40">${lead}<circle cx="32" cy="20" r="13" fill="#ffc860" fill-opacity=".25" stroke="#ffd890" stroke-width="2"/><line x1="23" y1="11" x2="41" y2="29" stroke="#ffd890" stroke-width="2"/><line x1="23" y1="29" x2="41" y2="11" stroke="#ffd890" stroke-width="2"/></svg>`;
    case 'switch':
      return `<svg viewBox="0 0 64 40"><line x1="2" y1="20" x2="20" y2="20" stroke="#2ef2c8" stroke-width="2.5"/><line x1="44" y1="20" x2="62" y2="20" stroke="#2ef2c8" stroke-width="2.5"/><circle cx="20" cy="20" r="3.5" fill="#fff"/><circle cx="44" cy="20" r="3.5" fill="#fff"/><line x1="20" y1="20" x2="41" y2="7" stroke="#ff3ea5" stroke-width="3.5" stroke-linecap="round"/></svg>`;
    case 'battery':
      return `<svg viewBox="0 0 64 40">${lead}<line x1="28" y1="6" x2="28" y2="34" stroke="#fff" stroke-width="3"/><line x1="36" y1="12" x2="36" y2="28" stroke="#ffb020" stroke-width="6"/></svg>`;
    case 'capacitor':
      return `<svg viewBox="0 0 64 40"><line x1="2" y1="20" x2="28" y2="20" stroke="#2ef2c8" stroke-width="2.5"/><line x1="36" y1="20" x2="62" y2="20" stroke="#2ef2c8" stroke-width="2.5"/><line x1="28" y1="7" x2="28" y2="33" stroke="#9fe8ff" stroke-width="4"/><line x1="36" y1="7" x2="36" y2="33" stroke="#9fe8ff" stroke-width="4"/><text x="44" y="12" fill="#9fe8ff" font-size="9">+</text></svg>`;
    case 'diode':
    case 'zener':
      return `<svg viewBox="0 0 64 40">${lead}<rect x="18" y="12" width="28" height="16" rx="3" fill="#1d1d24" stroke="#c9c9d6" stroke-width="1.5"/><rect x="38" y="12" width="4" height="16" fill="${type === 'zener' ? '#ff9a3c' : '#e8e8f0'}"/></svg>`;
    case 'ldr':
      return `<svg viewBox="0 0 64 40">${lead}<circle cx="32" cy="20" r="12" fill="#d8783a" stroke="#ffcf9a" stroke-width="1.5"/><path d="M24 16 h16 M24 20 h16 M24 24 h16" stroke="#5a2a10" stroke-width="2"/><path d="M8 4 l8 6 M14 2 l8 6" stroke="#ffe36b" stroke-width="2"/></svg>`;
    case 'pot':
      return `<svg viewBox="0 0 64 40">${lead}<rect x="18" y="13" width="28" height="14" rx="3" fill="#2b6cb0"/><line x1="24" y1="36" x2="40" y2="4" stroke="#fff" stroke-width="2"/></svg>`;
    case 'coil':
      return `<svg viewBox="0 0 64 40">${lead}<path d="M16 20 q4 -12 8 0 q4 -12 8 0 q4 -12 8 0 q4 -12 8 0" fill="none" stroke="#ffb35c" stroke-width="3"/></svg>`;
    case 'ac':
      return `<svg viewBox="0 0 64 40">${lead}<circle cx="32" cy="20" r="14" fill="#101418" stroke="#ffe36b" stroke-width="2"/><path d="M22 20 q5 -10 10 0 q5 10 10 0" fill="none" stroke="#ffe36b" stroke-width="2"/></svg>`;
    case 'gpio':
      return `<svg viewBox="0 0 64 40">${lead}<rect x="18" y="10" width="28" height="20" rx="3" fill="#123" stroke="#2ef2c8" stroke-width="1.5"/><text x="32" y="24" fill="#2ef2c8" font-size="9" text-anchor="middle">IO</text></svg>`;
    case 'npn':
    case 'nmos':
      return `<svg viewBox="0 0 64 40"><path d="M20 34 V10 a12 12 0 0 1 24 0 V34 Z" fill="#202028" stroke="#c9c9d6" stroke-width="1.5"/><text x="32" y="26" fill="#c9c9d6" font-size="8" text-anchor="middle">${type === 'npn' ? 'NPN' : 'FET'}</text></svg>`;
    default:
      return '<svg viewBox="0 0 64 40"></svg>';
  }
}
