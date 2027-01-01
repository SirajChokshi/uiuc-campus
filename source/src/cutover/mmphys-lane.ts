
import type { Road, RoadKind, XZ } from '../core/data.ts';
import { Graph, RANK, type Edge, type GNode, type Hit } from '../modules/world/graph.ts';
import { walkRouter } from '../modules/world/hillclimb/fzdrive-walk-net.ts';
import type { WalkNet } from '../modules/world/hillclimb/fzdrive-walk-pack.ts';
import type { Router } from '../modules/world/route.ts';
import { driveNet, shareDriveNet } from '../modules/world/move-guide/drivenet.ts';
import { Signals, type Controller } from '../modules/world/signals.ts';
import { clamp, dedupe, Line } from '../modules/world/util.ts';
import type { Any, Lane } from './api.ts';
import { CLASSES, CONTROLS, EDGE, SIZE, type Columns, type Head } from './nav-data.ts';
import { serveNav, type Control, type NavData } from './nav-serve.ts';


const ascii = new TextDecoder();
function hashOf(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h ^ (h >>> 15);
}

export class Words {
  readonly length: number;
  private bytes = new Uint8Array(0);
  private at = new Int32Array(0);
  private slots: Uint16Array | Int32Array = new Uint16Array(1);
  private wide: string[] | null = null;
  private wideAt: Map<string, number> | null = null;

  constructor(list: readonly string[], index = true) {
    const n = (this.length = list.length);
    let total = 0, plain = true;
    for (let i = 0; i < n && plain; i++) {
      const s = list[i];
      total += s.length;
      for (let k = 0; k < s.length; k++) if (s.charCodeAt(k) > 127) { plain = false; break; }
    }
    if (!plain) {
      this.wide = list.slice();
      if (index) { const m = (this.wideAt = new Map()); list.forEach((s, i) => m.set(s, i)); }
      return;
    }
    const B = (this.bytes = new Uint8Array(total)), A = (this.at = new Int32Array(n + 1));
    for (let i = 0, o = 0; i < n; i++) {
      const s = list[i];
      for (let k = 0; k < s.length; k++) B[o++] = s.charCodeAt(k);
      A[i + 1] = o;
    }
    if (!index) return;
    let size = 16;
    while (size < n * 1.6) size *= 2;
    const S = (this.slots = n < 65535 ? new Uint16Array(size) : new Int32Array(size));
    for (let i = 0; i < n; i++) {
      const s = list[i];
      let h = hashOf(s) & (size - 1);
      while (S[h] && !this.same(S[h] - 1, s)) h = (h + 1) & (size - 1);
      S[h] = i + 1;
    }
  }

  private same(i: number, s: string) {
    const a = this.at[i], n = this.at[i + 1] - a;
    if (n !== s.length) return false;
    for (let k = 0; k < n; k++) if (this.bytes[a + k] !== s.charCodeAt(k)) return false;
    return true;
  }

  get(i: number): string { return this.wide ? this.wide[i] : ascii.decode(this.bytes.subarray(this.at[i], this.at[i + 1])); }

  find(s: unknown): number {
    if (typeof s !== 'string') return -1;
    if (this.wideAt) return this.wideAt.get(s) ?? -1;
    const S = this.slots, m = S.length - 1;
    for (let h = hashOf(s) & m; S[h]; h = (h + 1) & m) if (this.same(S[h] - 1, s)) return S[h] - 1;
    return -1;
  }
}

const MOST_CELLS = 4e6;

export class Cells {
  readonly size: number;
  private i0 = 0; private j0 = 0; private w = 0; private h = 0;
  private start = new Int32Array(1);
  private list = new Int32Array(0);
  private seen: Uint32Array;
  private gen = 0;
  private sparse: Map<number, number[]> | null = null;

