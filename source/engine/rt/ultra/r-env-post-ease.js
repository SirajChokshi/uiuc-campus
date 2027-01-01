


import { easerOf } from './r-env-ease.js';

export const FOLLOW = {
  sky: 0.06, sun: 0.01, lamps: 0.03,
  gain: 4, top: 5,
  linger: 1.5, ease: 0.4,
};

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export const lampsOn = (l) => clamp((l - 0.1) / 0.8, 0, 1);

export function ambientOf(E) {
  const y = Math.max(0, E.moon ? E.moonDir[1] : E.sunDir[1]);
  return Math.max(FOLLOW.sky * lum(E.skyColor) + FOLLOW.sun * lum(E.keyColor) * y, 1e-5);
}

export function goalOf(o, day, now) {
  const M = day.meter ?? {}, base = M.base ?? 0.2, short = (M.prior ?? -2.8) + o[0] - now;
  const rule = clamp(base + clamp((M.adapt ?? 0.7) * (short < 0 ? o[2] : o[3]) * short, -o[23], o[22]), M.limits?.[0] ?? -1.5, M.limits?.[1] ?? 3);
  let extra = 0;
  if (M.extra && M.shade) { const t = clamp((rule - M.shade[0]) / (M.shade[1] - M.shade[0]), 0, 1); extra = M.extra * t * t * (3 - 2 * t) * o[5]; }
  return clamp(rule + extra + o[1], -1.5, 5);
}

export function easePost(E, day, o, F) {
  if (!F) return;
  const Z = easerOf(E), dt = clamp(F.dt || 0, 0, 0.25);
  const P = (Z.post ??= { ok: false, rate: 0, avg: 0, hurry: 1, n: -1, o: new Float32Array(28), amb: 0, lamp: 0, idle: 0 });
  const amb = ambientOf(E), lamp = E.lit ? FOLLOW.lamps * lampsOn(E.lamps) : 0, c = Z.crowd;
  let keep = false;
  if (E.snap || !P.ok) { P.rate = P.avg = P.idle = 0; P.hurry = o[10]; keep = true; }
  else if (dt > 0 && (F.n === undefined || F.n !== P.n)) {
    P.idle += dt;
    const d = Math.abs(goalOf(o, day, Math.log2(amb + lamp * c)) - goalOf(P.o, day, Math.log2(P.amb + P.lamp * c)));
    if (d > 1e-5 || P.idle > 0.5) {
      const span = Math.min(P.idle, 0.5);
      P.avg += (d / span - P.avg) * (1 - Math.exp(-span / 0.2));
      P.idle = 0; keep = true;
    }
    P.rate = Math.max(P.avg, P.rate * Math.exp(-dt / FOLLOW.linger));
    const want = Math.max(o[10], Math.min(FOLLOW.top, 1 + FOLLOW.gain * P.rate));
    P.hurry += (want - P.hurry) * (1 - Math.exp(-dt / FOLLOW.ease));
    if (Math.abs(want - P.hurry) < 1e-3) P.hurry = want;
  }
  if (keep) { for (let i = 0; i < 28; i++) P.o[i] = o[i]; P.amb = amb; P.lamp = lamp; P.ok = true; }
  P.n = F.n;
  o[10] = P.hurry;
}
