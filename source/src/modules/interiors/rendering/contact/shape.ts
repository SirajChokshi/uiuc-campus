import type { Quality } from '../../../../core/types.ts';
import type { Stance } from '../../../characters/api.ts';
import type { Outline } from '../../../homes/rendering/contact/outline.ts';
import { isSeated } from '../../../characters/climb/indoor/names.ts';

export const MOST = 4, ROWS = 14, RAYS = 24;
export const REACH = 2.2;

export interface Budget {   bodies: number;   far: number }
export const BUDGETS: Partial<Record<Quality, Budget>> = {
  medium: { bodies: 2, far: 8 },
  high: { bodies: 3, far: 10 },
  ultra: { bodies: 4, far: 10 },
};

export const LOOK = {
  contact: 0.85, cast: 0.72,
  flat: 0.75,
  pool: 0.62, poolLit: 0.5,
  dark: 0.8,
  seated: 0.6,
};

export const TRIM = 1;

const AWAY = new Set(['drive', 'ride', 'ride_stand', 'car_enter', 'car_exit', 'vault', 'mantle', 'down', 'get_up', 'roll', 'kneel', 'sit_ground']);
export const upright = (anim: string) => !isSeated(anim) && !AWAY.has(anim) && !anim.startsWith('tumble_');
export const footed = (anim: string) => !AWAY.has(anim) && !anim.startsWith('tumble_');
export const footedHero = (anim: string) => footed(anim) || anim === 'kneel' || anim === 'sit_ground';
export const BAND = { level: 0.14, stairs: 0.5 };

export interface Ranked { d: number; fade: number }
const EDGE = 3, TURN = 1.2;

export function choose(list: Ranked[], B: Budget): number {
  list.sort((a, b) => a.d - b.d);
  const cut = list.length > B.bodies ? list[B.bodies].d : Infinity;
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    r.fade = i < B.bodies ? Math.min(1, Math.max(0, (B.far - r.d) / EDGE), Math.max(0, (cut - r.d) / TURN)) : 0;
    if (r.fade > 0.02) n = i + 1; else r.fade = 0;
  }
  return n;
}

export interface Cast {
  x: number; z: number;
  lead: number; lit: number;
  ground: number;
  fade: number;
  stairs?: boolean;
  seated?: boolean;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const midX = (P: Float32Array) => (P[24] * 2 + P[3] + P[15]) / 4;
export const midZ = (P: Float32Array) => (P[26] * 2 + P[5] + P[17]) / 4;

export function pack(out: Float32Array, i: number, s: Stance, c: Cast) {
  const P = s.points, o = i * ROWS * 4, k = s.size, g = c.ground;
  const put = (r: number, x: number, y: number, z: number, w: number) => { const q = o + r * 4; out[q] = x; out[q + 1] = y; out[q + 2] = z; out[q + 3] = w; };
  const cx = midX(P), cz = midZ(P);
  const air = Math.max(0, Math.min(Math.min(P[1], P[4], P[7]), Math.min(P[13], P[16], P[19])) - g - 0.1);
  const seat = c.seated ? LOOK.seated : 1, light = mix(LOOK.dark, 1, c.lit) * c.fade * seat;
  const len = Math.hypot(c.x, c.z) || 1, run = Math.hypot(c.x, c.z) * mix(0.35, 1, c.lead), dx = (c.x / len) * run, dz = (c.z / len) * run;
  const on = Math.max(0, 1 - air / 0.8), cast = LOOK.cast * mix(LOOK.flat, 1, c.lead) * light * on;
  const top = Math.min(2, Math.max(0.3, P[31] - g));
  put(0, cx, g, cz, cast > 0 ? Math.min(REACH, 0.95 * k + run * top) : 0.8 * k);
  put(1, dx, dz, cast, LOOK.contact * mix(0.8, 1, c.lit) * c.fade);
  put(2, k, Math.max(0.035, s.half), c.lead, c.stairs ? BAND.stairs : BAND.level);
  for (let n = 0; n < 11; n++) put(3 + n, P[n * 3], P[n * 3 + 1], P[n * 3 + 2], 0);
  out[o + 11 * 4 + 3] = c.seated ? 1 : Math.min(1, Math.max(0, (P[25] - g - 0.35 * k) / (0.4 * k)));
  out[o + 12 * 4 + 3] = mix(LOOK.pool, LOOK.poolLit, c.lead) * mix(0.8, 1, c.lit) * c.fade * on * seat * (c.stairs ? 1.25 : 1);
}

export function footprint(D: Float32Array, i: number, O: Outline) {
  const o = i * ROWS * 4, g = D[o + 1], dx = D[o + 4], dz = D[o + 5], casts = D[o + 6] > 0, k = D[o + 8];
  const at = (n: number) => o + (3 + n) * 4;
  const end = (x: number, y: number, z: number, r: number) => {
    const h = Math.max(0, y - g + 0.05);
    O.disc(x + dx * h, z + dz * h, r * k + h * 0.24 + 0.04);
  };
  O.clear();
  for (let f = 0; f < 2; f++) {
    const a = at(f * 4), b = at(f * 4 + 1), n = at(f * 4 + 3), x = (D[a] + D[b]) / 2, z = (D[a + 2] + D[b + 2]) / 2;
    O.disc(x + dx * 0.25, z + dz * 0.25, casts ? 0.7 * k + 0.02 : 0.3);
    if (!casts) { O.disc(x, z, 0.4); continue; }
    end(x, (D[a + 1] + D[b + 1]) / 2, z, 0.08); end(D[n], D[n + 1], D[n + 2], 0.1);
  }
  if (!casts) return;
  const h = at(8), e = at(10);
  end(D[h], D[h + 1], D[h + 2], 0.2); end(D[e], D[e + 1], D[e + 2], 0.16);
}
