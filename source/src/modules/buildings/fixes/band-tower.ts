
import { SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Model } from '../model.ts';

const ID = 'osm:way/899290170';
const surf = (c: number, s: number = SURF.metal): Surf => ({ c, s });
const FRAME = surf(0x5d636b), BRACE = surf(0x8a9096), STAIR = surf(0x4a4f56), RAIL = surf(0x2c3036);
const CLAD = surf(0x1f2f52, SURF.panel), TRIM = surf(0xc9ccd0), CONCRETE = surf(0xa8a49b, SURF.concrete), DECK = surf(0x6d7073, SURF.concrete);
const ROOF = surf(0x5b7196, SURF.seam), SOFFIT = surf(0xb9bcc0, SURF.panel);

const F = 1.8, HALF = 2.4, BACK = -2.1, FRONT = 2.7;
export const LEVELS = { low: 12, high: 15.6, top: 18.7 };
const FLIGHTS = 8, RISE = LEVELS.low / FLIGHTS, RUN = 1.0;

export function bandTower(model: Model, m: MeshBuf, lod: number, solid = false): boolean {
  if (model.id !== ID || model.masses.length !== 1) return false;
  const b = model.box, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, y0 = model.base;
  const P = (x: number, y: number, z: number): P3 => [cx + x, y0 + y, cz + z];
  const box = (s: Surf, x0: number, x1: number, a: number, c: number, z0: number, z1: number, open = 0) => m.paint(s).box(cx + (x0 + x1) / 2, y0 + a, cz + (z0 + z1) / 2, x1 - x0, c - a, z1 - z0, 1, 0, open);
  const bar = (s: Surf, w: number, a: P3, c: P3) => m.paint(s).beam(P(...a), P(...c), w);
  const { low, high, top } = LEVELS, eave = top - 0.3;

  if (solid) {
    box(FRAME, -F - 0.12, F + 0.12, -1.5, low, -F - 0.12, F + 0.12, 3);
    box(FRAME, -HALF, HALF, low - 0.3, top, BACK, FRONT);
    return true;
  }
  const near = lod === 0, far = lod >= 2;

  if (!far) box(CONCRETE, -F - 0.5, F + 0.5, -1, 0.12, -F - 0.5, F + 0.5, 1);
  const legs: [number, number][] = [[-F, -F], [F, -F], [F, F], [-F, F]];
  for (const [x, z] of legs) {
    box(FRAME, x - 0.13, x + 0.13, 0, eave, z - 0.13, z + 0.13, 3);
    if (near) box(CONCRETE, x - 0.3, x + 0.3, 0.12, 0.4, z - 0.3, z + 0.3, 1);
  }
  const BAYS = 4, bay = low / BAYS;
  for (let k = 0; k < BAYS; k++) {
    const a = k * bay + (k ? 0 : 0.3), c = (k + 1) * bay - 0.1;
    legs.forEach(([x, z], i) => {
      const [u, v] = legs[(i + 1) % 4];
      if (k < BAYS - 1) bar(FRAME, 0.18, [x, c, z], [u, c, v]);
      if (!k && !i) return;
      bar(BRACE, far ? 0.16 : 0.1, [x, a, z], [u, c, v]);
      if (!far) bar(BRACE, 0.1, [u, a, v], [x, c, z]);
    });
  }

  const flight = (a: number, c: number, dir: number, z: number, w: number) => {
    const x0 = -RUN * dir, x1 = RUN * dir, n = 8;
    if (far) return;
    for (const e of [-w / 2, w / 2]) {
      bar(STAIR, 0.14, [x0, a - 0.05, z + e], [x1, c - 0.05, z + e]);
      if (near) bar(RAIL, 0.05, [x0, a + 0.95, z + e], [x1, c + 0.95, z + e]);
    }
    if (near) for (let i = 0; i < n; i++) {
      const t0 = x0 + ((x1 - x0) * i) / n, t1 = x0 + ((x1 - x0) * (i + 1)) / n, y = a + ((c - a) * (i + 1)) / n;
      box(STAIR, Math.min(t0, t1), Math.max(t0, t1), y - 0.06, y, z - w / 2, z + w / 2);
    } else {
      const q = [P(x0, a, z - w / 2), P(x1, c, z - w / 2), P(x1, c, z + w / 2), P(x0, a, z + w / 2)];
      m.paint(STAIR).faceTo(q, 0, 1, 0); m.faceTo(q, 0, -1, 0);
    }
  };
  for (let k = 0; k < FLIGHTS; k++) {
    const dir = k % 2 ? -1 : 1, c = (k + 1) * RISE;
    flight(k * RISE, c, dir, dir > 0 ? -0.75 : 0.3, 0.95);
    if (k < FLIGHTS - 1 && !far) {
      const [x0, x1] = dir > 0 ? [RUN, F - 0.05] : [-F + 0.05, -RUN];
      box(STAIR, x0, x1, c - 0.12, c, -1.25, 0.8);
      if (near) box(RAIL, dir * (F - 0.1) - 0.03, dir * (F - 0.1) + 0.03, c + 0.95, c + 1, -1.25, 0.8);
    }
  }

  const deck = (y: number, above: number) => {
    box(DECK, -HALF + 0.05, HALF - 0.05, y - 0.3, y, BACK + 0.05, FRONT - 0.05);
    const t = 0.1, r = y + 1.1;
    box(CLAD, -HALF, HALF, y - 0.35, r, FRONT - t, FRONT);
    for (const s of [-1, 1]) box(CLAD, s < 0 ? -HALF : HALF - t, s < 0 ? -HALF + t : HALF, y - 0.35, r, BACK, FRONT - t);
    box(CLAD, -HALF + t, HALF - t, y - 0.35, above, BACK, BACK + t);
    if (far) return;
    box(TRIM, -HALF - 0.04, HALF + 0.04, r, r + 0.07, FRONT - t - 0.04, FRONT + 0.04);
    for (const s of [-1, 1]) {
      const x = s * (HALF - t / 2);
      box(TRIM, x - 0.09, x + 0.09, r, r + 0.07, BACK + t, FRONT - t - 0.04);
      box(FRAME, x - 0.07, x + 0.07, r, above, FRONT - 0.15, FRONT - 0.01, 3);
      if (near) for (const z of [-F, F]) bar(FRAME, 0.14, [s * F, y - 1.5, z], [s * (HALF - 0.15), y - 0.3, z]);
    }
    if (near) for (const x of [-F, F]) bar(FRAME, 0.14, [x, y - 1.5, F], [x, y - 0.3, FRONT - 0.15]);
  };
  deck(low, high - 0.3);
  deck(high, eave);
  for (const [k, dir] of [[0, 1], [1, -1]]) flight(low + (k * (high - low)) / 2, low + ((k + 1) * (high - low)) / 2, dir, k ? -0.45 : -1.45, 0.9);
  if (!far) box(STAIR, RUN, F - 0.05, (low + high) / 2 - 0.12, (low + high) / 2, -1.9, 0);

  const o = 0.3;
  box(CLAD, -HALF - o, HALF + o, eave, top, BACK - o, FRONT + o, 3);
  const lid = (y: number) => [P(-HALF - o, y, BACK - o), P(HALF + o, y, BACK - o), P(HALF + o, y, FRONT + o), P(-HALF - o, y, FRONT + o)];
  m.paint(ROOF).faceTo(lid(top), 0, 1, 0);
  m.paint(SOFFIT).faceTo(lid(eave), 0, -1, 0);
  return true;
}
