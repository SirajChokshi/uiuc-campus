
import type { Polygon } from '../../../../core/data.ts';
import { boundsOf, inPolygon, ringArea } from '../../../../core/geo.ts';
import type { Bake, Facing, Held } from './bakes.ts';

export type V3 = [number, number, number];

export interface Space { id: string; poly: Polygon; y: number; h: number }
export interface Pane { x: number; y: number; z: number; nx: number; nz: number; w: number; h: number; room: string }
export interface Bulb { x: number; y: number; z: number; rgb: V3; power: number; range: number; room: string;   switched: boolean;   byDay: number }
export interface Storey {
  floor: number; height: number;
  rooms: Space[]; panes: Pane[]; bulbs: Bulb[];
  reshape: number;
  bare?: boolean;
  authored?: boolean;
  bake?: () => Bake | null;
}

export const SIDE = 96;
const CELLS = SIDE * SIDE;
const MOST_PANES = 40, MOST_BULBS = 120;

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const LOOK = {
  contrast: 0.95,
  low: 0.62, high: 2.2,
  lean: 0.85,
  spread: 0.18,
  sky: 7,
  lamp: 2.2,
  lampByDay: 0.3,
  sunny: 0.9, patch: 2.2,
  lift: 0.12,
  cool: [0.97, 1.0, 1.04] as V3, warm: [1.1, 1.0, 0.86] as V3, bulbTint: 0.45,
  undo: [0.86, 1.0, 1.22] as V3,
  pool: 1.1,
  level: 1.16, dusk: 1.0,
  accent: 1.6,
  floor: [0.6, 0.52, 0.44] as V3,
  held: [0.7, 1.8],
  least: 0.45,
  dim: 0.8, fall: [0.5, 3.4],
  slant: 0.6,
  both: 0.2,
  foot: 1,
  glare: 1.5,
  turn: [0.4, 1.4], ceiling: [0.9, 2.2],
  floorLeft: 0.35,
  fresh: 0.02, mellow: 0.1,
  halls: 0.8,
  reach: 0.75,
  nook: 1.5,
};

export const LAYERS = [0.18, 0.82];

export interface Sky {
    day: number;
    tint: V3;
    to: V3;
    sun: number;
  sunTint: V3;
  lamps: boolean;
  burns?: (room: string, x: number, z: number) => boolean;
  open?: (x: number, y: number, z: number) => number;
  measured?: boolean;
  within?: boolean;
}

interface Reach { cells: Int32Array; w: Float32Array }

export type Clear = (ax: number, ay: number, az: number, bx: number, bz: number) => boolean;

export class Volume {
  readonly x0: number; readonly z0: number; readonly cell: number;
  readonly lo: number; readonly hi: number;
  readonly whole: boolean;
  readonly storey: Storey;
  readonly region = new Int16Array(CELLS).fill(-1);
  readonly from = new Int32Array(CELLS).fill(-1);
  readonly base = new Float32Array(CELLS);
  readonly panes: (Pane & { region: number; ax: number; az: number })[] = [];
  readonly bulbs: (Bulb & { region: number })[] = [];
  private paneReach: Reach[] = [];
  private bulbReach: Reach[] = [];
  private count: number[] = [];
  private acc = new Float32Array(CELLS * 8);
  private tmp = new Float32Array(CELLS * 8);
  readonly gain = LAYERS.map(() => new Float32Array(CELLS * 4));
  readonly lean = LAYERS.map(() => new Float32Array(CELLS * 4));
  readonly shape = new Float32Array(CELLS * 4);
  readonly walls = new Float32Array(CELLS * 4);
  readonly paneside = new Float32Array(CELLS * 4);
  readonly beam = new Float32Array(CELLS * 4);
  seen: (() => number) | null = null;
  sunny = false;
  readonly held: number[] = [];
  readonly facing: (Facing | null)[] = [];
  private nook = new Float32Array(CELLS);
  private free = new Float32Array(CELLS);
  private inward = new Float32Array(CELLS * 2);
  private cover = new Float32Array(CELLS).fill(1);
  private layer = 0;

  pending: Generator<void> | null;

  constructor(s: Storey, cx: number, cz: number, clear: Clear = () => false, later = false) {
    this.storey = s;
    const b = boundsOf(s.rooms.flatMap((r) => r.poly[0]));
    const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) + 2;
    this.cell = clamp(span / SIDE, 0.3, 0.6);
    const size = this.cell * SIDE;
    this.whole = span <= size + 1e-6;
    const place = (lo: number, hi: number, c: number) => (hi - lo + 2 <= size ? (lo + hi - size) / 2 : clamp(Math.round((c - size / 2) / (this.cell * 8)) * this.cell * 8, lo - 1, hi + 1 - size));
    this.x0 = place(b.minX, b.maxX, cx); this.z0 = place(b.minZ, b.maxZ, cz);
    if (!this.whole) {
      const edge = (t: number, cut: boolean) => (cut ? smooth(0, 0.12, t) : 1);
      const cx0 = this.x0 > b.minX - 0.5, cx1 = this.x0 + size < b.maxX + 0.5, cz0 = this.z0 > b.minZ - 0.5, cz1 = this.z0 + size < b.maxZ + 0.5;
      for (let k = 0; k < CELLS; k++) {
        const u = ((k % SIDE) + 0.5) / SIDE, v = (Math.floor(k / SIDE) + 0.5) / SIDE;
        this.cover[k] = edge(u, cx0) * edge(1 - u, cx1) * edge(v, cz0) * edge(1 - v, cz1);
      }
    }
    this.lo = Math.min(s.floor, ...s.rooms.map((r) => r.y)); this.hi = Math.max(s.floor + s.height, ...s.rooms.map((r) => r.y + r.h));

