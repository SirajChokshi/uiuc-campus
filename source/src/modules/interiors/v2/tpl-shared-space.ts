import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { ItemDef } from '../catalog.ts';
import type { Item, Npc, Stair } from '../furnish.ts';
import { approach, clearApproaches } from '../gen/ease-clear.ts';
import { Space as Ways } from '../gen/spacing.ts';
import { leavesOf, needsWayfinding } from '../gen/wayfinding.ts';
import { clamp, inPoly, inset, overlaps, rectOf, segDist, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import { HALF, type Plan, type PRoom, type Wall } from '../plan.ts';
import { hold } from './kits-held.ts';
import type { Floor } from './pass.ts';
import { SIZE, type Fitted, type Fitting } from './tpl-shared-fittings.ts';

export interface Piece { kind: string; src: string; def: ItemDef; model: string; w: number; h: number; d: number }
export interface Run { wall: Wall; at: XZ; dir: XZ; n: XZ; t0: number; t1: number;   glass: [number, number][] }
export interface Spot { run: Run; t: number; at: XZ; n: XZ; dir: XZ }

export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const around = (x: number, z: number, r: number): Rect => ({ x0: x - r, z0: z - r, x1: x + r, z1: z + r });
export const into = (d: { a: number; n: XZ }, room: number): XZ => (d.a === room ? d.n : [-d.n[0], -d.n[1]]);

export function itemRect(i: { x: number; z: number; w: number; d: number; yaw: number }): Rect {
  const c = Math.abs(Math.cos(i.yaw)), s = Math.abs(Math.sin(i.yaw)), hx = (c * i.w + s * i.d) / 2, hz = (s * i.w + c * i.d) / 2;
  return { x0: i.x - hx, z0: i.z - hz, x1: i.x + hx, z1: i.z + hz };
}
function stairRect(s: Stair, pad: number): Rect {
  const [fx, fz] = yawForward(s.yaw), len = s.run + s.half;
  return itemRect({ x: s.o[0] + (fx * len - fz * s.back) / 2, z: s.o[1] + (fz * len + fx * s.back) / 2, w: s.w + s.back + pad * 2, d: len + pad * 2, yaw: s.yaw });
}
function anchors(plan: Plan, r: PRoom, keep: XZ[]): XZ[] {
  const out: XZ[] = [];
  for (const d of r.doors) {
    const n = into(d, r.i), k = plan.nearest(d.at[0] + n[0] * 0.45, d.at[1] + n[1] * 0.45, 1.2, (q) => plan.cellRoom[q] === r.i && !!plan.reach[q]);
    if (k >= 0) out.push(plan.pt(k));
  }
  for (const e of plan.exits) if (e.door.a === r.i) out.push(e.spot);
  for (const l of plan.links) if (l.room === r.i) out.push(l.spot);
  for (const p of keep) if (plan.roomAt(p[0], p[1]) === r.i) out.push(p);
  return out;
}
export const LAMP_CLEAR = 0.8;
const onFloor = (i: Item) => i.y < 0.3 && i.h > 0.15;

class Walk {
  private plan: Plan;
  private i0: number; private j0: number; private w: number; private h: number;
  private cells: Uint8Array;
  private lane: Uint8Array;
  private seen: Int32Array;
  private queue: Int32Array;
  private mark = 0;
  private need: number[] = [];
  private held = 0;

  constructor(plan: Plan, r: PRoom, items: Item[], keep: XZ[]) {
    const g = plan.grid;
    this.plan = plan;
    this.i0 = Math.max(0, g.ci(r.box.x0) - 2); this.j0 = Math.max(0, g.cj(r.box.z0) - 2);
    this.w = Math.max(1, Math.min(g.w - 1, g.ci(r.box.x1) + 2) - this.i0 + 1); this.h = Math.max(1, Math.min(g.h - 1, g.cj(r.box.z1) + 2) - this.j0 + 1);
    const n = this.w * this.h;
    this.cells = new Uint8Array(n); this.lane = new Uint8Array(n); this.seen = new Int32Array(n); this.queue = new Int32Array(n);
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const k = (j + this.j0) * g.w + i + this.i0;
      if (plan.cellRoom[k] === r.i && plan.reach[k] && !plan.block[k]) { this.cells[j * this.w + i] = 1; if (plan.lanes.has(k)) this.lane[j * this.w + i] = 1; }
    }
    for (const it of items) if (it.solid) this.cover(it, 0.3, []);
    const pts = anchors(plan, r, keep).map((p) => this.local(p[0], p[1])).filter((c) => c >= 0 && this.cells[c] === 1);
    if (!pts.length) return;
    this.need = [pts[0]];
    this.flood();
    this.need = pts.filter((c) => this.seen[c] === this.mark);
    this.held = this.flood();
  }
  private local(x: number, z: number) {
    const g = this.plan.grid, i = g.ci(x) - this.i0, j = g.cj(z) - this.j0;
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  private cover(it: Item, pad: number, out: number[]) {
    const g = this.plan.grid, q = inset(itemRect(it), -pad);
    const a = Math.max(0, g.ci(q.x0) - this.i0), b = Math.min(this.w - 1, g.ci(q.x1) - this.i0), c = Math.max(0, g.cj(q.z0) - this.j0), d = Math.min(this.h - 1, g.cj(q.z1) - this.j0);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const k = j * this.w + i; if (this.cells[k] === 1 && !this.lane[k]) { this.cells[k] = 2; out.push(k); } }
  }
  private flood() {
    const { cells, seen, queue, w } = this, m = ++this.mark, s = this.need[0];
    if (cells[s] !== 1) return -1;
    let n = 0;
    seen[s] = m; queue[n++] = s;
    for (let h = 0; h < n; h++) {
      const k = queue[h];
      for (let e = 0; e < 4; e++) {
        const q = e === 0 ? k + 1 : e === 1 ? k - 1 : e === 2 ? k + w : k - w;
        if (cells[q] === 1 && seen[q] !== m) { seen[q] = m; queue[n++] = q; }
      }
    }
    for (const c of this.need) if (seen[c] !== m) return -1;
    return n;
  }
  take(items: Item[]) {
    const solid = items.filter((i) => i.solid);
    if (!solid.length) return true;
    if (!this.need.length) return false;
    const wide: number[] = [];
    for (const it of solid) this.cover(it, 0.4, wide);
    const got = this.flood(), A = this.plan.grid.cell ** 2;
    for (const k of wide) this.cells[k] = 1;
    if (got < 0 || (this.held - wide.length - got) * A > 2.5) return false;
    for (const it of solid) this.cover(it, 0.3, []);
    this.held = got;
    return true;
  }
}

