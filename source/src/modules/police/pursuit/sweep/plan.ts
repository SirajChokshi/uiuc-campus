
import type { XZ } from '../../../../core/data.ts';
import { clamp, dist, edgePoint, Heap, isStreet, type Edge, type Obstacles, type RoadGraph, type Snap } from '../../nav.ts';
import type { Field } from '../../people-search/ways.ts';
import type { Lead } from '../api.ts';
import { SWEEP } from './tune.ts';

export type Kind = 'road' | 'ground' | 'alley' | 'lot' | 'behind' | 'nook';
export const isHide = (k: Kind) => k !== 'road' && k !== 'ground';

export interface Patch {
  x: number; z: number;
  kind: Kind;
  far: number;
  along: number;
  bearing: number;
  off: number;
  base: number;
  pull: number;
  lead: number;
  opens: number;
  e: Edge | null; s0: number; s1: number;
  kerb: Patch | null;
  look: XZ;
  sector: number;
  cleared: number;
  by: object | null;
  via: object | null;
  skip: boolean;
  early: boolean;
  gap: boolean;
}

export const drivable = (e: Edge) => isStreet(e.road) || (e.road.kind === 'service' && e.road.width >= 4.5 && !e.road.bridge);
const WORTH: Record<Kind, number> = { road: 1, ground: 1, alley: 1.7, lot: 1.3, behind: 1.4, nook: 1.5 };
const TAU = Math.PI * 2;
export const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface Setup {
  roads: RoadGraph; obs: Obstacles; walks: RoadGraph;
  at: XZ; dir: XZ;
  radius: number;
  driving: boolean;
  level: number;
  field: Field | null;
  rnd: () => number;
}

export interface Sector { mid: XZ; mass: number; road: number; owner: object | null; walker: object | null }

export class Plan {
  readonly at: XZ; readonly dir: XZ; readonly radius: number; readonly driving: boolean; readonly level: number;
  readonly roads: RoadGraph; readonly obs: Obstacles; readonly field: Field | null;
  readonly patches: Patch[] = [];
  readonly onEdge = new Map<Edge, Patch[]>();
  readonly from: Snap | null;
  readonly jams = new Set<Edge>();
  sectors: Sector[] = [];
  leads: Lead[] = [];
  frontier: number;
  t = 0;
  gapAt = NaN;
  gapOpen = true;
  onClear: (p: Patch, x: number, z: number) => void = () => {};
  private rnd: () => number;
  private cells = new Map<number, Patch[]>();
  private cell: number;
  private head: number;
  private paths: { pts: XZ[]; w: number; at: XZ }[] = [];

  constructor(o: Setup) {
    this.roads = o.roads; this.obs = o.obs; this.at = o.at; this.dir = o.dir; this.radius = o.radius; this.driving = o.driving;
    this.level = o.level; this.field = o.field; this.rnd = o.rnd;
    this.head = Math.atan2(o.dir[1], o.dir[0]);
    this.cell = o.driving ? 32 : 16;
    this.frontier = o.radius * SWEEP.start;
    const g = o.roads, [x, z] = o.at, main = (e: Edge) => g.comp(e) === g.main && drivable(e);
    this.from = g.snap(x, z, 20, (e) => main(e) && isStreet(e.road)) ?? g.snap(x, z, o.driving ? 70 : 160, main);
    if (this.from) this.lay(this.from);
    if (o.field) this.spread(o.field, o.walks);
  }

  get most() { return this.radius * SWEEP.grown; }
  get reach() { return this.most * (1 + SWEEP.ahead + SWEEP.leadReach) * (this.driving ? SWEEP.beyond : 1); }

  private stretch(along: number, pull: number) {
    return 1 + (along > 0 ? SWEEP.ahead * along : SWEEP.behind * along) + SWEEP.leadReach * Math.min(1, pull);
  }