    const order = s.rooms.map((r, i) => ({ r, i, a: Math.abs(ringArea(r.poly[0])) })).sort((p, q) => q.a - p.a);
    for (const { r, i } of order) {
      const q = boundsOf(r.poly[0]);
      this.each(q.minX, q.minZ, q.maxX, q.maxZ, (k, x, z) => { if (inPolygon(r.poly, x, z)) this.region[k] = i; });
    }
    this.close();
    this.pending = this.prepare(cx, cz, clear);
    if (!later) this.finish();
  }

  finish() { if (this.pending) { while (!this.pending.next().done); this.pending = null; } }

  private *prepare(cx: number, cz: number, clear: Clear): Generator<void> {
    const s = this.storey;
    yield* this.join(clear);
    for (let k = 0; k < CELLS; k++) if (this.region[k] >= 0) { this.from[k] = k; this.base[k] = s.rooms[this.region[k]].y; }
    for (let pass = 0; pass < 3; pass++) {
      const was = this.from.slice();
      yield;
      for (let k = 0; k < CELLS; k++) {
        if (was[k] >= 0) continue;
        for (const q of this.around(k)) if (was[q] >= 0) { this.from[k] = was[q]; break; }
      }
    }
    for (let k = 0; k < CELLS; k++) { const r = this.region[k]; if (r >= 0) this.count[r] = (this.count[r] ?? 0) + 1; }

    const index = new Map(s.rooms.map((r, i) => [r.id, i]));
    const far = (p: { x: number; z: number }) => Math.hypot(p.x - cx, p.z - cz);
    for (const p of [...s.panes].sort((a, c) => far(a) - far(c))) {
      if (this.panes.length >= MOST_PANES) break;
      let nx = p.nx, nz = p.nz, k = -1, ax = p.x, az = p.z;
      const want = index.get(p.room);
      const seek = (sx: number, sz: number) => {
        for (let t = p.nx || p.nz ? 0.3 : 0; t <= 2.4; t += 0.3) {
          const c = this.at(p.x + sx * t, p.z + sz * t);
          if (c >= 0 && this.region[c] >= 0 && (want === undefined || this.region[c] === this.root[want])) { ax = p.x + sx * Math.max(t, this.cell); az = p.z + sz * Math.max(t, this.cell); return c; }
        }
        return -1;
      };
      k = seek(nx, nz);
      if (k < 0 && (nx || nz)) { k = seek(-nx, -nz); if (k >= 0) { nx = -nx; nz = -nz; } }
      if (k < 0) continue;
      this.panes.push({ ...p, nx, nz, region: this.region[k], ax, az });
    }
    for (const l of [...s.bulbs].sort((a, c) => far(a) - far(c))) {
      if (this.bulbs.length >= MOST_BULBS) break;
      const c = this.at(l.x, l.z);
      if (c < 0 || this.from[c] < 0) continue;
      const want = index.get(l.room);
      this.bulbs.push({ ...l, region: want !== undefined && this.count[this.root[want]] ? this.root[want] : this.region[this.from[c]] });
    }
    for (this.layer = 0; this.layer < LAYERS.length; this.layer++) {
      for (const p of this.panes) { yield; this.paneReach.push(yield* this.gathering(p.region, p.ax, p.az, Math.min(20, 9 + p.h * 3 + p.w * 0.5), (x, y, z) => this.through(p, x, y, z))); }
      for (const l of this.bulbs) {
        yield;
        const low = l.y - this.base[this.from[this.at(l.x, l.z)]] < 1.8, r = low ? 4.5 : clamp(l.range, 3.5, 8);
        const power = l.power * (low ? LOOK.accent : 1);
        this.bulbReach.push(this.gather(l.region, l.x, l.z, r, (x, y, z) => {
          const dx = x - l.x, dy = y - l.y, dz = z - l.z, d2 = dx * dx + dy * dy * (dy > 0 ? 1.5 : 0.4) + dz * dz;
          const edge = clamp(1 - d2 / (r * r), 0, 1);
          return (power * edge * edge) / (d2 + 1.1) ** 1.2;
        }));
      }
    }
    if (!s.bare) yield* this.enclose();
  }

  private *enclose(): Generator<void> {
    const R = this.region, rad = Math.max(2, Math.round(LOOK.nook / this.cell)), ring: number[] = [];
    const stride = rad > 3 ? 2 : 1;
    let all = 0;
    for (let j = -rad; j <= rad; j += stride) for (let i = -rad; i <= rad; i += stride) {
      const d = Math.hypot(i, j);
      if (!d || d > rad + 0.5) continue;
      const w = 1 - (0.6 * d) / (rad + 0.5);
      ring.push(i, j, w); all += w;
    }
    const sum = new Float64Array(this.storey.rooms.length);
    for (let k = 0; k < CELLS; k++) {
      const r = R[k]; if (r < 0) continue;
      if ((k & 511) === 511) yield;
      const ci = k % SIDE, cj = (k / SIDE) | 0;
      let out = 0;
      for (let q = 0; q < ring.length; q += 3) {
        const i = ci + ring[q], j = cj + ring[q + 1];
        if (i < 0 || j < 0 || i >= SIDE || j >= SIDE ? this.whole : R[j * SIDE + i] !== r) out += ring[q + 2];
      }
      this.nook[k] = out / all; sum[r] += out / all;
    }
    for (let k = 0; k < CELLS; k++) {
      const r = R[k]; if (r < 0) continue;
      const from = Math.max(0.3, sum[r] / this.count[r] + 0.08);
      this.nook[k] = smooth(from, from + 0.3, this.nook[k]);
    }
    const far = 1.6, dist = this.free.fill(far);
    for (let i = 0; i < this.storey.rooms.length; i++) {
      const r = this.root[i], P = this.storey.rooms[i].poly[0];
      if (!this.count[r]) continue;
      yield;
      for (let e = 0; e < P.length; e++) {
        if (e && (e & 3) === 0) yield;
        const [ax, az] = P[e], [bx, bz] = P[(e + 1) % P.length], ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez;
        if (l2 < 1e-4) continue;
        const l = Math.sqrt(l2), o = this.cell * 1.2, mx = (ax + bx) / 2, mz = (az + bz) / 2;
        const p = this.at(mx - (ez / l) * o, mz + (ex / l) * o), q = this.at(mx + (ez / l) * o, mz - (ex / l) * o);
        if (p >= 0 && q >= 0 && R[p] === r && R[q] === r) continue;
        this.each(Math.min(ax, bx) - far, Math.min(az, bz) - far, Math.max(ax, bx) + far, Math.max(az, bz) + far, (k, x, z) => {
          const t = clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1), vx = x - ax - ex * t, vz = z - az - ez * t, d = Math.hypot(vx, vz);
          let sign = 0;
          if (R[k] === r) { if (d < dist[k]) sign = 1; }
          else if (R[k] < 0 && this.from[k] >= 0 && R[this.from[k]] === r && d < Math.abs(dist[k])) sign = -1;
          if (!sign) return;
          dist[k] = d * sign;
          this.inward[k * 2] = (sign * vx) / Math.max(d, 1e-4); this.inward[k * 2 + 1] = (sign * vz) / Math.max(d, 1e-4);
        });
      }
    }
  }

  private root: number[] = [];
  cx(k: number) { return this.x0 + ((k % SIDE) + 0.5) * this.cell; }
  cz(k: number) { return this.z0 + (Math.floor(k / SIDE) + 0.5) * this.cell; }
  at(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= SIDE || j >= SIDE ? -1 : j * SIDE + i;
  }
  private eye(k: number) { return this.base[k] + this.layerAt(this.layer); }
  layerAt(i: number) { return Math.min(this.storey.height, 5) * LAYERS[i]; }
  private around(k: number) {
    const i = k % SIDE, out: number[] = [];
    if (i > 0) out.push(k - 1); if (i < SIDE - 1) out.push(k + 1);
    if (k >= SIDE) out.push(k - SIDE); if (k < CELLS - SIDE) out.push(k + SIDE);
    return out;
  }
  private each(x0: number, z0: number, x1: number, z1: number, f: (k: number, x: number, z: number) => void) {
    const c = this.cell, i0 = Math.max(0, Math.floor((x0 - this.x0) / c)), i1 = Math.min(SIDE - 1, Math.floor((x1 - this.x0) / c));
    const j0 = Math.max(0, Math.floor((z0 - this.z0) / c)), j1 = Math.min(SIDE - 1, Math.floor((z1 - this.z0) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * SIDE + i, this.x0 + (i + 0.5) * c, this.z0 + (j + 0.5) * c);
  }

  private close() {
    const R = this.region, was = R.slice();
    for (let k = SIDE; k < CELLS - SIDE; k++) {
      if (was[k] >= 0 || k % SIDE === 0 || k % SIDE === SIDE - 1) continue;
      if (was[k - 1] >= 0 && was[k + 1] >= 0) R[k] = was[k - 1];
      else if (was[k - SIDE] >= 0 && was[k + SIDE] >= 0) R[k] = was[k - SIDE];
    }
  }

  private *join(clear: Clear): Generator<void> {
    const R = this.region, n = this.storey.rooms.length, pairs = new Map<number, [number, number][]>();
    for (let k = 0; k < CELLS - SIDE; k++) {
      if (R[k] < 0) continue;
      for (const q of [k % SIDE < SIDE - 1 ? k + 1 : k, k + SIDE]) {
        if (R[q] < 0 || R[q] === R[k]) continue;
        const key = Math.min(R[k], R[q]) * n + Math.max(R[k], R[q]);
        let l = pairs.get(key); if (!l) pairs.set(key, (l = []));
        l.push([k, q]);
      }
    }
    this.root = Array.from({ length: n }, (_, i) => i);
    const find = (i: number): number => (this.root[i] === i ? i : (this.root[i] = find(this.root[i])));
    for (const [key, l] of pairs) {
      const a = Math.floor(key / n), b = key % n, len = l.length * this.cell;
      if (len < 1.8 || Math.abs(this.storey.rooms[a].y - this.storey.rooms[b].y) > 1) continue;
      yield;
      const tries = Math.min(l.length, 10);
      let open = 0;
      for (let t = 0; t < tries; t++) {
        const [k, q] = l[Math.floor(((t + 0.5) / tries) * l.length)];
        const dx = (this.cx(q) - this.cx(k)) / this.cell, dz = (this.cz(q) - this.cz(k)) / this.cell;
        const mx = (this.cx(k) + this.cx(q)) / 2, mz = (this.cz(k) + this.cz(q)) / 2;
        if (clear(mx - dx * 0.5, this.storey.rooms[a].y + 1.7, mz - dz * 0.5, mx + dx * 0.5, mz + dz * 0.5)) open++;
      }
      if ((open / tries) * len >= 1.8 && open / tries >= 0.4) this.root[find(b)] = find(a);
    }
    for (let i = 0; i < n; i++) this.root[i] = find(i);
    for (let k = 0; k < CELLS; k++) if (R[k] >= 0) R[k] = this.root[R[k]];
  }

  private through(p: Pane, x: number, y: number, z: number) {
    const area = p.w * p.h;
    let dx = x - p.x, dz = z - p.z;
    if (!p.nx && !p.nz) { const d2 = dx * dx + dz * dz + Math.max(1, (p.y - y) ** 2); return area / (area + Math.PI * d2); }
    const along = dx * p.nx + dz * p.nz;
    if (along < -0.4) return 0;
    const across = clamp(dx * -p.nz + dz * p.nx, -p.w * 0.35, p.w * 0.35);
    dx += p.nz * across; dz -= p.nx * across;
    const dy = clamp(Math.abs(y - p.y) - p.h * 0.3, 0, 9);
    const d2 = dx * dx + dy * dy + dz * dz + 0.5, facing = clamp(along / Math.sqrt(d2), 0, 1);
    return (area / (area + 1.6 * d2)) ** 1.2 * (0.4 + 0.6 * facing);
  }
  private sees(r: number, ax: number, az: number, bx: number, bz: number) {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / (this.cell * 1.5));
    let miss = 0;
    for (let s = 1; s < steps; s++) {
      const t = s / steps, k = this.at(ax + (bx - ax) * t, az + (bz - az) * t);
      if (k >= 0 && this.region[k] !== r && ++miss > 1) return false;
    }
    return true;
  }

  private gather(r: number, ax: number, az: number, reach: number, f: (x: number, y: number, z: number) => number): Reach {
    const g = this.gathering(r, ax, az, reach, f);
    for (;;) { const s = g.next(); if (s.done) return s.value; }
  }
  private *gathering(r: number, ax: number, az: number, reach: number, f: (x: number, y: number, z: number) => number): Generator<void, Reach> {
    const cells: number[] = [], w: number[] = [];
    const one = (k: number, x: number, z: number) => {
      if (this.region[k] !== r) return;
      const d = Math.hypot(x - ax, z - az);
      if (d > reach) return;
      let v = f(x, this.eye(k), z) * (1 - smooth(reach * 0.6, reach, d));
      if (v < 1e-4) return;
      if (d > 1.5 && !this.sees(r, ax, az, x, z)) v *= 0.35;
      cells.push(k); w.push(v);
    };
    const c = this.cell, j0 = Math.max(0, Math.floor((az - reach - this.z0) / c)), j1 = Math.min(SIDE - 1, Math.floor((az + reach - this.z0) / c));
    for (let j = j0; j <= j1; j += 16) {
      if (j > j0) yield;
      this.each(ax - reach, this.z0 + (j + 0.5) * c, ax + reach, this.z0 + (Math.min(j1, j + 15) + 0.5) * c, one);
    }
    return { cells: Int32Array.from(cells), w: Float32Array.from(w) };
  }

  landing(p: Pane & { region: number; ax: number; az: number }, to: V3): V3 | null {
    const k0 = this.at(p.ax, p.az), floor = this.base[k0] + 0.1, drop = Math.max(0.2, p.y - floor);
    const t = drop / Math.max(to[1], 0.12), step = this.cell;
    const run = Math.min(14, t * Math.hypot(to[0], to[2])), hl = Math.hypot(to[0], to[2]) || 1;
    let x = p.ax, z = p.az, s = 0;
    for (; s < run; s += step) {
      const nx = p.ax - (to[0] / hl) * (s + step), nz = p.az - (to[2] / hl) * (s + step), k = this.at(nx, nz);
      if (k < 0 || this.region[k] !== p.region) break;
      x = nx; z = nz;
    }
    return [x, Math.max(floor, p.y - (s / hl) * to[1]), z];
  }

  private low(p: Pane, floor: number) { return !p.nx && !p.nz ? 0 : 1 - smooth(0.2, 0.6, p.y - p.h / 2 - floor); }

  private cast(p: Pane & { region: number; ax: number; az: number }, to: V3) {
    const k0 = this.at(p.ax, p.az), floor = this.base[k0], hl = Math.hypot(to[0], to[2]) || 1;
    const dx = -to[0] / hl, dz = -to[2] / hl, run = Math.min(16, ((p.y + p.h / 2 - floor) / Math.max(to[1], 0.12)) * hl + 1);
    const low = this.low(p, floor);
    const flat = !p.nx && !p.nz, tx = flat ? -dz : -p.nz, tz = flat ? dx : p.nx, half = p.w / 2 + 0.6, step = this.cell * 0.7;
    for (let u = -half; u <= half + 1e-6; u += step) {
      const sx = p.x + tx * u + p.nx * 0.3, sz = p.z + tz * u + p.nz * 0.3;
      let miss = 0, inside = false;
      for (let s = 0; s <= run; s += step) {
        const x = sx + dx * s, z = sz + dz * s, k = this.at(x, z);
        if (k < 0) break;
        if (this.region[k] !== p.region) { if (inside ? ++miss > 1 : s > 2.5) break; continue; }
        inside = true;
        const off = flat ? 9 : (x - p.x) * p.nx + (z - p.z) * p.nz;
        this.beam[k * 4] = Math.max(this.beam[k * 4], smooth(0.2 - 0.2 * low, 0.8 - 0.4 * low, off) * (1 + low * LOOK.foot * (1 - smooth(0.5, 2.5, off))));
        const into = -(dx * this.inward[k * 2] + dz * this.inward[k * 2 + 1]);
        if (s > 1 && this.free[k] < 0.8 && into > 0.15) this.beam[k * 4 + 3] = 2;
      }
    }
  }

  private add(R: Reach, sx: number, sy: number, sz: number, c: V3, e: number, lean: number, A = this.acc, rise = 1) {
    if (e <= 0) return;
    const r = c[0] * e, g = c[1] * e, b = c[2] * e, l = lum(r, g, b);
    for (let i = 0; i < R.cells.length; i++) {
      const k = R.cells[i], w = R.w[i], o = k * 8;
      const dx = sx - this.cx(k), dy = sy - this.eye(k), dz = sz - this.cz(k), f = (l * w * lean) / (Math.hypot(dx, dy, dz) + 0.3);
      A[o] += r * w; A[o + 1] += g * w; A[o + 2] += b * w;
      A[o + 3] += dx * f; A[o + 4] += dy * f * rise; A[o + 5] += dz * f;
      A[o + 7] += l * w;
    }
  }

  relight(sky: Sky) { const w = this.relighting(sky); while (!w.next().done); }

  *relighting(sky: Sky): Generator<void> {
    while (this.pending) {
      if (this.pending.next().done) this.pending = null;
      else yield;
    }
    const L = LOOK, n = this.storey.rooms.length, baked = !!this.storey.authored, P = this.panes.length, B = this.bulbs.length;
    const sunny = new Float32Array(n);
    const u: V3 = this.storey.bare ? L.undo : [1, 1, 1];
    const cool = [0, 1, 2].map((c) => L.cool[c] * sky.tint[c] * u[c]) as V3;
    const warm = [0, 1, 2].map((c) => L.warm[c] * sky.sunTint[c] * u[c]) as V3;
    const fl = lum(...L.floor), thrown: V3 = [(warm[0] * L.floor[0]) / fl, (warm[1] * L.floor[1]) / fl, (warm[2] * L.floor[2]) / fl];
    const B0 = this.beam;
    B0.fill(0); this.sunny = false;
    const lit = this.panes.map((p) => {
      if (sky.day <= 0.01 || sky.sun <= 0.01) return null;
      const flat = !p.nx && !p.nz, face = flat ? sky.to[1] : -(sky.to[0] * p.nx + sky.to[2] * p.nz);
      if (face <= 0.02) return null;
      if (sky.measured) { if (!sky.within) { this.cast(p, sky.to); this.sunny = true; } return null; }
      const out = flat ? 0 : 3, open = sky.open ? sky.open(p.x - p.nx * out, p.y + 0.5, p.z - p.nz * out) : 1;
      const s = sky.sun * smooth(0.02, 0.6, face) * (0.3 + 0.7 * open);
      sunny[p.region] += s * p.w * p.h;
      return { s, open, at: this.landing(p, sky.to)!, area: Math.min(12, p.w * p.h) * face };
    });
    const glazed = new Uint8Array(n);
    for (const p of this.panes) glazed[p.region] = 1;

    const layers: Float32Array[] = [];
    for (let j = 0; j < LAYERS.length; j++) {
      this.layer = j;
      const A = new Float32Array(CELLS * 8);
      if (sky.day > 0.01) for (let i = 0; i < P; i++) {
        const p = this.panes[i];
        yield;
        const bx = p.x - p.nx * 1.2, bz = p.z - p.nz * 1.2, R = this.paneReach[j * P + i];
        this.add(R, bx, p.y + 0.3, bz, cool, L.sky * sky.day, 1, A);
        const q = lit[i];
        if (!q || q.s <= 0.01) continue;
        this.add(R, bx, p.y + 0.3, bz, warm, L.sky * L.sunny * q.s, 1, A);
        const [x0, y0, z0] = q.at, size = Math.max(1, Math.sqrt(q.area));
        const back = this.gather(p.region, x0, z0, 4 + size * 2.5, (x, y, z) => {
          const d2 = (x - x0) ** 2 + (y - y0) ** 2 + (z - z0) ** 2;
          return q.area / (q.area + 2 * d2 + 0.8);
        });
        this.add(back, x0, y0 - 0.3, z0, thrown, L.patch * q.s * q.open, 0.8, A);
      }
      for (let i = 0; i < B; i++) {
        const b = this.bulbs[i];
        if ((i & 15) === 15) yield;
        if (b.switched && !(sky.burns ? sky.burns(b.room, b.x, b.z) : sky.lamps)) continue;
        const keep = glazed[b.region] ? Math.min(b.byDay, L.lampByDay) : 1;
        const tint = (this.storey.bare ? 0.5 : 1) * (glazed[b.region] ? L.bulbTint * (1 - clamp(sky.day, 0, 1)) : L.bulbTint);
        const c = b.rgb.map((v) => 1 + (v - 1) * tint) as V3;
        this.add(this.bulbReach[j * B + i], b.x, b.y, b.z, c, L.lamp * (1 + (keep - 1) * clamp(sky.day, 0, 1)), 0.6, A, 0.5);
      }
      layers.push(A);
    }

    yield;
    const mean = new Float64Array(n * 4);
    for (const A of layers) for (let k = 0; k < CELLS; k++) {
      const r = this.region[k]; if (r < 0) continue;
      for (let c = 0; c < 3; c++) mean[r * 4 + c] += A[k * 8 + c];
      mean[r * 4 + 3] += A[k * 8 + 7];
    }
    for (let r = 0; r < n; r++) if (this.count[r]) for (let c = 0; c < 4; c++) mean[r * 4 + c] /= this.count[r] * LAYERS.length;
    const ref = new Float64Array(n);
    for (const A of layers) for (let k = 0; k < CELLS; k++) {
      const r = this.region[k]; if (r < 0 || mean[r * 4 + 3] < 1e-3) continue;
      const f = mean[r * 4 + 3] * L.spread;
      ref[r] += Math.log(A[k * 8 + 7] + f) / (this.count[r] * LAYERS.length);
    }
    for (let r = 0; r < n; r++) ref[r] = Math.sqrt(Math.exp(ref[r]) * mean[r * 4 + 3] * (1 + L.spread));

    const strength = this.storey.reshape, T = this.tmp, day = clamp(sky.day, 0, 1);

    const bake = day > 0.01 && !this.storey.bare ? this.storey.bake?.() ?? null : null;
    const had = new Float32Array(CELLS), skyHad = new Float32Array(CELLS), flow = new Float32Array(CELLS * 2), known = new Uint8Array(CELLS);
    const fit = new Float64Array(n * 8);
    this.seen = bake?.seen ?? null;
    if (bake) {
      const o: Held = { day: 0, lamp: 0, fx: 0, fz: 0 };
      for (let k = 0; k < CELLS; k++) {
        const r = this.region[k]; if (r < 0) continue;
        if ((k & 1023) === 1023) yield;
        if (!bake(this.cx(k), this.cz(k), o)) continue;
        const v = o.day + o.lamp;
        if (!(v > 1e-4)) continue;
        known[k] = 1; had[k] = v; skyHad[k] = o.day; flow[k * 2] = o.fx; flow[k * 2 + 1] = o.fz;
        const m = mean[r * 4 + 3], l = (layers[0][k * 8 + 7] + layers[1][k * 8 + 7]) / 2;
        const x = Math.log(l + m * L.spread + 1e-4), y = Math.log(v), f = r * 8;
        fit[f] += x; fit[f + 1] += y; fit[f + 2] += x * x; fit[f + 3] += y * y; fit[f + 4] += x * y; fit[f + 5]++; fit[f + 6] += o.day; fit[f + 7] += v;
      }
    }
    const left = new Float32Array(n).fill(1), skyShare = new Float32Array(n), typical = new Float32Array(n);
    const turnLeft = new Float32Array(n).fill(1), roofLeft = new Float32Array(n).fill(1), levelOf = new Float32Array(n).fill(1);
    if (bake?.facing) {
      const done = new Uint8Array(n);
      for (let k = 0; k < CELLS; k++) {
        const r = this.region[k];
        if (r < 0 || done[r] || !known[k]) continue;
        done[r] = 1;
        const F = (this.facing[r] = bake.facing(this.cx(k), this.cz(k)));
        if (!F) continue;
        turnLeft[r] = 1 - (1 - L.floorLeft) * smooth(L.turn[0], L.turn[1], F.turn);
        roofLeft[r] = 1 - (1 - L.floorLeft) * smooth(L.ceiling[0], L.ceiling[1], -F.ceiling);
        levelOf[r] = 2 ** clamp(F.level, -1, 1);
      }
    }
    for (let r = 0; r < n; r++) {
      const f = r * 8, c = fit[f + 5];
      this.held[r] = 0;
      if (!c || c < this.count[r] * 0.5) continue;
      const mx = fit[f] / c, my = fit[f + 1] / c, vx = Math.max(0, fit[f + 2] / c - mx * mx), vy = Math.max(0, fit[f + 3] / c - my * my);
      const slope = vx > 1e-3 ? Math.max(0, (fit[f + 4] / c - mx * my) / vx) : 0;
      const held = (this.held[r] = Math.max(slope * Math.min(1, Math.sqrt(vx) / 0.4), Math.sqrt(vy) * 1.2));
      left[r] = 1 - (1 - L.least) * smooth(L.held[0], L.held[1], held);
      skyShare[r] = fit[f + 6] / fit[f + 7]; typical[r] = Math.exp(my);
      if (baked) { turnLeft[r] = roofLeft[r] = 0.5 + 0.5 * left[r]; }
    }
    const sureOf = new Float32Array(n), kOf = new Float32Array(n), goal = new Float32Array(n), sum = new Float64Array(n);
    for (let r = 0; r < n; r++) {
      if (!this.count[r] || mean[r * 4 + 3] < 1e-3) continue;
      const lit = glazed[r] ? day : 0;
      const sure = (sureOf[r] = smooth(0.01, 0.08, mean[r * 4 + 3]) * strength * (baked ? 0.5 + 0.5 * lit : 1));
      kOf[r] = L.contrast * (L.pool + (1 - L.pool) * lit) * sure * (1 + (left[r] - 1) * lit);
      const area = this.count[r] * this.cell * this.cell;
      const lift = L.lift * clamp((sunny[r] / area) * 6, 0, 1) * strength;
      goal[r] = 1 + lift + (baked ? 0 : L.dusk - 1 + (L.level - L.dusk) * lit) * sure;
    }
    const gainAt = (r: number, l: number) => {
      const sure = sureOf[r], low = baked ? 0.9 : L.low;
      return clamp(((l + mean[r * 4 + 3] * L.spread) / ref[r]) ** kOf[r], 1 - (1 - low) * sure, 1 + (L.high - 1) * sure);
    };
    yield;
    for (const A of layers) for (let k = 0; k < CELLS; k++) { const r = this.region[k]; if (r >= 0 && sureOf[r] > 0) sum[r] += gainAt(r, A[k * 8 + 7]); }
    for (let r = 0; r < n; r++) goal[r] = sum[r] > 0 ? (goal[r] * this.count[r] * LAYERS.length) / sum[r] : 1;
    if (baked) for (let r = 0; r < n; r++) goal[r] = Math.max(goal[r], 1.06);
    const shaped = new Float32Array(CELLS), aim = new Float32Array(CELLS * 2), dimmed = new Float32Array(CELLS), depth = new Float32Array(CELLS), both = new Float32Array(n), axial = new Float32Array(CELLS * 2);
    const inward = new Float32Array(CELLS * 3), doors = new Float32Array(CELLS), kept = new Float32Array(CELLS).fill(1), given = new Float32Array(CELLS);
    if (bake?.kept) {
      for (let k = 0; k < CELLS; k++) {
        if (this.region[k] < 0) continue;
        const q = bake.kept(this.cx(k), this.cz(k));
        if (q) { kept[k] = q.shape; given[k] = 1 - q.glow; }
      }
      T.fill(0);
      for (let k = 0; k < CELLS; k++) { T[k * 8] = kept[k]; T[k * 8 + 1] = given[k]; }
      for (let i = 0; i < 3; i++) { this.soften(); yield; }
      for (let k = 0; k < CELLS; k++) { kept[k] = T[k * 8]; given[k] = T[k * 8 + 1]; }
      if (this.sunny) {
        const open = new Uint8Array(n);
        for (let k = 0; k < CELLS; k++) if (this.region[k] >= 0 && given[k] < 0.99) open[this.region[k]] = 1;
        this.sunny = false;
        for (let k = 0; k < CELLS; k++) {
          if (B0[k * 4] <= 0) continue;
          if (open[this.region[k]]) this.sunny = true; else B0[k * 4] = 0;
        }
      }
    }
    if (!this.storey.bare && day > 0.01 && !sky.within) {
      const lightAt = (k: number, r: number) => (glazed[r] ? (layers[0][k * 8 + 7] + layers[1][k * 8 + 7]) / 2 : skyHad[k]);
      const top = new Float64Array(n), sq = new Float64Array(n);
      for (let k = 0; k < CELLS; k++) { const r = this.region[k]; if (r >= 0) { const l = lightAt(k, r); top[r] += l; sq[r] += l * l; } }
      for (let r = 0; r < n; r++) top[r] = top[r] > 0 ? (sq[r] / top[r]) * 1.3 : 0;
      const axis = new Float32Array(CELLS * 3), face = new Float64Array(n * 3);
      this.panes.forEach((p, i) => {
        if (!p.nx && !p.nz) return;
        const a = p.w * p.h, f = p.region * 3;
        face[f] += p.nx * a; face[f + 1] += p.nz * a; face[f + 2] += a;
        const R = this.paneReach[i], low = this.low(p, this.base[this.at(p.ax, p.az)]);
        for (let c = 0; c < R.cells.length; c++) {
          const k = R.cells[c], dx = p.x - p.nx * 1.2 - this.cx(k), dz = p.z - p.nz * 1.2 - this.cz(k), e = R.w[c] / (dx * dx + dz * dz + 1e-4);
          axis[k * 3] += (dx * dx - dz * dz) * e; axis[k * 3 + 1] += 2 * dx * dz * e; axis[k * 3 + 2] += R.w[c];
          const ox = this.cx(k) - p.x, oz = this.cz(k) - p.z, into = ox * p.nx + oz * p.nz, beside = Math.max(0, Math.abs(oz * p.nx - ox * p.nz) - p.w / 2);
          const by = (1 - smooth(1, 2.2, into)) * (1 - smooth(1.5, 3.5, beside));
          if (by > inward[k * 3 + 2]) { inward[k * 3] = p.nx * by; inward[k * 3 + 1] = p.nz * by; inward[k * 3 + 2] = by; }
          if (low * by > doors[k]) doors[k] = low * by;
        }
      });
      yield;
      for (let r = 0; r < n; r++) if (face[r * 3 + 2] > 0) both[r] = smooth(0.4, 0.8, 1 - Math.hypot(face[r * 3], face[r * 3 + 1]) / face[r * 3 + 2]);
      const hl = Math.hypot(sky.to[0], sky.to[2]) || 1, sx = sky.to[0] / hl, sz = sky.to[2] / hl, slant = L.slant * (0.5 + 0.5 * clamp(sky.sun, 0, 1));
      const q = Math.max(1, Math.round(1.5 / this.cell)), hall = baked ? L.halls * Math.min(1, strength / 0.7) : 1;
      for (let k = 0; k < CELLS; k++) {
        const r = this.region[k];
        if (r < 0 || top[r] <= 0 || (!glazed[r] && !(baked && known[k]))) continue;
        const o = k * 8, m = mean[r * 4 + 3], share = known[k] ? skyHad[k] / had[k] : skyShare[r];
        let w = 1;
        if (typical[r] > 0) w = baked ? smooth(0.08, 0.35, Math.max(share, skyShare[r] * 0.8)) : smooth(0.05, 0.4, share);
        shaped[k] = clamp(w * hall * smooth(0.05, 0.5, day), 0, 1);
        if (shaped[k] <= 0) continue;
        const l = lightAt(k, r);
        depth[k] = smooth(L.fall[0], L.fall[1], -Math.log2(Math.max(l, 1e-4) / top[r]) * (glazed[r] ? 1 : 2.2));
        dimmed[k] = (L.dim * depth[k] * left[r] - L.both * both[r]) * shaped[k] * kept[k];
        let ax: number, az: number;
        if (glazed[r]) {
          ax = layers[0][o + 3] + layers[1][o + 3]; az = layers[0][o + 5] + layers[1][o + 5];
          const len = Math.hypot(ax, az);
          const one = clamp(len / (2 * l + 1e-6), 0, 1), near = l / (l + m * L.spread);
          const sure = smooth(0.2 - 0.15 * both[r], 0.7 - 0.35 * both[r], one), s = (L.reach + (1 - L.reach) * near) * turnLeft[r], inv = len > 1e-6 ? sure / len : 0;
          ax *= inv; az *= inv;
          const fl = Math.hypot(face[r * 3], face[r * 3 + 1]);
          if (fl > 1e-4) { const rest = ((1 - sure) * 0.9 * (1 - both[r])) / fl; ax -= face[r * 3] * rest; az -= face[r * 3 + 1] * rest; }
          const cx2 = axis[k * 3], cz2 = axis[k * 3 + 1], cl = Math.hypot(cx2, cz2);
          if (cl > 1e-6 && both[r] > 0) {
            const f = ((1 - sure) * both[r] * smooth(0.2, 0.6, cl / axis[k * 3 + 2]) * s) / cl;
            axial[k * 2] = cx2 * f; axial[k * 2 + 1] = cz2 * f;
          }
          const m2 = Math.hypot(ax, az);
          if (m2 > 1e-4) {
            const ux = ax / m2, uz = az / m2, along = (sx * -uz + sz * ux) * slant * (1 - both[r]);
            const bx = ux - uz * along, bz = uz + ux * along, f = (m2 * s) / Math.hypot(bx, bz);
            ax = bx * f; az = bz * f;
          }
        } else {
          ax = flow[k * 2]; az = flow[k * 2 + 1];
          let len = Math.hypot(ax, az);
          if (len < 0.05) {
            const i = k % SIDE, at = (c: number) => (c >= 0 && c < CELLS && this.region[c] === r && known[c] ? skyHad[c] : skyHad[k]);
            const g = 2.5 / ((2 * q * this.cell) * Math.max(skyHad[k], 0.05));
            ax = (at(i + q < SIDE ? k + q : -1) - at(i >= q ? k - q : -1)) * g; az = (at(k + q * SIDE) - at(k - q * SIDE)) * g;
            len = Math.hypot(ax, az);
          }
          const s = len > 1e-4 ? (smooth(0.05, 0.5, len) * turnLeft[r]) / len : 0;
          ax *= s; az *= s;
        }
        aim[k * 2] = ax; aim[k * 2 + 1] = az;
        if (!glazed[r] && sky.measured && sky.sun > 0.01) {
          B0[k * 4] = smooth(0.1, 0.3, skyHad[k] / top[r]);
          if (B0[k * 4] > 0) this.sunny = true;
        }
      }
    }

    for (let j = 0; j < layers.length; j++) {
      const A = layers[j];
      yield;
      T.fill(0);
      for (let k = 0; k < CELLS; k++) {
        if ((k & 2047) === 2047) yield;
        const r = this.region[k]; if (r < 0) continue;
        const o = k * 8, m = mean[r * 4 + 3];
        T[o] = T[o + 1] = T[o + 2] = 1;
        T[o + 7] = (known[k] ? had[k] : typical[r]) * levelOf[r];
        const w = shaped[k] * kept[k], t = smooth(0, 0.3, shaped[k]) * kept[k], cut = 2 ** -dimmed[k];
        T[o + 6] = w;
        if (m < 1e-3 || sureOf[r] <= 0) { T[o] = T[o + 1] = T[o + 2] = cut; T[o + 3] = aim[k * 2] * t; T[o + 5] = aim[k * 2 + 1] * t; continue; }
        const sure = sureOf[r], fill = m * L.spread, l = A[o + 7], tot = l + fill;
        const g0 = gainAt(r, l) * goal[r];
        const g1 = g0 > 1 && sky.measured ? g0 + (1 + (L.glare - 1) * Math.tanh((g0 - 1) / (L.glare - 1) * 1.3) - g0) * t : g0;
        const g = g1 ** (1 - (g0 > 1 ? 0.15 : 0.6) * t) * cut;
        const cast0 = sure * (1 - t * (sky.measured ? 1 : 0));
        for (let c = 0; c < 3; c++) T[o + c] = g * (1 + (clamp((A[o + c] + (mean[r * 4 + c] / m) * fill) / tot, 0.75, 1.35) - 1) * cast0);
        if (w > 0) {
          const d = smooth(0, 0.8, depth[k]), hue = (L.mellow * d - L.fresh * (1 - d)) * w;
          T[o] *= 1 + hue; T[o + 2] *= 1 - hue * 1.3;
        }
        const d = (L.lean * sure * (baked ? 0.6 : 1)) / tot;
        T[o + 3] = A[o + 3] * d; T[o + 4] = A[o + 4] * d; T[o + 5] = A[o + 5] * d;
        if (w > 0) {
          T[o + 3] += (aim[k * 2] - T[o + 3]) * t; T[o + 4] *= 1 - t; T[o + 5] += (aim[k * 2 + 1] - T[o + 5]) * t;
        }
      }
      for (let i = 0; i < 2 + j; i++) { this.soften(); yield; }
      const G = this.gain[j], D = this.lean[j];
      for (let k = 0; k < CELLS; k++) {
        const f = this.from[k], o = k * 4, s = f * 8;
        if (f < 0) { G[o] = G[o + 1] = G[o + 2] = 1; G[o + 3] = 0; D.fill(0, o, o + 4); continue; }
        G[o] = T[s]; G[o + 1] = T[s + 1]; G[o + 2] = T[s + 2]; G[o + 3] = this.cover[k];
        D[o] = T[s + 3]; D[o + 1] = T[s + 4]; D[o + 2] = T[s + 5]; D[o + 3] = roofLeft[this.region[f]] * (1 - 0.5 * both[this.region[f]]);
      }
      if (j === 0) yield;
      if (j === 0) for (let k = 0; k < CELLS; k++) {
        const f = this.from[k], o = k * 4, S = this.shape;
        const Q = this.paneside;
        if (f < 0) { S.fill(0, o, o + 4); this.walls.fill(0, o, o + 4); Q.fill(0, o, o + 4); continue; }
        Q[o] = inward[f * 3]; Q[o + 1] = inward[f * 3 + 1]; Q[o + 2] = shaped[f] > 0 && kept[f] < 0.999 ? -0.01 - given[f] : given[f]; Q[o + 3] = doors[f];
        S[o] = T[f * 8 + 6]; S[o + 1] = this.nook[f]; S[o + 2] = T[f * 8 + 7]; S[o + 3] = this.free[k];
        const W = this.walls;
        W[o] = this.inward[k * 2]; W[o + 1] = this.inward[k * 2 + 1]; W[o + 2] = axial[f * 2]; W[o + 3] = axial[f * 2 + 1];
        if (this.sunny) {
          const r = this.region[f];
          B0[o + 1] = r + 1; B0[o + 2] = this.base[f] - this.lo;
          B0[o + 3] += clamp(0.7 + (this.count[r] * this.cell * this.cell - 10) / 90, 0.7, 1);
        }
      }
    }
  }

  private soften() {
    const T = this.tmp, S = this.acc, R = this.region;
    S.set(T);
    for (let k = SIDE; k < CELLS - SIDE; k++) {
      const r = R[k]; if (r < 0) continue;
      const i = k % SIDE;
      for (let c = 0; c < 8; c++) {
        let v = S[k * 8 + c] * 2, w = 2;
        if (i > 0 && R[k - 1] === r) { v += S[(k - 1) * 8 + c]; w++; }
        if (i < SIDE - 1 && R[k + 1] === r) { v += S[(k + 1) * 8 + c]; w++; }
        if (R[k - SIDE] === r) { v += S[(k - SIDE) * 8 + c]; w++; }
        if (R[k + SIDE] === r) { v += S[(k + SIDE) * 8 + c]; w++; }
        T[k * 8 + c] = v / w;
      }
    }
  }
}
