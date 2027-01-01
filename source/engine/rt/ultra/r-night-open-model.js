import { smooth, clamp01 } from './r-env-model.js';

export const CROPS = 12;
export const STEP = 32;

export const FIELD = {
  reach: 100,
  share: [0.25, 0.5],
  lamps: [15, 60],
};

export function fieldWeight({ w, h, step, crop, lamp }, F = FIELD) {
  const r = Math.max(1, Math.round(F.reach / step)), K = [];
  for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
    const d = Math.hypot(a, b) / r;
    if (d <= 1) K.push([a, b, 1 - d * d * 0.75]);
  }
  const out = new Uint8Array(w * h), ha = (step * step) / 1e4;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let c = 0, l = 0, n = 0;
    for (const [a, b, k] of K) {
      const x = i + a, z = j + b;
      if (x < 0 || z < 0 || x >= w || z >= h) continue;
      c += crop[z * w + x] * k; l += lamp[z * w + x] * k; n += k;
    }
    out[j * w + i] = Math.round(255 * smooth(F.share[0], F.share[1], c / n) * (1 - smooth(F.lamps[0], F.lamps[1], l / n / ha)));
  }
  return out;
}

export function fieldAt(M, map, x, z) {
  const fx = (x - M.x0) / M.step - 0.5, fz = (z - M.z0) / M.step - 0.5, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const g = (a, b) => (a < 0 || b < 0 || a >= M.w || b >= M.h ? 0 : map[b * M.w + a] / 255);
  return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
}

export const OPEN = {
  from: -9, full: -16,
  plant: 0.55, crop: 0.55, red: 0.65, blue: 1.05,
  ev: -0.25,
  sky: 0.9, glow: 0.8, cloud: 0.95,
  haze: 0.0007, veil: 0.7,
};

export const nightOf = (E) => (E.live === false ? 0 : smooth(OPEN.from, OPEN.full, E.sunElev ?? 30));

export function grade(o, w, K = OPEN) {
  if (w > 0) o[1] += K.ev * w;
}

const ZENITH = [0.0095, 0.0125, 0.021], HORIZON = [0.022, 0.027, 0.04], CITY = [0.046, 0.035, 0.028];

export function cityAt(a) {
  const c = (o) => Math.cos(a + o) * 0.5 + 0.5;
  return c(2.6) * 0.45 + c(0.5) ** 4 * 0.3 + 0.75 - c(-1.5) ** 3 * 1.6;
}

export const cityHour = (h) => 1 - 0.25 * (h < 12 ? smooth(0, 4, h) : 0);

export function sky(U, E, w, K = OPEN) {
  U[10] = w;
  if (w <= 0) return;
  const city = cityHour(E.hour) * K.glow, open = 1 - clamp01(U[39]);
  U[11] = city * K.sky;
  for (let i = 0; i < 3; i++) {
    const mean = () => U[24 + i] + U[28 + i] * 0.2 + U[20 + i] * 0.4 + U[16 + i] * 0.22, was = mean();
    U[24 + i] += (ZENITH[i] * K.sky - U[24 + i]) * w;
    U[28 + i] += (HORIZON[i] * K.sky - U[28 + i]) * w;
    U[20 + i] += ((CITY[i] * city * 0.2 + HORIZON[i] * 0.8) * K.cloud * K.sky - U[20 + i]) * w;
    U[48 + i] *= 1 + (was / Math.max(mean() + CITY[i] * U[11] * 0.15 * w, 1e-5) - 1) * open;
  }
}

export function horizon(a, hour, K = OPEN) {
  const k = cityAt(a), city = cityHour(hour) * K.glow, fall = Math.exp((k * 1.5 - 6.5) * 0.05) * 0.8 + Math.exp(-0.09) * 0.2;
  const dim = 1 - 0.55 * clamp01(-k * 1.3) * fall;
  return [0, 1, 2].map((i) => (HORIZON[i] * dim + CITY[i] * city * Math.max(k, 0) * fall) * K.sky);
}

export function haze(U, E, w, K = OPEN) {
  const k = w * (1 - clamp01(E.deck ?? 0)) * (1 - smooth(0.001, 0.003, E.fogDensity ?? 0));
  if (k <= 0.01 || K.haze <= 0) return false;
  const c = horizon(-2.6, E.hour, K), s = horizon(1.5, E.hour, K);
  U[0] = Math.cos(-2.6); U[1] = 0; U[2] = Math.sin(-2.6); U[3] = k;
  for (let i = 0; i < 3; i++) { U[8 + i] = s[i] * K.veil; U[4 + i] = Math.max(0, c[i] - s[i]) * K.veil * 1.6; }
  U[7] = K.haze;
  return true;
}
