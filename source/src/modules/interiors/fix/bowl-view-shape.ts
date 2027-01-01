
import type { XZ } from '../../../core/data.ts';
import { clamp } from '../geom.ts';
import { FL, SEAT_D, SEAT_W, SHEET, TILES, TURF_X, TURF_Z, type Tile } from './bowl-view-art.ts';

type V = [number, number, number];
export const STRIDE = 13;

const FRONT = 38, BACK = 60, NORTH = -68, SOUTH = 62, OUTER = 99, END = 106;
const NAVY = 0x1b3358, CONC = 0x8e8d89, PALE = 0xd2d0c9, DARK = 0x3a3a3c, BRICK = 0x84503f, GOLD = 0xf0c419, WHITE = 0xffffff;

const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: XZ, b: XZ, t: number): XZ => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const at = (p: XZ, y: number): V => [p[0], y, p[1]];

interface Look { c?: number; tile?: Tile; lit?: number; glow?: number }

export class Shape {
  v: number[] = [];
  i: number[] = [];
  quad(a: V, b: V, c: V, d: V, { c: col = WHITE, tile = TILES.plain, lit = 0.6, glow = 0 }: Look = {}) {
    let nx = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), ny = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), nz = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-6) return;
    nx /= l; ny /= l; nz /= l;
    const mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2, mz = (a[2] + c[2]) / 2;
    const away = nx * -mx + ny * (60 - my) * 4 + nz * -mz < 0;
    if (away) { nx = -nx; ny = -ny; nz = -nz; }
    const [x, y, w, h] = tile, u0 = x / SHEET, u1 = (x + w) / SHEET, v1 = 1 - y / SHEET, v0 = 1 - (y + h) / SHEET;
    const r = lin(col >> 16), g = lin((col >> 8) & 255), bl = lin(col & 255), n = this.v.length / STRIDE;
    const put = (p: V, s: number, t: number) => this.v.push(p[0], p[1], p[2], nx, ny, nz, s, t, r, g, bl, lit, glow);
    put(a, u0, v0); put(b, u1, v0); put(c, u1, v1); put(d, u0, v1);
    if (away) this.i.push(n, n + 2, n + 1, n, n + 3, n + 2); else this.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  wall(p: XZ, q: XZ, y0: number, y1: number, look: Look, span = 0) {
    if (y1 - y0 < 0.05) return;
    const n = span ? Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / span)) : 1;
    for (let k = 0; k < n; k++) {
      const a = mix(p, q, k / n), b = mix(p, q, (k + 1) / n);
      this.quad(at(a, y0), at(b, y0), at(b, y1), at(a, y1), look);
    }
  }
  flat(x0: number, z0: number, x1: number, z1: number, y: number, look: Look) {
    const a = Math.min(x0, x1), b = Math.max(x0, x1), c = Math.min(z0, z1), d = Math.max(z0, z1);
    if (b - a > 0.05 && d - c > 0.05) this.quad([a, y, d], [b, y, d], [b, y, c], [a, y, c], look);
  }
  block(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, look: Look, top: Look = { c: 0x77787a, lit: 0.2 }, span = 0) {
    const a = Math.min(x0, x1), b = Math.max(x0, x1), c = Math.min(z0, z1), d = Math.max(z0, z1);
    this.wall([a, d], [b, d], y0, y1, look, span); this.wall([b, d], [b, c], y0, y1, look, span);
    this.wall([b, c], [a, c], y0, y1, look, span); this.wall([a, c], [a, d], y0, y1, look, span);
    this.flat(a, c, b, d, y1, top);
  }
  rake(f0: XZ, f1: XZ, b0: XZ, b1: XZ, y0: number, y1: number, tile: Tile = TILES.seats, lit = 0.55) {
    const len = Math.hypot(f1[0] - f0[0], f1[1] - f0[1]), deep = Math.hypot(b0[0] - f0[0], b0[1] - f0[1], y1 - y0);
    if (deep < 0.5) return;
    const n = Math.max(1, Math.round(len / SEAT_W)), m = Math.max(1, Math.round(deep / SEAT_D));
    const p = (u: number, t: number) => at(mix(mix(f0, f1, u), mix(b0, b1, u), t), lerp(y0, y1, t));
    const flip = (f1[0] - f0[0]) * (b0[1] - f0[1]) - (f1[1] - f0[1]) * (b0[0] - f0[0]) > 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const u0 = (flip ? i + 1 : i) / n, u1 = (flip ? i : i + 1) / n, t0 = j / m, t1 = (j + 1) / m;
      this.quad(p(u0, t0), p(u1, t0), p(u1, t1), p(u0, t1), { tile, lit });
    }
  }
}