  add(kind: Kind, x: number, z: number, far: number, look: XZ, e: Edge | null = null, s0 = 0, s1 = 0): Patch {
    const ox = x - this.at[0], oz = z - this.at[1], off = Math.hypot(ox, oz);
    const along = off > 1 ? ((ox * this.dir[0] + oz * this.dir[1]) / off) * clamp(off / (this.radius * 0.25), 0, 1) : 0;
    const k = far / this.radius;
    const near = k < 0.45 ? 0.7 + k * 0.7 : Math.max(0.3, 1.45 - k);
    const p: Patch = {
      x, z, kind, far, along, bearing: Math.atan2(oz, ox), off, base: WORTH[kind] * near * (1 + 0.35 * along), pull: 0, lead: -1, opens: 0,
      e, s0, s1, kerb: null, look, sector: -1, cleared: -1, by: null, via: null, skip: false, early: false, gap: false,
    };
    if (isHide(kind) && !e && this.rnd() < SWEEP.overlook[this.level]) p.skip = true;
    this.weigh(p);
    if (!Number.isNaN(this.gapAt)) p.gap = this.inGap(p);
    if (this.sectors.length) p.sector = this.sectorAt(p);
    this.patches.push(p);
    const key = this.key(x, z), list = this.cells.get(key);
    if (list) list.push(p); else this.cells.set(key, [p]);
    return p;
  }

  private key(x: number, z: number) { return (Math.floor(x / this.cell) + 4096) * 8192 + Math.floor(z / this.cell) + 4096; }

  around(x: number, z: number, r: number, fn: (p: Patch, d: number) => void) {
    const c = this.cell, i0 = Math.floor((x - r) / c), i1 = Math.floor((x + r) / c), j0 = Math.floor((z - r) / c), j1 = Math.floor((z + r) / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const list = this.cells.get((i + 4096) * 8192 + j + 4096);
      if (list) for (const p of list) { const d = dist(x, z, p.x, p.z); if (d <= r) fn(p, d); }
    }
  }

  private lay(s: Snap) {
    const g = this.roads, reach = this.reach * 1.15, step = this.driving ? 26 : 16;
    const cut = (e: Edge, farA: number, rev = false) => {
      const n = Math.max(1, Math.round(e.len / step)), list: Patch[] = [];
      const lane = !isStreet(e.road), lot = e.road.tags?.service === 'parking_aisle';
      for (let i = 0; i < n; i++) {
        const s0 = (e.len * i) / n, s1 = (e.len * (i + 1)) / n, m = (s0 + s1) / 2, q = edgePoint(e, m);
        if (!this.obs.inBounds(q.x, q.z, 10)) continue;
        const far = e === s.edge ? Math.abs(m - s.s) + s.dist : farA + (rev ? e.len - m : m);
        if (far > reach) continue;
        const kind: Kind = lane ? (lot ? 'lot' : 'alley') : 'road';
        const p = this.add(kind, q.x, q.z, far, [q.x + q.dx * 10, q.z + q.dz * 10], e, s0, s1);
        if (lane) p.base *= this.driving ? (lot ? 0.6 : 0.75) : 0.8;
        list.push(p);
      }
      this.onEdge.set(e, list);
    };
    cut(s.edge, 0);
    const best = new Map<number, number>(), heap = new Heap(), done = new Set<number>();
    const seed = (n: number, d: number) => { if (d < reach && d < (best.get(n) ?? Infinity)) { best.set(n, d); heap.push(n, d); } };
    seed(s.edge.b, s.dist + s.edge.len - s.s); seed(s.edge.a, s.dist + s.s);
    while (heap.size) {
      const n = heap.pop();
      if (done.has(n)) continue;
      done.add(n);
      const d = best.get(n)!;
      for (const e of g.nodes[n].edges) {
        if (!drivable(e)) continue;
        if (!this.onEdge.has(e)) cut(e, d, e.a !== n);
        seed(e.a === n ? e.b : e.a, d + e.len);
      }
    }
  }

  private spread(F: Field, walks: RoadGraph) {
    const size = 12, taken = new Set<number>();
    for (const c of F.cells) {
      const x = F.x(c), z = F.z(c), key = (Math.floor(x / size) + 4096) * 8192 + Math.floor(z / size) + 4096;
      if (taken.has(key)) continue;
      taken.add(key);
      let road = false;
      this.around(x, z, 9, (p) => { if (p.e) road = true; });
      if (road) continue;
      const w = walks.snap(x, z, 6), far = F.walk(c);
      const [px, pz] = w && F.near(w.x, w.z, 3) >= 0 ? [w.x, w.z] : [x, z];
      const d = dist(px, pz, this.at[0], this.at[1]) || 1;
      const p = this.add('ground', px, pz, far, [px + ((px - this.at[0]) / d) * 10, pz + ((pz - this.at[1]) / d) * 10]);
      if (w) p.base *= 1.35;
    }
  }