  constructor(size: number, box: Float64Array, most = Infinity) {
    this.size = size;
    const n = box.length >> 2, C = new Int32Array(n * 4);
    this.seen = new Uint32Array(n);
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (let o = 0; o < n * 4; o += 4) {
      const a = Math.floor(box[o] / size), b = Math.floor(box[o + 1] / size), c = Math.floor(box[o + 2] / size), d = Math.floor(box[o + 3] / size);
      if (!(a <= c && b <= d) || (c - a) * (d - b) > most) { C[o] = 1; C[o + 2] = 0; continue; }
      C[o] = a; C[o + 1] = b; C[o + 2] = c; C[o + 3] = d;
      if (a < i0) i0 = a; if (b < j0) j0 = b; if (c > i1) i1 = c; if (d > j1) j1 = d;
    }
    if (i0 > i1) return;
    const w = i1 - i0 + 1, h = j1 - j0 + 1;
    if (w * h > MOST_CELLS) {
      const M = (this.sparse = new Map());
      for (let o = 0; o < C.length; o += 4) for (let i = C[o]; i <= C[o + 2]; i++) for (let j = C[o + 1]; j <= C[o + 3]; j++) {
        const k = sparseKey(i, j), l = M.get(k);
        if (l) l.push(o >> 2); else M.set(k, [o >> 2]);
      }
      return;
    }
    this.i0 = i0; this.j0 = j0; this.w = w; this.h = h;
    const S = (this.start = new Int32Array(w * h + 1));
    for (let o = 0; o < C.length; o += 4) for (let i = C[o]; i <= C[o + 2]; i++) for (let j = C[o + 1]; j <= C[o + 3]; j++) S[(i - i0) * h + (j - j0) + 1]++;
    for (let c = 0; c < w * h; c++) S[c + 1] += S[c];
    const L = (this.list = new Int32Array(S[w * h])), fill = S.slice(0, w * h);
    for (let o = 0; o < C.length; o += 4) for (let i = C[o]; i <= C[o + 2]; i++) for (let j = C[o + 1]; j <= C[o + 3]; j++) L[fill[(i - i0) * h + (j - j0)]++] = o >> 2;
  }

  each(x: number, z: number, r: number, f: (k: number) => void) {
    const s = this.size, seen = this.seen;
    const qa = Math.floor((x - r) / s), qb = Math.floor((x + r) / s), qc = Math.floor((z - r) / s), qd = Math.floor((z + r) / s);
    if (this.gen === 0xffffffff) { seen.fill(0); this.gen = 0; }
    const gen = ++this.gen;
    if (this.sparse) {
      for (let i = qa; i <= qb; i++) for (let j = qc; j <= qd; j++) {
        const l = this.sparse.get(sparseKey(i, j));
        if (l) for (const k of l) if (seen[k] !== gen) { seen[k] = gen; f(k); }
      }
      return;
    }
    const { w, h, start, list } = this;
    const a = Math.max(0, qa - this.i0), b = Math.min(w - 1, qb - this.i0), c = Math.max(0, qc - this.j0), d = Math.min(h - 1, qd - this.j0);
    if (!(a <= b && c <= d)) return;
    for (let i = a; i <= b; i++) for (let q = start[i * h + c], e = start[i * h + d + 1]; q < e; q++) {
      const k = list[q];
      if (seen[k] === gen) continue;
      seen[k] = gen; f(k);
    }
  }
}
const sparseKey = (i: number, j: number) => (i + 1048576) * 2097152 + (j + 1048576);


export interface RoadRun { ax: number; az: number; dx: number; dz: number; len: number; road: Road }
const RUNS_KEPT = 6000;

export class RoadRuns {
  private roads: Road[] = [];
  private road: Int32Array;
  private ends: Float64Array;
  private cells: Cells;
  private made: (RoadRun | undefined)[];
  private held = 0;
  private out: RoadRun[] = [];
  private take = (k: number) => {
    let s = this.made[k];
    if (!s) {
      const E = this.ends, o = k * 4, ax = E[o], az = E[o + 1], bx = E[o + 2], bz = E[o + 3], len = Math.hypot(bx - ax, bz - az);
      this.made[k] = s = { ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, road: this.roads[this.road[k]] };
      this.held++;
    }
    this.out.push(s);
  };

  constructor(roads: readonly Road[], size: number) {
    let n = 0;
    for (const r of roads) if (!r.bridge && !r.tunnel) n += Math.max(0, r.points.length - 1);
    const ends = new Float64Array(n * 4), box = new Float64Array(n * 4), road = new Int32Array(n);
    let k = 0;
    for (const r of roads) {
      if (r.bridge || r.tunnel) continue;
      const id = this.roads.push(r) - 1, P = r.points;
      for (let i = 0; i + 1 < P.length; i++) {
        const ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1], len = Math.hypot(bx - ax, bz - az);
        if (len < 1e-3) continue;
        const ex = ax + ((bx - ax) / len) * len, ez = az + ((bz - az) / len) * len, o = k * 4;
        ends[o] = ax; ends[o + 1] = az; ends[o + 2] = bx; ends[o + 3] = bz; road[k++] = id;
        box[o] = Math.min(ax, ex); box[o + 1] = Math.min(az, ez); box[o + 2] = Math.max(ax, ex); box[o + 3] = Math.max(az, ez);
      }
    }
    this.ends = ends.slice(0, k * 4); this.road = road.slice(0, k);
    this.cells = new Cells(size, box.subarray(0, k * 4));
    this.made = new Array(k);
  }

  query(x: number, z: number, r = 0): RoadRun[] {
    const out = (this.out = [] as RoadRun[]);
    if (this.held > RUNS_KEPT) { this.made = new Array(this.road.length); this.held = 0; }
    this.cells.each(x, z, r, this.take);
    this.out = [];
    return out;
  }
}


