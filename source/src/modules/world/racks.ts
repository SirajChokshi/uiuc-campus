import type { XZ } from '../../core/data.ts';
import type { Edge } from './graph.ts';
import type { Layout } from './layout.ts';
import type { Furniture, Item } from './props.ts';
import { Grid, chunkId, clamp, push, segX } from './util.ts';

const LANE = 0.75;

export interface Foot { u0: number; u1: number; v0: number; v1: number }
export interface Pose { x: number; z: number; yaw: number }
type Span = { a: XZ; b: XZ; lane: number };

export const footOf = (w: number, d: number, u = 0, v = 0): Foot => ({ u0: u - w / 2, u1: u + w / 2, v0: v - d / 2, v1: v + d / 2 });

const at = (p: Pose, u: number, v: number): XZ => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return [p.x + u * c + v * s, p.z - u * s + v * c]; };

function lanes(L: Layout, x: number, z: number, r: number): Span[] {
  const out: Span[] = [];
  for (const { e, k } of L.g.segs.near(x, z, r + 2)) {
    if (e.cls !== 'walk' || e.hidden || e.bridge) continue;
    const p = e.line.p, len = e.line.s[k + 1] - e.line.s[k];
    if (e.line.probe(k, x, z).d > r + 2) continue;
    const cutA = k === 0 ? spur(e, e.a) : 0, cutB = k === p.length - 2 ? spur(e, e.b) : 0;
    if (len - cutA - cutB > 0.05) out.push({ a: cutA ? e.line.pt(cutA) : p[k], b: cutB ? e.line.pt(e.line.len - cutB) : p[k + 1], lane: Math.min(LANE, Math.max(0.6, e.hw)) });
  }
  return out;
}
const spur = (e: Edge, n: Edge['a']) => (n.edges.length === 1 ? Math.min(1, e.line.len / 4) : 0);

function clear(spans: Span[], f: Foot, p: Pose) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  for (const { a, b, lane } of spans) {
    const u0 = f.u0 - lane, u1 = f.u1 + lane, v0 = f.v0 - lane, v1 = f.v1 + lane;
    const au = (a[0] - p.x) * c - (a[1] - p.z) * s, av = (a[0] - p.x) * s + (a[1] - p.z) * c;
    const du = (b[0] - p.x) * c - (b[1] - p.z) * s - au, dv = (b[0] - p.x) * s + (b[1] - p.z) * c - av;
    let t0 = 0, t1 = 1;
    const cut = (o: number, d: number, lo: number, hi: number) => {
      if (Math.abs(d) < 1e-9) return o > lo && o < hi;
      const m = (lo - o) / d, n = (hi - o) / d;
      t0 = Math.max(t0, Math.min(m, n)); t1 = Math.min(t1, Math.max(m, n));
      return t0 < t1;
    };
    if (cut(au, du, u0, u1) && cut(av, dv, v0, v1)) return false;
  }
  return true;
}

export function offLanes(L: Layout, p: Pose, f: Foot) {
  const [x, z] = at(p, (f.u0 + f.u1) / 2, (f.v0 + f.v1) / 2);
  return clear(lanes(L, x, z, Math.hypot(f.u1 - f.u0, f.v1 - f.v0) / 2), f, p);
}

function cover(f: Foot, p: Pose) {
  const out: XZ[] = [], n = clamp(Math.ceil((f.u1 - f.u0) / 1), 1, 12);
  for (let i = 0; i <= n; i++) for (const v of [f.v0, f.v1]) out.push(at(p, f.u0 + ((f.u1 - f.u0) * i) / n, v));
  return out;
}

export function besideLane(L: Layout, p: Pose, f: Foot, open: (x: number, z: number) => boolean, fenced: (a: XZ, b: XZ) => boolean, most = 5): Pose {
  const reach = Math.max(-f.u0, f.u1, -f.v0, f.v1), spans = lanes(L, p.x, p.z, reach + most);
  if (clear(spans, f, p)) return p;
  const tries: [number, number][] = [[p.yaw, 0]];
  const hit = L.g.near(p.x, p.z, reach + 2, (e) => e.cls === 'walk' && !e.hidden)[0];
  if (hit) { const along = Math.atan2(-hit.dz, hit.dx); tries.push([Math.cos(along - p.yaw) < 0 ? along + Math.PI : along, 0.8]); }
  tries.push([p.yaw + Math.PI / 2, 1.5]);
  let best = p, low = Infinity;
  for (let d = 0.25; d <= most && d < low; d += 0.25) {
    const n = Math.max(12, Math.round(d * 10));
    for (const [yaw, turn] of tries) {
      if (d + turn >= low) continue;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, q = { x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d, yaw };
        if (!clear(spans, f, q)) continue;
        const pts = cover(f, q);
        if (!pts.every((c) => open(c[0], c[1])) || fenced([p.x, p.z], [q.x, q.z]) || fenced(pts[1], pts[pts.length - 2]) || fenced(pts[0], pts[pts.length - 1])) continue;
        best = q; low = d + turn;
        break;
      }
    }
  }
  return best;
}

