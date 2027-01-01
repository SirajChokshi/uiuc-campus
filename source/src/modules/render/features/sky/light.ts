import { luminance, type RGB } from '../../atmosphere.ts';
import { smooth } from '../../weather.ts';
import { VIEW_H, VIEW_W, type ViewTable } from './model.ts';

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const scale = (a: ArrayLike<number>, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
export const add = (a: ArrayLike<number>, b: ArrayLike<number>): RGB => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mixc = (a: ArrayLike<number>, b: ArrayLike<number>, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const satc = (a: ArrayLike<number>, k: number): RGB => { const l = luminance(a); return [Math.max(0, l + (a[0] - l) * k), Math.max(0, l + (a[1] - l) * k), Math.max(0, l + (a[2] - l) * k)]; };
export const chroma = (a: ArrayLike<number>): RGB => scale(a, 1 / Math.max(luminance(a), 1e-12));

const SKY = 0.21;
const SUN = 5.1;
const FILL = 0.39;
export const SKY_SAT = 1.5;

const curve = (pts: [number, number][]) => (deg: number) => {
  if (deg <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (deg <= pts[i][0]) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    return Math.exp(lerp(Math.log(y0), Math.log(y1), (deg - x0) / (x1 - x0)));
  }
  return pts[pts.length - 1][1];
};

const SKY_LEVEL = curve([[-16, 0.004], [-13, 0.01], [-10, 0.035], [-8, 0.1], [-6, 0.22], [-4, 0.33], [-2, 0.43], [0, 0.48], [4, 0.56], [10, 0.7], [25, 0.92], [50, 1]]);
const SUN_LEVEL = curve([[-1, 0.001], [0, 0.1], [1, 0.28], [2, 0.46], [4, 0.68], [7, 0.82], [12, 0.88], [20, 0.92], [30, 0.96], [50, 1]]);
const FILL_LEVEL = curve([[-14, 0.27], [-9, 0.29], [-5, 0.38], [-2, 0.52], [1, 0.64], [3, 0.72], [7, 0.78], [12, 0.85], [25, 0.97], [45, 1]]);

export function skyGain(sunY: number, mean: RGB) {
  const deg = (Math.asin(sunY) * 180) / Math.PI;
  return (SKY * SKY_LEVEL(deg)) / Math.max(luminance(mean), 1e-9);
}
export const skyFade = (y: number) => smooth(-0.29, -0.17, y);

export const golden = (deg: number) => smooth(20, 9, deg) * smooth(-2, 1.5, deg);

const GLOW: [number, RGB][] = [[0, [1, 0.4, 0.12]], [3, [1, 0.47, 0.15]], [6, [1, 0.54, 0.2]], [12, [1, 0.66, 0.34]], [22, [1, 0.86, 0.68]]];

export function daylight(t: RGB, deg: number): RGB {
  const c = sunChroma(t), w = smooth(24, 12, deg) * 0.75;
  if (w <= 0) return c;
  let i = 1;
  while (i < GLOW.length - 1 && deg > GLOW[i][0]) i++;
  const [a, ca] = GLOW[i - 1], [b, cb] = GLOW[i];
  return chroma(mixc(c, chroma(mixc(ca, cb, Math.min(1, Math.max(0, (deg - a) / (b - a))))), w));
}

export function sunChroma(t: RGB, k = 0.72, floor = 0.5): RGB {
  const c = chroma(t);
  const o: RGB = [1.05 * Math.max(c[0], 0.05) ** k, Math.max(c[1], 0.05) ** k, 0.93 * Math.max(c[2], 0.05) ** k];
  o[1] = Math.max(o[1], o[0] * floor); o[2] = Math.max(o[2], o[0] * 0.18);
  return chroma(o);
}

export function gradeSky(a: Float32Array | RGB, i: number, out: Float32Array | number[], o: number, k: number, sat: number, dusk: number) {
  let r = a[i] * k, g = a[i + 1] * k, b = a[i + 2] * k;
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (l <= 0) { out[o] = out[o + 1] = out[o + 2] = 0; return; }
  if (dusk > 0) {
    const ex = Math.max(0, g - (r * 0.45 + b * 0.55) * 0.93 - Math.max(0, r - g) * 0.6) * dusk;
    const warm = smooth(0.9, 0.3, b / Math.max(r, 1e-12));
    g -= ex * 0.55; r += ex * (0.9 + 0.6 * warm); b += ex * 0.5 * (1 - warm);
  }
  const l2 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const s = lerp(1 + (sat - 1) * 0.8 * dusk, sat, smooth(0.8, 2.2, b / Math.max(r, 1e-12)));
  const n = l / Math.max(l2, 1e-30);
  r = l2 + (r - l2) * s; g = l2 + (g - l2) * s; b = l2 + (b - l2) * s;
  b = Math.max(b, r * 0.12 * dusk);
  out[o] = Math.max(0, r) * n; out[o + 1] = Math.max(0, g) * n; out[o + 2] = Math.max(0, b) * n;
}

export const sunLevel = (deg: number) => (deg < -1 ? 0 : SUN * SUN_LEVEL(deg) * smooth(-1, 0.5, deg));
export const fillLevel = (deg: number) => FILL * FILL_LEVEL(deg);

export const SEAM = 0.05;
export const pressAt = (sunY: number): [number, number] => { const low = smooth(0.45, 0.12, sunY); return [lerp(0.6, 0.22, low), lerp(2, 0.6, low)]; };
export const rolled = (c: RGB, [knee, span]: [number, number]): RGB => {
  const l = luminance(c);
  if (l <= knee) return c;
  return scale(c, (knee + (1 - 1 / (1 + (l - knee) / span)) * span) / l);
};

export function warmLowSun(t: ViewTable, mean: number, colour: RGB) {
  const y = t.sunY, w = smooth(0.4, 0.12, y) * smooth(-0.07, 0.01, y);
  if (w <= 0) return;
  const sx = Math.sqrt(1 - y * y), hot = mixc(colour, GOLD, 0.7), soft = mixc(colour, PEACH, 0.6);
  const R = t.rayleigh, M = t.mie;
  for (let j = 0; j < VIEW_H; j++) {
    const v = j / (VIEW_H - 1), e = v * v * Math.PI * 0.5, mu = Math.sin(e), ce = Math.cos(e);
    const lift = Math.exp(-Math.max(0, mu - Math.max(y, 0)) * 9) * smooth(0.6, 0.1, mu - Math.max(y, 0));
    for (let i = 0; i < VIEW_W; i++) {
      const u = i / (VIEW_W - 1), ca = Math.cos(u * u * Math.PI), o = (j * VIEW_W + i) * 3;
      const side = (0.5 + 0.5 * ca) ** 9 * lift * w;
      const near = smooth(0.85, 1, ce * ca * sx + mu * y) * w;
      const lr = luminance(R, o), lm = luminance(M, o);
      for (let c = 0; c < 3; c++) {
        R[o + c] = lerp(R[o + c], soft[c] * lr, 0.6 * side) + soft[c] * mean * 0.35 * side;
        M[o + c] = lerp(M[o + c], hot[c] * lm, 0.8 * Math.max(near, side, 0.45 * w)) * lerp(1, 0.55, Math.max(near, 0.4 * w));
      }
    }
  }
}
const GOLD = chroma([1, 0.5, 0.16]), PEACH = chroma([1, 0.55, 0.3]);

export const SEEN = {
  lift: 0.6, ease: 0.5,
  azure: chroma([0.565, 1.06, 1.65]), aces: chroma([0.28, 1.02, 2.8]), deep: 2.35,
};
export interface SeenTone { top: number; lift: number; hue: number; azure: RGB }

export function seenAt(sunY: number, graded = true): SeenTone {
  const on = smooth(-0.05, 0.14, sunY), day = smooth(0.1, 0.4, sunY);
  return { top: lerp(0.26, 0.62, day), lift: SEEN.lift * on, hue: on * lerp(0.6, 1, day), azure: graded ? SEEN.azure : SEEN.aces };
}

export function seenSky(c: RGB, t: SeenTone): RGB {
  if (t.lift <= 0) return c;
  const l = Math.max(luminance(c), 1e-5), u = Math.max(0, Math.log2(t.top / Math.max(l, t.top / 16)));
  const out = l * 2 ** ((t.lift * u * u) / (u + SEEN.ease));
  const blue = (c[2] - c[0]) / l, amp = Math.min(1.2, Math.max(0, blue / SEEN.deep)) ** 0.65, w = t.hue * smooth(0, 0.6, blue);
  const f = (i: number) => Math.max(0, lerp(c[i] / l, 1 + (t.azure[i] - 1) * amp, w)) * out;
  return [f(0), f(1), f(2)];
}