export class Space {
  readonly plan: Plan;
  readonly r: PRoom;
  readonly runs: Run[] = [];
  readonly added: Item[] = [];
  readonly people: Npc[] = [];
  readonly fitted: Fitted[] = [];
  readonly hall: boolean;
  readonly tint: number;
  private items: Item[];
  private keep: Rect[] = [];
  private plated: { at: XZ; half: number }[] = [];
  private walk: Walk | null = null;
  private ways: Ways | null = null;
  private f: Floor;

  constructor(f: Floor, r: PRoom, items: Item[], npcs: Npc[], tint: number, hall = r.kind === 'corridor') {
    const plan = (this.plan = f.plan);
    this.f = f; this.r = r; this.items = items.slice(); this.tint = tint; this.hall = hall;
    const bits: { w: Wall; at: XZ; dir: XZ; n: XZ; a: number; b: number; da: boolean; db: boolean; glass: [number, number][] }[] = [];
    for (const w of r.walls) {
      const sg = w.left === r.i ? 1 : -1, off = w.left < 0 || w.right < 0 ? 0 : HALF, n: XZ = [-w.dz * sg, w.dx * sg];
      const at: XZ = [w.a[0] + n[0] * off, w.a[1] + n[1] * off], dir: XZ = [w.dx, w.dz];
      for (const [a, b] of plan.solids(w)) bits.push({ w, at, dir, n, a, b, da: a > 0.01, db: b < w.len - 0.01, glass: w.cuts.filter((c) => c.y0 >= 0.1 && c.y0 < 2.2 && c.t1 > a && c.t0 < b).map((c) => [c.t0 - 0.15, c.t1 + 0.15]) });
    }
    if (hall) {
      const lines = new Map<string, typeof bits>();
      for (const q of bits) {
        if (q.dir[0] * q.n[1] - q.dir[1] * q.n[0] < 0) {
          const L = q.w.len;
          q.at = [q.at[0] + q.dir[0] * L, q.at[1] + q.dir[1] * L]; q.dir = [-q.dir[0], -q.dir[1]];
          [q.a, q.b, q.da, q.db] = [L - q.b, L - q.a, q.db, q.da];
          q.glass = q.glass.map(([u, v]) => [L - v, L - u]);
        }
        const key = `${Math.round(q.n[0] * 50)},${Math.round(q.n[1] * 50)},${Math.round((q.at[0] * q.n[0] + q.at[1] * q.n[1]) * 20)}`;
        (lines.get(key) ?? lines.set(key, []).get(key)!).push(q);
      }
      bits.length = 0;
      for (const l of lines.values()) {
        const pos = (q: (typeof bits)[number]) => q.at[0] * q.dir[0] + q.at[1] * q.dir[1];
        l.sort((p, q) => pos(p) + p.a - pos(q) - q.a);
        let cur = l[0];
        bits.push(cur);
        for (const q of l.slice(1)) {
          const sh = pos(q) - pos(cur);
          if (cur.db || q.da || Math.abs(sh + q.a - cur.b) > 0.05) { bits.push((cur = q)); continue; }
          cur.b = sh + q.b; cur.db = q.db;
          cur.glass.push(...q.glass.map(([u, v]): [number, number] => [u + sh, v + sh]));
        }
      }
    }
    for (const { w, at, dir, n, a, b, da, db, glass } of bits) {
      const m = hall ? 0.22 : 0.25, t0 = a + (da ? m : 0.15), t1 = b - (db ? m : 0.15);
      if (t1 - t0 < (hall ? 0.4 : 0.6)) continue;
      this.runs.push({ wall: w, at, dir, n, t0, t1, glass: glass.filter(([u, v]) => v > t0 && u < t1) });
    }
    for (const d of r.doors) {
      if (d.kind === 'window') continue;
      this.keep.push(approach(d, r.i, d.gap + (d.kind === 'exit' ? 1.8 : r.area < 25 ? 1.0 : 1.2), r.area < 25 ? 0.1 : -0.05, 2.4));
      for (const l of leavesOf(plan, d)) this.keep.push(inset(rectOf([l.a, l.b]), -0.3));
    }
    for (const e of plan.exits) {
      if (e.door.a === r.i) this.keep.push(around(e.spot[0], e.spot[1], 0.9));
      if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) this.keep.push(around(e.land[0], e.land[1], 1.2));
    }
    for (const p of f.keep) this.keep.push(around(p[0], p[1], 0.8));
    for (const s of f.stairs) if (s.link.room === r.i) this.keep.push(stairRect(s, 0.8));
    for (const l of plan.links) {
      if (l.room !== r.i) continue;
      this.keep.push(around(l.spot[0], l.spot[1], 1.1));
      if (hall && !f.stairs.some((s) => s.link.room === r.i)) {
        let best: XZ | null = null, bd = Infinity;
        for (const need of [2, 1.4]) {
          for (const w of r.walls) {
            if (w.len < need) continue;
            const q = segDist(l.at[0], l.at[1], w.a, w.b), t = clamp(q.t * w.len, need / 2, w.len - need / 2);
            if (w.cuts.some((c) => c.t0 < t + need / 2 && c.t1 > t - need / 2) || q.d >= bd) continue;
            bd = q.d; best = [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
          }
          if (best) break;
        }
        if (best) { this.plated.push({ at: best, half: 1.3 }); this.keep.push(around(best[0], best[1], 1.3)); }
      }
    }
    for (const p of npcs) if (p.role !== 'sit') this.keep.push(around(p.x, p.z, 0.35));
    const g = plan.grid;
    if (r.kind !== 'corridor' && r.area >= 20) for (let j = g.cj(r.box.z0); j <= g.cj(r.box.z1); j += 2) for (let i = g.ci(r.box.x0); i <= g.ci(r.box.x1); i += 2) {
      const k = j * g.w + i;
      if (k < 0 || k >= g.n || plan.cellRoom[k] !== r.i || plan.block[k] !== 1) continue;
      const x = g.cx(k), z = g.cz(k);
      if ([1, -1].every((s) => this.inside([x + s * 0.6, z]) && this.inside([x, z + s * 0.6]))) this.keep.push(around(x, z, g.cell));
    }
  }

