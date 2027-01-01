// r-env-low: shape of direct light under a low morning sun in clear weather.
// Sunlight at 8:00, with the golden tint of r-env-post and r-daygrade's warmth on top, turns sunlit asphalt
// yellow-brown. Part of the warmth the morning sun has over the 15:45 sun is taken out here, and part of the
// golden tint in r-env-post-low.js. The evening, cloud, fog and rain are left as they are.
import { smooth, lum } from './r-env-model.js';

export const LOW = {
  /** Share of the morning sun's extra warmth (over the 15:45 sun) taken out. */
  sun: 0.25,
  /** Share of r-env-post's warm highlight tint taken out. None of it is taken looking toward the sun. */
  high: 0.7,
  /** Degrees of sun elevation: gone above `top`, whole below `full`, leaving between `set[1]` and `set[0]`. */
  top: 26, full: 14, set: [-1, 3],
};

const num = (x, d = 0) => (Number.isFinite(x) ? x : d);

/** 0..1 strength of the morning treatment for a solved state. */
export function morningWeight(S) {
  const el = num(S.sunElev, 90);
  if (S.moon || el >= LOW.top || el <= LOW.set[0]) return 0;
  // The turn lies at midday, where the sun stands above `top`.
  const am = smooth(13.5, 12, num(S.hour, 24));
  if (am <= 0) return 0;
  // Clear weather only (cloud 0.4, direct 1, fog 0.0005). Gone by `cloudy`, and early on the way into fog or rain.
  const clear = smooth(0.68, 0.48, num(S.cloud, 0.4)) * smooth(0.72, 0.95, num(S.direct, 1)) * smooth(0.3, 0.05, num(S.gloom))
    * smooth(0.0011, 0.00065, num(S.fogDensity, 0.0005)) * smooth(0.1, 0, num(S.rain) + num(S.snow) + num(S.storm));
  return am * clear * smooth(LOW.top, LOW.full, el) * smooth(LOW.set[0], LOW.set[1], el);
}

const undo = new WeakMap(), back = [0, 0, 0];
/** The sunlight with the colour r-env-model solved, for the haze, which keeps that colour. */
export function solvedKey(S) {
  const u = undo.get(S);
  if (!u) return S.keyColor;
  for (let i = 0; i < 3; i++) back[i] = S.keyColor[i] * u[i];
  return back;
}

/** Adjusts the solved state S in place (keyColor, groundColor) before gains are recomputed. */
export function lowLight(S, home) {
  undo.delete(S);
  const w = morningWeight(S) * LOW.sun;
  const K = S.keyColor, l = lum(K), l0 = lum(home.key);
  if (w <= 0 || l <= 1e-4 || l0 <= 1e-4) return;
  const up = Math.max(0.15, S.sunDir[1]) / Math.PI, u = [0, 0, 0];
  // Both colours have the same luminance, so their mix keeps it.
  for (let i = 0; i < 3; i++) {
    const was = K[i], now = was + ((home.key[i] / l0) * l - was) * w;
    u[i] = was / Math.max(now, 1e-9);
    S.groundColor[i] *= (S.skyColor[i] + now * up) / Math.max(S.skyColor[i] + was * up, 1e-9);
    K[i] = now;
  }
  undo.set(S, u);
}
