import type { Bounds } from '../../../core/data.ts';
import type { Quality } from '../../../core/types.ts';
import { planned as bridgesOf } from '../infra/bridges/index.ts';
import type { Bridge as InfraBridge } from '../infra/bridges/survey.ts';
import type { InfraPlan } from '../infra/plan.ts';
import type { Draw, Light, Proto, Sink } from '../infra/types.ts';
import { CURB_H, PATH_Y, ROAD_Y, sideW, type Street } from '../layout.ts';
import type { Model } from '../model.ts';
import type { Move } from '../pathclear/apply.ts';
import type { Barrier, Item, Kind } from '../props.ts';
import { Grid, bbox, cellKey, clamp, densify, hashStr, inRing, lerp, rng } from '../util.ts';
import { RIM, SHORE, across } from './course.ts';
import type { Copy } from '../../nature/realism/planting-beds.ts';
import type { Greenery, PlantKind, PlantUse, Species, TreeEdit } from './greenery.ts';
import { clearCurbs, dropDeck } from './held.ts';
import { Patch, REACH, type Reshape } from './patch.ts';
import { Run, type V3 } from './run.ts';
import { levelTrack, type LevelTrack, type Levelled } from './track.ts';
import { CARRIED, DISCS } from './seams.ts';
import type { Mode, Side, XZ } from './types.ts';
import { Walks } from './walks.ts';

export { Run, type BankPoint, type V3 } from './run.ts';
export type { LevelTrack, Levelled } from './track.ts';

export interface Bridge {
  id: string;
  cls: 'walk' | 'drive' | 'rail';
  len: number;
  half: [number, number];
  outer: [number, number];
  mates: string[];
  s: number;
  over: [number, number];
  deck(t: number): number;
  at(t: number, o?: number, up?: number): V3;
  kerb: number;
  depth: number;
  rails: [[number, number][], [number, number][]];
  infra?: InfraBridge;
  claimed: boolean;
  disc?: { at: XZ; r: number; walk: number };
  openDisc?(): [V3[], V3[]];
  carried?: boolean;
  claim(o?: { guards?: boolean }): Bridge;
  remove(): boolean;
  removed?: boolean;
}

export interface PlantOpts { w?: number; h?: number; d?: number; y?: number; yaw?: number; tone?: number; use?: PlantUse }
export interface TreeOpts { species?: Species; height?: number; y?: number }

export class Creek {
  readonly key: string; readonly mode: Mode; readonly runs: Run[];
  readonly run: Run;
  readonly M: Model; readonly quality: Quality;
  readonly scale: number;
  readonly bounds: Bounds;
    todo: (() => void)[] = [];
    jobs: { x: number; z: number; draw: Draw }[] = [];
    base: Draw[] = [];
    patches: Patch[] = [];
  private filed = new Grid<Patch>(16);
    drop(n: number) { this.patches.length = n; this.filed = new Grid<Patch>(16); for (const p of this.patches) this.filed.addB(p, p.b, 0.01); }
    walks = new Walks();
    protos = new Map<string, Proto>();
    plants = 0;
    streets = new Map<Bridge, Street[]>();
  private p: InfraPlan; private G: Greenery; private floor: (x: number, z: number) => number; private found?: Bridge[];

  constructor(key: string, mode: Mode, runs: Run[], p: InfraPlan, G: Greenery, floor: (x: number, z: number) => number) {
    this.key = key; this.mode = mode; this.runs = runs; this.run = runs[0]; this.p = p; this.G = G; this.floor = floor;
    this.M = p.M; this.quality = p.quality; this.scale = p.scale;
    this.bounds = bbox(runs.flatMap((r) => r.secs.flatMap((q) => [across(q.st, -q.halves[0].o[RIM] - 12), across(q.st, q.halves[1].o[RIM] + 12)])));
  }

