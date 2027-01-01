import type { Bounds } from '../data.ts';
import type { PresenceFirst } from '../popin/cull-first.ts';
import type { CoarseProps } from './coarse.ts';
import { KINDS, Tally, type Cost, type Lease, type Memory, type Resource } from './memory.ts';
import { Lane, type Priority } from './queue.ts';

export interface Level<T> {
  reach: number;
  resource: Resource<T> | null;
  startup?: boolean;
}

export interface Point { x: number; z: number }
export type Area = Point | readonly [number, number] | readonly [number, number, number, number] | Bounds;
export type Where = Area | readonly Area[];

export interface ChainSpec<T> {
  levels: Level<T>[];
  at?: Where;
  radius?: number;
  weight?: number;
  together?: boolean;
  required?: boolean;
  show(shown: ReadonlyMap<number, T>, best: number): void;
}

export interface Chain {
  readonly shown: number;
  readonly target: number;
  readonly distance: number;
  readonly priority: Readonly<Priority>;
  move(at: Where): void;
  want(level: number, score?: number): void;
  remove(): void;
}

export interface View { x: number; z: number;   dx: number; dz: number }

const SIGHT = 0.008, SIGHT_FAR = 250, SIGHT_CONE = 0.5, SIGHT_SIDE = Math.sqrt(1 - SIGHT_CONE ** 2), SIGHT_NEAR = 8, SIGHT_BACK = 8, SIGHT_SHARE = 0.1;
const FILL = 0.9;
const PREFETCH_FILL = 0.7;
const KEEP = 1.15;
const CELL = 256, NEAR = 30;
const cellKey = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

const isOne = (w: Where): w is Area => !Array.isArray(w) || typeof w[0] === 'number';
export function sitesOf(w: Where): Bounds[] {
  return (isOne(w) ? [w] : w).map((a) => {
    const q = a as unknown;
    if (Array.isArray(q)) { const [x0, z0, x1 = x0, z1 = z0] = q as number[]; return { minX: x0, minZ: z0, maxX: x1, maxZ: z1 }; }
    const b = q as Point & Bounds;
    return b.minX !== undefined ? { minX: b.minX, minZ: b.minZ, maxX: b.maxX, maxZ: b.maxZ } : { minX: b.x, minZ: b.z, maxX: b.x, maxZ: b.z };
  });
}
const gapX = (b: Bounds, x: number) => Math.min(b.maxX, Math.max(b.minX, x)) - x;
const gapZ = (b: Bounds, z: number) => Math.min(b.maxZ, Math.max(b.minZ, z)) - z;

export const scoreFor = (d: number, scale = 300, facing = 0, weight = 1) => (weight * (1 + 0.4 * facing)) / (0.05 + d / scale);

class Ledger {
  private all: Tally;
  private groups = new Map<string, Tally>();
  private res = new Map<string, number>();
  private mem: Memory;
  constructor(mem: Memory) { this.mem = mem; this.all = new Tally(mem.pinned()); }
  private group(g: string) { let c = this.groups.get(g); if (!c) this.groups.set(g, (c = new Tally(this.mem.pinned(g)))); return c; }
  charge(c: Cost, g?: string) { for (const k of KINDS) { this.all.total[k] += c[k]; if (g !== undefined) this.group(g).total[k] += c[k]; } }
  apply(r: Resource, d: 1 | -1) {
    const n = this.res.get(r.key) ?? 0;
    this.res.set(r.key, n + d);
    if ((d > 0 ? n : n - 1) !== 0) return;
    const s = this.mem.shape(r);
    this.all.apply(r, s, d); this.group(r.group ?? 'other').apply(r, s, d);
  }
  fits(g: string, fill = FILL) {
    const cap = this.mem.limitOf(g), m = this.group(g).total;
    return KINDS.every((k) => this.all.total[k] <= this.mem.budget[k] * fill && m[k] <= (cap?.[k] ?? Infinity) * fill);
  }
}