export interface Around {
  floor: number;
  west: number; east: number; north: number;
  south: boolean;
  clear: [XZ, XZ];
}

export function around(floor: number, outlines: XZ[][]): Around {
  const o: Around = { floor, west: Infinity, east: Infinity, north: Infinity, south: false, clear: [[NORTH, SOUTH], [NORTH, SOUTH]] };
  const edges = [new Map<number, number>(), new Map<number, number>()];
  for (const ring of outlines) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
    for (let k = 0; k < n; k++) {
      const [x, z] = mix(a, b, k / n);
      if (Math.abs(z) < 55) { const e = edges[x < 0 ? 0 : 1], k = Math.round(z / 4); e.set(k, Math.min(e.get(k) ?? Infinity, Math.abs(x))); }
      if (Math.abs(x) < 30 && z < 0) o.north = Math.min(o.north, -z);
      if (Math.abs(x) < 45 && z > SOUTH) o.south = true;
      const c = o.clear[x < 0 ? 0 : 1];
      if (Math.abs(x) > 60) { if (z < 0) c[0] = Math.max(c[0], z + 1); else c[1] = Math.min(c[1], z - 1); }
    }
  }
  [o.west, o.east] = edges.map((e) => { const d = [...e.values()].sort((a, b) => a - b); return d.length ? d[Math.floor(d.length / 3)] : Infinity; });
  return o;
}

const curve = (a: number, rx: number, rz: number): XZ => {
  const c = Math.cos(a), s = Math.sin(a), e = 0.85;
  return [rx * Math.sign(c) * Math.abs(c) ** e, SOUTH + rz * Math.abs(s) ** e];
};