  farAt(x: number, z: number) {
    if (this.field) { const c = this.field.near(x, z, 5); return c < 0 ? -1 : this.field.walk(c); }
    const k = this.kerbFor(x, z, 70);
    return k ? k.far + dist(x, z, k.x, k.z) : -1;
  }

  kerbFor(x: number, z: number, r = 60) {
    let best: Patch | null = null, bd = r;
    this.around(x, z, r, (p, d) => { if (p.e && d < bd) { bd = d; best = p; } });
    return best as Patch | null;
  }

  follow(leads: Lead[]) {
    this.leads = leads;
    const top = Math.max(0.01, ...leads.map((l) => l.weight));
    this.paths = leads.map((l) => {
      const pts: XZ[] = [], step = this.driving ? 15 : 6;
      for (let i = 0; i < l.path.length; i++) {
        const a = l.path[i], b = l.path[i + 1] ?? a, n = Math.max(1, Math.ceil(dist(a[0], a[1], b[0], b[1]) / step));
        for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
      }
      return { pts, w: (l.weight / top) * clamp(0.5 + top, 0.6, 1), at: l.at };
    });
    for (const p of this.patches) this.weigh(p);
  }

  private weigh(p: Patch) {
    const r = this.driving ? 28 : 12;
    p.pull = 0; p.lead = -1;
    for (let i = 0; i < this.paths.length; i++) {
      const L = this.paths[i];
      let bd = r;
      for (const q of L.pts) { if (Math.abs(q[0] - p.x) < bd && Math.abs(q[1] - p.z) < bd) { const d = dist(q[0], q[1], p.x, p.z); if (d < bd) bd = d; } }
      const hot = dist(L.at[0], L.at[1], p.x, p.z);
      const v = L.w * ((bd < r ? 0.7 * (1 - (bd / r) * 0.6) : 0) + (hot < r * 2.5 ? 0.6 * (1 - hot / (r * 2.5)) : 0));
      if (v > p.pull) { p.pull = v; p.lead = i; }
    }
    p.opens = p.far / this.stretch(p.along, p.pull);
  }

  worth(p: Patch) { return p.base * (1 + SWEEP.leadPull * p.pull); }
  inside(p: Patch) { return p.opens <= this.frontier; }
  open(p: Patch) { return p.cleared < 0 && !p.by && !p.skip && (p.opens <= this.frontier * (p.e && this.driving ? SWEEP.beyond : 1) || p.early) && !(p.gap && this.gapOpen); }