type Tags = Record<string, string>;
const NO_TAGS: Tags = {};
const CELL = 32;
const CURB_W = 0.3;
const DRIVE = 0, WALK = 1;

class Lines {
  readonly pts: Float64Array; readonly s: Float64Array; readonly from: Int32Array;
  constructor(pts: Float64Array, from: Int32Array) {
    this.pts = pts; this.from = from;
    const s = (this.s = new Float64Array(pts.length / 2));
    for (let l = 0; l + 1 < from.length; l++) for (let k = from[l] + 1; k < from[l + 1]; k++) s[k] = s[k - 1] + Math.hypot(pts[2 * k - 2] - pts[2 * k], pts[2 * k - 1] - pts[2 * k + 1]);
  }
  len(l: number) { const e = this.from[l + 1]; return e > this.from[l] ? this.s[e - 1] : 0; }
  line(l: number) {
    const p: XZ[] = [];
    for (let k = this.from[l]; k < this.from[l + 1]; k++) p.push([this.pts[2 * k], this.pts[2 * k + 1]]);
    return new Line(p);
  }
}

class SegCells {
  private S: Lines;
  private cells: Cells;
  private own: Int32Array; private pt: Int32Array;
  private slot: Int32Array;
  private hitE: number[] = []; private hitK: number[] = []; private hitD: number[] = []; private hitT: number[] = [];

  constructor(S: Lines) {
    this.S = S;
    const m = S.from.length - 1, P = S.pts;
    let total = 0;
    for (let e = 0; e < m; e++) total += Math.max(0, S.from[e + 1] - S.from[e] - 1);
    const own = (this.own = new Int32Array(total)), pt = (this.pt = new Int32Array(total)), box = new Float64Array(total * 4);
    for (let e = 0, q = 0; e < m; e++) for (let k = S.from[e]; k + 1 < S.from[e + 1]; q++, k++) {
      own[q] = e; pt[q] = k;
      const ax = P[2 * k], az = P[2 * k + 1], bx = P[2 * k + 2], bz = P[2 * k + 3];
      box[4 * q] = Math.min(ax, bx); box[4 * q + 1] = Math.min(az, bz); box[4 * q + 2] = Math.max(ax, bx); box[4 * q + 3] = Math.max(az, bz);
    }
    this.cells = new Cells(CELL, box, 20000);
    this.slot = new Int32Array(m);
  }

  near(x: number, z: number, r: number, ok: ((e: number) => boolean) | null, edge: (e: number) => Edge): Hit[] {
    const { pts: P, s: S } = this.S, { own, pt, slot, hitE, hitK, hitD, hitT } = this;
    hitE.length = hitK.length = hitD.length = hitT.length = 0;
    this.cells.each(x, z, r, (q) => {
      const e = own[q], i = slot[e];
      if (i < 0) return;
      const k = pt[q], ax = P[2 * k], az = P[2 * k + 1], bx = P[2 * k + 2], bz = P[2 * k + 3], l = S[k + 1] - S[k] || 1e-9;
      const dx = (bx - ax) / l, dz = (bz - az) / l, t = clamp((x - ax) * dx + (z - az) * dz, 0, l);
      const ux = x - (ax + dx * t), uz = z - (az + dz * t), far = (i ? hitD[i - 1] : r) + 1e-6;
      if (ux * ux + uz * uz > far * far) return;
      const d = Math.hypot(ux, uz);
      if (!(d <= r)) return;
      if (i === 0) {
        if (ok && !ok(e)) { slot[e] = -1; refused.push(e); return; }
        hitE.push(e); hitK.push(k); hitD.push(d); hitT.push(t); slot[e] = hitE.length;
      } else if (d < hitD[i - 1]) { hitK[i - 1] = k; hitD[i - 1] = d; hitT[i - 1] = t; }
    });
    for (const e of refused) slot[e] = 0;
    refused.length = 0;
    for (const e of hitE) slot[e] = 0;
    const out: Hit[] = [];
    for (let i = 0; i < hitE.length; i++) {
      const k = hitK[i], ax = P[2 * k], az = P[2 * k + 1], bx = P[2 * k + 2], bz = P[2 * k + 3], l = S[k + 1] - S[k] || 1e-9;
      const dx = (bx - ax) / l, dz = (bz - az) / l, t = hitT[i], px = ax + dx * t, pz = az + dz * t;
      out.push({ e: edge(hitE[i]), s: S[k] + t, d: hitD[i], x: px, z: pz, dx, dz, off: -(x - px) * dz + (z - pz) * dx });
    }
    return out.sort((a, b) => a.d - b.d);
  }
}
const refused: number[] = [];

