import { save, persist } from './state';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function ac(): AudioContext | null {
  if (save.muted) return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.5, slideTo?: number, delay = 0) {
  const c = ac();
  if (!c || !master) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur: number, freq: number, vol = 0.5, delay = 0) {
  const c = ac();
  if (!c || !master) return;
  const t = c.currentTime + delay;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 0.8;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  place: () => {
    tone(1400, 0.05, 'square', 0.12);
    tone(700, 0.08, 'triangle', 0.2, 500, 0.02);
  },
  select: () => tone(900, 0.05, 'triangle', 0.15),
  remove: () => tone(500, 0.09, 'triangle', 0.18, 260),
  powerOn: () => {
    tone(55, 0.6, 'sawtooth', 0.12, 110);
    tone(220, 0.35, 'sine', 0.15, 880, 0.05);
  },
  powerOff: () => tone(600, 0.3, 'sine', 0.12, 80),
  zap: () => {
    noise(0.35, 2500, 0.6);
    tone(180, 0.25, 'sawtooth', 0.2, 40);
  },
  short: () => {
    noise(0.5, 900, 0.8);
    tone(90, 0.5, 'square', 0.25, 30);
  },
  chime: () => [523, 659, 784, 1047].forEach((f, k) => tone(f, 0.35, 'triangle', 0.22, undefined, k * 0.09)),
  right: () => {
    tone(880, 0.12, 'triangle', 0.2);
    tone(1320, 0.18, 'triangle', 0.2, undefined, 0.08);
  },
  wrong: () => tone(220, 0.25, 'square', 0.12, 150),
  toggle: () => tone(1800, 0.03, 'square', 0.12),
};

export function setMuted(m: boolean) {
  save.muted = m;
  persist();
  if (m && ctx) void ctx.suspend();
}