  plates() {
    const signed = needsWayfinding(this.plan, this.f.L);
    for (const d of this.r.doors) {
      const o = this.plan.rooms[d.a === this.r.i ? d.b : d.a];
      if (d.gap || d.kind === 'window' || !o || isCirculation(o.kind)) continue;
      const core = o.kind === 'stairs' || o.kind === 'elevator' || o.kind === 'restroom';
      if (!core && !o.src.name && !o.src.number && !o.src.tenant) continue;
      const n = into(d, this.r.i);
      if (signed) { const snug = o.kind === 'dorm' || o.kind === 'bedroom' || o.kind === 'apartment', k = d.w / 2 + (snug ? 0.5 : 0.6); this.plated.push({ at: [d.at[0] + n[1] * k, d.at[1] - n[0] * k], half: snug ? 0.35 : 0.45 }); }
      else if (d.a !== this.r.i) { const k = d.w / 2 + 0.45; this.plated.push({ at: [d.at[0] + d.wall.dx * k, d.at[1] + d.wall.dz * k], half: 0.35 }); }
    }
  }
  unsigned(run: Run, u: number, v: number): [number, number] {
    let parts: [number, number][] = [[u, v]];
    for (const d of this.r.doors) {
      const o = this.plan.rooms[d.a === this.r.i ? d.b : d.a];
      if (d.gap || d.kind === 'window' || !o || isCirculation(o.kind)) continue;
      if (o.kind !== 'stairs' && o.kind !== 'elevator' && o.kind !== 'restroom' && !o.src.name && !o.src.number && !o.src.tenant) continue;
      const dx = d.at[0] - run.at[0], dz = d.at[1] - run.at[1];
      if (Math.abs(dx * run.n[0] + dz * run.n[1]) > 0.5) continue;
      const t = dx * run.dir[0] + dz * run.dir[1], a = t - d.w / 2 - 1.05, b = t + d.w / 2 + 1.05;
      parts = parts.flatMap(([p, q]): [number, number][] => (b <= p || a >= q ? [[p, q]] : [[p, Math.min(q, a)], [Math.max(p, b), q]]));
    }
    return parts.reduce((m, q) => (q[1] - q[0] > m[1] - m[0] ? q : m), [u, u] as [number, number]);
  }
  behind(re: RegExp): XZ[] {
    return this.r.doors.filter((d) => re.test(this.plan.rooms[d.a === this.r.i ? d.b : d.a]?.kind ?? '')).map((d) => d.at);
  }
  unplated(least = 0.7): [Run, number, number][] {
    const out: [Run, number, number][] = [];
    for (const run of this.runs) {
      let parts: [number, number][] = [[run.t0, run.t1]];
      for (const { at: p, half } of this.plated) {
        const dx = p[0] - run.at[0], dz = p[1] - run.at[1];
        if (Math.abs(dx * run.n[0] + dz * run.n[1]) > 0.5) continue;
        const t = dx * run.dir[0] + dz * run.dir[1], a = t - half, b = t + half;
        if (b <= run.t0 || a >= run.t1) continue;
        parts = parts.flatMap(([u, v]): [number, number][] => (b <= u || a >= v ? [[u, v]] : [[u, Math.min(v, a)], [Math.max(u, b), v]]));
      }
      for (const [u, v] of parts) if (v - u >= least) out.push([run, u, v]);
    }
    return out;
  }
  spot(run: Run, t: number): Spot { return { run, t, at: [run.at[0] + run.dir[0] * t, run.at[1] + run.dir[1] * t], n: run.n, dir: run.dir }; }
  spots(w: number, step = 0.8): Spot[] {
    const out: Spot[] = [];
    for (const run of this.runs) {
      const len = run.t1 - run.t0 - w;
      if (len < 0) continue;
      const n = Math.min(40, Math.floor(len / step)), mid = (run.t0 + run.t1) / 2;
      out.push(this.spot(run, mid));
      for (let i = 1; i <= n; i++) for (const sg of [1, -1]) if (i * (len / (n + 1)) <= len / 2 + 1e-6) out.push(this.spot(run, mid + sg * i * (len / (n + 1))));
      if (len > 0.3) out.push(this.spot(run, run.t0 + w / 2), this.spot(run, run.t1 - w / 2));
    }
    return out;
  }
  sill(s: Spot) {
    for (const w of this.r.walls) {
      const dx = s.at[0] - w.a[0], dz = s.at[1] - w.a[1], t = dx * w.dx + dz * w.dz;
      if (t < 0 || t > w.len || Math.abs(dx * w.dz - dz * w.dx) > 0.3) continue;
      const c = w.cuts.find((q) => q.t0 <= t && q.t1 >= t);
      if (c) return c.y0;
    }
    return 0;
  }
  glazed(s: Spot, w: number) { return s.run.glass.some(([a, b]) => a < s.t + w / 2 && b > s.t - w / 2); }
  holds(s: Spot, w: number) { return s.t - w / 2 >= s.run.t0 - 1e-6 && s.t + w / 2 <= s.run.t1 + 1e-6; }
  pt(s: Spot, side: number, out: number): XZ { return [s.at[0] + s.dir[0] * side + s.n[0] * out, s.at[1] + s.dir[1] * side + s.n[1] * out]; }
  depth(s: Spot, most = 12) {
    let d = 0.2;
    while (d < most && this.inside(this.pt(s, 0, d + 0.2))) d += 0.2;
    return d;
  }
  inside(p: XZ) { const k = this.plan.grid.idx(p[0], p[1]); return k >= 0 && this.plan.cellRoom[k] === this.r.i; }