function adjacency(n: number, A: Int32Array, B: Int32Array) {
  const first = new Int32Array(n + 1);
  for (let e = 0; e < A.length; e++) { first[A[e] + 1]++; if (B[e] !== A[e]) first[B[e] + 1]++; }
  for (let i = 0; i < n; i++) first[i + 1] += first[i];
  const adj = new Int32Array(first[n]), fill = first.slice(0, n);
  for (let e = 0; e < A.length; e++) { adj[fill[A[e]]++] = e; if (B[e] !== A[e]) adj[fill[B[e]]++] = e; }
  return { first, adj };
}

function lazyList<T>(n: number, get: (i: number) => T): T[] {
  return new Proxy([] as T[], {
    get: (t, k) => {
      if (k === 'length') return n;
      if (k === Symbol.iterator) return function* () { for (let i = 0; i < n; i++) yield get(i); };
      if (typeof k !== 'string') return (t as Any)[k];
      const i = Number(k);
      return i >= 0 && i < n && Number.isInteger(i) ? get(i) : (t as Any)[k];
    },
  });
}

function lookup<K, V>(size: number, get: (k: K) => V | undefined, has: (k: K) => boolean) {
  return { size, get, has } as unknown as Map<K, V>;
}

const firstOfRow = (r: readonly unknown[]) => r[0] as string;

function palette<T>(n: number, of: (i: number) => T, key: (v: T) => unknown = (v) => v) {
  const list: T[] = [], ix = new Map<unknown, number>(), at = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const v = of(i), k = key(v);
    let j = ix.get(k);
    if (j === undefined) ix.set(k, (j = list.push(v) - 1));
    at[i] = j;
  }
  return { list, at: list.length < 256 ? Uint8Array.from(at) : list.length < 65536 ? Uint16Array.from(at) : at };
}

class NavNode {
  i: number; x: number; z: number;
  private G: NavGraph; private list: Edge[] | null = null; private name: string | null = null;
  constructor(G: NavGraph, i: number) { this.G = G; this.i = i; this.x = G.at[2 * i]; this.z = G.at[2 * i + 1]; }
  get id() { return (this.name ??= this.G.ids.get(this.i)); }
  get edges() {
    if (this.list) return this.list;
    const { first, adj } = this.G, out: Edge[] = [];
    for (let q = first[this.i]; q < first[this.i + 1]; q++) out.push(this.G.edge(adj[q]));
    return (this.list = out);
  }
}

class Probe {
  i = 0;
  private G: NavGraph;
  readonly road: { name?: string; id?: string; kind?: RoadKind; sidewalk?: string; tags?: Tags };
  constructor(G: NavGraph) {
    this.G = G;
    const p = this;
    this.road = { get name() { return G.nameAt(p.i); }, get id() { return G.roadId(p.i); }, get kind() { return G.kind(p.i); }, get sidewalk() { return G.walkAt(p.i); }, get tags() { return G.tagsOf(p.i); } };
  }
  get cls() { return CLASSES[this.G.cls(this.i)]; }
  get kind() { return this.G.kind(this.i); }
  get rank() { return RANK[this.kind]; }
  get hw() { return this.G.hw(this.i); }
  get speed() { return this.G.speed(this.i); }
  get oneway() { return this.G.oneway(this.i); }
  get tags() { return this.G.tagsOf(this.i); }
  get a() { return this.G.node(this.G.A[this.i]); }
  get b() { return this.G.node(this.G.B[this.i]); }
  get line() { return this.G.edge(this.i).line; }
  get lanes() { return 0; }
  get layer() { return 0; }
  get bridge() { return false; }
  get hidden() { return false; }
}

class NavGraph {
  readonly N: number; readonly M: number;
  readonly at: Float64Array; readonly A: Int32Array; readonly B: Int32Array;
  readonly first: Int32Array; readonly adj: Int32Array;
  readonly L: Lines;
  readonly ids: Words;
  private clsOf: Uint8Array; private kindOf: Uint8Array; private flags: Int32Array;
  private kinds: RoadKind[];
  private size: Float64Array;
  private moreAt: Int32Array; private more: Float64Array;
  private alias = new Map<string, number>();
  private unlisted: Uint8Array | null = null;
  private keys: Words; private keyFrom: Int32Array; private keyTo: Int32Array;
  private idOf: Int32Array; private otherIds: Words;
  private names: ReturnType<typeof palette<string | undefined>>;
  private walks: ReturnType<typeof palette<string | undefined>>;
  private tags: ReturnType<typeof palette<Tags>>;
  private withinAt: Int32Array; private withinE: Int32Array; private withinS: Float64Array;
  private cells: SegCells;
  private nodesMade = new Map<number, GNode>();
  private edgesMade = new Map<number, Edge>();
  readonly lit: Uint8Array;
  readonly g: Graph;

