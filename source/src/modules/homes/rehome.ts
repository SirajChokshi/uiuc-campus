import type { AssetEntry } from '../../core/assets.ts';
import type { Bounds, Polygon, XZ } from '../../core/data.ts';
import { boundsOf, inPolygon, yawForward } from '../../core/geo.ts';
import { MOVED_HOMES, type MovedHome } from '../../core/moved-home.ts';
import type { SavedPosition } from '../../core/state.ts';
import type { EstateSpec, Place } from './estate.ts';
import { toLocal2, toWorld2, type Frame2 } from './fit.ts';
import { obj, point, type P3 } from './meta.ts';

type Flags = Record<string, number | string | boolean>;

const MARGIN = 6;
const MOVED = 4, STOREY = 2;
const CELL = 0.25, BODY = 0.2, STEP = 0.5, HEAD = 1.5, BUCKET = 3;
const LIFT = 1;
const MOST = 60000;

interface Block { x: number; z: number; hw: number; hd: number; c: number; s: number; lo: number; hi: number; low: boolean }
export type Unfit = 'moved' | 'indoors' | 'patio' | 'trapped';

export const layoutKey = (id: string) => `homes.layout.${id}`;
const frame = (s: EstateSpec): Frame2 => ({ x: s.origin[0], z: s.origin[2], yaw: s.yaw, w: 0, d: 0 });
const world = (s: EstateSpec, p: P3): P3 => { const [x, z] = toWorld2(frame(s), p[0], p[2]); return [x, s.origin[1] + p[1], z]; };

export interface Former { door: P3; spawn: P3;   moved?: MovedHome }

export const layoutOf = (s: EstateSpec) => [...[...world(s, s.door.p), ...world(s, s.spawn.p)].map((v) => Math.round(v * 10) / 10), ...(s.moved ? [s.moved.key] : [])].join(',');

export function formerLayout(flags: Flags, id: string, s: EstateSpec): Former | null {
  const v = flags[layoutKey(id)], parts = typeof v === 'string' ? v.split(',') : [];
  const unit = parts.length === 7 ? MOVED_HOMES.find((m) => m.key === parts[6]) : undefined;
  const n = (unit ? parts.slice(0, 6) : parts).map(Number), read = n.length === 6 && n.every(Number.isFinite);
  if (s.moved && unit !== s.moved) return read ? { door: [n[0], n[1], n[2]], spawn: [n[3], n[4], n[5]], moved: s.moved } : { door: s.moved.was.door, spawn: s.moved.was.spawn, moved: s.moved };
  if (!read) return null;
  const door: P3 = [n[0], n[1], n[2]], spawn: P3 = [n[3], n[4], n[5]];
  const off = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[2] - b[2]) > MOVED || Math.abs(a[1] - b[1]) > STOREY;
  return unit !== s.moved || off(door, world(s, s.door.p)) || off(spawn, world(s, s.spawn.p)) ? { door, spawn } : null;
}

export function keepLayout(flags: Flags, id: string, s: EstateSpec) {
  const k = layoutKey(id), v = layoutOf(s);
  if (flags[k] !== v) flags[k] = v;
}

export function followWaypoint(st: { waypoint: XZ | null; flags: Flags }, former: Former, names: string[], to: XZ) {
  const w = st.waypoint;
  if (!Array.isArray(w)) return false;
  const raw = st.flags['hud.waypoint'];
  let name = typeof raw === 'string' && !raw.startsWith('[') ? raw : '';
  if (typeof raw === 'string' && raw.startsWith('[')) try {
    const [x, z, n] = JSON.parse(raw);
    if (Math.abs(x - w[0]) <= 1 && Math.abs(z - w[1]) <= 1) name = String(n);
  } catch {   }
  const M = former.moved;
  if (M && name && names.length) {
    const tail = ' (current home)', bare = name.endsWith(tail) ? name.slice(0, -tail.length) : name, k = M.was.names.indexOf(bare);
    if (k >= 0) {
      st.waypoint = [to[0], to[1]];
      const now = (names[k >= 2 ? 1 : 0] ?? names[0]) + name.slice(bare.length);
      st.flags['hud.waypoint'] = (raw as string).startsWith('[') ? JSON.stringify([Math.round(to[0]), Math.round(to[1]), now]) : now;
      return true;
    }
  }
  const there = [former.door, former.spawn].some((p) => Math.hypot(p[0] - w[0], p[2] - w[1]) < 2);
  if (!(name ? names.includes(name) : there)) return false;
  st.waypoint = [to[0], to[1]];
  if (name) st.flags['hud.waypoint'] = (raw as string).startsWith('[') ? JSON.stringify([Math.round(to[0]), Math.round(to[1]), name]) : name;
  return true;
}