  rng(id = '') { return rng(hashStr(`creek:${this.key}:${id}`)); }
  ground(x: number, z: number) {
    const l = this.filed.at(x, z);
    for (let i = l.length - 1; i >= 0; i--) { const y = l[i].at(x, z); if (y === y) return y; }
    const y = this.floor(x, z); return Number.isNaN(y) ? this.M.t.at(x, z) : y;
  }
  water(x: number, z: number) { const r = this.nearest(x, z); return r.water(r.locate(x, z).s); }
  reshape(spec: Reshape): (x: number, z: number) => number {
    const p = new Patch(spec, (x, z) => this.ground(x, z));
    for (const [x, z] of p.ring) { const r = this.nearest(x, z), l = r.locate(x, z); if (l.d > REACH && l.d - r.section(l.s).halves[l.o < 0 ? 0 : 1].o[SHORE] > REACH) throw new Error(`reshape reaches too far at ${x.toFixed(0)},${z.toFixed(0)}`); }
    this.patches.push(p); this.filed.addB(p, p.b, 0.01);
    return (x, z) => p.at(x, z);
  }
  grade(x: number, z: number) { return this.M.t.at(x, z); }
  nearest(x: number, z: number) { if (this.runs.length === 1) return this.run; let best = this.run, d = Infinity; for (const r of this.runs) { const l = r.locate(x, z); if (l.d < d) { d = l.d; best = r; } } return best; }
  owns(x: number, z: number, reach = 15) {
    for (let i = 0; i < this.runs.length; i++) if (this.runs[i].beside(x, z, reach)) return true;
    return false;
  }
  free(x: number, z: number, r = 0.5) { return this.p.free(x, z, r); }
  onWay(x: number, z: number, pad = 0.3) {
    if (pad > WAYPAD) return this.M.g.near(x, z, 14, (e) => !e.hidden).some((h) => { const st = this.M.L.streets[h.e.i]; return h.d < h.e.hw + sideW(st.side[h.off > 0 ? 1 : 0]) + pad; });
    const l = waysAt(this.M, x, z);
    for (let i = 0; i < l.length; i++) {
      const w = l[i], px = x - w.x, pz = z - w.z, t = Math.max(0, Math.min(w.l, px * w.dx + pz * w.dz)), ex = px - w.dx * t, ez = pz - w.dz * t;
      const r = Math.min(14.0001, (ez * w.dx - ex * w.dz > 0 ? w.r : w.q) + pad);
      if (r > 0 && ex * ex + ez * ez < r * r) {
        if (w.q === w.r) return true;
        return this.M.g.near(x, z, 14, (e) => !e.hidden).some((h) => { const st = this.M.L.streets[h.e.i]; return h.d < h.e.hw + sideW(st.side[h.off > 0 ? 1 : 0]) + pad; });
      }
    }
    return false;
  }