  constructor(H: Head, C: Columns) {
    const { edge: E, size: S } = C, N = (this.N = C.at.length / 2), M = (this.M = H.roads.length);
    this.at = C.at.slice();
    this.A = new Int32Array(M); this.B = new Int32Array(M);
    this.clsOf = new Uint8Array(M); this.kindOf = new Uint8Array(M); this.flags = new Int32Array(M);
    this.size = new Float64Array(M * 2); this.moreAt = new Int32Array(M).fill(-1);
    const from = new Int32Array(M + 1), more: number[] = [];
    for (let e = 0; e <= M; e++) from[e] = E[e * EDGE + 2];
    for (let e = 0; e < M; e++) {
      const o = e * EDGE, q = e * SIZE;
      this.A[e] = E[o]; this.B[e] = E[o + 1]; this.clsOf[e] = E[o + 3]; this.kindOf[e] = E[o + 4]; this.flags[e] = E[o + 5];
      this.size[2 * e] = S[q]; this.size[2 * e + 1] = S[q + 1];
      let any = false;
      for (let k = 2; k < SIZE; k++) if (!Object.is(S[q + k], 0)) any = true;
      if (any) { this.moreAt[e] = more.length; for (let k = 2; k < SIZE; k++) more.push(S[q + k]); }
    }
    this.more = Float64Array.from(more);
    this.L = new Lines(C.pts.slice(), from);
    ({ first: this.first, adj: this.adj } = adjacency(N, this.A, this.B));

    this.ids = new Words(H.ids);
    const listed = new Uint8Array(N);
    for (const [id, i] of H.alias) {
      const own = this.ids.find(id);
      if (own === i) { listed[i] = 1; this.alias.delete(id); }
      else { this.alias.set(id, i); if (own >= 0) listed[own] = 0; }
    }
    if (listed.includes(0)) this.unlisted = listed;

    this.kinds = H.kinds;
    const R = H.roads;
    this.names = palette(M, (e) => R[e][1] ?? undefined);
    this.walks = palette(M, (e) => R[e][2] ?? undefined);
    this.tags = palette<Tags>(M, (e) => R[e][3] || NO_TAGS, (t) => (t === NO_TAGS ? '' : JSON.stringify(t)));

    const K = H.byRoad;
    this.keys = new Words(K.map(firstOfRow));
    this.keyFrom = new Int32Array(K.length + 1);
    for (let i = 0; i < K.length; i++) this.keyFrom[i + 1] = this.keyFrom[i] + K[i].length - 1;
    this.keyTo = new Int32Array(this.keyFrom[K.length]);
    for (let i = 0; i < K.length; i++) for (let k = 1; k < K[i].length; k++) this.keyTo[this.keyFrom[i] + k - 1] = K[i][k] as number;
    this.idOf = new Int32Array(M);
    const other: string[] = [];
    for (let e = 0; e < M; e++) { const k = this.keys.find(R[e][0]); this.idOf[e] = k >= 0 ? k : -other.push(R[e][0]); }
    this.otherIds = new Words(other, false);

    this.withinAt = new Int32Array(N).fill(-1);
    this.withinE = new Int32Array(H.within.length); this.withinS = new Float64Array(H.within.length);
    for (let i = 0; i < H.within.length; i++) { const w = H.within[i]; this.withinAt[w[0]] = i; this.withinE[i] = w[1]; this.withinS[i] = w[2]; }
    this.lit = new Uint8Array(N);
    this.cells = new SegCells(this.L);
    this.g = this.view(H.alias.length, K.length, H.within.length);
  }

  private view(aliases: number, keys: number, within: number) {
    const g = new Graph([]);
    g.nodes = lazyList(this.N, (i) => this.node(i));
    g.edges = lazyList(this.M, (i) => this.edge(i));
    g.byId = lookup<string, GNode>(aliases, (id) => { const i = this.nodeOf(id); return i < 0 ? undefined : this.node(i); }, (id) => this.nodeOf(id) >= 0);
    g.byRoad = lookup<string, Edge[]>(keys, (id) => {
      const k = this.keys.find(id);
      if (k < 0) return undefined;
      const out: Edge[] = [];
      for (let q = this.keyFrom[k]; q < this.keyFrom[k + 1]; q++) out.push(this.edge(this.keyTo[q]));
      return out;
    }, (id) => this.keys.find(id) >= 0);
    g.within = lookup<GNode, { e: Edge; s: number }>(within, (n) => {
      const w = this.withinAt[n.i];
      return w < 0 ? undefined : { e: this.edge(this.withinE[w]), s: this.withinS[w] };
    }, (n) => this.withinAt[n.i] >= 0);
    const probe = new Probe(this);
    g.near = (x, z, r, f) => this.cells.near(x, z, r, f ? (e) => { probe.i = e; return f(probe as unknown as Edge); } : null, (e) => this.edge(e));
    return g;
  }

