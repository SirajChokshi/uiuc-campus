import { afterPlanning } from '../../hillclimb/mem-wsub.ts';
import type { Bounds, Entrance, XZ } from '../../../../core/data.ts';
import { triangulate } from '../../areas.ts';
import { B_HARD } from '../../build-roads.ts';
import type { Item } from '../../props.ts';
import { L as SURFACE } from '../../surfaces.ts';
import { gravelBed, pours, sump, wallSide } from './containment.ts';
import { Grid, area, bbox, cellKey, clipHalf, dist, edgeDist, hashStr, inPoly, push, rng, segDist } from '../../util.ts';
import type { V } from '../kit.ts';
import type { InfraPlan } from '../plan.ts';
import type { SiteBuilding } from '../types.ts';
import { roundOf } from './geo.ts';
import { BATTERY_Y, battery, batteryHeader, batteryPitch, bullet, bundWall, coolingTower, generator, linesFor, pumpSkid, rack, steamMain, switchgear, tank, type End, type Rack } from './plant.ts';
import { C, Rig, TAU, fin, wire, type Fin } from './rig.ts';
import { outlet, storageTank, sweepOf, type Shell } from './tanks.ts';
import * as Y from './yard.ts';

export const along = (dx: number, dz: number) => Math.atan2(-dz, dx);
export const toward = (nx: number, nz: number) => Math.atan2(nx, nz);
export const toWorld = (x: number, z: number, yaw: number, u: number, v: number): XZ => { const c = Math.cos(yaw), s = Math.sin(yaw); return [x + u * c + v * s, z - u * s + v * c]; };

interface Foot { x: number; z: number; c: number; s: number; hw: number; hd: number }
interface Door { e: Entrance; nx: number; nz: number; reach: number; half: number }
export interface Placed { kind: string; x: number; z: number; y: number; w: number; d: number; yaw: number; site: string }
export interface Plume { x: number; y: number; z: number; r: number }
export interface Opts {
    clear?: boolean;
    parking?: boolean;
    gap?: number;
    tight?: boolean;
}
export interface RackOpts extends Partial<Rack>, Opts { hot?: boolean; h?: number;   checked?: boolean; seed?: number }

const put = (g: Map<number, [number, number, number][]>, q: [number, number, number]) => push(g, cellKey(Math.floor(q[0] / 32), Math.floor(q[1] / 32)), q);
function treeNear(g: Map<number, [number, number, number][]>, x: number, z: number, r: number, crown: number) {
  const m = r + 1.5 + crown * 14;
  for (let i = Math.floor((x - m) / 32); i <= Math.floor((x + m) / 32); i++) for (let j = Math.floor((z - m) / 32); j <= Math.floor((z + m) / 32); j++) { const c = g.get(cellKey(i, j)); if (c) for (const t of c) if (Math.hypot(t[0] - x, t[1] - z) < r + Math.max(1.5, t[2] * crown)) return true; }
  return false;
}
const isBay = (e: Entrance) => e.door === 'overhead' || /garage|loading|dock|vehicle/.test(e.kind ?? '');
const KEEP_OFF = /pitch|track|plaza|garden|wood|water|construction/;

export const layouts = new WeakMap<InfraPlan, Layout>();
afterPlanning<InfraPlan>((p) => layouts.get(p)?.forget());

export class Layout {
  p: InfraPlan;
  placed: Placed[] = [];
  plumes: Plume[] = [];
  covered: { id: string; x: number; z: number }[] = [];
  missed: string[] = [];
  site = '';
  private doors = new Grid<Door>(32);
  private waiting = new Map<number, Entrance[]>();
  private done = new Set<number>();
  private ignored: XZ[] = [];
  private trees = new Map<number, [number, number, number][]>();
  private items = new Grid<Item>(16);
  private fences = new Grid<[XZ, XZ]>(16);
  private wiresOver = new Grid<[XZ, XZ]>(32);
  private feet = new Grid<Foot>(16);
  private off: { poly: XZ[][]; b: Bounds }[] = [];

