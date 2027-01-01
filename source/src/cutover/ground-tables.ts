import type { CellBuckets } from '../core/geo-index.ts';
import type { XZ } from '../core/data.ts';
import type { Carriageways, Driveway, Footprint, ParkingStall, PropAnchor, RoadMark, RoadMarkKind, StreetProp } from '../modules/world/api.ts';
import type { Layout } from '../modules/world/layout.ts';
import { TrackClearance } from '../modules/world/rail-clearance.ts';
import type { Terrain } from '../modules/world/terrain.ts';
import { Line } from '../modules/world/util.ts';
import type { Columns } from './ground-codec.ts';
import { CM, MM, buckets, offsets } from './ground-vector.ts';

export const RAD = 10000;
export const TABLES = {
  props: { f: [CM, RAD, 1, CM, CM], s: 2 }, stalls: { f: [RAD, CM, CM], s: 1 }, grid: { f: [RAD, CM, CM], s: 1 },
  poles: { f: [], s: 0 }, anchors: { f: [CM, RAD], s: 2 }, feet: { f: [RAD, CM, CM], s: 2 }, marks: { f: [CM, RAD, CM, CM], s: 1 },
} as const;
export type TableName = keyof typeof TABLES;
export const NONE = -2147483648;
export const SPILL = 16;

class Table {
  private xz: Int32Array; private f: Int32Array; private s: Int32Array; private w: number; private n: number; private k: readonly number[];
  private names: string[]; private cells: CellBuckets;
  constructor({ cols, head }: Columns, name: TableName) {
    const T = TABLES[name];
    this.k = T.f; this.w = T.f.length; this.n = T.s; this.names = (head.names as string[]) ?? [];
    this.xz = cols[`${name}.xz`] ?? new Int32Array(0); this.f = cols[`${name}.f`] ?? new Int32Array(0); this.s = cols[`${name}.s`] ?? new Int32Array(0);
    const box = new Float64Array(this.xz.length * 2);
    for (let i = 0; i < this.xz.length; i += 2) { box[i * 2] = box[i * 2 + 2] = this.xz[i] / CM; box[i * 2 + 1] = box[i * 2 + 3] = this.xz[i + 1] / CM; }
    this.cells = buckets(box, 32);
  }
  get bytes() { return this.xz.byteLength + this.f.byteLength + this.s.byteLength + this.cells.start.byteLength + this.cells.list.byteLength; }
  x(i: number) { return this.xz[i * 2] / CM; }
  z(i: number) { return this.xz[i * 2 + 1] / CM; }
  num(i: number, j: number) { const v = this.f[i * this.w + j]; return v === NONE ? undefined : v / this.k[j]; }
  val(i: number, j: number) { return this.f[i * this.w + j] / this.k[j]; }
  str(i: number, j: number) { return this.names[this.s[i * this.n + j]]; }
  each(x: number, z: number, r: number, f: (i: number, d: number) => void) {
    const B = this.cells, S = B.size;
    if (!B.w || !(r >= 0)) return;
    const i0 = Math.max(0, Math.floor((x - r) / S) - B.i0), i1 = Math.min(B.w - 1, Math.floor((x + r) / S) - B.i0);
    const j0 = Math.max(0, Math.floor((z - r) / S) - B.j0), j1 = Math.min(B.h - 1, Math.floor((z + r) / S) - B.j0);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = i * B.h + j;
      for (let m = B.start[c]; m < B.start[c + 1]; m++) {
        const e = B.list[m], dx = this.xz[e * 2] / CM - x, dz = this.xz[e * 2 + 1] / CM - z, d = Math.sqrt(dx * dx + dz * dz);
        if (d <= r) f(e, d);
      }
    }
  }
  near<T>(x: number, z: number, r: number, make: (i: number) => T): T[] { const out: T[] = []; this.each(x, z, r, (i) => { out.push(make(i)); }); return out; }
}

const points = (xy: Int32Array, a: number, b: number): XZ[] => { const p: XZ[] = []; for (let i = a; i < b; i++) p.push([xy[i * 2] / CM, xy[i * 2 + 1] / CM]); return p; };