  nodeOf(id: unknown) {
    if (this.alias.size) { const a = this.alias.get(id as string); if (a !== undefined) return a; }
    const i = this.ids.find(id);
    return i >= 0 && this.unlisted && !this.unlisted[i] ? -1 : i;
  }
  cls(e: number) { return this.clsOf[e]; }
  kind(e: number) { return this.kinds[this.kindOf[e]]; }
  oneway(e: number) { return !!(this.flags[e] & 1); }
  hw(e: number) { return this.size[2 * e]; }
  speed(e: number) { return this.size[2 * e + 1]; }
  tagsOf(e: number) { return this.tags.list[this.tags.at[e]]; }
  nameAt(e: number) { return this.names.list[this.names.at[e]]; }
  walkAt(e: number) { return this.walks.list[this.walks.at[e]]; }
  roadId(e: number) { const k = this.idOf[e]; return k >= 0 ? this.keys.get(k) : this.otherIds.get(-1 - k); }
  extra(e: number, k: number) { const o = this.moreAt[e]; return o < 0 ? 0 : this.more[o + k]; }
  end(e: number, k: number) { return { kind: CONTROLS[(((this.flags[e] >> 1) & 255) >> (2 * k)) & 3], stopDistance: this.extra(e, k) }; }
  walk(hw: number, e: number, k: number) { const w = this.extra(e, 3 + k * 2); return w ? hw + CURB_W + this.extra(e, 2 + k * 2) + w / 2 : NaN; }

  node(i: number): GNode {
    let n = this.nodesMade.get(i);
    if (!n) this.nodesMade.set(i, (n = new NavNode(this, i)));
    return n;
  }
  edge(i: number): Edge {
    let e = this.edgesMade.get(i);
    if (e) return e;
    const kind = this.kind(i), tags = this.tagsOf(i);
    const road = { id: this.roadId(i), name: this.nameAt(i), kind, sidewalk: this.walkAt(i), tags } as unknown as Road;
    e = { i, road, kind, cls: CLASSES[this.cls(i)], rank: RANK[kind], a: this.node(this.A[i]), b: this.node(this.B[i]), line: this.L.line(i), hw: this.hw(i), lanes: 0, oneway: this.oneway(i), speed: this.speed(i), layer: 0, bridge: false, hidden: false, tags };
    this.edgesMade.set(i, e);
    return e;
  }
  get made() { return this.edgesMade.size; }

  firstOf(id: unknown) { const k = this.keys.find(id); return k < 0 || this.keyFrom[k] === this.keyFrom[k + 1] ? -1 : this.keyTo[this.keyFrom[k]]; }

  control(node: string, road: Road): { kind: Control; stopDistance: number } {
    const n = this.nodeOf(node), k = this.keys.find(road.id);
    if (n >= 0 && k >= 0) for (let q = this.keyFrom[k]; q < this.keyFrom[k + 1]; q++) {
      const e = this.keyTo[q], end = this.B[e] === n ? 1 : this.A[e] === n ? 0 : -1;
      if (end !== -1) return this.end(e, end);
    }
    return { kind: 'none', stopDistance: 0 };
  }

  mayLight(node: string) {
    const n = this.nodeOf(node);
    if (n < 0) return false;
    if (this.lit[n]) return true;
    const w = this.withinAt[n];
    let e: number, s: number;
    if (w >= 0) { e = this.withinE[w]; s = this.withinS[w]; }
    else {
      let d = 0;
      for (let q = this.first[n]; q < this.first[n + 1]; q++) if (this.clsOf[this.adj[q]] === DRIVE) d++;
      if (d !== 2) return false;
      e = this.adj[this.first[n]]; s = this.A[e] === n ? 0 : this.L.len(e);
    }
    return (s < 25 && !!this.lit[this.A[e]]) || (this.L.len(e) - s < 25 && !!this.lit[this.B[e]]);
  }

  streetName(x: number, z: number): string | undefined {
    const tag = (e: number) => ({ i: e, hw: this.hw(e) }) as Edge;
    const hs = this.cells.near(x, z, 60, (e) => !!this.nameAt(e) && this.clsOf[e] === DRIVE, tag);
    hs.sort((p, q) => p.d - p.e.hw - (q.d - q.e.hw));
    if (hs[0]) return this.nameAt(hs[0].e.i);
    const w = this.cells.near(x, z, 15, (e) => !!this.nameAt(e) && this.clsOf[e] === WALK, tag)[0];
    return w ? this.nameAt(w.e.i) : undefined;
  }
}


