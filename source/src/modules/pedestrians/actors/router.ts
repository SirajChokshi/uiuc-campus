import type { Building } from '../../../core/data.ts';
import type { Levels } from '../levels.ts';
import type { NetHit, WalkNet, WEdge, WNode } from '../network.ts';
import type { Obstacles } from '../obstacles.ts';
import type { World } from '../sim.ts';
import { Line, segT, type Sample } from '../util.ts';
import { flood, searching, type Field, type Job } from './grid.ts';
import { edgeCost, nearest, Parts, scratch, WalkGraph, WalkSearch, type Scratch } from '../people-proute/walkgraph.ts';
import { nearBank, wades } from '../nwater/shore.ts';
import type { Pt } from './host.ts';

export interface Leg { from: number; to: number; edge: WEdge | null; s0: number; dir: number }

export interface Route {
  line: Line;
  legs: Leg[];
  x: number; z: number;
  slip?: { s: number; hop?: number; x: number; z: number };
  trod?: boolean;
}

interface Part { pts: number[]; e?: WEdge; s0: number; dir: number }
interface Anchor { e: WEdge; s: number; x: number; z: number; d: number; cost: number; via: number[] }
interface Link { to: WNode; pts: number[]; cost: number }
export interface Parked { x: number; z: number; fx: number; fz: number; hw: number; hl: number }

export interface RouteOptions {
  bold?: boolean;
  direct?: number;
  shun?: Set<WEdge>;
}

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

function flip(pts: number[]) {
  const out: number[] = [];
  for (let i = pts.length - 2; i >= 0; i -= 2) out.push(pts[i], pts[i + 1]);
  return out;
}

export function legAt(r: Route, s: number): Leg {
  const L = r.legs;
  let lo = 0, hi = L.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].to < s) lo = m + 1; else hi = m; }
  return L[lo];
}

export class Router {
  private net: WalkNet; private obs: Obstacles; private levels: Levels; private world: World;
  private comp: Int32Array = new Int32Array(0);
  private size: number[] = [];
  private known = -1;
  private links = new Map<number, Link[]>();
  private joined = new Set<number>();
  private main = 0;
  private missed = new Set<string>();
  private mainEdge = (e: WEdge) => this.comp[e.a.id] === this.main && e.kind !== 'crossing' && !e.bridge;
  private fallback?: (a: [number, number], b: [number, number]) => [number, number][];
  cars: Parked[] = [];
  private spare: Scratch[] = [];
  private graph!: WalkGraph;
  private parts: Parts | null = null;
  stats = { routes: 0, network: 0, direct: 0, grid: 0, fallback: 0, outside: 0, rescued: 0, failed: 0 };

  constructor(net: WalkNet, obs: Obstacles, levels: Levels, world: World, fallback?: (a: [number, number], b: [number, number]) => [number, number][]) {
    this.net = net; this.obs = obs; this.levels = levels; this.world = world; this.fallback = fallback;
  }