export class Racks {
  private F: Furniture; private L: Layout;
  private others = new Grid<Item>(8);
  private fences = new Grid<[XZ, XZ]>(16);
  private posed = new Map<Item, Pose & { y: number; room?: [number, number] }>();
  private ground: (x: number, z: number) => number;
  private door: (x: number, z: number) => boolean;
  private step: (x: number, z: number) => boolean;

  constructor(F: Furniture, L: Layout, ground: (x: number, z: number) => number, door: (x: number, z: number) => boolean, step: (x: number, z: number) => boolean = () => false) {
    this.F = F; this.L = L; this.ground = ground; this.door = door; this.step = step;
    for (const it of F.items) if (it.kind !== 'manhole') this.others.add(it, it.x, it.z);
    for (const b of F.barriers) for (let i = 1; i < b.pts.length; i++) this.fences.add([b.pts[i - 1], b.pts[i]], b.pts[i - 1][0], b.pts[i - 1][1], b.pts[i][0], b.pts[i][1]);
  }

  fit(it: Item, f: Foot) {
    if (it.kind !== 'bike_rack' || it.fixed || !it.src || it.src.tags?.asset || it.id.startsWith('known:')) return;
    const first = this.posed.get(it);
    if (first) { this.move(it, first); it.room = first.room; }
    const from: Pose = { x: it.x, z: it.z, yaw: it.yaw };
    if (offLanes(this.L, from, f) || this.F.inBuilding(from.x, from.z)) return;
    const L = this.L, g = this.ground(from.x, from.z), wet = !!L.zones.has(from.x, from.z, 'water'), walled = this.F.inBuilding(from.x, from.z, 0.3);
    const lot = !!L.zones.has(from.x, from.z, 'parking'), doored = this.door(from.x, from.z);
    const outside = doored && !cover(f, from).some(([x, z]) => this.step(x, z));
    const near = this.others.near(from.x, from.z, 16).filter((o) => o !== it);
    const open = (x: number, z: number) => {
      if (this.F.inBuilding(x, z, walled ? 0 : 0.4) || L.onRoad(x, z, 0.5) || L.inLane(x, z, 0.5) || Math.abs(this.ground(x, z) - g) > 0.6 || (doored ? outside && this.step(x, z) : this.door(x, z))) return false;
      if ((!wet && L.zones.has(x, z, 'water')) || (!lot && L.zones.has(x, z, 'parking'))) return false;
      return !near.some((o) => Math.abs(o.x - x) < 0.8 && Math.abs(o.z - z) < 0.8);
    };
    const fenced = (a: XZ, b: XZ) => this.fences.box(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])).some(([p, q]) => !!segX(a, b, p, q));
    const q = besideLane(L, from, f, open, fenced);
    if (q === from) return;
    this.posed.set(it, { ...from, y: it.y, room: it.room });
    this.move(it, q);
    it.room = undefined;
  }

  keep(it: Item) {
    const first = this.posed.get(it);
    if (first) { this.move(it, first); it.room = first.room; }
  }

  room(it: Item, f: Foot) { return offLanes(this.L, it, f); }

  close() { this.others.cells.clear(); this.fences.cells.clear(); this.posed.clear(); }

  private move(it: Item, q: Pose & { y?: number }) {
    if (q.x === it.x && q.z === it.z && q.yaw === it.yaw) return;
    const was = chunkId(it.x, it.z), now = chunkId(q.x, q.z);
    if (was !== now) { const l = this.F.byChunk.get(was)!; l.splice(l.indexOf(it), 1); push(this.F.byChunk, now, it); }
    it.x = q.x; it.z = q.z; it.yaw = q.yaw; it.y = q.y ?? this.ground(q.x, q.z);
    this.others.add(it, it.x, it.z);
  }
}