interface Item {
  spec: ChainSpec<any>;
  sites: Bounds[];
  manual: boolean;
  cells: Map<number, Bounds[]>;
  wide: Bounds[];
  max: number;
  d: number; ahead: number; far: number; face: number;
  desired: number; goal: number; target: number; shown: number;
  score: number;
  pri: Priority; fillPri: Priority;
  leases: Map<number, Lease<any>>;
  pre: { k: number; lease: Lease<any> } | null;
  live: Map<number, any>; dead: boolean; stamp: number;
}
function heapPop<T extends { u: number }>(h: T[]): T {
  const top = h[0], end = h.pop()!;
  if (h.length) {
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= h.length) break;
      if (c + 1 < h.length && h[c + 1].u > h[c].u) c++;
      if (h[c].u <= end.u) break;
      h[i] = h[c]; i = c;
    }
    h[i] = end;
  }
  return top;
}
function heapPush<T extends { u: number }>(h: T[], v: T) {
  let i = h.push(v) - 1;
  while (i > 0) { const p = (i - 1) >> 1; if (h[p].u >= v.u) break; h[i] = h[p]; i = p; }
  h[i] = v;
}

export class Planner {
  readonly view: View = { x: 0, z: 0, dx: 0, dz: 0 };
  readonly velocity = { x: 0, z: 0 };
  lookahead = 150;
  prefetch = true;
  coarse: CoarseProps | null = null;
  first: PresenceFirst | null = null;
  get held() { return this.hold; }
  private hold = false;
  defer() { this.hold = true; this.mem.deferRefine = true; }
  open() { if (!this.hold) return; this.hold = false; if (this.settling !== 'coarse') this.mem.deferRefine = false; this.plan(); this.mem.kick(); }
  readonly stats = { chains: 0, active: 0, degraded: 0, dropped: 0, prefetching: 0, planMs: 0 };
  private mem: Memory;
  private grid = new Map<number, Set<Item>>();
  private everywhere = new Set<Item>();
  private active = new Set<Item>();
  private pre = new Set<Item>();
  private reach = 0;
  private dirty = true;
  private stamp = 0;
  private planned = { x: 1e9, z: 1e9, age: 0 };
  private started = false;
  private settling: 'full' | 'coarse' | null = null;
  private loads = 0;
  private tight = false;

  constructor(mem: Memory) { this.mem = mem; }

  add<T>(spec: ChainSpec<T>): Chain {
    const costly = spec.levels.filter((l) => l.resource);
    const it: Item = {
      spec, sites: spec.at ? sitesOf(spec.at) : [], manual: !spec.at, cells: new Map(), wide: [], max: ((costly.at(-1)?.reach ?? 0) + (spec.radius ?? 0)) * KEEP,
      d: spec.at ? Infinity : 0, ahead: 0, far: 0, face: 0, desired: -1, goal: -1, target: -1, shown: -1, score: 0,
      pri: { lane: Lane.refine, score: 0 }, fillPri: { lane: Lane.fill, score: 0 }, leases: new Map(), pre: null, live: new Map(), dead: false, stamp: 0,
    };
    this.index(it);
    this.stats.chains++;
    this.dirty = true;
    return {
      get shown() { return it.shown; },
      get target() { return it.target; },
      get distance() { return it.d; },
      get priority() { return it.pri; },
      move: (at) => { if (it.dead) return; this.unindex(it); it.manual = false; it.sites = sitesOf(at); this.index(it); this.dirty = true; },
      want: (level, score = 1) => {
        if (it.dead || (it.manual && level === it.desired && score === it.score)) return;
        if (!it.manual) { this.unindex(it); it.manual = true; it.d = it.ahead = it.far = it.face = 0; this.everywhere.add(it); }
        it.desired = level; it.score = score; this.dirty = true;
      },
      remove: () => {
        if (it.dead) return;
        it.dead = true; this.unindex(it); this.active.delete(it); this.stats.chains--;
        it.target = -1; this.apply(it); this.unpre(it); this.dirty = true;
      },
    };
  }