  make(p: Piece, s: Spot, side: number, out: number, turn = 0, y?: number): Item {
    const [x, z] = this.pt(s, side, out), f: XZ = turn === 0 ? s.n : turn === 1 ? s.dir : turn === 2 ? [-s.n[0], -s.n[1]] : [-s.dir[0], -s.dir[1]];
    const base = y ?? Math.min(p.def.y ?? 0, Math.max(0, this.r.h - p.h - 0.1));
    hold(this.plan, this.r.i, p.model);
    return { kind: p.kind, src: p.src, x, z, y: base, yaw: yawFromDir(f[0], f[1]), w: p.w, h: p.h, d: p.d, solid: !p.def.ghost && p.h > 0.3 && base < 1, tint: this.tint, room: this.r.i, seat: p.def.seat, model: p.model };
  }
  frame(at: XZ, n: XZ): Spot {
    const dir: XZ = [n[1], -n[0]];
    return { run: { wall: this.r.walls[0], at, dir, n, t0: 0, t1: 0, glass: [] }, t: 0, at, n, dir };
  }
  frameOf(it: Item) { return this.frame([it.x, it.z], yawForward(it.yaw)); }
  top(p: Piece | null, on: Item, side = 0, out = 0) {
    if (!p || !this.added.includes(on)) return;
    const it = this.make(p, this.frameOf(on), side, out, 0, on.y + on.h);
    it.solid = false;
    this.items.push(it); this.added.push(it);
  }
  guard(width = 9) {
    const ways = [...this.f.keep, ...this.plan.links.filter((l) => l.room === this.r.i).map((l) => l.spot)].filter((p) => this.inside(p));
    const W = (this.ways = new Ways(this.plan, this.r, ways));
    for (const i of this.items) if (onFloor(i) && (i.solid || i.seat)) W.add([i], true);
    if (width < W.width) W.widen(width);
    for (let w = W.width; w > 0.95 && !W.joined(); w -= 0.2) W.widen(w - 0.2);
    if (!W.joined()) W.ends = [];
  }
  relax() { this.ways = null; }
  get all(): readonly Item[] { return this.items; }
  covered() { let a = 0; for (const i of this.items) if (onFloor(i) && i.h > 0.3 && i.kind !== 'pillar') a += i.w * i.d; return a; }

