import type { Stance } from '../../../characters/api.ts';
import type { Outline } from './outline.ts';

export const BODIES = 4, ROWS = 14, RAYS = 32;
export const REACH = 2.4;

export const LOOK = {
  contact: 0.55, cast: 0.62,
  flat: 0.45,
  dark: 0.6,
};

const AWAY = /^(drive|ride|ride_stand|car_enter|car_exit|vault|mantle)$/;
export const stands = (anim: string) => !AWAY.test(anim);

export interface Cast {
  x: number; z: number;
  lead: number; lit: number;
  ground: number;
  stairs: boolean;
  treads: number[];
  fade: number;
}

export const TRIM = 0.94;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function pack(out: Float32Array, i: number, s: Stance, c: Cast): number {
  const P = s.points, o = i * ROWS * 4, k = s.size;
  const put = (r: number, x: number, y: number, z: number, w: number) => { const q = o + r * 4; out[q] = x; out[q + 1] = y; out[q + 2] = z; out[q + 3] = w; };
  const hx = P[24], hy = P[25], hz = P[26];
  const cx = (hx * 2 + P[3] + P[15]) / 4, cz = (hz * 2 + P[5] + P[17]) / 4;
  const low = Math.min(P[1], P[4], P[7], P[13], P[16], P[19]);
  const air = Math.max(0, low - c.ground - 0.1);
  const light = mix(LOOK.dark, 1, c.lit) * c.fade;
  const run = Math.hypot(c.x, c.z) * mix(0.55, 1, c.lead);
  const len = Math.hypot(c.x, c.z) || 1, dx = (c.x / len) * run, dz = (c.z / len) * run;
  const top = Math.min(2, Math.max(0.3, P[31] - c.ground));
  const radius = Math.min(REACH, 0.75 * k + run * top);
  const band = c.stairs ? 0.6 : 0.3;
  put(0, cx, c.ground, cz, radius);
  put(1, dx, dz, LOOK.cast * mix(LOOK.flat, 1, c.lead) * light * Math.max(0, 1 - air / 0.8), LOOK.contact * mix(0.8, 1, c.lit) * c.fade);
  put(2, k, Math.max(0.035, s.half), c.lead, band);
  for (let n = 0; n < 11; n++) put(3 + n, P[n * 3], P[n * 3 + 1], P[n * 3 + 2], 0);
  if (c.stairs) for (let f = 0; f < 2; f++) {
    const y = c.treads[f], q = f * 12, r = o + (3 + f * 4) * 4, known = Number.isFinite(y);
    out[r + 3] = known ? y : c.ground;
    out[r + 7] = known ? Math.max(0, Math.min(P[q + 1], P[q + 4], P[q + 7]) - y - 0.1) : 0;
    out[r + 11] = known ? 1 : 0;
  }
  const upright = Math.min(1, Math.max(0, (hy - c.ground - 0.35 * k) / (0.4 * k)));
  out[o + 11 * 4 + 3] = upright;
  out[o + 12 * 4 + 3] = c.stairs ? 1 : 0;
  return radius;
}

export function footprint(D: Float32Array, i: number, O: Outline) {
  const o = i * ROWS * 4, g = D[o + 1], dx = D[o + 4], dz = D[o + 5], casts = D[o + 6] > 0, k = D[o + 8], half = D[o + 9], band = D[o + 11];
  const at = (n: number) => o + (3 + n) * 4;
  const stair = D[at(9) + 3] > 0;
  O.clear();
  const end = (x: number, y: number, z: number, r: number) => {
    for (let s = 0; s < 2; s++) {
      const h = Math.max(0, y - (s ? g + band : g - band));
      O.disc(x + dx * h, z + dz * h, r * k + h * 0.24 + 0.04);
    }
  };
  for (let f = 0; f < 2; f++) {
    const a = at(f * 4), b = at(f * 4 + 1), t = at(f * 4 + 2), n = at(f * 4 + 3);
    const floor = stair ? D[a + 3] : g, gap = stair ? D[b + 3] : Math.max(0, Math.max(D[a + 1], D[b + 1], D[t + 1]) - g);
    const r = half * 0.55 + 0.03 + Math.min(0.6, 0.16 + gap * 1.6);
    O.disc(D[a], D[a + 2], r); O.disc(D[t], D[t + 2], r);
    if (!casts) continue;
    end((D[a] + D[b]) / 2, stair ? floor : (D[a + 1] + D[b + 1]) / 2, (D[a + 2] + D[b + 2]) / 2, 0.08);
    end(D[n], D[n + 1], D[n + 2], 0.1);
  }
  if (!casts) return;
  const h = at(8), e = at(10);
  end(D[h], D[h + 1], D[h + 2], 0.2); end(D[e], D[e + 1], D[e + 2], 0.16);
}