  wayGap(x: number, z: number, max = 20) {
    const l = gapsAt(this.M, x, z);
    let g = Math.min(max, GAP);
    for (let i = 0; i < l.length; i++) {
      const w = l[i], px = x - w.x, pz = z - w.z, t = Math.max(0, Math.min(w.l, px * w.dx + pz * w.dz)), ex = px - w.dx * t, ez = pz - w.dz * t, lim = g + w.q;
      if (lim > 0 && ex * ex + ez * ez < lim * lim) g = Math.sqrt(ex * ex + ez * ez) - w.q;
    }
    return g;
  }

   
  draw(x: number, z: number, f: Draw) {
    this.jobs.push({ x, z, draw: (o) => {
      for (const k of [o.big, o.mid, o.flat]) { k.frame(0, 0, 0, 0); k.u0 = k.v0 = k.chamfer = 0; }
      f(o);
      for (const k of [o.big, o.mid, o.flat]) { k.frame(0, 0, 0, 0); k.u0 = k.v0 = k.chamfer = 0; }
    } });
  }
  along(f: (o: Sink, s0: number, s1: number, run: Run) => void, o: { run?: Run; s0?: number; s1?: number; piece?: number } = {}) {
    for (const r of o.run ? [o.run] : this.runs) {
      const ss = r.stations(o.s0 ?? 0, o.s1 ?? r.len, o.piece ?? 24);
      for (let i = 0; i + 1 < ss.length; i++) { const c = r.centre((ss[i] + ss[i + 1]) / 2); this.draw(c.x, c.z, (k) => f(k, ss[i], ss[i + 1], r)); }
    }
  }

   
  box(x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, kind = 'wall') { this.todo.push(() => this.p.box(x, y, z, w, h, d, yaw, kind)); }
  post(x: number, y: number, z: number, r: number, h: number, kind = 'infra') { this.todo.push(() => this.p.post(x, y, z, r, h, kind)); }
  wall(line: V3[], h: number, thick = 0.25, kind = 'wall') {
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), y = Math.min(a[1], b[1]);
      if (l > 0.05) this.box((a[0] + b[0]) / 2, y - 0.2, (a[2] + b[2]) / 2, thick, h + 0.2 + Math.abs(a[1] - b[1]), l + 0.05, Math.atan2(dx, dz), kind);
    }
  }
  mesh(pos: number[], idx: number[], walk = true) { if (!idx.length) return; if (walk) this.walks.add(pos, idx); this.todo.push(() => this.p.mesh(pos[0], pos[2], () => ({ pos, idx }), walk)); }
  platform(ring: XZ[], y: number | ((x: number, z: number) => number)) {
    const p = new Patch({ ring, y, cell: 2 }, () => 0);
    this.mesh(p.pos, p.idx);
  }
  levelTrack(x: number, z: number, o?: LevelTrack): Levelled | undefined {
    const l = this.near(x, z, 60) ? levelTrack(this.p, x, z, o) : undefined;
    if (!l) return undefined;
    this.todo.push(l.apply);
    this.mesh(l.pos, l.idx);
    return l.out;
  }
  proto(name: string, p: Proto) { const id = `creek.${name}`; this.protos.set(id, p); this.todo.push(() => { if (!this.p.protos.has(id)) this.p.proto(id, p); }); return id; }

  light(l: Light) { this.todo.push(() => this.p.light(l)); }
  hasModel(id: string) { return this.p.hasModel(id); }
  model(id: string, x: number, z: number, yaw = 0, y = this.ground(x, z)) { if (!this.p.hasModel(id)) return false; this.todo.push(() => this.p.model(id, { x, y, z, yaw })); return true; }

   
  clearGrass(ring: XZ[]) { this.todo.push(() => this.p.clearGround([ring])); }
  clearCurbs(ring: XZ[]) { this.todo.push(() => clearCurbs(this.M, ring)); }
  mass(ring: XZ[], lo: number, hi: number) { this.todo.push(() => this.p.structure(ring, lo, hi)); }
  walls(reach = 15): Barrier[] { return this.M.F.barriers.filter((b) => b.pts.length > 1 && this.near(b.pts[0][0], b.pts[0][1], 60) && densify(b.pts, 2).some(([x, z]) => this.owns(x, z, reach))); }
  items(reach = 15): Item[] { return this.M.F.items.filter((it) => !it.fixed && this.near(it.x, it.z, 20) && this.owns(it.x, it.z, reach)); }
  remove(...what: (Barrier | Item)[]) {
    for (const w of what) {
      if ('fixed' in w && w.fixed) { if (this.owns(w.x, w.z, 30)) this.todo.push(() => this.gone.push(w)); continue; }
      this.todo.push(() => this.p.take(w, 'drop'));
    }
  }
  move(it: Item, x: number, z: number, o: { y?: number; yaw?: number } = {}) {
    if (it.fixed || it.off) return false;
    const y = o.y ?? this.ground(x, z);
    this.todo.push(() => { this.moved.push(it); this.moves.push([it.id, it.x, it.z, x, y, z, o.yaw ?? it.yaw, -1]); });
    return true;
  }
    gone: Item[] = [];
    moves: Move[] = [];
    moved: Item[] = [];
  get plan(): InfraPlan { return this.p; }
  exits: { run: Run; side: Side; s0: number; s1: number; s2: number; y0: number; y1: number }[] = [];
  later(f: () => void) { this.after.push(f); }
    after: (() => void)[] = [];
  clearWalls(reach = 4, pick: (b: Barrier) => boolean = (b) => b.kind === 'wall' || b.kind === 'curbwall') {
    const out = this.walls(reach).filter((b) => { if (!pick(b)) return false; const d = densify(b.pts, 2); return d.filter(([x, z]) => this.owns(x, z, reach)).length > d.length / 2; });
    this.remove(...out);
    return out;
  }
  clipWalls(where: number | XZ[] | ((x: number, z: number) => boolean) = 15, pick: (b: Barrier) => boolean = (b) => b.kind === 'wall' || b.kind === 'curbwall'): { wall: Barrier; pts: XZ[] }[] {
    const inside = typeof where === 'number' ? (x: number, z: number) => this.owns(x, z, where) : typeof where === 'function' ? where : (x: number, z: number) => inRing(where, x, z);
    const far = typeof where === 'number' ? Math.max(...this.runs.map((r) => r.widest)) + where : 0;
    const out: { wall: Barrier; pts: XZ[] }[] = [];
    for (const b of this.M.F.barriers) {
      if (b.pts.length < 2 || !this.near(b.pts[0][0], b.pts[0][1], 80) || !pick(b)) continue;
      if (far && !b.pts.some((q, i) => !i || this.runs.some((r) => r.locate(q[0], q[1]).d - Math.hypot(q[0] - b.pts[i - 1][0], q[1] - b.pts[i - 1][1]) <= far))) continue;
      const d = densify(b.pts, 0.5), hit = d.slice(1).map((q, i) => inside((q[0] + d[i][0]) / 2, (q[1] + d[i][1]) / 2));
      if (!hit.includes(true)) continue;
      for (let i = 0; i < hit.length;) {
        let j = i;
        while (j < hit.length && hit[j] === hit[i]) j++;
        if (hit[i]) out.push({ wall: b, pts: d.slice(i, j + 1) });
        i = j;
      }
      this.todo.push(() => this.clips.push({ b, inside }));
    }
    return out;
  }
    clips: { b: Barrier; inside: (x: number, z: number) => boolean }[] = [];
  find(id: string): (Barrier | Item)[] {
    const out: (Barrier | Item)[] = [], B = this.M.F.barriers, I = this.M.F.items;
    for (let i = 0; i < B.length; i++) if (B[i].id === id) out.push(B[i]);
    for (let i = 0; i < I.length; i++) if (I[i].id === id) out.push(I[i]);
    return out;
  }
  invented(kind: Kind, x: number, z: number, r = 1.5): Item[] {
    return this.M.F.items.filter((it) => it.inferred && it.kind === kind && Math.hypot(it.x - x, it.z - z) <= r);
  }
  private near(x: number, z: number, m: number) { const b = this.bounds; return x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m; }

   
  removeTrees(x: number, z: number, r = 2) { this.todo.push(() => this.G.fell.push({ x, z, r })); }
  clearTrees(ring: XZ[]) { this.todo.push(() => this.G.fell.push({ ring })); }
  moveTree(x: number, z: number, toX: number, toZ: number, r = 3) { const y = this.ground(toX, toZ); this.todo.push(() => this.G.move.push({ x, z, r, toX, toZ, y })); }
  tree(x: number, z: number, o: TreeOpts = {}) { const y = o.y ?? this.ground(x, z); this.todo.push(() => this.G.trees.push({ x, y, z, species: o.species, height: o.height })); }
  plant(kind: PlantKind, x: number, z: number, o: PlantOpts = {}) {
    const R = rng(hashStr(`${x.toFixed(2)},${z.toFixed(2)}`)), [w, h] = SIZE[kind] ?? [1, 1], W = o.w ?? w;
    const p = { kind, x, y: o.y ?? this.ground(x, z), z, yaw: o.yaw ?? R() * 6.283, sx: W, sy: o.h ?? h, sz: o.d ?? W, seed: R(), tone: o.tone ?? Math.floor(R() * 60), use: o.use };
    this.plants++;
    this.todo.push(() => this.G.plants.push(p));
  }
  copies(list: (Omit<Copy, 'sx' | 'sy' | 'sz' | 'seed' | 'color' | 'paint' | 'yaw' | 'y'> & Partial<Copy> & { scale?: number })[]) {
    const out = list.map((c): Copy => {
      const r = hashStr(`${c.x.toFixed(2)},${c.z.toFixed(2)},${c.kind}`) / 2 ** 32, s = c.scale ?? 1;
      return { kind: c.kind, x: c.x, y: c.y ?? this.ground(c.x, c.z) - 0.02, z: c.z, yaw: c.yaw ?? r * 40, sx: c.sx ?? s, sy: c.sy ?? s, sz: c.sz ?? s, seed: c.seed ?? r, color: c.color ?? 0xffffff, paint: c.paint ?? (c.color === undefined ? 0 : 1) };
    });
    this.plants += out.length;
    this.todo.push(() => { for (const c of out) this.G.copies.push(c); });
  }
  trees(f: (t: TreeEdit) => void, reach = 25) { this.todo.push(() => this.G.edits.push({ b: this.bounds, has: (x, z) => this.owns(x, z, reach), f, ground: (x, z) => this.ground(x, z) })); }
  clearPlants(ring: XZ[]) { this.todo.push(() => this.G.bare.push(ring)); }

  get bridges(): Bridge[] { return (this.found ??= this.findBridges()); }
  bridge(id: string) { return this.bridges.find((b) => b.id === id || b.mates.includes(id)) ?? this.decks(40).find((b) => b.id === id || b.mates.includes(id) || this.streets.get(b)!.some((q) => q.e.road.id === id)); }
  decks(reach = 30): Bridge[] { return (this.others ??= this.findBridges(40)).filter((b) => reach >= 40 || this.streets.get(b)!.some((q) => densify(q.e.line.p, 2).some(([x, z]) => this.owns(x, z, reach)))); }
  private others?: Bridge[];

  private findBridges(beside = 0): Bridge[] {
    const M = this.M, b = this.bounds, all = bridgesOf.get(this.p)?.all ?? [], seen = new Set<Street>(), out: Bridge[] = [];
    for (const { st } of M.L.cover.box(b.minX - beside, b.minZ - beside, b.maxX + beside, b.maxZ + beside)) {
      if (!beside && !seen.has(st) && !st.prof && this.mode === 'lowered' && CARRIED[st.e.road.id.split('#')[0]]) { seen.add(st); const c = this.carried(st); if (c) out.push(c); continue; }
      if (seen.has(st) || !st.prof || !st.e.bridge) continue;
      seen.add(st);
      const infra = all.find((q) => q.st === st || q.mates.some((m) => m.st === st));
      if (infra && infra.st !== st) continue;
      const e = st.e, len = e.line.len;
      let t0 = Infinity, t1 = -1;
      for (let t = 0; t <= len; t += 0.5) {
        const [x, z] = e.line.at(t);
        if (this.runs.some((r) => r.within(x, z, SHORE))) { t0 = Math.min(t0, t); t1 = t; }
      }
      if (beside) {
        if (t1 >= 0 || !densify(e.line.p, 2).some(([x, z]) => this.owns(x, z, beside))) continue;
        t0 = 0; t1 = len;
      } else if (t1 < 0) continue;
      const [cx, cz] = e.line.at((t0 + t1) / 2), lift = e.cls === 'drive' ? ROAD_Y : e.cls === 'rail' ? 0.1 : PATH_Y;
      const deck = (t: number) => M.L.deck(st, clamp(t, 0, len)) + lift;
      const br: Bridge = {
        id: e.road.id.split('#')[0], cls: e.cls, len, over: [t0, t1], s: this.nearest(cx, cz).locate(cx, cz).s,
        half: infra ? [infra.sides[0].w, infra.sides[1].w] : [e.hw + sideW(st.side[0]), e.hw + sideW(st.side[1])],
        outer: infra ? [infra.sides[0].out, infra.sides[1].out] : [e.hw + sideW(st.side[0]), e.hw + sideW(st.side[1])],
        mates: infra ? infra.mates.map((m) => m.st.e.road.id.split('#')[0]) : [],
        kerb: st.side[0].curb ? CURB_H : 0, depth: infra?.depth ?? 0.4, infra, claimed: false, deck,
        rails: infra ? [infra.sides[0].runs, infra.sides[1].runs] : [[[0, len]], [[0, len]]],
        at: (t, o = 0, up = 0) => { const [x, z] = infra ? infra.A.xz(t, o) : e.line.pt(t, o); return [x, deck(t) + up, z]; },
        claim: (o = {}) => {
          if (!br.claimed) { br.claimed = true; this.todo.push(() => this.unbuild(st, infra)); }
          if (o.guards === false) this.todo.push(() => { for (const q of this.streets.get(br)!) (q.gaps ??= []).push([-1, q.e.line.len + 1, -1], [-1, q.e.line.len + 1, 1]); });
          return br;
        },
        remove: () => {
          const all = this.streets.get(br)!;
          if (all.some((q) => q.e.cls !== 'walk')) return false;
          br.claim({ guards: false });
          if (!br.removed) { br.removed = true; this.todo.push(() => { for (const q of all) dropDeck(M, q); }); }
          return true;
        },
      };
      const disc = DISCS[br.id];
      if (disc) {
        br.disc = disc;
        br.openDisc = () => {
          br.claim({ guards: false });
          const [cx, cz] = disc.at, ring = Array.from({ length: 48 }, (_, i): XZ => [cx + Math.cos((i / 48) * 6.2832) * disc.r, cz + Math.sin((i / 48) * 6.2832) * disc.r]);
          const t = e.line.project(cx, cz)[0], [, , dx, dz] = e.line.at(t), y = deck(t);
          this.platform(ring, (x, z) => deck(t + (x - cx) * dx + (z - cz) * dz));
          const a = Math.asin(Math.min(0.95, disc.walk / 2 / disc.r)), th = Math.atan2(dz, dx);
          return [-1, 1].map((g) => Array.from({ length: 17 }, (_, i): V3 => { const q = th + g * lerp(a, Math.PI - a, i / 16); return [cx + Math.cos(q) * disc.r, y, cz + Math.sin(q) * disc.r]; })) as [V3[], V3[]];
        };
      }
      this.streets.set(br, [st, ...(infra?.mates.map((m) => m.st) ?? [])]);
      out.push(br);
    }
    return out.sort((p, q) => p.s - q.s);
  }
  private carried(st: Street): Bridge | undefined {
    const M = this.M, e = st.e, L = e.line, id = e.road.id.split('#')[0], over = (t: number, j: number) => {
      const [x, z] = L.pt(t);
      return this.runs.some((r) => r.within(x, z, j));
    };
    const span = (j: number): [number, number] => { let a = Infinity, b = -1; for (let t = 0; t <= L.len; t += 0.25) if (over(t, j)) { a = Math.min(a, t); b = t; } return [a, b]; };
    const [w0, w1] = span(SHORE), [r0, r1] = span(RIM);
    if (w1 < 0) return undefined;
    const t0 = Math.max(0, r0 - 1), len = Math.min(L.len, r1 + 1) - t0, mid = (w0 + w1) / 2, [cx, cz] = L.pt(mid), lift = e.cls === 'drive' ? ROAD_Y : PATH_Y;
    const mates = M.L.streets.filter((q) => CARRIED[id].includes(q.e.road.id.split('#')[0]) && q.e.line.project(cx, cz)[1] < 12);
    const outer: [number, number] = [e.hw + sideW(st.side[0]), e.hw + sideW(st.side[1])];
    for (const q of mates) { const o = L.project(...q.e.line.pt(q.e.line.project(cx, cz)[0]))[2], k = o > 0 ? 1 : 0; outer[k] = Math.max(outer[k], Math.abs(o) + q.e.hw); }
    const deck = (t: number) => M.t.at(...L.pt(t0 + clamp(t, 0, len))) + lift;
    const br: Bridge = {
      id, cls: e.cls, len, over: [w0 - t0, w1 - t0], s: this.nearest(cx, cz).locate(cx, cz).s,
      half: [e.hw + sideW(st.side[0]), e.hw + sideW(st.side[1])], outer, mates: mates.map((q) => q.e.road.id.split('#')[0]),
      kerb: st.side[0].curb ? CURB_H : 0, depth: 0.6, claimed: false, carried: true, deck, rails: [[[0, len]], [[0, len]]],
      at: (t, o = 0, up = 0) => { const [x, z] = L.pt(t0 + t, o); return [x, M.t.at(x, z) + lift + up, z]; },
      claim: () => { br.claimed = true; return br; },
      remove: () => false,
    };
    this.streets.set(br, [st, ...mates]);
    return br;
  }
  private unbuild(st: Street, b?: InfraBridge) {
    const p = this.p;
    p.took.deck.add(st);
    if (!b) return;
    const [x, z] = b.A.xz(b.len / 2), jobs = p.jobs.get(p.key(x, z));
    const i = jobs?.findIndex((j) => j.part === 'bridges' && j.x === x && j.z === z) ?? -1;
    if (i >= 0) jobs!.splice(i, 1);
    const mine = new Set(b.solids.map((w) => `${(w.a[0] + w.b[0]) / 2},${(w.a[1] + w.b[1]) / 2}`));
    for (let k = p.bodies.length - 1; k >= 0; k--) { const q = p.bodies[k]; if (q.kind === 'bridge' && mine.has(`${q.x},${q.z}`)) p.bodies.splice(k, 1); }
  }
}