  roomy(group: Item[], aisle: number) {
    for (const i of group) {
      if (i.h <= 0.15) continue;
      const q = inset(itemRect(i), -aisle);
      if (!this.inside([q.x0, q.z0]) || !this.inside([q.x1, q.z0]) || !this.inside([q.x0, q.z1]) || !this.inside([q.x1, q.z1])) return false;
    }
    return true;
  }
  back(p: Piece, s: Spot, side = 0, gap = 0.06, y?: number) { return this.make(p, s, side, gap + p.d / 2, 0, y); }

  fits(it: Item, pad = 0.05) {
    const q = itemRect(it), c = Math.cos(it.yaw), sn = Math.sin(it.yaw);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const lx = (a * it.w) / 2, lz = (b * it.d) / 2;
      if (!inPoly(this.r.poly, it.x + lx * c + lz * sn, it.z - lx * sn + lz * c)) return false;
    }
    if (it.h <= 0.15) return !this.items.some((o) => o.h <= 0.15 && overlaps(itemRect(o), q));
    if (this.keep.some((k) => overlaps(k, q))) return false;
    const wide = inset(q, -pad);
    return !this.items.some((o) => o.h > 0.15 && o.y < it.y + it.h && o.y + o.h > it.y && overlaps(itemRect(o), wide));
  }
  put(group: Item[], pad = 0.1): boolean {
    const body = group.filter((i) => i.h > 0.15);
    if (!body.length || !body.every((i) => this.fits(i, pad)) || clearApproaches(this.plan, body).length < body.length) return false;
    this.walk ??= new Walk(this.plan, this.r, this.items, this.f.keep);
    const held = this.ways?.add(body);
    if (this.ways && !held) return false;
    if (!this.walk.take(body)) { if (held) { held.gone = true; this.ways!.refresh(); } return false; }
    const all = group.filter((i) => i.h > 0.15 || this.fits(i));
    this.items.push(...all); this.added.push(...all);
    return true;
  }
  drop(it: Item) { this.items.push(it); this.added.push(it); }
  hang(p: Piece, s: Spot, gap = 0.3, y?: number): boolean {
    if (!this.holds(s, p.w) || this.glazed(s, p.w) || p.h > this.r.h - 0.6) return false;
    const it = this.make(p, s, 0, p.d / 2 + 0.04, 0, y ?? (p.kind === 'art' ? Math.min(Math.max(1.2, p.def.y ?? 0), this.r.h - p.h - 0.15) : undefined));
    it.solid = false;
    const ahead = this.pt(s, 0, 1.1);
    if (!this.inside(ahead)) return false;
    const q = rectOf([this.pt(s, -p.w / 2 - gap, 0), this.pt(s, p.w / 2 + gap, 0.7)]);
    const lamp = this.hall ? rectOf([this.pt(s, -p.w / 2 - LAMP_CLEAR, 0), this.pt(s, p.w / 2 + LAMP_CLEAR, 0.7)]) : q;
    for (const o of this.items) {
      if (o.h <= 0.15 || o.y > it.y + it.h + 0.1 || o.y + o.h < it.y - 0.05) continue;
      if (overlaps(itemRect(o), o.src === 'tpl_sconce' ? lamp : q)) return false;
    }
    this.items.push(it); this.added.push(it);
    return true;
  }
  fit(what: Fitting, s: Spot, o: { y?: number; w?: number; h?: number; gap?: number; v?: number } = {}): Item | null {
    const [w0, h0, d, y0] = SIZE[what], w = o.w ?? w0, h = o.h ?? h0, y = o.y ?? y0;
    if (!this.holds(s, w) || y + h > this.r.h - 0.1 || this.glazed(s, w)) return null;
    const p: Piece = { kind: 'custom', src: `tpl_${what}`, def: { size: [w, h, d] }, model: '', w, h, d };
    const it = this.make(p, s, 0, d / 2 + 0.03, 0, y);
    delete it.model;
    it.solid = false;
    if (!this.inside(this.pt(s, 0, 0.9))) return null;
    const gap = o.gap ?? 0.15, q = rectOf([this.pt(s, -w / 2 - gap, 0), this.pt(s, w / 2 + gap, 0.6)]);
    const wide = this.hall && what === 'sconce' ? rectOf([this.pt(s, -w / 2 - LAMP_CLEAR, 0), this.pt(s, w / 2 + LAMP_CLEAR, 0.6)]) : q;
    if (this.items.some((e) => e.h > 0.15 && e.y < y + h + 0.08 && e.y + e.h > y - 0.05 && overlaps(itemRect(e), e.y > 0.4 ? wide : q))) return null;
    this.items.push(it); this.added.push(it);
    this.fitted.push({ what, at: s.at, n: s.n, it, v: o.v ?? this.fitted.length });
    return it;
  }
  across(s: Spot, w: number, most = 4) {
    let d = most;
    for (const k of [-0.5, 0, 0.5]) d = Math.min(d, this.depth(this.spot(s.run, s.t + k * w), most));
    return d;
  }
  near(p: XZ, d: number, over = 0) { return this.items.some((o) => o.h > 0.15 && o.y + o.h > over && Math.hypot(o.x - p[0], o.z - p[1]) < d); }
  sees(a: XZ, b: XZ) {
    const n = Math.ceil(dist(a, b) / 0.5);
    for (let i = 1; i < n; i++) if (!this.inside([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return false;
    return true;
  }
}