class Lines {
  private xy: Int32Array; private at: Int32Array; private seg: Int32Array; private own: Int32Array; private cells: CellBuckets;
  constructor(xy: Int32Array, n: Int32Array) {
    this.xy = xy; this.at = offsets(n);
    const seg: number[] = [], own: number[] = [];
    for (let l = 0; l < n.length; l++) for (let i = this.at[l]; i + 1 < this.at[l + 1]; i++) { seg.push(i); own.push(l); }
    this.seg = Int32Array.from(seg); this.own = Int32Array.from(own);
    const box = new Float64Array(seg.length * 4);
    seg.forEach((i, m) => { const a = xy[i * 2] / CM, b = xy[i * 2 + 1] / CM, c = xy[i * 2 + 2] / CM, d = xy[i * 2 + 3] / CM; box.set([Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)], m * 4); });
    this.cells = buckets(box, 32);
  }
  get bytes() { return this.xy.byteLength + this.at.byteLength + this.seg.byteLength + this.own.byteLength + this.cells.start.byteLength + this.cells.list.byteLength; }
  each(x: number, z: number, r: number, f: (line: number, d: number) => void) {
    const B = this.cells, S = B.size, p = this.xy;
    if (!B.w) return;
    for (let i = Math.max(0, Math.floor((x - r) / S) - B.i0); i <= Math.min(B.w - 1, Math.floor((x + r) / S) - B.i0); i++)
      for (let j = Math.max(0, Math.floor((z - r) / S) - B.j0); j <= Math.min(B.h - 1, Math.floor((z + r) / S) - B.j0); j++) {
        const c = i * B.h + j;
        for (let m = B.start[c]; m < B.start[c + 1]; m++) {
          const e = B.list[m], o = this.seg[e] * 2, ax = p[o] / CM, az = p[o + 1] / CM, dx = p[o + 2] / CM - ax, dz = p[o + 3] / CM - az;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9))), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
          if (d <= r) f(this.own[e], d);
        }
      }
  }
}

export interface Track { id: string; a: number; b: number; bridge: boolean; p: XZ[]; prof?: number[] }

function rails(list: Track[], t: Terrain) {
  const nodes = new Map<number, { edges: unknown[] }>(), node = (i: number) => nodes.get(i) ?? nodes.set(i, { edges: [] }).get(i)!;
  const streets = list.map((k) => {
    const a = node(k.a), b = node(k.b), e = { cls: 'rail', hidden: false, bridge: k.bridge, road: { id: k.id }, line: new Line(k.p), a, b };
    a.edges.push(e); b.edges.push(e);
    return { e, prof: k.prof && Float32Array.from(k.prof) };
  });
  const deck = (st: (typeof streets)[number], s: number) => {
    if (!st.prof) { const [x, z] = st.e.line.at(s); return t.at(x, z); }
    const f = Math.min(1, Math.max(0, s / st.e.line.len)) * (st.prof.length - 1), i = Math.min(st.prof.length - 2, Math.floor(f));
    return st.prof[i] + (st.prof[i + 1] - st.prof[i]) * (f - i);
  };
  return new TrackClearance({ streets, t, deck } as unknown as Layout);
}

export class BakedTables {
  private T: Record<TableName, Table>;
  private named: Lines; private namedF: Int32Array; private names: string[];
  private held: Columns; private ways?: Carriageways; private tracks?: TrackClearance; private t: Terrain;
  constructor(p: Columns, t: Terrain) {
    this.held = p; this.t = t; this.names = (p.head.names as string[]) ?? [];
    this.T = Object.fromEntries(Object.keys(TABLES).map((k) => [k, new Table(p, k as TableName)])) as Record<TableName, Table>;
    const none = new Int32Array(0);
    this.named = new Lines(p.cols['name.xz'] ?? none, p.cols['name.n'] ?? none); this.namedF = p.cols['name.f'] ?? none;
  }
  get bytes() { return Object.values(this.T).reduce((n, t) => n + t.bytes, this.named.bytes + this.namedF.byteLength); }
  get rails() { return (this.tracks ??= rails((this.held.head.tracks as Track[]) ?? [], this.t)); }