interface Way { x: number; z: number; dx: number; dz: number; l: number; q: number; r: number }
const WAYPAD = 4, WAYCELL = 8, ways = new WeakMap<Model, Map<number, Way[]>>();
function waysAt(M: Model, x: number, z: number) {
  let cells = ways.get(M);
  if (!cells) ways.set(M, (cells = new Map()));
  const i = Math.floor(x / WAYCELL), j = Math.floor(z / WAYCELL), key = cellKey(i, j);
  let l = cells.get(key);
  if (l) return l;
  cells.set(key, (l = []));
  const x0 = i * WAYCELL, z0 = j * WAYCELL;
  for (const { e, k } of M.g.segs.box(x0 - 14, z0 - 14, x0 + WAYCELL + 14, z0 + WAYCELL + 14)) {
    if (e.hidden) continue;
    const st = M.L.streets[e.i], L = e.line, q = e.hw + sideW(st.side[0]), r = e.hw + sideW(st.side[1]), m = Math.min(14, Math.max(q, r) + WAYPAD);
    const [ax, az] = L.p[k], [bx, bz] = L.p[k + 1], len = L.s[k + 1] - L.s[k] || 1e-9;
    if (Math.max(ax, bx) < x0 - m || Math.min(ax, bx) > x0 + WAYCELL + m || Math.max(az, bz) < z0 - m || Math.min(az, bz) > z0 + WAYCELL + m) continue;
    l.push({ x: ax, z: az, dx: (bx - ax) / len, dz: (bz - az) / len, l: len, q, r });
  }
  return l;
}