export function bowlShape(A: Around): Shape {
  const S = new Shape();
  const sill = A.floor - 0.7, low = clamp(sill, 4, 9.5), foot = 0.8;
  const conc: Look = { c: CONC, lit: 0.5 }, navy: Look = { c: NAVY, lit: 0.8 }, ribbon: Look = { tile: TILES.ribbon, lit: 0, glow: 1 };

  S.flat(-TURF_X, -TURF_Z, TURF_X, TURF_Z, 0, { tile: TILES.field, lit: 1.3 });
  for (const s of [-1, 1]) {
    const z = s * FL, post: Look = { c: GOLD, lit: 1.2 };
    S.block(-0.35, z + s * 1.5, 0.35, z + s * 2.2, 0, 2, navy, navy);
    S.block(-0.12, z, 0.12, z + s * 1.8, 2.9, 3.15, post, post);
    S.block(-0.12, z + s * 1.7, 0.12, z + s * 1.95, 2, 3.15, post, post);
    S.block(-2.9, z - 0.12, 2.9, z + 0.12, 2.95, 3.2, post, post);
    for (const x of [-2.82, 2.82]) S.block(x - 0.12, z - 0.12, x + 0.12, z + 0.12, 3, 12, post, post);
    for (let i = -3; i <= 3; i++) if (i) S.block(s * 33, i * 7 - 2.7, s * 33.7, i * 7 + 2.7, 0, 0.6, navy, navy);
  }

  const face = (s: number, x: number, z0: number, z1: number, y0: number, y1: number, look: Look, span = 0) =>
    s > 0 ? S.wall([x, z0], [x, z1], y0, y1, look, span) : S.wall([-x, z1], [-x, z0], y0, y1, look, span);
  const tier = (s: number, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, tile: Tile = TILES.seats) => {
    S.rake([s * x0, z0], [s * x0, z1], [s * x1, z0], [s * x1, z1], y0, y1, tile);
    for (const z of [z0, z1]) S.quad([s * x0, -1, z], [s * x1, -1, z], [s * x1, y1 + 0.6, z], [s * x0, y0 + 0.6, z], { c: BRICK, lit: 0.4 });
  };

  for (const s of [-1, 1]) {
    const near = s < 0 ? A.west : A.east, back = Math.min(BACK, near);
    face(s, FRONT, NORTH, SOUTH, -0.5, foot + 0.3, navy);
    if (near < Infinity) {
      const x1 = Math.max(near, back), top = Math.max(Math.min(sill, 4.5), sill - 1.5);
      if (x1 - back < 3 || top - low < 1) {
        const t = Math.min(top, low);
        tier(s, FRONT, x1, NORTH, SOUTH, foot, t);
        S.flat(s * x1, NORTH, s * OUTER, SOUTH, t, conc);
        if (sill > t + 0.5) face(s, x1 + 0.4, NORTH, SOUTH, t, sill + 0.6, conc);
        continue;
      }
      const x0 = Math.max(back, x1 - 30), y0 = Math.max(low + 0.3, top - (x1 - x0) * 0.6);
      tier(s, FRONT, back, NORTH, SOUTH, foot, low);
      S.flat(s * back, NORTH, s * x0, SOUTH, low, conc);
      face(s, x0, NORTH, SOUTH, low, y0, y0 - low > 2 ? ribbon : navy, y0 - low > 2 ? 18 : 0);
      tier(s, x0, x1, NORTH, SOUTH, y0, top, s < 0 ? TILES.club : TILES.seats);
      S.flat(s * x1, NORTH, s * OUTER, SOUTH, top, conc);
      face(s, x1 + 0.4, NORTH, SOUTH, top, sill + 0.6, conc);
      continue;
    }
    tier(s, FRONT, back, NORTH, SOUTH, foot, low);
    const [n0, n1] = A.clear[s < 0 ? 0 : 1], lift = Math.max(0, A.floor - 14) * 0.7, base = 15 + lift * 0.25, y0 = base + 2.5;
    S.flat(s * back, n0, s * 64, n1, low, conc);
    face(s, 64, n0, n1, low, base, { c: 0x55565a, lit: 0.4 });
    face(s, 63, n0, n1, base, base + 2, ribbon, 18);
    if (s > 0) {
      const y1 = 30 + lift;
      tier(s, 63, 90, n0, n1, y0, y1);
      face(s, 90, n0, n1, y1, y1 + 1.2, { c: PALE });
      S.block(90, n0, 96, n1, -2, y1 + 1.2, { c: BRICK, lit: 0.3 });
      for (const z of [n0 + 10, n1 - 8]) {
        S.block(92, z - 0.6, 93.2, z + 0.6, y1, y1 + 12, { c: 0x9a9ea2 });
        S.block(92, z - 4, 92.8, z + 4, y1 + 12, y1 + 16, { c: 0x30384a });
        face(s, 91.9, z - 4, z + 4, y1 + 12, y1 + 16, { tile: TILES.lamps, lit: 0, glow: 2.5 });
      }
    } else {
      const p0 = n0 + 8, p1 = n1 - 4;
      tier(s, 63, 71, n0, n1, y0, y0 + 4.5, TILES.club);
      S.block(-94, p0, -71, p1, -2, y0 + 29, { c: PALE, lit: 0.4 });
      for (const y of [6, 13.5, 21]) face(s, 70.9, p0 + 1, p1 - 1, y0 + y, y0 + y + 6.5, { tile: TILES.glass, lit: 0.5, glow: 0.12 }, 24);
      S.block(-80, n0, -64, p0, -2, y0 + 2, { tile: TILES.brick, lit: 0.4 }, undefined, 16);
      S.block(-80, p1, -64, n1, -2, y0 + 2, { tile: TILES.brick, lit: 0.4 }, undefined, 16);
    }
  }

  const N = 16, inner = (k: number) => curve((k / N) * Math.PI, FRONT, 20), outer = (k: number) => curve((k / N) * Math.PI, BACK, 36);
  const rim = (k: number): XZ => { const [x, z] = outer(k); return [x * (OUTER / BACK), SOUTH + (z - SOUTH) * ((END - SOUTH) / 36)]; };
  for (let k = 0; k < N; k++) {
    const a = inner(k), b = inner(k + 1), c = outer(k + 1), d = outer(k);
    S.wall(b, a, -0.5, foot + 0.3, navy);
    S.rake(a, b, d, c, foot, low);
    S.quad(at(d, low), at(c, low), at(rim(k + 1), low), at(rim(k), low), conc);
    S.wall(d, c, -3, low, { c: BRICK, lit: 0.3 });
    if (!A.south) S.wall(c, d, low, low + 1, { c: PALE });
  }
  const up = Math.max(0, A.floor - 14) * 0.5;
  S.block(-30, 110, 30, 114, 18 + up, 37 + up, { c: 0x2a2b2e, lit: 0.3 });
  S.wall([29, 109.9], [-29, 109.9], 18.8 + up, 36.2 + up, { tile: TILES.board, lit: 0, glow: 1.1 });
  for (const x of [-20, 0, 20]) S.block(x - 1.5, 111, x + 1.5, 113, -2, 18 + up, { c: 0x6f7378, lit: 0.3 });

  const W = 40, z0 = -NORTH;
  if (A.north > z0 + 4 || A.north === Infinity) {
    const held = A.north < 100, z1 = held ? A.north : 98, top = held ? Math.min(sill, 3 + (z1 - z0) * 0.5) : 20 + up, y0 = Math.min(3.5, top - 1);
    S.wall([-W, -z0], [W, -z0], -0.5, y0, y0 > 2.5 ? ribbon : navy, 20);
    S.rake([-W, -z0], [W, -z0], [-W, -z1], [W, -z1], y0, top);
    for (const x of [-W, W]) S.quad([x, -1, -z0], [x, -1, -z1], [x, top + 0.8, -z1], [x, y0 + 0.8, -z0], { c: BRICK, lit: 0.4 });
    S.wall([-W, -z1], [W, -z1], top, top + (held ? 0.6 : 1.2), { c: PALE });
    S.wall([W, -z1], [-W, -z1], -4, top, { c: BRICK, lit: 0.3 });
    if (held) S.flat(-W, -z1, W, -END, top, conc);
  } else {
    S.wall([-W, -z0], [W, -z0], -0.5, sill + 0.6, conc);
    S.flat(-W, NORTH, W, -END, sill, conc);
  }

  for (const s of [-1, 1]) {
    const near = s < 0 ? A.west : A.east, brick: Look = { c: BRICK, lit: 0.4 };
    S.flat(s * FRONT, NORTH, s * OUTER, -END, low, conc);
    S.wall([s * FRONT, NORTH], [s * OUTER, NORTH], -3, low, conc);
    S.wall([s * W, NORTH], [s * W, -END], -3, low, brick);
    if (near === Infinity) {
      const top = 27 + up;
      const [n0, n1] = A.clear[s < 0 ? 0 : 1];
      if (n0 === NORTH) S.block(s * 66, n0 - 20, s * 97, n0, -3, top, { tile: TILES.brick, lit: 0.4 }, undefined, 20);
      if (n1 === SOUTH) S.block(s * 66, n1, s * 97, n1 + 22, -3, top, { tile: TILES.brick, lit: 0.4 }, undefined, 20);
    }
    const [n0, n1] = A.clear[s < 0 ? 0 : 1], cap = (cut: boolean) => (near < Infinity || cut ? Math.max(low, sill) : Infinity);
    if (A.north === Infinity) S.wall([s * W, -84], [s * 70, -84], -3, Math.min(cap(n0 > NORTH), 16 + up), brick);
    if (!A.south) S.wall([s * 28, 110], [s * 70, 82], -3, Math.min(cap(n1 < SOUTH), 15 + up), brick);
  }
  return S;
}