  leaveGap(avoid: XZ | null) {
    const half = SWEEP.gap[this.level];
    if (!half) return;
    const back = avoid ? Math.atan2(avoid[1] - this.at[1], avoid[0] - this.at[0]) : NaN;
    const led = this.dir[0] || this.dir[1] ? this.head : this.leads[0] ? Math.atan2(this.leads[0].at[1] - this.at[1], this.leads[0].at[0] - this.at[0]) : this.rnd() * TAU;
    let best = NaN, bs = -Infinity;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU;
      if (Math.abs(turn(a - led)) < 1.1) continue;
      let n = 0;
      for (const p of this.patches) if (p.opens < this.most && p.off > this.radius * 0.3 && p.pull < 0.6 && Math.abs(turn(p.bearing - a)) < half) n++;
      if (n < 2) continue;
      const sc = Math.min(n, 5) + this.rnd() * 3 - (!Number.isNaN(back) && Math.abs(turn(a - back)) < 1 ? 10 : 0);
      if (sc > bs) { bs = sc; best = a; }
    }
    this.gapAt = best;
    for (const p of this.patches) p.gap = this.inGap(p);
  }
  private inGap(p: Patch) { return !Number.isNaN(this.gapAt) && p.off > this.radius * 0.2 && p.pull < 0.6 && Math.abs(turn(p.bearing - this.gapAt)) < SWEEP.gap[this.level]; }

  private cuts: number[] = [];
  private cut0 = 0;

  divide(n: number) {
    this.sectors = []; this.cuts = [];
    const list = this.patches.filter((p) => p.opens <= this.most && !p.skip && !p.gap && p.off > this.radius * 0.12);
    if (!list.length || n < 1) return;
    n = Math.min(n, Math.max(1, Math.floor(list.length / 4)));
    const l0 = this.leads[0], first = l0 ? Math.atan2(l0.at[1] - this.at[1], l0.at[0] - this.at[0]) : this.head;
    const total = list.reduce((s, p) => s + this.worth(p), 0), share = total / n;
    const rel = (p: Patch, a0: number) => (((p.bearing - a0) % TAU) + TAU) % TAU;
    list.sort((a, b) => rel(a, first) - rel(b, first));
    let acc = 0, back = 0;
    for (let i = list.length - 1; i >= 0 && acc < share / 2; i--) { acc += this.worth(list[i]); back = TAU - rel(list[i], first); }
    this.cut0 = first - Math.min(back, TAU / n) - 1e-6;
    list.sort((a, b) => rel(a, this.cut0) - rel(b, this.cut0));
    acc = 0;
    for (const p of list) {
      acc += this.worth(p);
      if (this.cuts.length < n - 1 && acc >= share * (this.cuts.length + 1)) this.cuts.push(rel(p, this.cut0) + 1e-6);
    }
    const sums = Array.from({ length: this.cuts.length + 1 }, () => ({ x: 0, z: 0, m: 0, road: 0 }));
    for (const s of sums) this.sectors.push({ mid: [this.at[0], this.at[1]], mass: 0, road: 0, owner: null, walker: null });
    for (const p of this.patches) {
      p.sector = this.sectorAt(p);
      if (p.opens > this.most || p.skip || p.gap) continue;
      const w = this.worth(p), s = sums[p.sector];
      s.x += p.x * w; s.z += p.z * w; s.m += w;
      if (p.e) s.road += w;
    }
    sums.forEach((s, i) => { const S = this.sectors[i]; if (s.m) S.mid = [s.x / s.m, s.z / s.m]; S.mass = s.m; S.road = s.road; });
  }

  private sectorAt(p: Patch) {
    const a = (((p.bearing - this.cut0) % TAU) + TAU) % TAU;
    let i = 0;
    while (i < this.cuts.length && a >= this.cuts[i]) i++;
    return i;
  }

  sweepFrom(x: number, z: number, fx: number, fz: number, car: boolean) {
    const far = car ? (this.driving ? SWEEP.clearCar : SWEEP.clearCar * 0.7) : SWEEP.clearFoot, close = car ? SWEEP.clearHideCar : SWEEP.clearHideFoot;
    this.around(x, z, far, (p, d) => {
      if (p.cleared >= 0) return;
      if (isHide(p.kind) ? d > close : d > far * 0.5 && ((p.x - x) * fx + (p.z - z) * fz) / d < 0.2) return;
      if (car && !p.e && isHide(p.kind) && d > close * 0.7) return;
      if (d > 5 && !this.obs.sees(x, z, p.x, p.z)) return;
      this.clear(p, x, z);
    });
  }

  clear(p: Patch, x = p.x, z = p.z) {
    if (p.cleared >= 0) return;
    p.cleared = this.t; p.by = null;
    this.onClear(p, x, z);
  }

  press(can: (p: Patch) => boolean) {
    let n = 0;
    for (const p of this.patches) if (p.cleared < 0 && !p.by && !p.skip && !p.early && p.opens > this.frontier && p.opens < this.most * (this.driving ? SWEEP.beyond : 1.3) && can(p)) { p.early = true; n++; }
    if (!n && this.gapOpen) { this.gapOpen = false; n = 1; }
    return n > 0;
  }

  renew(can: (p: Patch) => boolean) {
    const old = this.patches.filter((p) => p.cleared >= 0 && !p.skip && can(p)).sort((a, b) => a.cleared - b.cleared);
    for (const p of old.slice(0, Math.ceil(old.length / 2))) p.cleared = -1;
    return old.length > 0;
  }
}