  private index(it: Item) {
    it.cells = new Map(); it.wide = [];
    if (it.manual) { this.everywhere.add(it); return; }
    for (const b of it.sites) {
      const i0 = Math.floor(b.minX / CELL), i1 = Math.floor(b.maxX / CELL), j0 = Math.floor(b.minZ / CELL), j1 = Math.floor(b.maxZ / CELL);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 16) { it.wide.push(b); continue; }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = cellKey(i, j), l = it.cells.get(k); if (l) l.push(b); else it.cells.set(k, [b]); }
    }
    if (it.max > 1200 || it.wide.length) { this.everywhere.add(it); return; }
    this.reach = Math.max(this.reach, it.max);
    for (const k of it.cells.keys()) { let s = this.grid.get(k); if (!s) this.grid.set(k, (s = new Set())); s.add(it); }
  }
  private unindex(it: Item) {
    if (this.everywhere.delete(it)) return;
    for (const k of it.cells.keys()) this.grid.get(k)?.delete(it);
  }

  update(v: View, dt: number) {
    const mx = v.x - this.view.x, mz = v.z - this.view.z, m = Math.hypot(mx, mz);
    if (!this.started || m > 80) { this.velocity.x = this.velocity.z = 0; this.started = true; this.dirty = true; }
    else if (dt > 0) {
      const a = 1 - Math.exp(-dt * 3);
      this.velocity.x += (mx / dt - this.velocity.x) * a; this.velocity.z += (mz / dt - this.velocity.z) * a;
    }
    Object.assign(this.view, v);
    this.planned.age += dt;
    if (this.settling) return;
    if (this.mem.stats.loads !== this.loads && (this.stats.degraded || this.stats.dropped || this.tight) && this.planned.age > 1) this.dirty = true;
    if ((this.dirty && this.planned.age > 0.25) || this.planned.age > 2 || Math.hypot(v.x - this.planned.x, v.z - this.planned.z) > 4) this.plan();
  }

  async settle(x: number, z: number, ms = 20000, mode: 'full' | 'coarse' = 'full') {
    if (Math.hypot(x - this.view.x, z - this.view.z) > 20) this.view.dx = this.view.dz = 0;
    this.view.x = x; this.view.z = z; this.velocity.x = this.velocity.z = 0; this.started = true;
    this.settling = mode;
    const end = performance.now() + ms;
    if (mode === 'coarse') this.mem.deferRefine = true;
    try {
      for (let i = 0; i < 3; i++) {
        this.plan();
        if (!this.mem.pending) break;
        const left = end - performance.now();
        if (left <= 0) break;
        await this.mem.settle(left);
        if (this.mem.pending || mode === 'coarse') break;
      }
    } finally {
      this.settling = null;
      this.mem.deferRefine = this.hold;
      this.dirty = true;
      this.plan();
      this.mem.kick();
    }
  }

  priorityAt(at: Where, lane: Lane = Lane.refine, weight = 1): Priority {
    let d = Infinity, f = 0;
    const [hx, hz] = this.heading();
    for (const b of sitesOf(at)) {
      const ox = gapX(b, this.view.x), oz = gapZ(b, this.view.z), n = Math.hypot(ox, oz);
      if (n < d) { d = n; f = n > 1 ? (ox * hx + oz * hz) / n : 0; }
    }
    return { lane, score: scoreFor(d, 300, f, weight) };
  }
  private heading(): [number, number] {
    const sp = Math.hypot(this.velocity.x, this.velocity.z);
    return sp >= 2 ? [this.velocity.x / sp, this.velocity.z / sp] : [this.view.dx, this.view.dz];
  }

  private measure(it: Item, x: number, z: number, lead: number, hx: number, hz: number) {
    let d2 = Infinity, a2 = Infinity, f2 = Infinity, bx = 0, bz = 0;
    const r = it.spec.radius ?? 0, ax = x + hx * lead, az = z + hz * lead;
    const pf = lead ? lead * 2 : 40, px = x + hx * pf, pz = z + hz * pf;
    const see = (b: Bounds) => {
      const ox = gapX(b, x), oz = gapZ(b, z), q = ox * ox + oz * oz;
      if (q < d2) { d2 = q; bx = ox; bz = oz; }
      if (lead) { const u = gapX(b, ax), v = gapZ(b, az), w = u * u + v * v; if (w < a2) a2 = w; }
      if (hx || hz) { const u = gapX(b, px), v = gapZ(b, pz), w = u * u + v * v; if (w < f2) f2 = w; }
    };
    if (it.sites.length > 32) {
      const R = it.max * 1.3 + pf;
      for (const b of it.wide) see(b);
      for (let i = Math.floor((x - R) / CELL); i <= Math.floor((x + R) / CELL); i++) for (let j = Math.floor((z - R) / CELL); j <= Math.floor((z + R) / CELL); j++) {
        const l = it.cells.get(cellKey(i, j));
        if (l) for (const b of l) see(b);
      }
    } else for (const b of it.sites) see(b);
    const n = Math.sqrt(d2);
    it.d = Math.max(0, n - r);
    it.ahead = lead ? Math.max(0, Math.sqrt(a2) - r) : it.d;
    it.far = Math.max(0, Math.sqrt(f2) - r);
    it.face = n > 1 && n < Infinity ? (bx * hx + bz * hz) / n : 0;
  }

  private static eff(it: Item) { return Math.min(it.d, it.ahead + (it.d - it.ahead) * 0.35); }

  private keepInSight(list: Item[], pick: Map<Item, number>) {
    const found: { it: Item; k: number; size: number }[] = [];
    for (const it of list) {
      const t = pick.get(it)!, L = it.spec.levels;
      if (t < 0 || it.manual || !it.live.size || L[t].resource) continue;
      const k = Math.max(...it.live.keys()), r = L[k].resource!;
      if (r.group !== 'props' || !r.key.startsWith('world:') || it.spec.required === false) continue;
      if (!this.span(it, k).every((q) => this.mem.resident(q.key))) continue;
      const size = this.inSight(it);
      if (size >= SIGHT) found.push({ it, k, size });
    }
    if (!found.length) return;
    found.sort((a, b) => b.size - a.size);
    let left = (this.mem.limitOf('props')?.texture ?? this.mem.budget.texture) * SIGHT_SHARE;
    for (const { it, k } of found) {
      let cost = 0;
      for (const r of this.span(it, k)) cost += this.mem.cost(r).texture;
      if (cost > left) continue;
      left -= cost; pick.set(it, k);
    }
  }

  private inSight(it: Item) {
    const { x, z, dx, dz } = this.view, r = Math.max(0.25, it.spec.radius ?? 0), R = Math.min(SIGHT_FAR, r / SIGHT);
    let best = 0;
    const see = (b: Bounds) => {
      const ox = gapX(b, x), oz = gapZ(b, z), d = Math.sqrt(ox * ox + oz * oz);
      if (d > R) return;
      if (d > SIGHT_NEAR && (dx || dz)) {
        const along = ox * dx + oz * dz + SIGHT_BACK, across = Math.abs(ox * dz - oz * dx);
        if (across * SIGHT_CONE - along * SIGHT_SIDE > 2 * r) return;
      }
      best = Math.max(best, r / Math.max(d, 1));
    };
    if (it.sites.length > 32) {
      for (const b of it.wide) see(b);
      for (let i = Math.floor((x - R) / CELL); i <= Math.floor((x + R) / CELL); i++) for (let j = Math.floor((z - R) / CELL); j <= Math.floor((z + R) / CELL); j++) it.cells.get(cellKey(i, j))?.forEach(see);
    } else for (const b of it.sites) see(b);
    return best;
  }

  private base(it: Item) { return this.usable(it, it.spec.levels.length - 1, -1); }
  private usable(it: Item, k: number, dir: 1 | -1) {
    const L = it.spec.levels;
    for (; k >= 0 && k < L.length; k += dir) { const r = L[k].resource; if (!r || !this.mem.broken(r.key)) return k; }
    return -1;
  }
  private span(it: Item, k: number): Resource[] {
    if (k < 0) return [];
    const L = it.spec.levels, out: Resource[] = [];
    for (let i = k; i < L.length; i++) {
      const r = L[i].resource;
      if (r && !this.mem.broken(r.key)) out.push(r);
      if (!it.spec.together) break;
    }
    return out;
  }

  plan() {
    const t0 = performance.now(), { x, z } = this.view;
    this.dirty = false; this.loads = this.mem.stats.loads;
    this.planned = { x, z, age: 0 };
    const lead = Math.min(4, this.mem.stats.latency + 1), sp = Math.hypot(this.velocity.x, this.velocity.z);
    const dist = sp < 2 ? 0 : Math.min(this.lookahead, sp * lead), [hx, hz] = this.heading();
    const stamp = ++this.stamp, list: Item[] = [], maybe: Item[] = [];
    const coarse = this.settling === 'coarse' || this.hold, ahead = this.prefetch && !this.settling && !coarse && !this.mem.immediate;
    const consider = (it: Item) => {
      if (it.stamp === stamp) return;
      it.stamp = stamp;
      if (!it.manual) {
        this.measure(it, x, z, dist, hx, hz);
        const d = Planner.eff(it), L = it.spec.levels;
        let k = L.findIndex((l) => d <= l.reach);
        const was = it.desired;
        if (was >= 0 && (k < 0 || k > was) && d <= L[was].reach * KEEP) k = was;
        if (k >= 0 && L[k].resource === null && k === L.length - 1) k = -1;
        it.desired = k;
        if (k < 0) { if (ahead && it.d < it.max * 1.3 + dist * 2) maybe.push(it); return; }
        const rel = d / Math.max(10, Math.min(L[L.length - 1].reach, 400));
        it.score = (it.spec.weight ?? 1) / (0.05 + rel);
      } else if (it.desired < 0) return;
      list.push(it);
    };
    for (const it of this.everywhere) consider(it);
    const R = this.reach * 1.15 + (ahead ? Math.max(40, dist * 2) : dist);
    for (let i = Math.floor((x - R) / CELL); i <= Math.floor((x + R) / CELL); i++) for (let j = Math.floor((z - R) / CELL); j <= Math.floor((z + R) / CELL); j++) this.grid.get(cellKey(i, j))?.forEach(consider);
    for (const it of this.active) consider(it);

    const led = new Ledger(this.mem), mine = new Set<string>();
    for (const it of this.active) for (const l of it.leases.values()) mine.add(l.key);
    for (const it of this.pre) mine.add(it.pre!.lease.key);
    const groups = new Set<string>();
    for (const it of list) for (const l of it.spec.levels) if (l.resource) groups.add(l.resource.group ?? 'other');
    const other = this.mem.held((e) => !mine.has(e.key) && !groups.has(e.group));
    led.charge(other);
    for (const g of groups) led.charge(this.mem.held((e) => e.group === g && !mine.has(e.key)), g);

    const groupOf = (it: Item) => it.spec.levels.find((l) => l.resource)?.resource!.group ?? 'other';
    list.sort((a, b) => b.score - a.score);
    const pick = new Map<Item, number>(), heap: { u: number; it: Item; k: number; goal: number }[] = [];
    let dropped = 0, degraded = 0;
    const offer = (it: Item, from: number, goal: number) => {
      if (from <= goal) return;
      const k = this.usable(it, from - 1, -1);
      if (k < goal || k < 0) return;
      const rel = it.manual ? 0.3 / Math.max(0.05, it.score) : Planner.eff(it) / Math.max(1, it.spec.levels[k].reach);
      const keep = it.target >= 0 && it.target <= k ? 1.3 : 1;
      heapPush(heap, { u: ((it.spec.weight ?? 1) * keep) / (0.1 + Math.min(2, rel)), it, k, goal });
    };
    for (const it of list) {
      const b = this.base(it), goal = this.usable(it, it.desired, 1);
      if (b < 0 || goal < 0) { pick.set(it, -1); dropped++; continue; }
      const need = this.span(it, b);
      for (const r of need) led.apply(r, 1);
      if (need.length && it.spec.required === false && !led.fits(groupOf(it))) { for (const r of need) led.apply(r, -1); pick.set(it, -1); dropped++; continue; }
      pick.set(it, b); it.goal = goal;
      if (!coarse) offer(it, b, goal);
      else {
        for (let k = goal, s0 = Math.max(goal, this.startup(it, b)); k >= 0 && k < b && k <= s0; k = this.usable(it, k + 1, 1)) {
          const next = this.span(it, k);
          if (k < s0 && !next.every((r) => this.mem.resident(r.key))) continue;
          for (const r of next) led.apply(r, 1);
          for (const r of need) led.apply(r, -1);
          pick.set(it, k);
          break;
        }
        it.goal = pick.get(it)!;
      }
    }
    if (this.first && !coarse && !this.mem.immediate) this.first.claim(list, pick, led, Planner.eff, (it, k) => offer(it, k, it.goal));
    while (heap.length) {
      const { it, k, goal } = heapPop(heap), from = pick.get(it)!;
      if (k >= from) continue;
      const old = this.span(it, from), next = this.span(it, k);
      for (const r of old) led.apply(r, -1);
      for (const r of next) led.apply(r, 1);
      const keep = it.target >= 0 && it.target <= k;
      if (led.fits(groupOf(it), keep ? FILL + 0.04 : FILL)) { pick.set(it, k); offer(it, k, goal); continue; }
      for (const r of next) led.apply(r, -1);
      for (const r of old) led.apply(r, 1);
      degraded++;
    }
    if (!this.settling && !coarse && !this.mem.immediate) { this.keepInSight(list, pick); this.coarse?.fill(list, pick, (it) => this.inSight(it)); }
    this.tight = !led.fits('', FILL * 0.8) || [...groups].some((g) => !led.fits(g, FILL * 0.8));
    for (const it of [...this.active]) if (!pick.has(it)) { it.target = -1; this.active.delete(it); this.apply(it); }
    for (const it of list) {
      if (it.dead) continue;
      it.target = pick.get(it)!;
      const look = 1 + 0.4 * it.face;
      const hole = it.spec.levels.slice(it.desired).every((l) => l.resource) && !this.costlyShown(it);
      it.fillPri.lane = hole && it.d < NEAR ? Lane.urgent : Lane.fill; it.fillPri.score = it.score * look;
      it.pri.lane = hole || (coarse && it.spec.levels.slice(Math.max(0, it.target)).some((l) => l.startup)) ? it.fillPri.lane : Lane.refine; it.pri.score = it.score * look;
      this.active.add(it);
      this.apply(it);
      if (it.pre && it.leases.has(it.pre.k)) this.unpre(it);
    }
    if (ahead) this.lookAhead(led, list, maybe); else for (const it of [...this.pre]) this.unpre(it);
    Object.assign(this.stats, { active: this.active.size, degraded, dropped, prefetching: this.pre.size, planMs: performance.now() - t0 });
  }

  private startup(it: Item, b: number) {
    const i = it.spec.levels.findIndex((l) => l.startup);
    if (i < 0) return b;
    return Math.min(b, this.usable(it, i, 1));
  }

  private unpre(it: Item) { it.pre?.lease.release(); it.pre = null; this.pre.delete(it); }

  private lookAhead(led: Ledger, list: Item[], maybe: Item[]) {
    const want: { it: Item; k: number; u: number }[] = [], [hx, hz] = this.heading(), margin = hx || hz ? 1.1 : 1.2;
    for (const it of list.concat(maybe)) {
      if (it.manual || it.dead) continue;
      const L = it.spec.levels, from = it.target;
      if (from >= 0 && (from > it.goal || this.mem.pending > 12)) continue;
      let k = L.findIndex((l) => Math.min(it.far, it.d / margin) <= l.reach);
      if (k >= 0) k = this.usable(it, k, 1);
      if (k < 0 || !L[k].resource || (from >= 0 && k >= from)) continue;
      if (from < 0) k = it.d < L[L.length - 1].reach ? k : Math.max(k, this.startup(it, this.base(it)));
      if (k < 0 || !L[k].resource) continue;
      want.push({ it, k, u: (it.spec.weight ?? 1) * (1.5 + it.face) * (it.pre ? 1.3 : 1) / (0.1 + it.d / Math.max(1, L[k].reach)) });
    }
    want.sort((a, b) => b.u - a.u);
    const kept = new Set<Item>();
    for (const { it, k, u } of want) {
      if (kept.size >= 16) break;
      const r = it.spec.levels[k].resource!, cost = this.mem.cost(r);
      led.apply(r, 1);
      if (!led.fits(r.group ?? 'other', PREFETCH_FILL) && (cost.texture || cost.geometry)) { led.apply(r, -1); continue; }
      kept.add(it);
      const priority: Priority = { lane: Lane.ahead, score: u };
      if (it.pre?.k === k) { it.pre.lease.setPriority(priority); continue; }
      this.unpre(it);
      it.pre = { k, lease: this.mem.acquire(r, { priority, deferrable: true }) };
      this.pre.add(it);
    }
    for (const it of [...this.pre]) if (!kept.has(it)) this.unpre(it);
  }

  private costlyShown(it: Item) { for (const l of it.leases.values()) if (l.value !== null) return true; return false; }

  private lease(it: Item, k: number, pri: Priority) {
    let l = it.leases.get(k);
    if (l) { l.setPriority(pri); return l; }
    l = this.mem.acquire(it.spec.levels[k].resource!, { priority: pri, deferrable: true });
    it.leases.set(k, l);
    if (l.value === null && !l.ended) {
      const mine = l;
      void l.ready.then((v) => {
        if (it.leases.get(k) !== mine) return;
        if (v === null) { it.leases.delete(k); this.dirty = true; }
        this.apply(it);
      });
    }
    return l;
  }

  private apply(it: Item) {
    const L = it.spec.levels, t = it.target, next = new Map<number, any>();
    let filling = -1;
    if (t >= 0) {
      const b = this.base(it);
      if (it.spec.together) {
        let missing = false;
        for (let k = b; k >= t; k--) {
          const r = L[k].resource;
          if (!r || this.mem.broken(r.key)) continue;
          const l = this.lease(it, k, k === b && it.pri.lane !== Lane.refine ? it.fillPri : it.pri);
          if (l.value !== null) next.set(k, l.value); else if (!l.ended) missing = true;
        }
        if (missing) for (const [k, l] of it.leases) if (l.value !== null && k < t) next.set(k, l.value);
      } else if (L[t].resource) {
        const s0 = Math.max(t, this.startup(it, b));
        if (s0 > t && L[s0].resource && !this.mem.resident(L[t].resource!.key) && !this.costlyShown(it) && !this.settling && !this.hold && !this.mem.immediate) {
          filling = s0;
          this.lease(it, s0, it.fillPri);
        }
        const l = this.lease(it, t, it.pri);
        if (l.value !== null) next.set(t, l.value);
        else {
          let best = -1;
          for (const [k, q] of it.leases) if (q.value !== null && (best < 0 || Math.abs(k - t) < Math.abs(best - t))) best = k;
          if (best >= 0) { next.set(best, it.leases.get(best)!.value); if (!this.mem.deferRefine) it.pri.lane = Lane.refine; }
        }
      }
    }
    const best = next.size ? Math.min(...next.keys()) : t >= 0 && !L[t].resource ? t : -1;
    const prev = it.live, same = prev.size === next.size && [...next].every(([k, v]) => prev.get(k) === v);
    it.live = next; it.shown = best;
    if (!same) try { it.spec.show(next, best); } catch (err) { console.error('[stream] show', err); }
    for (const [k, l] of it.leases) {
      const wanted = t >= 0 && (it.spec.together ? k >= t : k === t);
      if ((!wanted && !next.has(k) && k !== filling) || l.ended) { it.leases.delete(k); l.release(); }
    }
  }
}
