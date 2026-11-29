import type { ScopeData } from '../core/scope';
import { fmt } from '../sim/board';

/** "Nice" full-scale value for an axis: 1, 2, 5 × 10^n. */
function niceMax(x: number) {
  if (x <= 0) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(x)));
  const m = x / e;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e;
}

/**
 * Draws a phosphor-style oscilloscope trace. Voltage channels share the left
 * axis, current channels share the right axis. The grid is 10 × 8 divisions.
 */
export function drawScope(cv: HTMLCanvasElement, sc: ScopeData | null, thresholds: Record<string, number> = {}) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = cv.clientWidth || 600;
  const H = cv.clientHeight || 180;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  const g = cv.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#020806';
  g.fillRect(0, 0, W, H);

  const padL = 46;
  const padR = 46;
  const padT = 8;
  const padB = 18;
  const pw = W - padL - padR;
  const ph = H - padT - padB;

  // grid
  g.strokeStyle = '#123a2f';
  g.lineWidth = 1;
  for (let k = 0; k <= 10; k++) {
    const x = padL + (pw * k) / 10;
    g.beginPath();
    g.moveTo(x, padT);
    g.lineTo(x, padT + ph);
    g.stroke();
  }
  for (let k = 0; k <= 8; k++) {
    const y = padT + (ph * k) / 8;
    g.beginPath();
    g.moveTo(padL, y);
    g.lineTo(padL + pw, y);
    g.stroke();
  }

  if (!sc || !sc.t.length) {
    g.fillStyle = '#3f6b5f';
    g.font = '12px JetBrains Mono, monospace';
    g.textAlign = 'center';
    g.fillText('NO SIGNAL · power on', padL + pw / 2, padT + ph / 2 + 4);
    return;
  }

  const tEnd = sc.t[sc.t.length - 1];
  const t0 = Math.max(0, tEnd - sc.window);
  const tx = (t: number) => padL + ((t - t0) / sc.window) * pw;

  // axis ranges per unit (symmetric if any sample is negative)
  const range = (unit: 'V' | 'A') => {
    let lo = 0;
    let hi = 0;
    sc.defs.forEach((d, k) => {
      if ((d.unit ?? 'V') !== unit) return;
      for (const v of sc.ch[k]) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      const th = thresholds[d.label];
      if (th !== undefined) hi = Math.max(hi, th);
    });
    const m = niceMax(Math.max(Math.abs(lo), Math.abs(hi)) * 1.1);
    return lo < -1e-6 ? { lo: -m, hi: m } : { lo: 0, hi: m };
  };
  const rV = range('V');
  const rA = range('A');
  const hasA = sc.defs.some((d) => d.unit === 'A');
  const hasV = sc.defs.some((d) => (d.unit ?? 'V') === 'V');
  const ty = (v: number, r: { lo: number; hi: number }) => padT + ph - ((v - r.lo) / (r.hi - r.lo)) * ph;

  // zero line
  if (rV.lo < 0) {
    g.strokeStyle = '#2b6b5a';
    g.beginPath();
    g.moveTo(padL, ty(0, rV));
    g.lineTo(padL + pw, ty(0, rV));
    g.stroke();
  }

  // axis labels
  g.font = '10px JetBrains Mono, monospace';
  g.fillStyle = '#6fa596';
  if (hasV) {
    g.textAlign = 'right';
    g.fillText(fmt(rV.hi, 'V'), padL - 5, padT + 9);
    g.fillText(fmt(rV.lo, 'V'), padL - 5, padT + ph);
  }
  if (hasA) {
    g.textAlign = 'left';
    g.fillText(fmt(rA.hi, 'A'), padL + pw + 5, padT + 9);
    g.fillText(fmt(rA.lo, 'A'), padL + pw + 5, padT + ph);
  }
  g.textAlign = 'center';
  g.fillText(`${fmt(sc.window / 10, 's')}/div`, padL + pw / 2, H - 4);

  // thresholds
  sc.defs.forEach((d) => {
    const th = thresholds[d.label];
    if (th === undefined) return;
    const y = ty(th, d.unit === 'A' ? rA : rV);
    g.save();
    g.setLineDash([6, 5]);
    g.strokeStyle = d.color;
    g.globalAlpha = 0.6;
    g.beginPath();
    g.moveTo(padL, y);
    g.lineTo(padL + pw, y);
    g.stroke();
    g.restore();
  });

  // traces: wide faint glow + crisp line
  sc.defs.forEach((d, k) => {
    const r = d.unit === 'A' ? rA : rV;
    const c = sc.ch[k];
    for (const [w, a] of [
      [6, 0.18],
      [2, 1],
    ]) {
      g.strokeStyle = d.color;
      g.globalAlpha = a;
      g.lineWidth = w;
      g.beginPath();
      let first = true;
      for (let j = 0; j < c.length; j++) {
        if (sc.t[j] < t0) continue;
        const x = tx(sc.t[j]);
        const y = ty(c[j], r);
        if (first) g.moveTo(x, y);
        else g.lineTo(x, y);
        first = false;
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  });

  // single-shot capture: mark each voltage channel's peak so a one-sample spike is visible
  if (sc.frozenAt !== null) {
    sc.defs.forEach((d, k) => {
      if (d.unit === 'A') return;
      const c = sc.ch[k];
      let j = -1;
      for (let i = 0; i < c.length; i++) if (sc.t[i] >= t0 && (j < 0 || Math.abs(c[i]) > Math.abs(c[j]))) j = i;
      if (j < 0) return;
      const x = tx(sc.t[j]);
      const y = ty(c[j], rV);
      g.strokeStyle = d.color;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, ty(0, rV));
      g.lineTo(x, y);
      g.stroke();
      g.fillStyle = d.color;
      g.beginPath();
      g.arc(x, y, 4, 0, Math.PI * 2);
      g.fill();
      g.font = 'bold 11px JetBrains Mono, monospace';
      g.textAlign = x > padL + pw * 0.7 ? 'right' : 'left';
      g.fillText(`⚡ ${d.label} peak ${fmt(c[j], 'V')}`, x + (g.textAlign === 'right' ? -8 : 8), Math.max(padT + 12, y + 4));
    });
  }
  g.lineWidth = 1;
}