const crosses = (b: Block, ax: number, az: number, bx: number, bz: number) => {
  const ux = (ax - b.x) * b.c - (az - b.z) * b.s, uz = (ax - b.x) * b.s + (az - b.z) * b.c;
  const dx = (bx - ax) * b.c - (bz - az) * b.s, dz = (bx - ax) * b.s + (bz - az) * b.c;
  let t0 = 0, t1 = 1;
  for (const [o, d, h] of [[ux, dx, b.hw], [uz, dz, b.hd]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) return false; continue; }
    const m = (-h - o) / d, n = (h - o) / d;
    t0 = Math.max(t0, Math.min(m, n)); t1 = Math.min(t1, Math.max(m, n));
    if (t0 > t1) return false;
  }
  return true;
};

const gapTo = (b: Block, x: number, z: number) => {
  const dx = x - b.x, dz = z - b.z, u = Math.max(0, Math.abs(dx * b.c - dz * b.s) - b.hw), v = Math.max(0, Math.abs(dx * b.s + dz * b.c) - b.hd);
  return Math.hypot(u, v);
};

export class Grounds {
  readonly bounds: Bounds;
  private spec: EstateSpec;
  private terrain: (x: number, z: number) => number;
  private blocks = new Map<number, Block[]>();
  private tris = new Map<number, number[][]>();
  private rooms: { poly: Polygon; b: Bounds; lo: number; hi: number }[];
  private patios: (Place & { w: number })[];