  constructor(p: InfraPlan) {
    this.p = p;
    const M = p.M;
    for (const b of M.input.buildings) if (b.entrances?.length) for (const e of b.entrances) if (e?.at) push(this.waiting, cellKey(Math.floor(e.at[0] / 64), Math.floor(e.at[1] / 64)), e);
    for (const q of M.input.props) {
      if (!q?.at) continue;
      if (q.kind === 'tree') put(this.trees, [q.at[0], q.at[1], Math.min(14, q.radius ?? 4)]);
      else if (q.kind === 'power_line' && q.points) for (let i = 1; i < q.points.length; i++) this.seg(this.wiresOver, q.points[i - 1], q.points[i], 6);
      else if (q.kind === 'power_pylon') this.keep([[q.at[0] - 9, q.at[1] - 9], [q.at[0] + 9, q.at[1] - 9], [q.at[0] + 9, q.at[1] + 9], [q.at[0] - 9, q.at[1] + 9]]);
    }
    for (const it of M.F.items) if (!it.off) this.items.add(it, it.x, it.z);
    for (const b of M.F.barriers) if (!b.off && !p.took.cleared.has(b)) for (let i = 1; i < b.pts.length; i++) this.seg(this.fences, b.pts[i - 1], b.pts[i], 1.5);
    for (const s of M.F.poles) this.items.add({ id: '', kind: 'asset', x: s.x, y: 0, z: s.z, yaw: 0, inferred: false, fixed: true }, s.x, s.z);
    for (const c of p.bodies) {
      const r = c.type === 'box' ? Math.max(c.w, c.d) / 2 : c.type === 'post' ? c.r : 4;
      this.take(c.x, c.z, c.type === 'box' ? c.w : r * 2, c.type === 'box' ? c.d : r * 2, c.type === 'box' ? c.yaw : 0);
    }
  }
  forget() {
    this.doors = new Grid(32); this.waiting = new Map(); this.done = new Set(); this.ignored = []; this.trees = new Map();
    this.items = new Grid(16); this.fences = new Grid(16); this.wiresOver = new Grid(32); this.feet = new Grid(16); this.off = [];
  }
  private seg(g: Grid<[XZ, XZ]>, a: XZ, b: XZ, pad: number) { g.add([a, b], Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad, Math.max(a[0], b[0]) + pad, Math.max(a[1], b[1]) + pad); }
  door(e: Entrance) {
    if (!e?.at || this.ignored.some((q) => dist(q, e.at) < 0.5)) return;
    const yaw = Number.isFinite(e.yaw) ? e.yaw : NaN, bay = isBay(e), reach = bay ? 12 : 4.5, half = bay ? (e.width ?? 3.5) / 2 + 1.2 : (e.width ?? 1.8) / 2 + 1;
    const d: Door = { e, nx: -Math.sin(yaw), nz: -Math.cos(yaw), reach: Number.isNaN(yaw) ? 0 : reach, half };
    const [x, z] = e.at, tx = Number.isNaN(yaw) ? x : x + d.nx * reach, tz = Number.isNaN(yaw) ? z : z + d.nz * reach, m = Math.max(4.5, half + 2);
    this.doors.add(d, Math.min(x, tx) - m, Math.min(z, tz) - m, Math.max(x, tx) + m, Math.max(z, tz) + m);
  }
  nearDoor(x: number, z: number, r = 0, tight = false) {
    const i = Math.floor(x / 64), j = Math.floor(z / 64);
    if (!this.done.has(cellKey(i, j))) {
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = cellKey(i + a, j + b); this.waiting.get(k)?.forEach((e) => this.door(e)); this.waiting.delete(k); }
      this.done.add(cellKey(i, j));
    }
    return this.doors.at(x, z).some((d) => {
      const dx = x - d.e.at[0], dz = z - d.e.at[1];
      if (dx * dx + dz * dz < ((tight ? 2.5 : 3.2) + r) ** 2) return true;
      if (!d.reach || (tight && d.reach < 10)) return false;
      const u = dx * d.nx + dz * d.nz, v = -dx * d.nz + dz * d.nx;
      return u > -1 && u < d.reach + r && Math.abs(v) < d.half + r;
    });
  }
  keep(ring: XZ[]) { this.off.push({ poly: [ring], b: bbox(ring) }); }
  rect(x0: number, z0: number, x1: number, z1: number) { this.keep([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]); }
  kept(x: number, z: number) { return this.off.some((q) => x > q.b.minX && x < q.b.maxX && z > q.b.minZ && z < q.b.maxZ && inPoly(q.poly, x, z)); }

  take(x: number, z: number, w: number, d: number, yaw: number) {
    const f: Foot = { x, z, c: Math.cos(yaw), s: Math.sin(yaw), hw: w / 2, hd: d / 2 }, r = Math.hypot(w, d) / 2 + 2;
    this.feet.add(f, x - r, z - r, x + r, z + r);
  }
  taken(x: number, z: number, m = 0) {
    return this.feet.at(x, z).some((f) => { const dx = x - f.x, dz = z - f.z; return Math.abs(dx * f.c - dz * f.s) < f.hw + m && Math.abs(dx * f.s + dz * f.c) < f.hd + m; });
  }
  wall(x: number, z: number, m: number) {
    for (const b of this.p.M.F.bld.near(x, z, m)) {
      if (x < b.b.minX - m || x > b.b.maxX + m || z < b.b.minZ - m || z > b.b.maxZ + m) continue;
      if (inPoly(b.p, x, z) || (m > 0 && edgeDist(b.p, x, z) < m)) return true;
    }
    return false;
  }
  overhead(x: number, z: number) { return this.wiresOver.at(x, z).some(([a, b]) => segDist(x, z, a, b) < 6); }

  open(x: number, z: number, r = 0.5, o: Opts = {}, tall = false) {
    const { p } = this, M = p.M, B = M.input.bounds, g = o.gap ?? 1;
    if (x < B.minX + 3 || x > B.maxX - 3 || z < B.minZ + 3 || z > B.maxZ - 3) return false;
    if (this.taken(x, z, Math.min(1.5, r + 0.5)) || this.kept(x, z) || this.wall(x, z, r + g * 0.3)) return false;
    if (this.nearDoor(x, z, r, o.tight)) return false;
    if (M.L.onRoad(x, z, r + g + 0.3) || M.L.band(x, z) || p.claimed(x, z)) return false;
    for (const h of M.g.near(x, z, r + 16, (e) => !e.hidden)) if (h.d < h.e.hw + r + (h.e.cls === 'rail' ? 5 : h.e.cls === 'walk' ? 0.8 : g + 0.3)) return false;
    const zn = M.zones.at(x, z);
    if (zn && (zn.water || zn.patch || KEEP_OFF.test(zn.a.kind) || (!o.parking && zn.a.kind === 'parking') || zn.a.landmark || zn.a.tags?.leisure)) return false;
    if (treeNear(this.trees, x, z, r, tall ? 0.9 : 0.4)) return false;
    if (this.fences.at(x, z).some(([a, b]) => segDist(x, z, a, b) < Math.min(1.5, r + 0.4))) return false;
    if (tall && this.overhead(x, z)) return false;
    if (this.items.some(x, z, r + 1.2, (i) => Math.hypot(i.x - x, i.z - z) < r + 1.2 && !(o.clear && i.inferred && !i.fixed && !p.took.hidden.has(i)))) return false;
    return true;
  }

  fits(x: number, z: number, w: number, d: number, yaw: number, o: Opts = {}, tall = false): number | null {
    const nu = Math.max(1, Math.ceil(w / 3)), nv = Math.max(1, Math.ceil(d / 3)), r = Math.min(1.2, Math.max(w / nu, d / nv) / 2.5);
    if (!this.open(x, z, r, o, tall)) return null;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const [a, b] = toWorld(x, z, yaw, (i / nu - 0.5) * (w - r), (j / nv - 0.5) * (d - r));
      if (!this.open(a, b, r, o, tall)) return null;
      const g = this.p.ground(a, b); lo = Math.min(lo, g); hi = Math.max(hi, g);
    }
    return hi - lo > 0.6 + Math.max(w, d) * 0.04 ? null : (lo + hi) / 2;
  }

  put(kind: string, x: number, y: number, z: number, yaw: number, w: number, d: number, draw: (R: Rig, rnd: () => number) => void, o: { solid?: number; roof?: boolean; ao?: number } = {}) {
    const seed = hashStr(`${kind}${Math.round(x * 10)},${Math.round(z * 10)},${Math.round(y * 10)}`);
    this.placed.push({ kind, x, y, z, w, d, yaw, site: this.site });
    this.p.add(x, z, (s) => {
      const R = new Rig(s, x, y, z, yaw);
      if (o.ao !== undefined) R.ao = o.ao;
      draw(R, rng(seed));
      R.done();
    });
    if (o.roof) return;
    this.take(x, z, w, d, yaw);
    this.unpark(x, z, w, d, yaw, 3.2);
    this.p.hold(x, z, Math.min(w, d) / 2);
    for (const it of this.items.near(x, z, Math.hypot(w, d) / 2 + 1.5)) {
      if (!it.inferred || it.fixed || this.p.took.hidden.has(it)) continue;
      const c = Math.cos(yaw), s = Math.sin(yaw), dx = it.x - x, dz = it.z - z;
      if (Math.abs(dx * c - dz * s) < w / 2 + 1.2 && Math.abs(dx * s + dz * c) < d / 2 + 1.2) this.p.take(it, 'drop');
    }
    const zn = this.p.M.zones.at(x, z);
    if (!zn || !zn.hard) this.p.clearGround([rectOf(x, z, w + 1, d + 1, yaw)]);
    if (o.solid) this.p.box(x, y - 0.5, z, w * 0.9, o.solid + 0.5, d * 0.9, yaw);
  }
  unpark(x: number, z: number, w: number, d: number, yaw: number, m = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const out = (q: { x: number; z: number }) => { const dx = q.x - x, dz = q.z - z; return Math.abs(dx * c - dz * s) > w / 2 + m || Math.abs(dx * s + dz * c) > d / 2 + m; };
    for (const zn of this.p.M.zones.grid.near(x, z, Math.hypot(w, d) / 2 + m)) if (zn.a.kind === 'parking') {
      const grid = this.p.M.F.stalls(zn), painted = this.p.M.F.painted(zn);
      zn.stalls = grid.filter(out);
      zn.painted = painted === grid ? zn.stalls : painted.filter(out);
    }
  }
  reserve(x0: number, z0: number, x1: number, z1: number) { this.unpark((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0); }
  post(x: number, z: number, r: number, h: number) { this.p.post(x, this.p.ground(x, z) - 0.5, z, r, h + 0.5); }

  near(x: number, z: number, w: number, d: number, yaw: number, reach = 8, o: Opts = {}, tall = false): [number, number, number] | null {
    for (let r = 0; r <= reach; r += 2) {
      const n = r ? Math.ceil((r * TAU) / 3) : 1;
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, y = this.fits(X, Z, w, d, yaw, o, tall); if (y !== null) return [X, y, Z]; }
    }
    return null;
  }

  battery(x: number, z: number, yaw: number, n: number, via: XZ[], end: 'open' | 'drop', c?: number) {
    const y = this.p.ground(x, z), w = n * batteryPitch(3) + 1.6;
    this.put('battery', x, y, z, yaw, w, 11.6, (R) => battery(R, n, 3, c, true), { solid: 8 });
    const a = toWorld(x, z, yaw, w / 2 + 0.4, batteryHeader(3));
    this.pipeRun([a, ...via], 0.21, y + BATTERY_Y - this.p.ground(a[0], a[1]), 1, C.grey, ['open', end]);
  }
   
  add(kind: Kind, x: number, z: number, yaw: number, n?: number, o: Opts & { reach?: number; tint?: number } = {}): boolean {
    const it: Entry = CATALOGUE[kind], k = n ?? it.n, [w, d] = it.size(k);
    const s = this.near(x, z, w, d, yaw, o.reach ?? 0, o, !!it.tall || it.h > 3.4);
    if (!s) { this.missed.push(`${kind}@${x},${z}`); return false; }
    this.stand(kind, s[0], s[1], s[2], yaw, k, o.tint);
    return true;
  }
  cluster(list: [Kind, number, number, number, number?, number?][], o: Opts = {}) {
    const ok = list.flatMap(([kind, x, z, yaw, n, tint]) => {
      const it: Entry = CATALOGUE[kind], k = n ?? it.n, [w, d] = it.size(k), y = this.fits(x, z, w - 0.3, d - 0.3, yaw, o, !!it.tall);
      if (y === null) { this.missed.push(`${kind}@${x},${z}`); return []; }
      return [{ kind, x, y, z, yaw, k, tint }];
    });
    for (const q of ok) this.stand(q.kind, q.x, q.y, q.z, q.yaw, q.k, q.tint);
  }
  stand(kind: Kind, x: number, y: number, z: number, yaw: number, n: number, tint?: number) {
    const it: Entry = CATALOGUE[kind], [w, d] = it.size(n);
    this.put(kind, x, y, z, yaw, w, d, (R, rnd) => it.draw(R, n, rnd, tint), { solid: it.round || it.parts ? 0 : it.h });
    if (it.round) this.p.post(x, y - 0.5, z, it.round(n), it.h + 0.5);
    for (const [u, v, r] of it.parts?.(n) ?? []) { const [a, b] = toWorld(x, z, yaw, u, v); this.post(a, b, r, it.h); }
    if (kind === 'mast') { const [a, b] = toWorld(x, z, yaw, 0, 5); this.p.light({ x: a, y: y + n - 1.5, z: b, color: 0xffe0b0, power: 16, range: 40 }); }
    if (kind === 'loadrack') this.p.light({ x, y: y + 5.2, z, color: 0xfff0d8, power: 6, range: 18 });
    if (kind === 'cooling') for (let i = 0; i < n; i++) { const [a, b] = toWorld(x, z, yaw, (i - (n - 1) / 2) * CELL, 0); this.plumes.push({ x: a, y: y + CELL * 1.3 + 1, z: b, r: CELL * 0.3 }); }
  }

  rack(pts: number[][], o: RackOpts = {}) {
    const w = o.w ?? 3.6, tiers = o.tiers ?? 2, ends: [End, End] = o.ends ?? ['wall', 'drop'], h0 = o.h ?? 5.4;
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const y = pts.reduce((s, p) => s + this.p.ground(p[0], p[1]), 0) / pts.length;
    let h = h0;
    const path: V[] = pts.map((p) => { h = p[2] ?? h; return [p[0] - cx, h, p[1] - cz]; });
    const bents: [number, number][] = [], legOpts: Opts = { gap: 0.4, tight: true, parking: true, clear: true, ...o };
    const free = (u: number, v: number, r = 0.3) => this.open(u, v, r, legOpts);
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.1) continue;
      total += len;
      const dx = (bx - ax) / len, dz = (bz - az) / len, at = (t: number, s = 0): XZ => [ax + dx * t - dz * s, az + dz * t + dx * s];
      if (o.checked) for (let t = i === 0 && ends[0] === 'wall' ? w / 2 + 0.5 : 1; t < len - (i === pts.length - 2 && ends[1] === 'wall' ? w / 2 + 0.5 : 1); t += 1.5) {
        const [u, v] = at(t);
        if (this.wall(u, v, w / 2) || this.kept(u, v) || this.overhead(u, v) || treeNear(this.trees, u, v, w / 2, 0.9) || this.p.M.g.near(u, v, 14, (e) => e.cls === 'rail' || !!e.bridge || (e.cls === 'drive' && e.rank >= 3)).some((q) => q.d < q.e.hw + 8)) return false;
      }
      const margin = (inner: boolean) => (inner ? w / 2 + 1.2 : 1.2);
      const first = margin(i > 0 || ends[0] === 'drop'), last = len - margin(i < pts.length - 2 || ends[1] === 'drop');
      const ok = (t: number) => [at(t, -w / 2), at(t, w / 2)].every(([u, v]) => free(u, v));
      const mine: number[] = [];
      if (last - first > 1.5) {
        const n = Math.max(1, Math.round((last - first) / 6.5));
        for (let k = 0; k <= n; k++) {
          const want = first + ((last - first) * k) / n;
          const t = [0, 1, -1, 2, -2, 3, -3].map((d) => want + d).find((q) => q > first - 0.5 && q < last + 0.5 && (!mine.length || q > mine[mine.length - 1] + 2.5) && ok(q));
          if (t !== undefined) mine.push(t);
        }
      }
      if (o.checked) {
        const stops = [0, ...mine, len];
        if (stops.some((q, k) => k && q - stops[k - 1] > 14)) return false;
      }
      for (const t of mine) bents.push([i, t]);
    }
    if (o.checked) for (const e of [0, 1]) if (ends[e] === 'drop') {
      const [ax, az] = pts[e ? pts.length - 1 : 0], [bx, bz] = pts[e ? pts.length - 2 : 1], len = Math.hypot(bx - ax, bz - az);
      for (const s of [-0.5, 0, 0.5]) for (const t of [0, 1.6]) if (!free(ax + ((bx - ax) * t) / len - ((bz - az) / len) * s * w, az + ((bz - az) * t) / len + ((bx - ax) / len) * s * w, 0.5)) return false;
    }
    const lines = o.lines ?? linesFor(w, tiers, rng(o.seed ?? hashStr(`rack${Math.round(cx)}${Math.round(cz)}`)), o.hot ?? true);
    const spec: Rack = { path, w, tiers, lines, bents, frame: o.frame, loop: o.loop, ends };
    this.put('rack', cx, y, cz, 0, total, w, (R) => rack(R, spec), { roof: true });
    for (const [i, t] of bents) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
      for (const s of [-w / 2, w / 2]) { const u = ax + dx * t - dz * s, v = az + dz * t + dx * s; this.post(u, v, 0.28, h0); this.take(u, v, 0.6, 0.6, 0); this.unpark(u, v, 0.6, 0.6, 0, 3); }
    }
    for (const e of [0, 1]) if (ends[e] === 'drop') {
      const [ax, az] = pts[e ? pts.length - 1 : 0], [bx, bz] = pts[e ? pts.length - 2 : 1], len = Math.hypot(bx - ax, bz - az), back = (tiers - 1) * 1.5, m = back / 2;
      const u = ax + ((bx - ax) * m) / len, v = az + ((bz - az) * m) / len, yaw = along(bx - ax, bz - az);
      this.p.box(u, y - 1, v, back + 1.2, 6, w, yaw); this.take(u, v, back + 1.6, w + 0.6, yaw);
    }
    return true;
  }

  pipeRun(pts: XZ[], r = 0.25, y = 0.9, count = 2, f: Fin = C.grey, ends: ['open' | 'drop', 'open' | 'drop'] = ['open', 'open'], jump?: [number, number, number]) {
    if (pts.length < 2) return;
    const dense: XZ[] = [pts[0]];
    const mark = [0];
    for (let i = 1; i < pts.length; i++) {
      const l = dist(pts[i - 1], pts[i]), n = Math.max(1, Math.ceil(l / 8));
      for (let k = 1; k <= n; k++) dense.push([pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * k) / n, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * k) / n]);
      mark.push(mark[i - 1] + l);
    }
    const [x, z] = dense[Math.floor(dense.length / 2)], g = this.p.ground(x, z);
    const loc = pts.map(([u, v]) => [u - x, v - z]);
    const offs = (o: number): V[] => loc.map((q, i) => {
      const a = loc[Math.max(0, i - 1)], b = loc[Math.min(loc.length - 1, i + 1)], c: number[] = [0, 0];
      for (const [s, t] of [[a, q], [q, b]]) { const l = Math.hypot(t[0] - s[0], t[1] - s[1]); if (l > 0) { c[0] -= (t[1] - s[1]) / l; c[1] += (t[0] - s[0]) / l; } }
      const l2 = c[0] ** 2 + c[1] ** 2 || 1, k = (i === 0 || i === loc.length - 1 ? 1 : 2) / l2;
      return [q[0] + c[0] * o * k, this.p.ground(pts[i][0], pts[i][1]) - g + y, q[1] + c[1] * o * k];
    });
    const gapW = r * 2 + 0.35, width = gapW * count;
    const heightAt = (s: number, base: number) => (jump && s > jump[0] && s < jump[1] ? base + jump[2] : base);
    const route = (o: number): V[] => {
      const P = offs(o), out: V[] = [P[0]];
      for (let i = 1; i < P.length; i++) {
        const l = mark[i] - mark[i - 1], cuts: [number, number][] = [], n = Math.ceil(l / 8);
        for (let k = 1; k < n; k++) cuts.push([(l * k) / n, 0]);
        if (jump) for (const [s, side] of [[jump[0], 1], [jump[1], -1]]) { const t = s - mark[i - 1]; if (t > 0 && t < l) { for (let c = cuts.length - 1; c >= 0; c--) if (Math.abs(cuts[c][0] - t) < 2) cuts.splice(c, 1); cuts.push(...(side > 0 ? [[t, -1], [t, 1]] as [number, number][] : [[t, 1], [t, -1]] as [number, number][])); } }
        cuts.sort((a, b) => a[0] - b[0]);
        for (const [t, mode] of cuts) {
          const wx = pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * t) / l, wz = pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * t) / l, base = this.p.ground(wx, wz) - g + y;
          out.push([P[i - 1][0] + ((P[i][0] - P[i - 1][0]) * t) / l, mode > 0 ? base + jump![2] : mode < 0 ? base : heightAt(mark[i - 1] + t, base), P[i - 1][2] + ((P[i][2] - P[i - 1][2]) * t) / l]);
        }
        out.push(P[i]);
      }
      if (ends[0] === 'drop') out.unshift([out[0][0], out[0][1] - y - 0.6, out[0][2]]);
      if (ends[1] === 'drop') { const e = out[out.length - 1]; out.push([e[0], e[1] - y - 0.6, e[2]]); }
      return out;
    };
    const routes = Array.from({ length: count }, (_, i) => route((i - (count - 1) / 2) * gapW)), sleepers: [number, number, number, number][] = [];
    for (let i = 1; i < pts.length; i++) {
      const A = pts[i - 1], B = pts[i], l = mark[i] - mark[i - 1], yaw = toward(B[0] - A[0], B[1] - A[1]);
      for (let t = 1.5; t < l - 1; t += 4.5) {
        if (jump && mark[i - 1] + t > jump[0] - 0.6 && mark[i - 1] + t < jump[1] + 0.6) continue;
        const u = A[0] + ((B[0] - A[0]) * t) / l, v = A[1] + ((B[1] - A[1]) * t) / l;
        sleepers.push([u - x, this.p.ground(u, v) - g, v - z, yaw]);
      }
    }
    this.put('pipes', x, g, z, 0, width, width, (R) => {
      for (const path of routes) {
        R.pipe(R.big(f), path, r, 12, r * 2);
        for (let k = 0; k < path.length - 1; k++) {
          const A = path[k], B = path[k + 1], l = Math.hypot(B[0] - A[0], B[2] - A[2]);
          if (l < 3) continue;
          const S = R.part(A[0], 0, A[2]), a: V = [0, A[1], 0], d: V = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], m = (t: number): V => [(d[0] * t) / l, a[1] + (d[1] * t) / l, (d[2] * t) / l];
          if (f === C.jacket) S.bands([m(0.6), m(l - 0.6)], r); else if (k % 2) S.flange(m(l / 2), d, r, C.frame);
        }
      }
      for (const [u, h, v, yaw] of sleepers) { const S = R.at(u, h, v, yaw); S.box(S.mid(C.concrete), 0, -0.5, 0, width + 0.4, y - r + 0.45, 0.4); S.box(S.mid(C.frame), 0, y - r - 0.06, 0, width + 0.2, 0.1, 0.25, true); }
    }, { roof: true });
    for (let i = 1; i < dense.length; i++) {
      const A = dense[i - 1], B = dense[i], l = dist(A, B), m: XZ = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], yaw = along(B[0] - A[0], B[1] - A[1]);
      this.p.box(m[0], Math.min(this.p.ground(...A), this.p.ground(...B)) - 0.5, m[1], l, y + r + 0.8, width, yaw);
      this.take(m[0], m[1], l, width, yaw);
    }
  }

  fence(pts: XZ[], h = 2.4, o: Opts & { barbs?: boolean; c?: number } = {}) {
    for (let i = 1; i < pts.length; i++) {
      const A = pts[i - 1], B = pts[i], len = dist(A, B), n = Math.ceil(len / 3);
      if (len < 1) continue;
      const at = (t: number): XZ => [A[0] + ((B[0] - A[0]) * t) / len, A[1] + ((B[1] - A[1]) * t) / len];
      let run: XZ[] = [];
      const flush = () => { if (run.length >= 3) this.fenceRun(run, h, o.barbs ?? true, o.c ?? 0x9da2a4); run = []; };
      for (let k = 0; k < n; k++) {
        const p0 = at((len * k) / n), p1 = at((len * (k + 1)) / n), m = at((len * (k + 0.5)) / n);
        const ok = [p0, m, p1].every(([u, v]) => this.fenceable(u, v, o));
        if (ok) { if (!run.length) run.push(p0); run.push(p1); if (run.length > 14) { flush(); run = [p1]; } } else flush();
      }
      flush();
    }
  }
  private fenceable(x: number, z: number, o: Opts) {
    const M = this.p.M;
    if (this.taken(x, z, 0.3) || this.kept(x, z) || this.wall(x, z, 0.4) || this.nearDoor(x, z, 0.5, true) || this.p.claimed(x, z) || M.L.onRoad(x, z, 1.5) || M.L.band(x, z)) return false;
    for (const h of M.g.near(x, z, 14, (e) => !e.hidden)) if (h.d < h.e.hw + (h.e.cls === 'rail' ? 4 : h.e.cls === 'walk' ? 1.2 : 1.5)) return false;
    const zn = M.zones.at(x, z);
    if (zn && (zn.water || zn.patch || /pitch|track|plaza|water|construction/.test(zn.a.kind) || (!o.parking && zn.a.kind === 'parking') || zn.a.landmark)) return false;
    if (this.fences.at(x, z).some(([a, b]) => segDist(x, z, a, b) < 1.5)) return false;
    return !this.items.some(x, z, 1, (i) => Math.hypot(i.x - x, i.z - z) < 1 && !this.p.took.cleared.has(i));
  }
  private fenceRun(run: XZ[], h: number, barbs: boolean, c: number) {
    const P: V[] = run.map(([x, z]) => [x, this.p.ground(x, z), z]), A = P[0], B = P[P.length - 1], len = Math.hypot(B[0] - A[0], B[2] - A[2]);
    const nx = (B[2] - A[2]) / len, nz = -(B[0] - A[0]) / len;
    this.placed.push({ kind: 'fence', x: A[0], y: A[1], z: A[2], w: len, d: 0.1, yaw: 0, site: this.site });
    this.p.add((A[0] + B[0]) / 2, (A[2] + B[2]) / 2, (o) => {
      if (o.lod && h < 2) return;
      const k = o.mid.frame(0, 0, 0, 0).paint('steel', c, 0.9, 0.2), m = o.own('industry.mesh').paint('steel', c, 1, 0);
      const up = (q: V, d: number): V => [q[0], q[1] + d, q[2]];
      P.forEach((q, i) => {
        if (!o.lod || i % 3 === 0 || i === P.length - 1) k.tube(up(q, -0.2), up(q, h + 0.05), i === 0 || i === P.length - 1 ? 0.05 : 0.033, o.lod ? 3 : 6);
        if (barbs && !o.lod) k.tube(up(q, h), [q[0] + nx * 0.35, q[1] + h + 0.4, q[2] + nz * 0.35], 0.02, 4);
        if (!i) return;
        const a = P[i - 1], l = Math.hypot(q[0] - a[0], q[2] - a[2]);
        wire(m, up(a, 0.05), up(q, 0.05), h - 0.08, l);
        if (!o.lod) k.tube(up(a, h - 0.03), up(q, h - 0.03), 0.022, 4);
        if (barbs && o.near) { const f = o.fine(q[0], q[2]).frame(0, 0, 0, 0).paint('steel', 0x777a7c, 1, 0.3); for (const t of [0.35, 0.7, 1]) f.tube([a[0] + nx * 0.35 * t, a[1] + h + 0.4 * t, a[2] + nz * 0.35 * t], [q[0] + nx * 0.35 * t, q[1] + h + 0.4 * t, q[2] + nz * 0.35 * t], 0.006, 3); }
      });
    });
    const lo = Math.min(...P.map((q) => q[1])), hi = Math.max(...P.map((q) => q[1]));
    this.p.box((A[0] + B[0]) / 2, lo - 0.4, (A[2] + B[2]) / 2, len, hi - lo + h + 0.4, 0.15, along(B[0] - A[0], B[2] - A[2]));
    this.seg(this.fences, run[0], run[run.length - 1], 1.5);
  }

  shellTank(b: SiteBuilding, t: Partial<Shell> & { outlet?: number }) {
    const c = roundOf(b.polygon[0]);
    if (!c) return null;
    const door = (b.entrances ?? []).find((e) => e?.at)?.at, r = c.r + 0.12;
    const manway = t.manway ?? (door ? Math.atan2(door[1] - c.z, door[0] - c.x) : (t.outlet ?? 0) + Math.max(0.5, 3 / r));
    const dir = t.dir ?? 1, span = sweepOf(r, b.height);
    const keepClear: [number, number][] = [[manway, span + 2 / r], [manway + (dir * 3) / r, span + 2 / r], ...(t.risers ?? []).map((q): [number, number] => [q, span + 2 / r])];
    if (t.outlet !== undefined) keepClear.push([t.outlet, Math.min(span, 4 / r)]);
    const blocked = (s0: number) => keepClear.some(([q, reach]) => { const g = ((((q - s0) * dir) % TAU) + TAU) % TAU; return g < reach || g > TAU - 3.5 / r; });
    let stair = t.stair ?? manway + dir * (4.5 / r);
    for (let i = 0; i < 32 && blocked(stair); i++) stair += (dir * TAU) / 32;
    const dome = b.roof?.shape === 'dome', rise = dome ? Math.max(r * 0.22, (b.roof!.height ?? 1) + 0.25) : Math.max(0.8, r * 0.22);
    const spec: Shell = { ...t, r, h: b.height + 0.1, rise, dome, manway, stair, dir };
    this.ignore(b.entrances);
    const y = b.baseY;
    this.put('tank', c.x, y, c.z, 0, 2 * r, 2 * r, (R) => storageTank(R, spec), { roof: true, ao: 0 });
    this.covered.push({ id: b.id, x: c.x, z: c.z });
    this.p.post(c.x, y - 2, c.z, r, b.height + 2);
    for (let s = 0; s < 4.5; s += 1) { const a = stair + (dir * s) / r; this.post(c.x + Math.cos(a) * (r + 0.45), c.z + Math.sin(a) * (r + 0.45), 0.5, 2.5); }
    for (const a of t.risers ?? []) this.post(c.x + Math.cos(a) * (r + 1.6), c.z + Math.sin(a) * (r + 1.6), 1, 2.5);
    return { x: c.x, z: c.z, r, y };
  }
  ignore(list: Entrance[] | undefined) { for (const e of list ?? []) if (e?.at) this.ignored.push(e.at); }
  nozzle(t: { x: number; z: number; r: number }, a: number, len: number, pr = 0.25, f: Fin = C.grey, y = 0.9): XZ {
    const g = this.p.ground(t.x + Math.cos(a) * (t.r + len), t.z + Math.sin(a) * (t.r + len));
    this.put('nozzle', t.x, g, t.z, 0, 1, 1, (R) => outlet(R, t.r, a, len, pr, y, f), { roof: true });
    const [u, v] = [t.x + Math.cos(a) * (t.r + len / 2), t.z + Math.sin(a) * (t.r + len / 2)];
    this.p.box(u, g - 0.5, v, len, 1.8, pr * 2.5, along(Math.cos(a), Math.sin(a)));
    return [t.x + Math.cos(a) * (t.r + len), t.z + Math.sin(a) * (t.r + len)];
  }

  bund(ring: XZ[], h = 1.4, cross: XZ[] = []) {
    const T = 0.35, flip = area(ring) > 0 ? -1 : 1, rnd = rng(hashStr(`bund${ring[0]}`));
    let hi = -Infinity, lo = Infinity;
    const segs = ring.map((A, i) => { const B = ring[(i + 1) % ring.length], len = dist(A, B); return { A, B, len, dx: (B[0] - A[0]) / len, dz: (B[1] - A[1]) / len }; });
    for (const s of segs) for (let t = 0; t <= s.len; t += 3) { const g = this.p.ground(s.A[0] + s.dx * t, s.A[1] + s.dz * t); hi = Math.max(hi, g); lo = Math.min(lo, g); }
    const top = Math.max((hi + lo) / 2 + h, hi + 0.9);
    const bb = bbox(ring);
    for (const it of this.items.near((bb.minX + bb.maxX) / 2, (bb.minZ + bb.maxZ) / 2, Math.hypot(bb.maxX - bb.minX, bb.maxZ - bb.minZ) / 2 + 2)) if (!it.fixed && ((it.inferred && inPoly([ring], it.x, it.z)) || segs.some((s) => segDist(it.x, it.z, s.A, s.B) < 1.2))) this.p.take(it, 'drop');
    segs.forEach((s, i) => {
      const yaw = along(s.dx, s.dz), x = (s.A[0] + s.B[0]) / 2, z = (s.A[1] + s.B[1]) / 2, cuts = pours(s.len, rnd);
      this.placed.push({ kind: 'bund', x, y: lo, z, w: s.len, d: T, yaw, site: this.site });
      this.p.add(x, z, (o) => wallSide(o, s.A, s.B, [-s.dz * flip, s.dx * flip], top, T, cuts, i));
      this.p.box(x, lo - 1.2, z, s.len + T, top - lo + 1.2, T + 0.05, yaw);
    });
    for (const s of segs) {
      const yaw = along(s.dx, s.dz);
      this.take((s.A[0] + s.B[0]) / 2, (s.A[1] + s.B[1]) / 2, s.len, 1.5, yaw);
      for (const c of cross) if (segDist(c[0], c[1], s.A, s.B) < 2) {
        const t = (c[0] - s.A[0]) * s.dx + (c[1] - s.A[1]) * s.dz, x = s.A[0] + s.dx * t, z = s.A[1] + s.dz * t;
        const ay = along(-s.dz, s.dx), deckY = top + 0.2, g = this.p.ground(x, z), rise = deckY - g, run = rise * 1.3;
        const feet = [-1, 1].map((e) => { const q = toWorld(x, z, ay, e * (0.8 + run), 0); return this.p.ground(q[0], q[1]) - g; });
        this.put('steps', x, g, z, ay, 2 * (run + 0.8), 1.2, (R) => {
          R.at(-0.8 - run, feet[0], 0).stair(run, rise - feet[0]); R.at(0.8 + run, feet[1], 0, Math.PI).stair(run, rise - feet[1]);
          R.deck(0, rise, 0, 1.6, 1.1, 'ns');
          if (R.lv) for (const a of [-0.72, 0.72]) for (const b of [-0.47, 0.47]) R.box(R.mid(C.frame), a, -1, b, 0.16, 1.4, 0.16);
        }, { roof: true });
      }
    }
    return top;
  }

  bed(ring: XZ[], tanks: { x: number; z: number; r: number }[], stains: XZ[], sumps: XZ[]) {
    const b = bbox(ring), lift = 0.06;
    this.pave(rectOf((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, b.maxX - b.minX + 0.3, b.maxZ - b.minZ + 0.3, 0), 'gravel', 0xa8a49c, 0.021);
    const bed = { x0: b.minX, z0: b.minZ, x1: b.maxX, z1: b.maxZ, tanks, stains, sumps, lift };
    this.p.add((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, (o) => gravelBed(o, bed));
    sumps.forEach(([x, z], i) => this.put('sump', x, this.p.ground(x, z) + lift, z, i * 1.57, 2.6, 2.6, sump, { roof: true, ao: 0 }));
  }

  pave(ring: XZ[], kind: 'asphalt' | 'gravel' | 'concrete' = 'asphalt', tint = 0xffffff, lift = 0.022) {
    const b = bbox(ring);
    this.p.clearGround([ring]);
    this.p.area(b, (o, c) => {
      const { pts, idx } = triangulate([ring]), g = o.world.g, tol = g.tol;
      g.use(SURFACE[kind], tint, 1, B_HARD);
      g.tol = o.lod ? 0.03 : 0;
      for (let i = 0; i < idx.length; i += 3) {
        let q = [idx[i], idx[i + 1], idx[i + 2]].map((j) => [pts[j][0], pts[j][1], pts[j][0], pts[j][1], lift]);
        q = clipHalf(clipHalf(clipHalf(clipHalf(q, 1, 0, c.minX), -1, 0, -c.maxX), 0, 1, c.minZ), 0, -1, -c.maxZ);
        if (q.length >= 3) g.drape(q);
      }
      g.tol = tol;
    });
  }
}

export const rectOf = (x: number, z: number, w: number, d: number, yaw: number): XZ[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => toWorld(x, z, yaw, (a * w) / 2, (b * d) / 2));

const CELL = 5;
type Fn<T> = (n: number) => T;
interface Entry { n: number; size: Fn<[number, number]>; h: number; tall?: boolean; round?: Fn<number>; parts?: Fn<number[][]>; draw: (R: Rig, n: number, rnd: () => number, tint?: number) => void }
const pick = <T>(l: T[], rnd: () => number) => l[Math.floor(rnd() * l.length)];
const BOXES = [0x7d3d32, 0x35526b, 0x425e4c, 0x9c6c34, 0x828688, 0xb4b0a6];
const SHELLS = [0xc6c4bc, 0xbfc1be, 0xb8af9b, 0xa3a9ab];
const clad = (t: number | undefined, f: Fin) => (t ? fin('industry_clad', t, 0.45) : f);

export const CATALOGUE = {
  tank: { n: 4, size: (r) => [2 * r + 5.2, 2 * r + 5.2], h: 8, draw: (R, r, rnd, t) => { bundWall(R, 2 * r + 5, 2 * r + 5, 1.1); R.box(R.mid(C.concrete, 0.8), 0, -0.6, 0, 2 * r + 4.6, 0.68, 2 * r + 4.6); tank(R, r, Math.max(5, r * 2.1), t ?? pick(SHELLS, rnd)); } },
  battery: { n: 3, size: (n) => [n * batteryPitch(3) + 1.8, 11.8], h: 8, tall: true, draw: (R, n, rnd, t) => battery(R, n, 3, t ?? pick(SHELLS, rnd)) },
  bareTank: { n: 3, size: (r) => [2 * r + 3, 2 * r + 3], h: 8, round: (r) => r + 0.2, draw: (R, r, rnd, t) => tank(R, r, Math.max(5, r * 2.4), t ?? pick(SHELLS, rnd)) },
  bullet: { n: 9, size: (l) => [l + 2.2, l * 0.3 + 2.2], h: 3.5, draw: (R, l) => bullet(R, l, l * 0.15) },
  cooling: { n: 3, size: (n) => [n * CELL + 2.4, CELL + 6], h: 6, draw: (R, n) => coolingTower(R, n, CELL) },
  generator: { n: 8, size: (l) => [l + 1.4, 3.9], h: 3.6, draw: (R, l, rnd, t) => generator(R, l, clad(t, pick([C.beige, C.white, C.grey, C.green], rnd))) },
  switchgear: { n: 6, size: (n) => [n * 0.95 + 1, 3.8], h: 2.8, draw: (R, n) => switchgear(R, n) },
  pumps: { n: 3, size: (n) => [n * 1.8 + 1.2, 4.8], h: 2.9, draw: (R, n) => pumpSkid(R, n) },
  steam: { n: 40, size: (l) => [l + 1.6, 11], h: 2.5, draw: (R, l) => steamMain(R.at(0, 0, -1.8), l), parts: (l) => [...Array.from({ length: Math.floor(l / 1.5) + 1 }, (_, i) => [-l / 2 + i * 1.5, -1.9, 1.3]), [-2.5, 0.8, 1.6], [0, 1.6, 1.6], [2.5, 0.8, 1.6]] },
  conveyor: { n: 18, size: (l) => [l + 10, 9], h: 4, tall: true, draw: (R, l, rnd, t) => {
    const y1 = 1.2 + l * 0.3, heap = 4.2;
    Y.conveyor(R.at(-4, 0, 0), l, 1.2, y1, clad(t, pick([C.frame, fin('painted', 0x9a7a36, 0.28), C.red], rnd)), false);
    Y.pile(R.at(l / 2 - 3.4, 0, 0), heap, Math.min(y1 - 1.2, heap * 0.75), 0xb8b0a2, l);
  }, parts: (l) => [[-l / 2 - 3.2, 0, 1.4], [-l / 2 - 4 + l / (Math.max(1, Math.floor(l / 12)) + 1.2), 0, 1.2], [l / 2 - 3.4, 0, 3.2]] },
  bin: { n: 4, size: (s) => [s + 2.4, s + 2.4], h: 8, tall: true, draw: (R, s) => Y.bin(R, s), parts: (s) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [(a * s) / 2, (b * s) / 2, 0.3]) },
  silo: { n: 2.6, size: (r) => [2 * r + 2.6, 2 * r + 2.6], h: 14, tall: true, round: (r) => r, draw: (R, r, rnd, t) => Y.silo(R, r, 12 + r * 3, fin('industry_tank', t ?? pick(SHELLS, rnd), 0.4)) },
  baghouse: { n: 1, size: () => [13, 6], h: 8, tall: true, draw: (R) => Y.baghouse(R.at(-1, 0, 0)) },
  cage: { n: 3, size: (w) => [w + 0.4, 1.7], h: 2.2, draw: (R, w, rnd) => Y.cage(R, w, rnd) },
  container: { n: 12.2, size: (l) => [l + 0.3, 2.7], h: 2.6, draw: (R, l, rnd, t) => { const c = pick(BOXES, rnd), c2 = pick(BOXES, rnd); Y.container(R, l, t ?? c); if (rnd() < 0.35) Y.container(R, l, c2, 2.59); } },
  rolloff: { n: 1, size: () => [5.9, 2.9], h: 1.9, draw: (R, _n, rnd) => Y.rolloff(R, pick([0x35506a, 0x41563f, 0x703c30, 0x8f6428], rnd)) },
  pallets: { n: 3, size: (n) => [n * 1.45 + 0.3, 1.7], h: 1.4, draw: (R, n, rnd) => Y.pallets(R, n, rnd) },
  empties: { n: 3, size: (n) => [n * 1.45 + 0.3, 1.7], h: 1.3, draw: (R, n, rnd) => Y.pallets(R, n, rnd, false) },
  spools: { n: 3, size: (n) => [n * 2.3, 1.8], h: 1.8, draw: (R, n, rnd) => { for (let i = 0; i < n; i++) Y.spool(R.at((i - (n - 1) / 2) * 2.3, 0, 0, (rnd() - 0.5) * 0.3), 0.65 + rnd() * 0.4, rnd); } },
  pipestack: { n: 6, size: (l) => [l + 0.6, 3.2], h: 1.7, draw: (R, l, rnd) => Y.pipeStack(R, l, rnd) },
  bays: { n: 3, size: (n) => [n * 5 + 0.8, 6.8], h: 1.8, draw: (R, n, rnd) => Y.bays(R, n, rnd) },
  lumber: { n: 6, size: (l) => [l + 1.4, 2.6], h: 3.6, draw: (R, l, rnd) => Y.lumberRack(R, l, rnd) },
  heap: { n: 5, size: (r) => [r * 2.6, r * 2.3], h: 2.5, round: (r) => r * 0.8, draw: (R, r, rnd, t) => Y.pile(R, r, r * 0.6, t ?? pick([0xc8c0b0, 0xe0d0b0, 0x8a8680], rnd), rnd() * 50, r * 1.12) },
  mast: { n: 12, size: () => [1.2, 1.2], h: 10, tall: true, round: () => 0.35, draw: (R, h) => Y.mast(R, h) },
  guard: { n: 6, size: (l) => [l + 0.3, 0.4], h: 0.9, draw: (R, l) => Y.guard(R, l) },
  loadrack: { n: 1, size: () => [10, 8.5], h: 5, parts: () => [[-3.5, -3, 0.3], [3.5, -3, 0.3], [-3.5, 3, 0.3], [3.5, 3, 0.3], ...[-3, -1.5, 0, 1.5, 3].map((u) => [u, 0, 0.7])], draw: (R) => Y.loadRack(R) },
  shelter: { n: 12, size: (l) => [l + 1, 8], h: 4.5, draw: (R, l, rnd) => Y.shelter(R, l, 7, rnd) },
} satisfies Record<string, Entry>;
export type Kind = keyof typeof CATALOGUE;