  propsNear(x: number, z: number, r: number): StreetProp[] {
    const T = this.T.props;
    return T.near(x, z, r, (i) => {
      const o: StreetProp = { id: T.str(i, 0), kind: T.str(i, 1), x: T.x(i), y: T.val(i, 0), z: T.z(i), yaw: T.val(i, 1), inferred: T.val(i, 2) === 1 };
      const radius = T.num(i, 3), height = T.num(i, 4);
      if (radius !== undefined) o.radius = radius;
      if (height !== undefined) o.height = height;
      return o;
    });
  }
  stalls(which: 'stalls' | 'grid', x: number, z: number, r: number): ParkingStall[] {
    const T = this.T[which];
    return T.near(x, z, r, (i) => ({ x: T.x(i), z: T.z(i), yaw: T.val(i, 0), width: T.val(i, 1), length: T.val(i, 2), areaId: T.str(i, 0) }));
  }
  polesNear(x: number, z: number, r: number) { const T = this.T.poles; return T.near(x, z, r, (i) => ({ x: T.x(i), z: T.z(i) })); }
  anchorsNear(x: number, z: number, r: number, kind?: PropAnchor['kind']): PropAnchor[] {
    const T = this.T.anchors, out: PropAnchor[] = [];
    T.each(x, z, r, (i) => { if (!kind || T.str(i, 0) === kind) out.push({ kind: T.str(i, 0) as PropAnchor['kind'], x: T.x(i), y: T.val(i, 0), z: T.z(i), yaw: T.val(i, 1), prop: T.str(i, 1) }); });
    return out;
  }
  footprintsNear(x: number, z: number, r: number): Footprint[] {
    const T = this.T.feet, out: Footprint[] = [];
    T.each(x, z, r + SPILL, (i, d) => { const w = T.val(i, 1), l = T.val(i, 2); if (d <= r + Math.hypot(w, l) / 2) out.push({ kind: T.str(i, 1), id: T.str(i, 0), x: T.x(i), z: T.z(i), yaw: T.val(i, 0), w, d: l }); });
    return out;
  }
  roadMarksNear(x: number, z: number, r: number): RoadMark[] {
    const T = this.T.marks, out: RoadMark[] = [];
    T.each(x, z, r + SPILL, (i, d) => {
      const hw = T.val(i, 2), hl = T.val(i, 3), a = T.val(i, 1);
      if (d < r + Math.max(hw, hl)) out.push({ kind: T.str(i, 0) as RoadMarkKind, x: T.x(i), y: T.val(i, 0), z: T.z(i), dx: Math.cos(a), dz: Math.sin(a), hw, hl });
    });
    return out;
  }
  streetName(x: number, z: number): string | undefined {
    const F = this.namedF;
    let best = Infinity, hit = -1;
    this.named.each(x, z, 60, (l, d) => { if (F[l * 2 + 1] >= 0 && d - F[l * 2 + 1] / CM < best) { best = d - F[l * 2 + 1] / CM; hit = l; } });
    if (hit < 0) this.named.each(x, z, 15, (l, d) => { if (F[l * 2 + 1] < 0 && d < best) { best = d; hit = l; } });
    return hit < 0 ? undefined : this.names[F[hit * 2]];
  }
  carriageways(): Carriageways {
    if (this.ways) return this.ways;
    const c = this.held.cols, none = new Int32Array(0), n = c['way.n'] ?? none, f = c['way.f'] ?? none, xz = c['way.xz'] ?? none, deck = c['way.y'] ?? none, at = offsets(n);
    const ways: Driveway[] = [];
    let y = 0;
    for (let i = 0; i < n.length; i++) {
      const o = i * 4, flags = f[o + 3], w: Driveway = { minor: (flags & 1) !== 0, left: f[o + 1] / CM, right: f[o + 2] / CM, points: points(xz, at[i], at[i + 1]), half: f[o] / CM, deck: flags & 2 ? Array.from(deck.subarray(y, (y += n[i])), (v) => v / MM) : undefined };
      ways.push(w);
    }
    const jn = c['junc.n'] ?? none, jf = c['junc.f'] ?? none, ja = offsets(jn), junctions: Carriageways['junctions'][number][] = [];
    for (let i = 0; i < jn.length; i++) junctions.push({ ring: points(c['junc.xz'], ja[i], ja[i + 1]), deck: jf[i * 2 + 1] === NONE ? undefined : jf[i * 2 + 1] / MM, minor: jf[i * 2] === 1 });
    return (this.ways = { ways, junctions });
  }
}