  constructor(entry: AssetEntry, spec: EstateSpec, terrain: (x: number, z: number) => number) {
    this.spec = spec; this.terrain = terrain;
    const low = spec.floors[0].y, pts: XZ[] = [[spec.outside.p[0], spec.outside.p[2]], [spec.door.p[0], spec.door.p[2]]];
    const put = <T>(m: Map<number, T[]>, x0: number, z0: number, x1: number, z1: number, v: T) => {
      for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++) for (let j = Math.floor(z0 / BUCKET); j <= Math.floor(z1 / BUCKET); j++) {
        const k = (i + 2048) * 4096 + j + 2048, l = m.get(k); if (l) l.push(v); else m.set(k, [v]);
      }
    };
    this.rooms = spec.rooms.flatMap((r) => {
      const f = spec.floors.find((q) => q.level === r.level);
      if (!f) return [];
      pts.push(...r.poly[0]);
      return [{ poly: r.poly, b: boundsOf(r.poly[0]), lo: f.y === low ? -Infinity : f.y - 0.5, hi: f.y + f.h }];
    });
    for (const { c, s, yaw, kind } of spec.boxes.length ? spec.boxes : spec.shell) {
      let lo = c[1] - s[1] / 2; const hi = c[1] + s[1] / 2, cs = Math.cos(yaw), sn = Math.sin(yaw), hw = s[0] / 2, hd = s[2] / 2;
      if (s[1] > 2.2 && Math.min(s[0], s[2]) > 0.8 && Math.abs(lo - low) < 0.6 && kind !== 'furniture' && kind !== 'prop') lo = -Infinity;
      const ex = Math.abs(cs) * hw + Math.abs(sn) * hd, ez = Math.abs(sn) * hw + Math.abs(cs) * hd;
      pts.push([c[0] - ex, c[2] - ez], [c[0] + ex, c[2] + ez]);
      put(this.blocks, c[0] - ex - BODY * 2, c[2] - ez - BODY * 2, c[0] + ex + BODY * 2, c[2] + ez + BODY * 2, { x: c[0], z: c[2], hw, hd, c: cs, s: sn, lo, hi, low: kind === 'furniture' });
    }
    for (const { v, i } of spec.meshes) for (let t = 0; t + 2 < i.length; t += 3) {
      const q: number[] = [];
      for (let k = 0; k < 3; k++) q.push(v[i[t + k] * 3], v[i[t + k] * 3 + 1], v[i[t + k] * 3 + 2]);
      const x0 = Math.min(q[0], q[3], q[6]), x1 = Math.max(q[0], q[3], q[6]), z0 = Math.min(q[2], q[5], q[8]), z1 = Math.max(q[2], q[5], q[8]);
      if (!((x1 - x0) * (z1 - z0) > 1e-6)) continue;
      put(this.tris, x0, z0, x1, z1, q);
    }
    this.bounds = boundsOf(pts);
    const list = obj(entry.extra).entrances;
    this.patios = (Array.isArray(list) ? list.map(obj) : []).flatMap((e) => {
      const at = e.patio === true ? point(e.at) : null;
      if (!at) return [];
      const [x, z] = toLocal2(frame(spec), at[0], at[2]), y = typeof e.y === 'number' ? e.y - spec.origin[1] : spec.spawn.p[1];
      let yaw = (typeof e.yaw === 'number' ? e.yaw : 0) - spec.yaw;
      const [fx, fz] = yawForward(yaw);
      if (this.indoors(x + fx, y, z + fz) && !this.indoors(x - fx, y, z - fz)) yaw += Math.PI;
      return [{ p: [x, y, z] as P3, yaw, w: typeof e.width === 'number' ? Math.min(e.width, 4) : 2 }];
    });
  }

  private bucket<T>(m: Map<number, T[]>, x: number, z: number): T[] { return m.get((Math.floor(x / BUCKET) + 2048) * 4096 + Math.floor(z / BUCKET) + 2048) ?? []; }

  indoors(x: number, y: number, z: number) {
    return this.rooms.some(({ poly, b, lo, hi }) => y > lo && y <= hi && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inPolygon(poly, x, z));
  }
  private blocked(x: number, y: number, z: number, r = BODY) {
    return this.bucket(this.blocks, x, z).some((b) => b.hi > y + STEP && b.lo < y + HEAD && gapTo(b, x, z) <= r);
  }
  surface(x: number, z: number, top: number) {
    let y = -Infinity;
    for (const b of this.bucket(this.blocks, x, z)) if (b.hi > y && b.hi <= top && !gapTo(b, x, z)) y = b.hi;
    for (const q of this.bucket(this.tris, x, z)) {
      const d = (q[5] - q[8]) * (q[0] - q[6]) + (q[6] - q[3]) * (q[2] - q[8]);
      if (Math.abs(d) < 1e-9) continue;
      const a = ((q[5] - q[8]) * (x - q[6]) + (q[6] - q[3]) * (z - q[8])) / d, b = ((q[8] - q[2]) * (x - q[6]) + (q[0] - q[6]) * (z - q[8])) / d, c = 1 - a - b;
      if (a < -1e-4 || b < -1e-4 || c < -1e-4) continue;
      const h = a * q[1] + b * q[4] + c * q[7];
      if (h > y && h <= top) y = h;
    }
    return y;
  }
  private floor(x: number, z: number, top: number, g = this.terrain(x, z)) { return Math.max(g, this.surface(x, z, top)); }

  rest(x: number, z: number, y?: number) {
    const g = this.terrain(x, z);
    if (y === undefined) return this.floor(x, z, g + LIFT, g);
    const f = this.floor(x, z, y + 0.6, g);
    return y - f <= 1.2 ? f : y;
  }

  near(x: number, z: number, m = MARGIN) { const b = this.bounds; return x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m; }

  private onPatio([x, y, z]: P3) {
    return this.patios.some(({ p, yaw, w }) => {
      const [fx, fz] = yawForward(yaw), dx = x - p[0], dz = z - p[2], out = dx * fx + dz * fz, side = Math.abs(dz * fx - dx * fz);
      if (Math.abs(y - p[1]) > 0.5 || out < -0.3 || out > 5 || side > w / 2 + 2.5 || this.surface(x, z, p[1] + 0.5) < p[1] - 0.5) return false;
      if (this.spec.entrances.some((e) => Math.hypot(e.p[0] - x, e.p[2] - z) < Math.hypot(dx, dz))) return false;
      const sx = p[0] + fx * 0.6, sz = p[2] + fz * 0.6, n = Math.max(1, Math.ceil(Math.hypot(x - sx, z - sz) / 1.5));
      for (let i = 0; i <= n; i++) for (const q of this.bucket(this.blocks, sx + ((x - sx) * i) / n, sz + ((z - sz) * i) / n))
        if (!q.low && q.hi > p[1] + 0.7 && q.lo < p[1] + 1.8 && crosses(q, sx, sz, x, z)) return false;
      return true;
    });
  }

  escapes([x, y, z]: P3) {
    const E = 2, b = this.bounds, x0 = Math.min(b.minX, x) - E, z0 = Math.min(b.minZ, z) - E;
    const nx = Math.ceil((Math.max(b.maxX, x) + E - x0) / CELL) + 1, nz = Math.ceil((Math.max(b.maxZ, z) + E - z0) / CELL) + 1;
    const seen = new Uint8Array(nx * nz), out = this.spec.outside.p;
    const i0 = Math.round((x - x0) / CELL), j0 = Math.round((z - z0) / CELL);
    const X = (i: number) => x + (i - i0) * CELL, Z = (j: number) => z + (j - j0) * CELL;
    const heap: number[][] = [];
    const push = (i: number, j: number, h: number) => {
      seen[j * nx + i] = 1;
      const e = [Math.min(i, j, nx - 1 - i, nz - 1 - j), i, j, h];
      let k = heap.push(e) - 1;
      while (k && heap[(k - 1) >> 1][0] > e[0]) { heap[k] = heap[(k - 1) >> 1]; k = (k - 1) >> 1; }
      heap[k] = e;
    };
    const pop = () => {
      const top = heap[0], e = heap.pop()!;
      if (heap.length) {
        let k = 0;
        for (;;) {
          let c = 2 * k + 1; if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= e[0]) break;
          heap[k] = heap[c]; k = c;
        }
        heap[k] = e;
      }
      return top;
    };
    const footing = (px: number, pz: number, from: number) => {
      const f = this.floor(px, pz, from + STEP);
      return this.indoors(px, f, pz) || this.blocked(px, f, pz) ? null : f;
    };
    const start = footing(x, z, y);
    if (y - this.floor(x, z, y + STEP) > 1.2 && !this.blocked(x, y, z)) return true;
    if (start !== null) push(i0, j0, start);
    else for (let r = 1; r <= 3 && !heap.length; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const px = X(i0 + i), pz = Z(j0 + j), f = footing(px, pz, y);
      if (f !== null && Math.abs(f - y) < 1 && !this.bucket(this.blocks, px, pz).some((q) => q.hi > y + STEP && q.lo < y + HEAD && gapTo(q, x, z) > 0 && crosses(q, x, z, px, pz))) push(i0 + i, j0 + j, f);
    }
    for (let n = 0; heap.length; n++) {
      if (n > MOST) return true;
      const [edge, i, j, h] = pop();
      if (edge <= 0 || (Math.abs(out[1] - h) < 2 && Math.hypot(X(i) - out[0], Z(j) - out[2]) < 1)) return true;
      for (const [a, c] of SIDES) {
        const k = (j + c) * nx + i + a; if (seen[k]) continue;
        const f = footing(X(i + a), Z(j + c), h);
        if (f === null) { seen[k] = 1; continue; }
        push(i + a, j + c, f);
      }
    }
    return false;
  }

  unfit(at: SavedPosition, former: { door: P3; spawn: P3 } | null): Unfit | null {
    const [x, z] = toLocal2(frame(this.spec), at.x, at.z);
    if (former && (this.near(x, z) || Math.hypot(former.door[0] - at.x, former.door[2] - at.z) < 2 * MARGIN)) return 'moved';
    if (!this.near(x, z, 1)) return null;
    const y = this.rest(x, z, at.y === undefined ? undefined : at.y - this.spec.origin[1]), p: P3 = [x, y, z];
    if (this.indoors(x, y, z)) return 'indoors';
    if (this.onPatio(p)) return 'patio';
    return this.escapes(p) ? null : 'trapped';
  }
}
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