const GAP = 20, gaps = new WeakMap<Model, Map<number, Way[]>>();
function gapsAt(M: Model, x: number, z: number) {
  let cells = gaps.get(M);
  if (!cells) gaps.set(M, (cells = new Map()));
  const i = Math.floor(x / WAYCELL), j = Math.floor(z / WAYCELL), key = cellKey(i, j);
  let l = cells.get(key);
  if (l) return l;
  cells.set(key, (l = []));
  const x0 = i * WAYCELL, z0 = j * WAYCELL, far = GAP + 12;
  for (const { e, k } of M.g.segs.box(x0 - far, z0 - far, x0 + WAYCELL + far, z0 + WAYCELL + far)) {
    if (e.hidden || e.bridge) continue;
    const L = e.line, m = GAP + e.hw, [ax, az] = L.p[k], [bx, bz] = L.p[k + 1], len = L.s[k + 1] - L.s[k] || 1e-9;
    if (Math.max(ax, bx) < x0 - m || Math.min(ax, bx) > x0 + WAYCELL + m || Math.max(az, bz) < z0 - m || Math.min(az, bz) > z0 + WAYCELL + m) continue;
    l.push({ x: ax, z: az, dx: (bx - ax) / len, dz: (bz - az) / len, l: len, q: e.hw, r: e.hw });
  }
  return l;
}

const SIZE: Record<string, [number, number]> = { shrub: [1.3, 1], hedge: [1, 1.1], flowers: [1.2, 0.55], grasses: [1, 0.8], prairie: [1.4, 1.1], cover: [1.6, 0.25], tuft: [0.6, 0.4] };