class DriveLine {
  readonly len: number;
  private D: DriveGraph; private k: number; private n: number;
  constructor(D: DriveGraph, k: number, n: number) { this.D = D; this.k = k; this.n = n; this.len = n > 0 ? D.s[k + n - 1] : 0; }
  private full(): Line {
    const F = this.D.full;
    let l = F.get(this.k);
    if (!l) {
      if (F.size > LINES_KEPT) F.clear();
      const P = this.D.pts, p: XZ[] = [];
      for (let k = this.k; k < this.k + this.n; k++) p.push([P[2 * k], P[2 * k + 1]]);
      F.set(this.k, (l = new Line(p)));
    }
    return l;
  }
  at(d: number) { return this.full().at(d); }
  pt(d: number, off = 0) { return this.full().pt(d, off); }
  slice(d0: number, d1: number) { return this.full().slice(d0, d1); }
  project(x: number, z: number) { return this.full().project(x, z); }
}
const LINES_KEPT = 512;

class DriveNode {
  i: number; x: number; z: number; edges: Edge[];
  constructor(i: number, x: number, z: number, edges: Edge[]) { this.i = i; this.x = x; this.z = z; this.edges = edges; }
}
const NO_EDGES: Edge[] = [];

class DriveEdge {
  i: number; a: GNode; b: GNode; line: Line; oneway: boolean; kind: RoadKind; hw: number;
  private D: DriveGraph;
  constructor(D: DriveGraph, i: number, a: GNode, b: GNode, line: Line, oneway: boolean, kind: RoadKind, hw: number) {
    this.D = D; this.i = i; this.a = a; this.b = b; this.line = line; this.oneway = oneway; this.kind = kind; this.hw = hw;
  }
  get cls() { return CLASSES[this.D.G.cls(this.D.src[this.i])]; }
  get speed() { return this.D.G.speed(this.D.src[this.i]); }
  get tags() { return this.D.G.tagsOf(this.D.src[this.i]); }
}

class DriveGraph {
  readonly G: NavGraph;
  readonly pts: Float64Array; readonly s: Float64Array; readonly src: Int32Array;
  readonly full = new Map<number, Line>();
  readonly g: Graph;

  constructor(G: NavGraph, cuts: Map<number, [number, number]> | null, keep = 5) {
    this.G = G;
    const src: number[] = [], A: number[] = [], B: number[] = [], at: number[] = [], n: number[] = [];
    const more: number[] = [], extra: number[] = [], base = G.L.pts.length / 2;
    const addNode = (p: XZ) => { more.push(p[0], p[1]); return G.N + more.length / 2 - 1; };
    const add = (e: number, a: number, b: number, k: number, c: number) => { src.push(e); A.push(a); B.push(b); at.push(k); n.push(c); };
    const addLine = (e: number, a: number, b: number, l: Line) => {
      const k = base + extra.length / 2;
      for (const p of l.p) extra.push(p[0], p[1]);
      add(e, a, b, k, l.p.length);
    };
    for (let e = 0; e < G.M; e++) {
      if (cuts && G.cls(e) !== DRIVE) continue;
      const c = cuts?.get(e), a = G.A[e], b = G.B[e];
      if (!c) { add(e, a, b, G.L.from[e], G.L.from[e + 1] - G.L.from[e]); continue; }
      const line = G.L.line(e);
      if (c[0] >= keep) { const l = new Line(dedupe(line.slice(0, c[0]))); if (l.p.length > 1) addLine(e, a, addNode(l.p[l.p.length - 1]), l); }
      if (line.len - c[1] >= keep) { const l = new Line(dedupe(line.slice(c[1], line.len))); if (l.p.length > 1) addLine(e, addNode(l.p[0]), b, l); }
    }
    let L = G.L;
    if (cuts) {
      const from = new Int32Array(src.length + 1);
      for (let e = 0; e < src.length; e++) from[e + 1] = from[e] + n[e];
      const pts = new Float64Array(from[src.length] * 2);
      for (let e = 0; e < src.length; e++) for (let j = 0; j < n[e] * 2; j++) pts[2 * from[e] + j] = at[e] >= base ? extra[2 * (at[e] - base) + j] : G.L.pts[2 * at[e] + j];
      L = new Lines(pts, from);
    }
    this.pts = L.pts; this.s = L.s;
    this.src = Int32Array.from(src);

    const N = G.N + more.length / 2, M = src.length, IA = Int32Array.from(A), IB = Int32Array.from(B);
    const { first, adj } = adjacency(N, IA, IB);
    const nodes: GNode[] = new Array(N), edges: Edge[] = [];
    for (let i = 0; i < N; i++) {
      const d = first[i + 1] - first[i];
      if (d) nodes[i] = new DriveNode(i, i < G.N ? G.at[2 * i] : more[2 * (i - G.N)], i < G.N ? G.at[2 * i + 1] : more[2 * (i - G.N) + 1], new Array<Edge>(d).fill(null as unknown as Edge)) as GNode;
    }
    for (let e = 0; e < M; e++) {
      const o = src[e];
      edges.push(new DriveEdge(this, e, nodes[IA[e]], nodes[IB[e]], new DriveLine(this, L.from[e], n[e]) as unknown as Line, G.oneway(o), G.kind(o), G.hw(o)) as unknown as Edge);
    }
    for (let i = 0; i < N; i++) for (let q = first[i]; q < first[i + 1]; q++) nodes[i].edges[q - first[i]] = edges[adj[q]];
    this.g = driveView(nodes, edges, new SegCells(L));
  }
}

