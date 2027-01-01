// r-env-post-ease: smoothing of exposure and grade while the clock runs, applied last.
// `o` holds r-env-post's rows (layout in r-env-post.js); `F` is the current frame ({ view, eye, dt }) or null.
//
// The meter adapts slowly so that turning the camera does not pump. When the clock itself moves exposure quickly,
// as while lamps come on at sunset, that lag shows as a surge and a slow recovery. Here the change the clock causes
// is predicted and the meter is hurried in proportion to it. With the clock stopped nothing changes.
import { easerOf } from './r-env-ease.js';

export const FOLLOW = {
  /** Metered radiance per unit of sky light, of key light times the sine of its elevation, and of full lamp light. */
  sky: 0.06, sun: 0.01, lamps: 0.03,
  /** Extra hurry per stop per second of predicted change, and the most hurry this adds up to. */
  gain: 4, top: 5,
  /** Seconds the hurry lingers after a change, and over which it eases in and out. */
  linger: 1.5, ease: 0.4,
};

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** Share of lamp light on at lamp level l. r-night staggers lamps, so most of it arrives mid-ramp. */
export const lampsOn = (l) => clamp((l - 0.1) / 0.8, 0, 1);

/** Expected radiance from sky and key light. */
export function ambientOf(E) {
  const y = Math.max(0, E.moon ? E.moonDir[1] : E.sunDir[1]);
  return Math.max(FOLLOW.sky * lum(E.skyColor) + FOLLOW.sun * lum(E.keyColor) * y, 1e-5);
}

/** Exposure the meter settles on for metered level `now`, following r-env-post's meter. */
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
    // Only what the clock changed counts; walking into a lit street stays with the meter.
    const d = Math.abs(goalOf(o, day, Math.log2(amb + lamp * c)) - goalOf(P.o, day, Math.log2(P.amb + P.lamp * c)));
    // The game's clock reaches r-env in small steps, so measure over the time between them.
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
