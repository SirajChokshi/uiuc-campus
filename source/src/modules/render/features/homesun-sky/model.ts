
import { smooth, type WeatherParams } from '../../weather.ts';

export type RGB = [number, number, number];

export const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixc = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const unit = (c: RGB): RGB => { const l = Math.max(lum(c), 1e-6); return [c[0] / l, c[1] / l, c[2] / l]; };
const WHITE: RGB = [1, 1, 1];

export const SKY = {
  away: [0.98, 1.0, 1.03] as RGB, awayLow: [0.98, 1.0, 1.03] as RGB,
  toward: [1.04, 1.0, 0.95] as RGB, towardLow: [1.24, 0.97, 0.74] as RGB,
  twilight: [0.56, 1.02, 1.9] as RGB,
  afterglow: [1.1, 0.92, 1.25] as RGB,
  grey: [0.86, 1.0, 1.22] as RGB, storm: [0.76, 0.99, 1.4] as RGB,
  awayLevel: 1, lift: 0.05, liftLow: 0.15,
  depth: 0.2,
  glow: 0.2,
  coolest: 0.85, warmest: 1.4, warmestLow: 1.6,
  twilightLevel: 0.4,
  lean: 0.06,
  bleach: 0.6,
  shared: 0.75,
  left: 0.35,
  led: [1, 1, 1] as RGB,
};

export interface SkyNow {
  to: RGB;
  base: RGB; level: number;
  sun: number;
  grey: number; heavy: number;
  golden: number; dusk: number;
  keep: number;
  handed: number;
  lean: number; bleach: number; depth: number;
  range: [number, number];
}

export const sunGate = (y: number, open: number) => smooth(0.35, 0.65, open) * smooth(0.03, 0.14, y) * (0.4 + 0.6 * open);

export function skyNow(to: RGB, p: WeatherParams, base: RGB, level: number, shared = false, K = SKY): SkyNow {
  const y = to[1];
  const grey = 1 - smooth(0.25, 0.7, p.sun), dusk = smooth(0.08, -0.06, y), handed = shared ? 1 : 0;
  return {
    to, base, level, sun: sunGate(y, p.sun), grey, heavy: smooth(0.35, 1, p.gloom),
    golden: smooth(0.62, 0.14, y) * smooth(-0.07, 0.03, y), dusk, keep: shared ? K.shared : 1, handed,
    lean: K.lean * (1 - grey) * (1 - 0.5 * dusk) * (shared ? K.shared : 1), depth: K.depth * (1 - 0.5 * grey) * (1 - 0.7 * dusk) * (1 - 0.4 * smooth(0.62, 0.14, y)) * (1 - handed),
    range: [mix(K.coolest, 0.2, Math.max(grey, dusk)), mix(mix(K.warmest, K.warmestLow, smooth(0.62, 0.14, y)), 3, dusk)], bleach: K.bleach * Math.max(grey, dusk),
  };
}

export function sunOn(s: SkyNow, nx: number, nz: number, open = 1, beam = 1) {
  const hl = Math.hypot(s.to[0], s.to[2]) || 1, inc = -(s.to[0] * nx + s.to[2] * nz);
  const lit = smooth(0.15, 0.55, inc) * s.sun * (0.6 + 0.4 * open);
  const glow = smooth(0, 0.95, inc / hl) * (1 - s.grey) * smooth(-0.08, 0.05, s.to[1]);
  return Math.max(lit * beam, glow * SKY.glow);
}

export function through(s: SkyNow, nx: number, nz: number, open = 1, K = SKY): RGB {
  if (s.level <= 1e-4) return [1, 1, 1];
  const y = s.to[1], hl = Math.hypot(s.to[0], s.to[2]) || 1, sided = nx !== 0 || nz !== 0;
  const bear = sided ? -(s.to[0] * nx + s.to[2] * nz) / hl : 0, sunny = sided ? sunOn(s, nx, nz, open) : 0;

  const warmed = s.handed > 0 && sided ? sunOn(s, nx, nz, open, mix(1, K.left, s.handed)) : sunny;
  let c = mixc(sided ? mixc(mixc(K.away, K.awayLow, s.golden), K.led, s.handed) : WHITE, mixc(K.toward, K.towardLow, s.golden), warmed * (0.5 + 0.5 * s.keep));
  c = mixc(c, mixc(K.twilight, K.afterglow, 0.35 * smooth(0.2, 1, bear) * smooth(-0.08, 0, y)), s.dusk);
  c = unit(mixc(c, mixc(K.grey, K.storm, s.heavy), s.grey * (1 - 0.6 * s.dusk)));

  const f = mix(sided ? K.awayLevel + mix(K.lift, K.liftLow, s.golden) * sunny * s.keep : 1, 1, s.grey);
  const held = K.twilightLevel * smooth(-0.138, -0.05, y) * (1 - 0.35 * s.grey);
  const k = Math.min(6, Math.sqrt((s.level * f) ** 2 + held * held * s.dusk) / s.level);
  const t = unit(s.base);
  return [(c[0] * k) / t[0], (c[1] * k) / t[1], (c[2] * k) / t[2]];
}

export const baseTint = (s: SkyNow): RGB => (s.level > 1e-4 ? unit(s.base) : WHITE);

export function shade(s: SkyNow, t: RGB, f: ArrayLike<number>, depth: number, sunny: number, out: number[] | Float32Array, o = 0) {
  const L = lum(f);
  const k = depth * s.depth * (depth > 0 ? 1 - sunny * mix(0.5, 1, smooth(0.1, 0.6, s.golden)) : 1 - 0.6 * sunny * s.golden);
  let r = f[0] * t[0] * (1 + k), g = f[1] * t[1], b = f[2] * t[2] * (1 - 1.4 * k);
  const w = r / Math.max(b, 1e-6), held = Math.min(s.range[1], Math.max(s.range[0], w));
  if (held !== w) { const m = Math.sqrt(held / w); r *= m; b /= m; }
  const n = L / Math.max(0.2126 * r + 0.7152 * g + 0.0722 * b, 1e-6);
  out[o] = (r * n) / t[0]; out[o + 1] = (g * n) / t[1]; out[o + 2] = (b * n) / t[2];
}