  private carAt(x: number, z: number, r: number) {
    for (const c of this.cars) {
      const ox = x - c.x, oz = z - c.z;
      if (Math.abs(ox) > c.hl + 2 || Math.abs(oz) > c.hl + 2) continue;
      if (Math.abs(ox * c.fx + oz * c.fz) < c.hl + r && Math.abs(oz * c.fx - ox * c.fz) < c.hw + r) return true;
    }
    return false;
  }
  free(x: number, z: number, r = 0.32) { return this.obs.free(x, z, r) && !(this.cars.length && this.carAt(x, z, r)); }
  clear(ax: number, az: number, bx: number, bz: number, r = 0.28) {
    if (!this.obs.clearLine(ax, az, bx, bz, r)) return false;
    const len = Math.hypot(bx - ax, bz - az);
    if (this.obs.buildingAt((ax + bx) / 2, (az + bz) / 2)) return false;
    if (this.cars.length) {
      const n = Math.ceil(len / 0.5);
      for (let i = 1; i <= n; i++) if (this.carAt(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, r)) return false;
    }
    return true;
  }
  roadway(ax: number, az: number, bx: number, bz: number) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 1.5));
    let k = 0;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; if (this.net.roadAt(ax + (bx - ax) * t, az + (bz - az) * t)) k++; }
    return (k / n) * len;
  }
  field(bold = false, r = 0.3): Field {
    const road = bold ? 1.3 : 5;
    return {
      cost: (x, z) => (!this.free(x, z, r) ? 0 : this.net.roadAt(x, z) ? road : 1),
      clear: (ax, az, bx, bz) => this.clear(ax, az, bx, bz, r * 0.8) && (bold || this.roadway(ax, az, bx, bz) < 3),
      step: (ax, az, bx, bz) => !this.obs.crossesWall(ax, az, bx, bz),
    };
  }
  private coarse(): Field {
    const o = this.obs;
    const ok = (ax: number, az: number, bx: number, bz: number) => {
      if (o.crossesWall(ax, az, bx, bz)) return false;
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5));
      for (let i = 1; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; if (o.buildingAt(x, z) || o.inWater(x, z)) return false; }
      return true;
    };
    return { cost: (x, z) => (o.buildingAt(x, z) || o.inWater(x, z) || o.hits(x, z, 0.6, undefined, true) ? 0 : this.net.roadAt(x, z) ? 1.8 : 1), clear: ok, step: (ax, az, bx, bz) => !o.crossesWall(ax, az, bx, bz) };
  }

  private *crossing(ax: number, az: number, bx: number, bz: number, bold = false, limit = 5000): Job<number[] | null> {
    if (this.clear(ax, az, bx, bz)) return [ax, az, bx, bz];
    const d = Math.hypot(bx - ax, bz - az);
    if (d < 90) return yield* searching(this.field(bold), ax, az, bx, bz, { limit, pocket: true });
    return yield* searching(this.coarse(), ax, az, bx, bz, { cell: d < 250 ? 2.5 : 5, limit: limit * 2, weight: 1.6, margin: Math.max(40, d * 0.4), pocket: true });
  }

  stand(x: number, z: number, reach = 12, toward?: Pt): { x: number; z: number } | null {
    if (this.free(x, z, 0.28)) return { x, z };
    const base = toward ? Math.atan2(toward.z - z, toward.x - x) : 0;
    for (let r = 0.4; r <= reach; r += r < 3 ? 0.4 : r < 12 ? 1 : 3) {
      const n = r < 3 ? 12 : 20;
      for (let i = 0; i < n; i++) {
        const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * ((Math.PI * 2) / n), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (this.free(px, pz, 0.35)) return { x: px, z: pz };
      }
    }
    return null;
  }

  outside(b: Building, x: number, z: number): { x: number; z: number } | null {
    const doors = (this.world.entrances(b) ?? b.entrances ?? []).slice().sort((u, v) =>
      Math.hypot(u.at[0] - x, u.at[1] - z) - (u.main ? 15 : 0) - (Math.hypot(v.at[0] - x, v.at[1] - z) - (v.main ? 15 : 0)));
    for (const d of doors.slice(0, 4)) {
      const fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw);
      for (let k = 1.2; k < 10; k += 0.8) { const px = d.at[0] + fx * k, pz = d.at[1] + fz * k; if (this.free(px, pz, 0.35)) return { x: px, z: pz }; }
      const s = this.stand(d.at[0] + fx * 2, d.at[1] + fz * 2, 6);
      if (s) return s;
    }
    return this.stand(x, z, 80);
  }

  private passage(x: number, z: number): WEdge | null {
    const h = this.net.nearest(x, z, 2.5, (e) => e.through || !!e.deck);
    return h ? h.edge : null;
  }

  resolve(p: Pt, toward?: Pt): { x: number; z: number } | null {
    if (this.free(p.x, p.z, 0.2) || this.passage(p.x, p.z)) return { x: p.x, z: p.z };
    const b = this.obs.buildingAt(p.x, p.z);
    if (b) {
      const s = this.stand(p.x, p.z, 2, toward);
      return s && toward && !this.obs.crossesWall(s.x, s.z, toward.x, toward.z) ? s : this.outside(b, toward?.x ?? p.x, toward?.z ?? p.z) ?? null;
    }
    return this.stand(p.x, p.z, 60, toward);
  }


  private refresh(budget = Infinity) {
    if (this.known === this.net.edges.length) return true;
    if (this.parts?.edges !== this.net.edges.length) this.parts = new Parts(this.net);
    if (!this.parts.advance(budget)) return false;
    this.known = this.net.edges.length;
    if (this.comp.length !== this.net.nodes.length) this.spare = [];
    this.comp = this.parts.comp; this.size = this.parts.size; this.parts = null;
    this.graph = new WalkGraph(this.net);
    this.links.clear(); this.joined.clear(); this.missed.clear();
    this.main = this.size.reduce((m, l, i) => (l > this.size[m] ? i : m), 0);
    return true;
  }

  private scratch(): Scratch { return this.spare.pop() ?? scratch(this.net.nodes.length); }

  private *join(c: number, depth = 0): Job<void> {
    this.joined.add(c);
    let whole = false;
    try { yield* this.joining(c, depth); whole = true; }
    finally { if (!whole) this.joined.delete(c); }
  }
  private *joining(c: number, depth: number): Job<void> {
    const found: { a: WNode; b: WNode; d: number }[] = [];
    const mine = this.net.nodes.filter((n) => this.comp[n.id] === c);
    const every = Math.max(1, Math.ceil(mine.length / 60));
    const done = new Set<number>();
    for (let i = 0, k = 0; i < mine.length; i += every) {
      if ((++k & 7) === 0) yield;
      const a = mine[i];
      if (a.edges.every((e) => e.bridge || e.deck)) continue;
      const h = nearest(this.net, a.x, a.z, 90, (e) => this.size[this.comp[e.a.id]] > this.size[c] && !e.bridge);
      if (!h) continue;
      const b = h.s < h.edge.len / 2 ? h.edge.a : h.edge.b;
      found.push({ a, b, d: Math.hypot(a.x - b.x, a.z - b.z) });
    }
    found.sort((u, v) => u.d - v.d);
    const cars = this.cars; this.cars = [];
    let made = 0;
    const used: WNode[] = [];
    for (const { a, b } of found.slice(0, 10)) {
      if (made >= 3) break;
      if (used.some((u) => Math.hypot(u.x - a.x, u.z - a.z) < 60)) continue;
      const pts = yield* this.crossing(a.x, a.z, b.x, b.z, true, 4000);
      if (!pts) continue;
      this.link(a, b, pts);
      used.push(a); made++; done.add(this.comp[b.id]);
    }
    this.cars = cars;
    if (depth < 4) for (const o of done) if (!this.joined.has(o) && this.size[o] < 20000) yield* this.join(o, depth + 1);
    if (c !== this.main && !done.has(this.main) && mine.length) {
      let pick: WNode = mine[0], pd = Infinity;
      for (let i = 0; i < mine.length; i += Math.max(1, Math.ceil(mine.length / 12))) {
        const h = nearest(this.net, mine[i].x, mine[i].z, 300, this.mainEdge);
        if (h && h.dist < pd) { pd = h.dist; pick = mine[i]; }
        yield;
      }
      this.cars = [];
      const f = yield* this.seek(pick.x, pick.z, this.mainEdge, pd > 60);
      this.cars = cars;
      if (f) {
        const e = f.v.edge, b = f.v.s < e.len / 2 ? e.a : e.b;
        const seg = f.v.s < e.len / 2 ? this.along(e, f.v.s, 0).pts : this.along(e, f.v.s, e.len).pts;
        this.link(pick, b, f.pts.concat(seg));
      }
    }
  }

  private link(a: WNode, b: WNode, pts: number[]) {
    if (this.links.get(a.id)?.some((l) => l.to === b)) return;
    const cost = new Line(pts).len * 2 + 10;
    this.graph.linked[a.id] = this.graph.linked[b.id] = 1;
    (this.links.get(a.id) ?? this.links.set(a.id, []).get(a.id)!).push({ to: b, pts, cost });
    (this.links.get(b.id) ?? this.links.set(b.id, []).get(b.id)!).push({ to: a, pts: flip(pts), cost });
  }

  private *seek(x: number, z: number, ok: (e: WEdge) => boolean, far = false): Job<{ pts: number[]; v: NetHit } | null> {
    const near = nearest(this.net, x, z, 400, ok);
    if (!near) return null;
    const known = this.net.edges.length;
    const probe = (cell: number, field: Field) => {
      const gap = Math.max(0, near.dist - (cell * 0.9 + 0.3) - 0.01), gap2 = gap * gap;
      return (px: number, pz: number) => {
        if ((px - x) * (px - x) + (pz - z) * (pz - z) < gap2 && this.net.edges.length === known) return null;
        const h = this.net.nearest(px, pz, cell * 0.9 + 0.3, ok);
        if (!h || !field.clear(px, pz, h.x, h.z)) return null;
        return { v: h, extra: h.dist + (this.size[this.comp[h.edge.a.id]] < 3000 && this.comp[h.edge.a.id] !== this.main ? 60 : 0), x: h.x, z: h.z };
      };
    };
    let got: { pts: number[]; v: NetHit } | null = null;
    if (!far && near.dist < 45) {
      const base = this.field(true, 0.26), base0 = { ...base, clear: (ax: number, az: number, bx: number, bz: number) => !this.obs.crossesWall(ax, az, bx, bz) };
      const f = yield* flood<NetHit>(base, x, z, probe(1, base0), { cell: 1, reach: 75, limit: 2500 });
      if (f.pts) got = f; else if (f.sealed) return null;
    }
    if (!got) {
      const cell = near.dist < 120 ? 2.5 : 4, co = this.coarse();
      const f = yield* flood<NetHit>(co, x, z, probe(cell, co), { cell, reach: Math.min(520, near.dist + 150), limit: 12000 });
      if (f.pts) got = f;
    }
    return got;
  }

  private cost(e: WEdge, len: number, shun?: Set<WEdge>) {
    let c = edgeCost(e, len);
    if (e.corridor?.shut || e.clipped) c += 60;
    if (shun?.has(e)) c += 400;
    return c;
  }

  private *anchors(x: number, z: number, y: number | undefined, bold: boolean, seek = true): Job<Anchor[]> {
    const stacked = this.levels.near(x, z) && y !== undefined;
    const onLevel = (e: WEdge) => !stacked || Math.abs(this.levels.on(e, e.line.project(x, z)) - y!) < 1.5;
    let cands: { e: WEdge; s: number; x: number; z: number; d: number }[] = [];
    for (const r of [30, 70, 160]) {
      cands = [];
      for (const e of this.net.edgesNear(x, z, r)) {
        const s = e.line.project(x, z), p = e.line.sample(s, q), d = Math.hypot(p.x - x, p.z - z);
        if (d > r || (e.kind === 'crossing' && d > 4) || !onLevel(e)) continue;
        cands.push({ e, s, x: p.x, z: p.z, d });
      }
      if (cands.length) break;
    }
    if (!cands.length && stacked && nearest(this.net, x, z, 160)) return yield* this.anchors(x, z, undefined, bold, seek);
    cands.sort((u, v) => u.d - v.d);
    const out: Anchor[] = [], across: Anchor[] = [];
    let tries = 0;
    for (const c of cands) {
      if (out.length >= 5 || tries++ > 16 || (out.length && c.d > out[0].d + 30)) break;
      if (this.obs.crossesWall(x, z, c.x, c.z) || (y !== undefined && this.obs.rails.crosses(x, z, c.x, c.z, y))) continue;
      const road = this.roadway(x, z, c.x, c.z);
      (wades(this.obs, this.net, x, z, c.x, c.z) ? across : out).push({ ...c, cost: c.d * 1.6 + road * (bold ? 1 : 8) + (c.e.kind === 'crossing' ? 10 : 0), via: [x, z, c.x, c.z] });
    }
    if (out.length) {
      const top = Math.max(...out.map((a) => this.size[this.comp[a.e.a.id]]));
      if (seek && top < 20000 && !out.some((a) => this.comp[a.e.a.id] === this.main)) {
        const key = `${Math.round(x / 8)},${Math.round(z / 8)}`;
        if (!this.missed.has(key)) {
          const f = yield* this.seek(x, z, (e) => this.mainEdge(e) && onLevel(e), top > 5000);
          if (f) out.push({ e: f.v.edge, s: f.v.s, x: f.v.x, z: f.v.z, d: Math.hypot(f.v.x - x, f.v.z - z), cost: new Line(f.pts).len * 1.6 + 20, via: f.pts });
          else if (this.missed.add(key).size > 500) this.missed.clear();
        }
      }
      return out.sort((u, v) => u.cost - v.cost);
    }
    const f = seek ? yield* this.seek(x, z, (e) => e.kind !== 'crossing' && !e.bridge && onLevel(e)) : null;
    if (f) out.push({ e: f.v.edge, s: f.v.s, x: f.v.x, z: f.v.z, d: Math.hypot(f.v.x - x, f.v.z - z), cost: new Line(f.pts).len * 1.6 + 10, via: f.pts });
    return out.length ? out : across.slice(0, 5);
  }

  private *leg(via: number[], bold: boolean): Job<number[]> {
    if (via.length !== 4 || this.clear(via[0], via[1], via[2], via[3])) return via;
    const [ax, az, bx, bz] = via;
    if ((this.passage(ax, az) || this.passage(bx, bz)) && !wades(this.obs, this.net, ax, az, bx, bz)) return via;
    if (!this.free(bx, bz, 0.2) || !this.free(ax, az, 0.2)) return via;
    return (yield* this.crossing(ax, az, bx, bz, bold, 2500)) ?? via;
  }

  private build(parts: Part[]): Route {
    const all: number[] = [], legs: Leg[] = [];
    let len = 0;
    for (const p of parts) {
      const from = len;
      for (let i = 0; i < p.pts.length; i += 2) {
        const x = p.pts[i], z = p.pts[i + 1];
        if (all.length) {
          const d = Math.hypot(x - all[all.length - 2], z - all[all.length - 1]);
          if (d <= 0.05) continue;
          len += d;
        }
        all.push(x, z);
      }
      if (len > from) {
        legs.push({ from, to: len, edge: p.e ?? null, s0: p.s0, dir: p.dir });
      }
    }
    if (!legs.length) {
      const x = parts[0].pts[0], z = parts[0].pts[1];
      return { line: new Line([x, z, x, z]), legs: [{ from: 0, to: 0, edge: null, s0: 0, dir: 1 }], x, z };
    }
    legs[legs.length - 1].to = Infinity;
    return { line: new Line(all), legs, x: all[all.length - 2], z: all[all.length - 1] };
  }

  straight(pts: number[]) { return this.build([{ pts, s0: 0, dir: 1 }]); }

  private along(e: WEdge, s0: number, s1: number) {
    if (s1 >= s0) return { pts: e.line.slice(s0, s1), e, s0, dir: 1 };
    return { pts: flip(e.line.slice(s1, s0)), e, s0, dir: -1 };
  }

  private *sealed(x: number, z: number, y?: number): Job<boolean> {
    while (!this.refresh(1500)) yield;
    return this.net.edges.length > 0 && !(yield* this.anchors(x, z, y, false)).length;
  }

  private beside(x: number, z: number) {
    this.refresh();
    const h = nearest(this.net, x, z, 120, this.mainEdge) ?? nearest(this.net, x, z, 120, (e) => e.kind !== 'crossing');
    return h ? { x: h.x, z: h.z } : null;
  }

  routing(a: Pt, b: Pt, o: RouteOptions = {}): Job<Route | null> { return this.bind(this.plan(a, b, o)); }
  escaping(a: Pt, from: Pt, length: number, jitter: number): Job<Route | null> { return this.bind(this.fleeing(a, from, length, jitter)); }
  search(job: Job<Route | null>): Job<Route | null> { return this.bind(job); }

  private bind<T>(job: Job<T>): Job<T> {
    let cars = this.cars;
    const self = this, next = () => job.next();
    const swap = () => {
      const was = self.cars;
      self.cars = cars;
      try { return next(); } finally { cars = self.cars; self.cars = was; }
    };
    return (function* (): Job<T> {
      try {
        for (;;) {
          const r = swap();
          if (r.done) return r.value;
          yield;
        }
      } finally { job.return(null as T); }
    })();
  }

  private *plan(a: Pt, b: Pt, o: RouteOptions): Job<Route | null> {
    this.stats.routes++;
    const r = yield* this.find(a, b, o);
    if (r) return r;
    yield;
    const end = this.resolve(b, a) ?? b;
    const alt = this.beside(end.x, end.z);
    if ((yield* this.sealed(a.x, a.z, a.y))) {
      const out = yield* this.breakOut(a, b, o);
      if (out) { this.stats.rescued++; return out; }
    } else if (alt && (yield* this.sealed(end.x, end.z, b.y))) {
      const near = yield* this.find(a, { x: alt.x, z: alt.z }, { ...o, direct: 0 });
      if (near) { this.stats.outside++; return near; }
    }
    this.stats.failed++;
    return null;
  }

  private *breakOut(a: Pt, b: Pt, o: RouteOptions, rest?: Route): Job<Route | null> {
    const gb = Math.hypot(b.x - a.x, b.z - a.z) || 1, reach = Math.min(50, gb);
    let alt = rest ? { x: rest.line.sample(0).x, z: rest.line.sample(0).z } : this.beside(a.x, a.z);
    if (!alt) return null;
    if (!rest) {
      const h = nearest(this.net, a.x + ((b.x - a.x) / gb) * reach, a.z + ((b.z - a.z) / gb) * reach, 60, this.mainEdge), d0 = Math.hypot(alt.x - a.x, alt.z - a.z);
      if (h && Math.hypot(h.x - a.x, h.z - a.z) < d0 + 30) alt = { x: h.x, z: h.z };
    }
    if (!rest) {
      const to = this.resolve(b, a) ?? b;
      rest = (yield* this.find({ x: alt.x, z: alt.z }, b, o)) ?? (yield* this.find({ x: alt.x, z: alt.z }, this.beside(to.x, to.z) ?? b, { ...o, direct: 0 })) ?? undefined;
    }
    if (!rest) return null;
    const ob = this.obs, d = Math.hypot(alt.x - a.x, alt.z - a.z);
    const brick = (x0: number, z0: number, x1: number, z1: number) => {
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.5));
      for (let i = 0; i <= n; i++) {
        const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
        if (ob.buildingAt(x, z) || ob.inWater(x, z)) return true;
      }
      return false;
    };
    const field: Field = {
      cost: (x, z) => (ob.buildingAt(x, z) || ob.inWater(x, z) ? 0 : ob.hits(x, z, 0.6) ? 12 : 1),
      clear: (x0, z0, x1, z1) => !ob.crossesWall(x0, z0, x1, z1) && !brick(x0, z0, x1, z1),
    };
    const gate = yield* searching(field, a.x, a.z, alt.x, alt.z, { cell: d < 50 ? 0.75 : 1.5, limit: 8000, margin: Math.max(25, d * 0.5), weight: 1.4 });
    if (gate) {
      const lead = this.splice(rest, 0, gate), len = Math.min(new Line(gate).len, lead.line.len);
      let last = 0, px = a.x, pz = a.z;
      for (let u = 0.5; u <= len; u += 0.5) {
        const m = lead.line.sample(u, q);
        if (ob.crossesWall(px, pz, m.x, m.z) || !ob.free(m.x, m.z, 0.4)) last = u;
        px = m.x; pz = m.z;
      }
      lead.slip = { s: Math.min(len, Math.max(1, last + 1.5)), x: alt.x, z: alt.z };
      return lead;
    }
    let host: Building | undefined, tx = a.x, tz = a.z;
    for (let u = 0.5; u < d; u += 0.5) {
      const x = a.x + ((alt.x - a.x) * u) / d, z = a.z + ((alt.z - a.z) * u) / d;
      host = ob.buildingAt(x, z);
      if (host) break;
      if (!this.free(x, z, 0.3)) { if (Math.hypot(x - tx, z - tz) > 3) break; continue; }
      tx = x; tz = z;
    }
    const step = (e: { at: [number, number]; yaw: number }) => ({ x: e.at[0] - Math.sin(e.yaw) * 1.2, z: e.at[1] - Math.cos(e.yaw) * 1.2 });
    const doors = (host ? this.world.entrances(host) ?? host.entrances ?? [] : []).map(step).filter((e) => this.free(e.x, e.z, 0.25));
    let head = [a.x, a.z, tx, tz], tried = 0;
    for (const e of doors.slice().sort((u, v) => Math.hypot(u.x - a.x, u.z - a.z) - Math.hypot(v.x - a.x, v.z - a.z))) {
      if (tried > 3 || Math.hypot(e.x - a.x, e.z - a.z) > 45) break;
      tried++;
      const pts = yield* this.crossing(a.x, a.z, e.x, e.z, true, 1500);
      if (pts) { head = pts; break; }
    }
    const exitAt = { ...alt };
    for (const e of doors.filter((e) => !ob.crossesWall(e.x, e.z, exitAt.x, exitAt.z) && this.free(e.x, e.z, 0.3)).sort((u, v) => Math.hypot(u.x - exitAt.x, u.z - exitAt.z) - Math.hypot(v.x - exitAt.x, v.z - exitAt.z)).slice(0, 2)) {
      const way = yield* this.find(e, b, o);
      if (way) { alt = e; rest = way; break; }
    }
    const inside = new Line(head).len;
    head = [...head, alt.x, alt.z];
    const lead = this.splice(rest, 0, head);
    lead.slip = { s: Math.min(new Line(head).len, lead.line.len), hop: inside, x: alt.x, z: alt.z };
    return lead;
  }

  private *find(a: Pt, b: Pt, o: RouteOptions): Job<Route | null> {
    const end = (o.bold && nearBank(this.obs, this.net, (x, z) => this.free(x, z, 0.35), b, a)) || this.resolve(b, a);
    if (!end) return null;
    if ((this.obs.buildingAt(a.x, a.z) || this.obs.inWater(a.x, a.z) || this.obs.hits(a.x, a.z, 0.15)) && !this.passage(a.x, a.z)) {
      const out = this.stand(a.x, a.z, 4, end);
      if (out) {
        const r = yield* this.find({ x: out.x, z: out.z, y: a.y }, b, o);
        return r && this.splice(r, 0, [a.x, a.z, out.x, out.z]);
      }
    }
    const bold = !!o.bold, d = Math.hypot(end.x - a.x, end.z - a.z);
    const direct = o.direct ?? 45;
    const sameLevel = !(a.y !== undefined && b.y !== undefined && Math.abs(a.y - b.y) > 2 && (this.levels.near(a.x, a.z) || this.levels.near(b.x, b.z)));
    if (d < 0.3) { this.stats.direct++; return this.straight([a.x, a.z, end.x, end.z]); }
    if (sameLevel && d <= direct) {
      const loose = !this.obs.crossesWall(a.x, a.z, end.x, end.z) && d < 4 && (this.passage(a.x, a.z) || this.passage(end.x, end.z));
      if (loose) { this.stats.direct++; return this.straight([a.x, a.z, end.x, end.z]); }
      if (bold || d < 12 || this.roadway(a.x, a.z, end.x, end.z) < 2.5) {
        const pts = (yield* this.crossing(a.x, a.z, end.x, end.z, bold || d < 12, 2500));
        if (pts && new Line(pts).len < d * 1.7 + 6) { this.stats.direct++; return this.straight(pts); }
      }
    }
    const net = yield* this.overNet(a, { ...end, y: b.y }, o);
    const len = net?.line.len ?? Infinity;
    if (net && (len < d * 2.2 + 100 || (d > 1200 && len < d * 3))) { this.stats.network++; return net; }
    let alt: Route | null = null, kind: 'grid' | 'fallback' = 'fallback';
    if (!o.shun) {
      const via = yield* this.streets(a, end);
      if (via && via.length > 3 && new Line(via).len < len * 0.7) alt = this.straight(via);
      const limit = net ? 900 : 1200;
      if (!alt && d < limit) {
        let pts = d < 220 ? (yield* this.crossing(a.x, a.z, end.x, end.z, bold, 6000)) : null;
        if (!pts && !(net && d > 500)) pts = (yield* searching(this.coarse(), a.x, a.z, end.x, end.z, { cell: d < 150 ? 1.5 : d < 400 ? 3 : 5, limit: 14000, weight: 1.5, margin: Math.max(70, d * 0.4), pocket: true }));
        if (pts && new Line(pts).len < len * (net ? 0.6 : 1)) { alt = this.straight(pts); kind = 'grid'; }
      }
    }
    if (alt) { this.stats[kind]++; return alt; }
    if (net) { this.stats.network++; return net; }
    return null;
  }

  private *streets(a: Pt, b: { x: number; z: number }): Job<number[] | null> {
    yield;
    let alt: [number, number][] | undefined;
    try { alt = this.fallback?.([a.x, a.z], [b.x, b.z]); } catch { return null; }
    if (!alt || alt.length < 2 || this.obs.courts?.breaks(alt)) return null;
    yield;
    if (this.obs.rails.breaks(alt)) return null;
    const co = this.coarse(), [hx, hz] = alt[0], [tx, tz] = alt[alt.length - 1];
    if (Math.hypot(hx - a.x, hz - a.z) > 150 || Math.hypot(tx - b.x, tz - b.z) > 150) return null;
    const head = co.clear(a.x, a.z, hx, hz) ? [a.x, a.z, hx, hz] : yield* this.crossing(a.x, a.z, hx, hz, true, 3000);
    const tail = !head ? null : co.clear(tx, tz, b.x, b.z) ? [tx, tz, b.x, b.z] : yield* this.crossing(tx, tz, b.x, b.z, true, 3000);
    if (!head || !tail) return null;
    return [...head, ...alt.flat(), ...tail];
  }

  private *overNet(a: Pt, b: Pt, o: RouteOptions): Job<Route | null> {
    while (!this.refresh(1500)) yield;
    const bold = !!o.bold;
    const S = yield* this.anchors(a.x, a.z, a.y, bold);
    if (!S.length) return null;
    yield;
    const T = yield* this.anchors(b.x, b.z, b.y, bold);
    if (!T.length) return null;
    const comps = new Set(S.map((s) => this.comp[s.e.a.id]));
    if (!T.some((t) => comps.has(this.comp[t.e.a.id]))) {
      for (const an of [S[0], T[0]]) { const c = this.comp[an.e.a.id]; if (!this.joined.has(c) && c !== this.main && this.size[c] < 20000) yield* this.join(c); }
    }

    let best = Infinity, bi = -1, bj = -1, bn = -1;
    for (let i = 0; i < S.length; i++) for (let j = 0; j < T.length; j++) {
      if (S[i].e !== T[j].e) continue;
      const c = S[i].cost + T[j].cost + Math.abs(S[i].s - T[j].s);
      if (c < best) { best = c; bi = i; bj = j; }
    }

    yield;
    const mem = this.scratch(), { prev, via } = mem;
    let slack = 0;
    for (const t of T) slack = Math.max(slack, t.e.len + t.d);
    const walk = new WalkSearch(this.net.nodes, this.graph, mem, b.x, b.z, slack, best, bj, o.shun, this.links);
    for (let j = 0; j < T.length; j++) {
      const t = T[j];
      for (const n of [t.e.a, t.e.b]) walk.aim(n.id, t.cost + this.cost(t.e, n === t.e.a ? t.s : t.e.len - t.s, o.shun), j);
    }
    const nodes = this.net.nodes, edges = this.net.edges;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      for (const n of [s.e.a, s.e.b]) walk.start(n.id, s.cost + this.cost(s.e, n === s.e.a ? s.s : s.e.len - s.s, o.shun), i);
    }
    while (walk.run()) yield;
    ({ best, bn, bj } = walk);
    if (best === Infinity) { this.spare.push(mem); return null; }
    const t = T[bj];
    const parts: Part[] = [];
    let s: Anchor;
    if (bn < 0) { s = S[bi]; parts.push(this.along(s.e, s.s, t.s)); }
    else {
      const chain: number[] = [];
      for (let id = bn; id >= 0; id = prev[id]) chain.push(id);
      chain.reverse();
      s = S[via[chain[0]]];
      const first = nodes[chain[0]], last = nodes[bn];
      parts.push(this.along(s.e, s.s, first === s.e.a ? 0 : s.e.len));
      for (let i = 1; i < chain.length; i++) {
        const v = via[chain[i]], from = nodes[chain[i - 1]];
        if (v < 0) parts.push({ pts: this.links.get(from.id)![-1 - v].pts, s0: 0, dir: 1 });
        else { const e = edges[v]; parts.push(e.a === from ? this.along(e, 0, e.len) : this.along(e, e.len, 0)); }
      }
      parts.push(this.along(t.e, last === t.e.a ? 0 : t.e.len, t.s));
    }
    this.spare.push(mem);
    const back = flip(t.via);

    const cut = (fromStart: boolean) => {
      const order = fromStart ? parts : parts.slice().reverse(), px = fromStart ? a.x : b.x, pz = fromStart ? a.z : b.z, an = fromStart ? s : t;
      if (an.d < 2 || an.via.length !== 4) return false;
      let budget = Math.min(40, an.d * 1.5 + 10);
      let pick: { k: number; u: number } | null = null;
      for (let k = 0; k < order.length && budget > 0; k++) {
        const p = order[k], e = p.e, L = new Line(p.pts).len;
        if (!e || e.kind === 'crossing' || e.through || e.deck || e.passage) break;
        for (let u = 3; u <= Math.min(L, budget); u += 3) {
          const span = p.s0 + p.dir * (fromStart ? u : L - u), m = e.line.sample(span, q);
          if (this.clear(px, pz, m.x, m.z) && (bold || this.roadway(px, pz, m.x, m.z) < 2)) pick = { k, u };
        }
        budget -= L;
      }
      if (!pick) return false;
      const p = order[pick.k], e = p.e!, L = new Line(p.pts).len, s1 = p.s0 + p.dir * L;
      if (fromStart) parts.splice(0, pick.k + 1, this.along(e, p.s0 + p.dir * pick.u, s1));
      else parts.splice(parts.length - 1 - pick.k, pick.k + 1, this.along(e, p.s0, s1 - p.dir * pick.u));
      return true;
    };
    const head = cut(true) ? [a.x, a.z, parts[0].pts[0], parts[0].pts[1]] : (yield* this.leg(s.via, bold));
    const tail = cut(false) ? [parts[parts.length - 1].pts.at(-2)!, parts[parts.length - 1].pts.at(-1)!, b.x, b.z] : (yield* this.leg(back, bold));
    return this.build([{ pts: head, s0: 0, dir: 1 }, ...parts, { pts: tail, s0: 0, dir: 1 }]);
  }

  private *fleeing(a: Pt, from: Pt, length: number, jitter: number, desperate = false): Job<Route | null> {
    while (!this.refresh(1500)) yield;
    const away = (x: number, z: number) => Math.hypot(x - from.x, z - from.z);
    const d0 = away(a.x, a.z);
    const pass = (x0: number, z0: number, x1: number, z1: number) => { const t = segT(from.x, from.z, x0, z0, x1, z1); return away(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); };
    const ring = Math.min(d0 + 1.5, Math.max(6, d0 * 0.7));
    const toll = (x0: number, z0: number, x1: number, z1: number) => {
      if (Math.abs(x0 - from.x) > ring + 60 || Math.abs(z0 - from.z) > ring + 60) return 0;
      const m = pass(x0, z0, x1, z1), d1 = away(x1, z1);
      return m < Math.min(ring, away(x0, z0)) - 0.2 || (d1 < ring && d1 < away(x0, z0)) ? (desperate ? 30 : 1000) + (ring - m) * 10 : 0;
    };
    const S = yield* this.anchors(a.x, a.z, a.y, true, desperate);
    let way: Route | null = null;
    if (S.length) {
      const mem = this.scratch(), { g, prev, via, mark, heap } = mem, nodes = this.net.nodes, edges = this.net.edges, st = (mem.stamp += 2);
      const touch = (id: number) => { if (mark[id] !== st) { mark[id] = st; g[id] = Infinity; prev[id] = -1; } };
      heap.clear();
      for (let i = 0; i < S.length; i++) for (const n of [S[i].e.a, S[i].e.b]) {
        const s = S[i], m = s.e.line.sample((s.s + (n === s.e.a ? 0 : s.e.len)) / 2, q);
        touch(n.id);
        const c = s.d * 1.3 + Math.abs(s.s - (n === s.e.a ? 0 : s.e.len)) + Math.max(toll(a.x, a.z, s.x, s.z), toll(a.x, a.z, m.x, m.z), toll(m.x, m.z, n.x, n.z));
        if (c < g[n.id]) { g[n.id] = c; via[n.id] = i; heap.push(n.id, c); }
      }
      let top = -1, score = -Infinity, count = 0;
      while (heap.size && count++ < 2500) {
        const f = heap.top(), id = heap.pop(), n = nodes[id];
        if (f > g[id] + 0.01) continue;
        const sc = Math.min(away(n.x, n.z) - d0, length) - g[id] * 0.4 + Math.sin(id * 12.9898 + jitter * 78.233) * 6 - (n.edges.length === 1 ? 8 : 0);
        if (sc > score && away(n.x, n.z) > d0 + 12) { score = sc; top = id; }
        for (const e of n.edges) {
          const o = e.a === n ? e.b : e.a, c = g[id] + e.len + toll(n.x, n.z, o.x, o.z) + (e.clipped ? 60 : 0);
          if (c > length * (desperate ? 2.5 : 1.6)) continue;
          touch(o.id);
          if (c < g[o.id]) { g[o.id] = c; prev[o.id] = id; via[o.id] = e.id; heap.push(o.id, c); }
        }
      }
      if (top < 0) this.spare.push(mem);
      else {
        const chain: number[] = [];
        for (let id = top; id >= 0; id = prev[id]) chain.push(id);
        chain.reverse();
        const s = S[via[chain[0]]], parts: Part[] = [{ pts: (yield* this.leg(s.via, true)), s0: 0, dir: 1 }, this.along(s.e, s.s, nodes[chain[0]] === s.e.a ? 0 : s.e.len)];
        for (let i = 1; i < chain.length; i++) { const e = edges[via[chain[i]]]; parts.push(e.a.id === chain[i - 1] ? this.along(e, 0, e.len) : this.along(e, e.len, 0)); }
        this.spare.push(mem);
        way = this.build(parts);
        for (let u = Math.min(way.line.len, 18); u >= 4; u -= 3.5) {
          const m = way.line.sample(u);
          if (!toll(a.x, a.z, m.x, m.z) && this.clear(a.x, a.z, m.x, m.z)) { way = this.trim(way, u, a); break; }
        }
        const early = way.line.sample(Math.min(10, way.line.len));
        if (desperate || away(early.x, early.z) > d0 + 4) return way;
      }
    }
    const base = d0 > 0.1 ? Math.atan2(a.z - from.z, a.x - from.x) : jitter * 6.28;
    let dash: number[] | null = null, sc = d0 + 3;
    for (const len of [Math.min(length, 25), 14, 6]) {
      for (const k of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6]) {
        const x = a.x + Math.cos(base + k) * len, z = a.z + Math.sin(base + k) * len, v = away(x, z);
        if (v > sc && this.clear(a.x, a.z, x, z)) { sc = v; dash = [a.x, a.z, x, z]; }
      }
      if (dash) break;
    }
    if (way && sc < d0 + 10) return way;
    if (dash) return this.straight(dash);
    if (way) return way;
    if (!desperate) return yield* this.fleeing(a, from, 200, jitter, true);
    if (S.length || !this.net.edges.length) return null;
    const alt = this.beside(a.x, a.z);
    if (!alt || Math.hypot(alt.x - a.x, alt.z - a.z) < 3 || (yield* this.anchors(a.x, a.z, a.y, true)).length) return null;
    const onward = yield* this.fleeing(alt, from, length, jitter);
    return onward && !onward.slip ? yield* this.breakOut(a, onward, {}, onward) : null;
  }

  trim(r: Route, u: number, a: Pt): Route { const m = r.line.sample(u, q); return this.splice(r, u, [a.x, a.z, m.x, m.z]); }

  splice(r: Route, u: number, detour: number[]): Route {
    const parts: Part[] = [{ pts: detour, s0: 0, dir: 1 }];
    for (const l of r.legs) {
      const to = Math.min(l.to, r.line.len);
      if (to <= u) continue;
      const f = Math.max(u, l.from);
      parts.push({ pts: r.line.slice(f, to), e: l.edge ?? undefined, s0: l.s0 + l.dir * (f - l.from), dir: l.dir });
    }
    return this.build(parts);
  }
}