function driveView(nodes: GNode[], edges: Edge[], cells: SegCells) {
  const lone = new DriveNode(0, 0, 0, NO_EDGES) as GNode, N = nodes.length;
  Object.defineProperty(nodes, Symbol.iterator, { value: function* () { for (let i = 0; i < N; i++) { if (nodes[i]) yield nodes[i]; else { lone.i = i; yield lone; } } } });
  const g = new Graph([]);
  g.nodes = nodes; g.edges = edges;
  g.near = (x, z, r, f) => cells.near(x, z, r, f ? (e) => f(edges[e]) : null, (e) => edges[e]);
  return g;
}

function walkRoads(ids: Words, side: ReturnType<typeof palette<string | undefined>>): Road[] {
  return new Proxy([] as Road[], { get: (_, k) => { const i = Number(k); return i >= 0 && i < ids.length ? { id: ids.get(i), sidewalk: side.list[side.at[i]] } : undefined; } });
}

export function compactNav(ctx: { time: number }, { head: H, arrays: X }: { head: Head; arrays: Record<string, Any> }) {
  const G = new NavGraph(H, X as Columns);
  const sig: Signals = Object.assign(Object.create(Signals.prototype), { g: G.g, list: [], byNode: new Map() });
  for (let i = 0; i < H.signals.length; i++) {
    const c = H.signals[i];
    const C: Controller = { i, x: c.x, z: c.z, nodes: new Set(c.nodes.map((n) => G.node(n))), green: [...c.green], cycle: c.cycle, offset: c.offset, phase: new Map(c.phase.map(([e, k]) => [G.edge(e), k])), inner: new Set(c.inner.map((e) => G.edge(e))), inferred: false };
    sig.list.push(C);
    for (const n of C.nodes) { sig.byNode.set(n, C); G.lit[n.i] = 1; }
  }
  const cuts = new Map<Edge, [number, number]>();
  for (const [e, a, b] of H.cuts) cuts.set(G.edge(e), [a, b]);
  const net: Any = { compSize: H.compSize, minCost: H.minCost };
  for (const k in X) if (k.startsWith('w.')) net[k.slice(2)] = X[k].slice();
  const W = H.walkRoads, side = palette(W.length, (i) => W[i][1] ?? undefined);
  return serve(ctx, G, sig, cuts, net as WalkNet, walkRoads(new Words(W.map(firstOfRow), false), side));
}

function serve(ctx: { time: number }, G: NavGraph, sig: Signals, cuts: Map<Edge, [number, number]>, net: WalkNet, roads: Road[]) {
  const g = G.g;
  sig.find = (node, road) => (G.mayLight(node) ? Signals.prototype.find.call(sig, node, road) : null);
  g.without = (c, keep) => new DriveGraph(G, c.size ? new Map([...c].map(([e, v]) => [e.i, v])) : null, keep).g;
  let walk: Router | undefined;
  const D: NavData = { g, sig, cuts, end: (e, k) => G.end(e, k), walk: (hw, e, k) => G.walk(hw, e, k), walker: () => (walk = walkRouter(net, roads)) };
  const nav = serveNav(ctx, D);
  const drive = driveNet(ctx)!.router, penalty = (n: GNode) => (G.lit[n.i] ? 6 : n.edges.length > 2 ? 1.5 : 0);
  (drive as Any).penalty = penalty;
  shareDriveNet(ctx, () => drive, penalty);
  walk!.walkOff = (e, side) => {
    const src = G.firstOf(e.road.id), w = src >= 0 ? G.walk(e.hw, src, side > 0 ? 1 : 0) : NaN;
    return Number.isNaN(w) ? Math.max(0, e.hw - 0.8) : w;
  };
  nav.streetName = (x, z) => G.streetName(x, z);
  nav.control = (n, r) => G.control(n, r);
  const made = () => G.made;
  built = made;
  return { data: D, nav, made };
}

let built = () => 0;
export const lane: Lane = {
  start() { const c = (globalThis as Any).__cut; if (c?.notes) c.notes.mmphys = { edgesMade: built() }; },
};
