
import type { Frontage } from '../layout.ts';
import { GRID, ROWS } from '../scenes.ts';
import { VARIANTS, type Scene } from '../style.ts';

export const SCENES = Object.keys(VARIANTS) as Scene[];
export const ROOM_CODES = 64, HEIGHT_STEP = 0.04, DEPTH_STEP = 0.5, DEPTH_CODES = 32;

export function cellIndex(cell: readonly number[]) {
  if (Math.abs(cell[2] - 1 / GRID) > 1e-6) return -1;
  return Math.round(cell[0] * GRID) + Math.round((1 - cell[1]) * ROWS - 1) * GRID;
}

const q = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.round(v)));

export function packRoom(room: number, height: number, depth: number) {
  return -(1 + room + ROOM_CODES * (q(height / HEIGHT_STEP, 256) + 256 * q(depth / DEPTH_STEP, DEPTH_CODES)));
}

export function unpackRoom(v: number) {
  if (v > -0.5) return null;
  const c = Math.round(-v) - 1, rest = Math.floor(c / ROOM_CODES);
  return { room: c % ROOM_CODES, height: (rest % 256) * HEIGHT_STEP, depth: Math.floor(rest / 256) * DEPTH_STEP };
}

const reach = new WeakMap<Frontage, number>();

export function depthBehind(f: Frontage): number {
  let d = reach.get(f);
  if (d !== undefined) return d;
  d = 15.5;
  const ring = f.building?.polygon?.[0];
  if (ring?.length) {
    let least = Infinity;
    for (const k of [0.3, 0.5, 0.7]) {
      const x = f.ox + f.tx * f.width * k, z = f.oz + f.tz * f.width * k, dx = -f.nx, dz = -f.nz;
      let far = Infinity;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, az] = ring[j], ex = ring[i][0] - ax, ez = ring[i][1] - az, den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((ax - x) * ez - (az - z) * ex) / den, s = ((ax - x) * dz - (az - z) * dx) / den;
        if (t > 2.5 && s >= 0 && s <= 1 && t < far) far = t;
      }
      if (far < least) least = far;
    }
    if (Number.isFinite(least)) d = Math.max(3.5, least - 0.4);
  }
  reach.set(f, d);
  return d;
}

export function paneRoom(f: Frontage | undefined, cell: readonly number[], room: readonly number[], given: number, otherwise: number) {
  const i = cellIndex(cell);
  if (i < 0 || i >= ROOM_CODES || given <= 0) return otherwise;
  const depth = given < 2 || !f ? given : depthBehind(f);
  return packRoom(i, room[3] - room[1], depth);
}
