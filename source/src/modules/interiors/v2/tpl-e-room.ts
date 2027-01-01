import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { anchors, inward, itemRect, stairRect, type Item, type Npc } from '../furnish.ts';
import { opensUp } from '../gen/dining-reach.ts';
import { approach } from '../gen/ease-clear.ts';
import { Grid, inPoly, inset, maxRect, overlaps, rArea, rCenter, rd, rw, type Rect } from '../geom.ts';
import { HALF, type Door, type PRoom, type Wall } from '../plan.ts';
import { hold } from './kits-held.ts';
import type { Floor } from './pass.ts';
import type { Fitted } from './tpl-e-gear.ts';
import { spec, type Spec } from './tpl-e-kit.ts';

export type Dir = 0 | 1 | 2 | 3;
export const DV: XZ[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const YAW = DV.map(([x, z]) => yawFromDir(x, z));
export const turn = (d: Dir, k: number) => ((((d + k) % 4) + 4) % 4) as Dir;
const dirOf = (x: number, z: number): Dir => (Math.abs(x) > Math.abs(z) ? (x > 0 ? 0 : 2) : z > 0 ? 1 : 3);
export const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const around = (x: number, z: number, r: number): Rect => ({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });

export interface At { x: number; z: number; f: Dir }
export const mv = (p: At, a: number, s = 0, k = 0): At => { const [fx, fz] = DV[p.f]; return { x: p.x + fx * a - fz * s, z: p.z + fz * a + fx * s, f: turn(p.f, k) }; };
export const rectAt = (p: At, w: number, d: number): Rect => (p.f & 1 ? { x0: p.x - w / 2, x1: p.x + w / 2, z0: p.z - d / 2, z1: p.z + d / 2 } : { x0: p.x - d / 2, x1: p.x + d / 2, z0: p.z - w / 2, z1: p.z + w / 2 });

export interface Gap { t0: number; t1: number; y0: number; y1: number; door: boolean }
export interface Edge { o: At; len: number; depth: number; gaps: Gap[]; wall: Wall; ext: boolean }

export type M = Spec | string | null | undefined;
export interface Opt { y?: number; w?: number; d?: number; h?: number; soft?: boolean }
export interface Bit { m: M; p: At; o?: Opt; opt?: boolean }
export const bit = (m: M, p: At, o?: Opt, opt = false): Bit => ({ m, p, o, opt });
export const maybe = (m: M, p: At, o?: Opt): Bit => ({ m, p, o, opt: true });

export interface Spot { e: Edge; t: number; p: At; items: Item[] }
export interface Seek {
  w?: number;
  d?: number;
  top?: number;
  use?: number;
  pad?: number;
  more?: (p: At, e: Edge, t: number) => Bit[];
  edges?: Edge[];
  step?: number;
  tries?: number;
  gap?: number;
  loose?: boolean;
}

function spread<T extends { sc: number; e?: Edge; t?: number; p?: At }>(c: T[], tries: number): T[] {
  c.sort((a, b) => b.sc - a.sc);
  if (c.length <= tries) return c;
  const seen = new Map<unknown, number[]>(), first: T[] = [], later: T[] = [];
  for (const q of c) {
    const key = q.e ?? Math.floor(q.p!.x / 1.2) * 4099 + Math.floor(q.p!.z / 1.2), at = q.t ?? 0, l = seen.get(key) ?? [];
    if (l.some((v) => Math.abs(v - at) < 0.9)) { later.push(q); continue; }
    l.push(at); seen.set(key, l); first.push(q);
  }
  return first.concat(later);
}

export type Patch = { e: Edge; t0: number; t1: number; y0: number; y1: number; mat: string; c?: number } | { r: Rect; mat: string; c?: number };

export interface Sign { e: Edge; t: number; y: number; w: number; h: number; title: string; sub: string; bg: number; fg: number }

export class Room {
  f: Floor; r: PRoom; R: () => number; seed: number; bseed: number;
  items: Item[] = []; npcs: Npc[] = []; patches: Patch[] = []; signs: Sign[] = [];
  taken: Rect[] = []; soft: Rect[] = []; keep: Rect[] = []; loose: Rect[] = [];
  edges: Edge[] = []; rects: Rect[] = [];
  view = 0;
  entry: At; door?: Door; accent?: Wall;
  area: number; short: number; long: number;
  private i0: number; private j0: number; private W: number; private H: number;
  private free: Uint8Array; private fixed: Uint8Array; private seen: Int32Array; private q: Int32Array; private n = 0; private base = 0; private goal: number[] = [];
  private specs = new Map<Item, Spec>();

  constructor(f: Floor, r: PRoom) {
    this.f = f; this.r = r;
    const plan = f.plan, g = plan.grid;
    this.R = makeRng(23, `tple:${f.b.id}:${plan.floor.level}:${r.src.id}`);
    this.seed = Math.floor(this.R() * 1e6); this.bseed = Math.floor(makeRng(29, `tple:${f.b.id}`)() * 1e6);
    this.area = r.area; this.short = Math.min(rw(r.inner), rd(r.inner)); this.long = Math.max(rw(r.inner), rd(r.inner));

    this.i0 = Math.max(0, g.ci(r.box.x0) - 1); this.j0 = Math.max(0, g.cj(r.box.z0) - 1);
    this.W = Math.min(g.w - 1, g.ci(r.box.x1) + 1) - this.i0 + 1; this.H = Math.min(g.h - 1, g.cj(r.box.z1) + 1) - this.j0 + 1;
    const N = this.W * this.H;
    this.free = new Uint8Array(N); this.fixed = new Uint8Array(N); this.seen = new Int32Array(N); this.q = new Int32Array(N);
    for (let j = 0; j < this.H; j++) for (let i = 0; i < this.W; i++) {
      const k = (this.j0 + j) * g.w + this.i0 + i, m = j * this.W + i;
      if (plan.cellRoom[k] === r.i && plan.reach[k] && !plan.block[k]) { this.free[m] = 1; if (plan.lanes.has(k)) this.fixed[m] = 1; }
    }
    const strict = opensUp(plan, r);
    for (const p of anchors(plan, r, f.keep)) { const m = this.cell(p[0], p[1]); if (m >= 0 && this.free[m]) { this.goal.push(m); this.keep.push(around(p[0], p[1], 0.36)); } }
    for (const d of r.doors) {
      if (d.kind === 'window') continue;
      this.keep.push(approach(d, r.i, d.gap + (d.kind === 'exit' ? 1.5 : 1.05), d.w > 1.3 ? 0.1 : -0.03));
      if (strict && !(d.kind === 'open' && d.w > 4)) this.keep.push(approach(d, r.i, d.gap + 1.5, 0.2, 0.9));
    }
    for (const e of plan.exits) {
      if (e.door.a === r.i) this.keep.push(around(e.spot[0], e.spot[1], 0.9));
      if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) this.keep.push(around(e.land[0], e.land[1], 1.2));
    }
    for (const l of plan.links) if (l.room === r.i) this.keep.push(around(l.spot[0], l.spot[1], 1));
    for (const s of f.stairs) { const q = stairRect(s, 0.3); if (overlaps(q, r.box)) this.keep.push(q); }
    for (const p of f.keep) if (plan.roomAt(p[0], p[1]) === r.i) this.keep.push(around(p[0], p[1], 0.5));
    if (this.goal.length) { this.base = this.walk(); this.goal = this.goal.filter((m) => this.seen[m] === this.n); }

    const rank = (d: Door) => { const o = plan.rooms[d.a === r.i ? d.b : d.a]; return !o ? 0 : /corridor|hall|lobby|concourse|stairs|restaurant|cafe|dining|bar/.test(o.kind) ? 1 : /bathroom|storage|restroom/.test(o.kind) ? 3 : 2; };
    this.door = r.doors.slice().sort((a, b) => rank(a) - rank(b) || b.w - a.w)[0];
    const c = rCenter(r.inner);
    this.entry = this.door ? { x: this.door.at[0], z: this.door.at[1], f: dirOf(...inward(this.door, r.i)) } : { x: c[0], z: c[1], f: 0 };
    this.findEdges();
    this.findRects();
  }

  private findEdges() {
    type Seg = { f: Dir; c: number; t0: number; t1: number; gaps: Gap[]; wall: Wall; ext: boolean };
    const segs: Seg[] = [];
    for (const w of new Set(this.r.walls)) {
      if (w.gap || w.len < 0.3 || Math.min(Math.abs(w.dx), Math.abs(w.dz)) > 0.03) continue;
      const sg = w.left === this.r.i ? 1 : -1, f = dirOf(-w.dz * sg, w.dx * sg), [fx, fz] = DV[f], ext = w.left < 0 || w.right < 0;
      const c = w.a[0] * fx + w.a[1] * fz + (ext ? 0 : HALF);
      const T = (t: number) => -(w.a[0] + w.dx * t) * fz + (w.a[1] + w.dz * t) * fx;
      const a = T(0), b = T(w.len);
      segs.push({ f, c, t0: Math.min(a, b), t1: Math.max(a, b), wall: w, ext, gaps: w.cuts.map((k) => { const p = T(k.t0), q = T(k.t1); return { t0: Math.min(p, q), t1: Math.max(p, q), y0: k.y0, y1: k.y1, door: k.kind !== 'window' }; }) });
    }
    segs.sort((a, b) => a.f - b.f || Math.round(a.c * 20) - Math.round(b.c * 20) || a.t0 - b.t0);
    const joined: Seg[] = [];
    for (const s of segs) {
      const l = joined[joined.length - 1];
      if (l && l.f === s.f && Math.abs(l.c - s.c) < 0.05 && s.t0 - l.t1 < 0.25) { l.t1 = Math.max(l.t1, s.t1); l.gaps.push(...s.gaps); l.c = Math.max(l.c, s.c); if (s.wall.len > l.wall.len) l.wall = s.wall; }
      else joined.push(s);
    }
    for (const s of joined) {
      const len = s.t1 - s.t0;
      if (len < 0.7) continue;
      const [fx, fz] = DV[s.f], o: At = { x: fx * s.c - fz * s.t0, z: fz * s.c + fx * s.t0, f: s.f };
      const e: Edge = { o, len, depth: 0, wall: s.wall, ext: s.ext, gaps: s.gaps.map((g) => ({ ...g, t0: g.t0 - s.t0, t1: g.t1 - s.t0 })).sort((a, b) => a.t0 - b.t0) };
      e.depth = Math.max(this.reach(e, len * 0.5), this.reach(e, len * 0.25), this.reach(e, len * 0.75));
      this.edges.push(e);
    }
    this.edges.sort((a, b) => b.len - a.len);
  }
  reach(e: Edge, t: number) {
    const p = mv(e.o, 0, t), [fx, fz] = DV[e.o.f];
    let best = 60;
    for (const ring of this.r.poly) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], ex = b[0] - a[0], ez = b[1] - a[1], den = fx * ez - fz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const s = ((a[0] - p.x) * ez - (a[1] - p.z) * ex) / den, u = ((a[0] - p.x) * fz - (a[1] - p.z) * fx) / den;
      if (s > 0.3 && u >= 0 && u <= 1 && s < best) best = s;
    }
    return best;
  }
  private findRects() {
    this.rects = [this.r.inner];
    if (rArea(this.r.inner) > this.r.area * 0.88) return;
    const cell = Math.max(0.25, Math.sqrt(rArea(this.r.box) / 6000)), g = new Grid(this.r.box, cell, 0), mask = new Uint8Array(g.n);
    g.fill(this.r.poly, (k) => (mask[k] = 1));
    const out: Rect[] = [];
    for (let i = 0; i < 4; i++) {
      const got = maxRect(mask, g.w, [0, 0, g.w, g.h]);
      if (!got) break;
      const [a, b, c, d] = got;
      const q = { x0: g.x0 + a * cell, z0: g.z0 + b * cell, x1: g.x0 + c * cell, z1: g.z0 + d * cell };
      if (i && (rArea(q) < 5 || Math.min(rw(q), rd(q)) < 1.8)) break;
      out.push(q);
      for (let y = b; y < d; y++) for (let x = a; x < c; x++) mask[y * g.w + x] = 0;
    }
    if (out.length) this.rects = out;
  }

  private cell(x: number, z: number) { const g = this.f.plan.grid, i = g.ci(x) - this.i0, j = g.cj(z) - this.j0; return i < 0 || j < 0 || i >= this.W || j >= this.H ? -1 : j * this.W + i; }
  private cells(r: Rect, fn: (m: number) => void) {
    const g = this.f.plan.grid, i1 = Math.min(this.W - 1, g.ci(r.x1) - this.i0), j1 = Math.min(this.H - 1, g.cj(r.z1) - this.j0);
    for (let j = Math.max(0, g.cj(r.z0) - this.j0); j <= j1; j++) for (let i = Math.max(0, g.ci(r.x0) - this.i0); i <= i1; i++) fn(j * this.W + i);
  }
  private walk() {
    const { free, seen, q, W } = this, id = ++this.n, N = free.length;
    let n = 0; q[n++] = this.goal[0]; seen[this.goal[0]] = id;
    for (let h = 0; h < n; h++) {
      const k = q[h], i = k % W;
      if (i > 0 && free[k - 1] && seen[k - 1] !== id) { seen[k - 1] = id; q[n++] = k - 1; }
      if (i < W - 1 && free[k + 1] && seen[k + 1] !== id) { seen[k + 1] = id; q[n++] = k + 1; }
      if (k >= W && free[k - W] && seen[k - W] !== id) { seen[k - W] = id; q[n++] = k - W; }
      if (k + W < N && free[k + W] && seen[k + W] !== id) { seen[k + W] = id; q[n++] = k + W; }
    }
    return n;
  }
  private block(rs: Rect[]) {
    if (!rs.length) return true;
    const undo: number[] = [];
    for (const r of rs) this.cells(inset(r, -0.3), (m) => { if (this.free[m] && !this.fixed[m]) { this.free[m] = 0; undo.push(m); } });
    if (!this.goal.length || !undo.length) return true;
    const n = this.walk();
    if (this.free[this.goal[0]] && this.goal.every((m) => this.seen[m] === this.n) && (this.base - n - undo.length) * this.f.plan.grid.cell ** 2 < 2.2) { this.base = n; return true; }
    for (const m of undo) this.free[m] = 1;
    return false;
  }

  m(id: M): Spec | null { return !id ? null : typeof id === 'string' ? spec(this.f, id) : id; }
  any(...ids: string[]): Spec | null { for (const id of ids) { const s = spec(this.f, id); if (s) return s; } return null; }
  has(...ids: string[]) { return ids.every((id) => !!spec(this.f, id)); }
  of(it: Item) { return this.specs.get(it)!; }
  pick<T>(l: readonly T[], k = 0): T { return l[(this.seed + k) % l.length]; }

  make(m: M, p: At, o: Opt = {}): Item | null {
    const s = this.m(m);
    if (!s) return null;
    const w = o.w ?? s.w, d = o.d ?? s.d, h = o.h ?? s.h, y = o.y ?? (s.def.hang ? this.r.h - h : s.def.y ?? 0);
    if (y + h > this.r.h + 0.01) return null;
    const it: Fitted = { kind: s.kind, src: s.fix ? s.id : `furn_${s.id}`, x: p.x, z: p.z, y, yaw: YAW[p.f], w, h, d, solid: !o.soft && !s.def.ghost && h > 0.3 && y < 0.3 && !s.def.hang, tint: this.seed % 97, room: this.r.i, seat: s.def.seat, model: s.key };
    if (s.fix) { delete it.model; it.fix = s.fix; it.tint = (this.seed + this.items.length) % 97; }
    this.specs.set(it, s);
    return it;
  }

  inside(r: Rect) {
    const b = this.r.box, I = this.r.inner;
    if (r.x0 < b.x0 - 0.02 || r.x1 > b.x1 + 0.02 || r.z0 < b.z0 - 0.02 || r.z1 > b.z1 + 0.02) return false;
    if (r.x0 >= I.x0 && r.x1 <= I.x1 && r.z0 >= I.z0 && r.z1 <= I.z1) return true;
    const e = Math.min(0.04, rw(r) / 3, rd(r) / 3), P = this.r.poly, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    return inPoly(P, r.x0 + e, r.z0 + e) && inPoly(P, r.x1 - e, r.z0 + e) && inPoly(P, r.x0 + e, r.z1 - e) && inPoly(P, r.x1 - e, r.z1 - e) && inPoly(P, cx, cz)
      && (rw(r) < 2.5 || (inPoly(P, cx, r.z0 + e) && inPoly(P, cx, r.z1 - e))) && (rd(r) < 2.5 || (inPoly(P, r.x0 + e, cz) && inPoly(P, r.x1 - e, cz)));
  }
  private glares(it: Item) {
    const top = it.y + it.h;
    if (top < 1.25 || it.seat || /plant|lamp|computer|curtain/.test(it.src!)) return false;
    const deep = this.view > 0 && top > 1.45 && /fridge|kitchenette/.test(it.src!);
    for (const d of this.r.windows) {
      if (Math.abs(d.at[0] - it.x) + Math.abs(d.at[1] - it.z) > d.w + it.w + it.d + 2 + this.view * 1.5) continue;
      const n = inward(d, this.r.i), x = it.x - d.at[0], z = it.z - d.at[1], q = itemRect(it);
      const hx = rw(q) / 2, hz = rd(q) / 2, o = x * n[0] + z * n[1], t = -x * n[1] + z * n[0];
      const ho = Math.abs(n[0]) * hx + Math.abs(n[1]) * hz, ht = Math.abs(n[1]) * hx + Math.abs(n[0]) * hz;
      const before = deep && o > 0 && o - ho < this.view && Math.abs(t) < ht + d.w / 2 + 0.15;
      if (!before && (o - ho > 0.65 || Math.min(t + ht, d.w / 2) - Math.max(t - ht, -d.w / 2) < 0.05)) continue;
      const sill = d.wall.cuts.find((c) => c.kind === 'window')?.y0 ?? 0.9;
      if (top > sill + (it.y > 0.5 ? 0 : 0.4)) return true;
    }
    return false;
  }
  fits(it: Item, loose = false) {
    const r = itemRect(it);
    if (!this.inside(r)) return false;
    if (it.h < 0.05) return true;
    if (this.glares(it)) return false;
    if (it.y >= 0.3) return !this.items.some((o) => o.h > 0.05 && o.y < it.y + it.h - 0.01 && o.y + o.h > it.y + 0.01 && overlaps(itemRect(o), inset(r, 0.01)));
    const q = inset(r, 0.01);
    if (this.taken.some((t) => overlaps(t, q)) || this.loose.some((t) => overlaps(t, q))) return false;
    if (this.keep.some((t) => overlaps(t, it.solid ? q : inset(r, 0.1)))) return false;
    return loose || !it.solid || !this.soft.some((t) => overlaps(t, inset(r, 0.06)));
  }
  clear(r: Rect, keep = false) { return this.inside(r) && !this.taken.some((t) => overlaps(t, r)) && (!keep || !this.keep.some((t) => overlaps(t, r))); }

  private add(it: Item) {
    this.items.push(it);
    if (it.solid) this.taken.push(itemRect(it)); else if (it.h > 0.05 && it.y < 0.3) this.loose.push(inset(itemRect(it), 0.05));
  }
  put(list: Bit[], zone?: Rect, loose = false): Item[] | null {
    const its: Item[] = [];
    for (const b of list) {
      const it = this.make(b.m, b.p, b.o), ok = !!it && this.fits(it, loose);
      if (ok) its.push(it!); else if (!b.opt) return null;
    }
    if (!its.length) return null;
    if (zone && !this.clear(inset(zone, 0.1))) return null;
    if (!this.block(its.filter((i) => i.solid).map(itemRect))) return null;
    for (const it of its) this.add(it);
    if (zone) this.soft.push(zone);
    return its;
  }
  adopt(it: Item) {
    const id = it.model?.split('|')[0];
    if (!id?.startsWith('furn_')) return false;
    const s = spec(this.f, id.slice(5));
    this.specs.set(it, s ?? { id: id.slice(5), kind: it.kind, key: it.model!, def: { size: [it.w, it.h, it.d] }, w: it.w, h: it.h, d: it.d, top: it.h });
    this.add(it);
    if (it.solid) this.block([itemRect(it)]) || this.cells(itemRect(it), (m) => { if (!this.fixed[m]) this.free[m] = 0; });
    return true;
  }
  behind(it: Item): { e: Edge; t: number } | null {
    const f = this.dir(it);
    for (const e of this.edges) {
      const a = this.aOf(e, it), t = this.tOf(e, it);
      if (e.o.f === f && a > 0 && a < it.d / 2 + 0.3 && t > 0 && t < e.len) return { e, t };
    }
    return null;
  }
  dir(it: Item): Dir { const [x, z] = yawForward(it.yaw); return dirOf(x, z); }
  fromDoor(p: { x: number; z: number }) { let m = 99; for (const d of this.r.doors) m = Math.min(m, Math.hypot(d.at[0] - p.x, d.at[1] - p.z)); return m; }
  one(m: M, p: At, o?: Opt, loose = false) { return this.put([bit(m, p, o)], undefined, loose)?.[0] ?? null; }

  on(host: Item | null | undefined, m: M, s = 0, a = 0, k = 0): Item | null {
    if (!host) return null;
    const f = this.dir(host), it = this.make(m, mv({ x: host.x, z: host.z, f }, a, s, k), { y: host.y + this.of(host).top, soft: true });
    if (it) this.items.push(it);
    return it;
  }
  lay(m: M, p: At, w?: number, d?: number) {
    const it = this.make(m, p, { w, d, soft: true });
    if (!it || !this.inside(itemRect(it)) || this.items.some((o) => o.h < 0.05 && overlaps(itemRect(o), itemRect(it)))) return null;
    this.items.push(it);
    return it;
  }

  at(e: Edge, t: number, a = 0) { return mv(e.o, a, t); }
  by(e: Edge, t: number, m: M, gap = 0.03) { return mv(e.o, gap + (this.m(m)?.d ?? 0) / 2, t); }
  tOf(e: Edge, p: { x: number; z: number }) { const [fx, fz] = DV[e.o.f]; return -(p.x - e.o.x) * fz + (p.z - e.o.z) * fx; }
  aOf(e: Edge, p: { x: number; z: number }) { const [fx, fz] = DV[e.o.f]; return (p.x - e.o.x) * fx + (p.z - e.o.z) * fz; }
  bare(e: Edge, t0: number, t1: number, y0 = 0, y1 = 9) {
    if (t0 < -0.01 || t1 > e.len + 0.01) return false;
    return !e.gaps.some((g) => g.t0 < t1 + 0.08 && g.t1 > t0 - 0.08 && (g.door ? y0 < g.y1 + 0.1 : y1 > g.y0 + (y0 > 0.5 ? -0.05 : 0.4) && y0 < g.y1 + 0.1));
  }
  runs(e: Edge, tall = false): [number, number][] {
    const out: [number, number][] = [];
    let t = 0.1;
    for (const g of e.gaps) { if (!g.door && !tall) continue; if (g.t0 - 0.15 > t) out.push([t, g.t0 - 0.15]); t = Math.max(t, g.t1 + 0.15); }
    if (e.len - 0.1 > t) out.push([t, e.len - 0.1]);
    return out;
  }
  far(p: { x: number; z: number }) { return dist(p, this.entry); }
  edgewise(e: Edge, t: number, w: number) { return Math.max(0, Math.min(t - w / 2, e.len - t - w / 2)); }
  glazed(e: Edge) { return e.gaps.some((g) => !g.door); }
  doored(e: Edge) { return e.gaps.some((g) => g.door); }

  seek(m: M, score: (e: Edge, t: number, p: At) => number, o: Seek = {}): Spot | null {
    const s = this.m(m);
    if (!s) return null;
    const w = o.w ?? s.w, top = o.top ?? s.h, cands: { e: Edge; t: number; p: At; sc: number }[] = [];
    for (const e of o.edges ?? this.edges) {
      const lo = w / 2 + 0.1, hi = e.len - w / 2 - 0.1;
      if (hi < lo || (o.d && e.depth < o.d)) continue;
      const n = Math.max(1, Math.ceil((hi - lo) / (o.step ?? 0.25)));
      for (let i = 0; i <= n; i++) {
        const t = lo + ((hi - lo) * i) / n;
        if (!this.bare(e, t - w / 2, t + w / 2, 0, top)) continue;
        const p = this.by(e, t, s, o.gap), sc = score(e, t, p);
        if (sc > -Infinity) cands.push({ e, t, p, sc });
      }
    }
    let tries = o.tries ?? 40;
    for (const c of spread(cands, tries)) {
      const first = this.make(s, c.p);
      if (!first) return null;
      if (!this.fits(first, o.loose)) continue;
      if (o.pad && !this.clear(rectAt(this.at(c.e, c.t, (o.d ?? s.d) / 2), w + o.pad * 2, o.d ?? s.d))) continue;
      if (--tries < 0) break;
      const d = o.d ?? s.d, zone = o.use ? rectAt(this.at(c.e, c.t, d + 0.03 + o.use / 2), Math.min(w, Math.max(0.5, w - 0.1)), o.use) : undefined;
      const items = this.put([bit(s, c.p), ...(o.more?.(c.p, c.e, c.t) ?? [])], zone, o.loose);
      if (items) return { ...c, items };
    }
    return null;
  }

  row(ids: M[], score: (e: Edge, t: number, p: At) => number, o: Seek & { space?: number; flip?: boolean } = {}): (Spot & { t0: number; t1: number }) | null {
    const list = ids.map((m) => this.m(m));
    if (!list.length || list.some((s) => !s)) return null;
    const L = (o.flip ? list.slice().reverse() : list) as Spec[], sp = o.space ?? 0.02;
    const w = L.reduce((a, s) => a + s.w, 0) + sp * (L.length - 1), d = Math.max(...L.map((s) => s.d));
    const offs: number[] = [];
    let x = -w / 2;
    for (const s of L) { offs.push(x + s.w / 2); x += s.w + sp; }
    const cands: { e: Edge; t: number; sc: number }[] = [];
    for (const e of o.edges ?? this.edges) {
      const lo = w / 2 + 0.1, hi = e.len - w / 2 - 0.1;
      if (hi < lo) continue;
      const n = Math.max(1, Math.ceil((hi - lo) / (o.step ?? 0.25)));
      for (let i = 0; i <= n; i++) {
        const t = lo + ((hi - lo) * i) / n;
        if (!L.every((s, k) => this.bare(e, t + offs[k] - s.w / 2, t + offs[k] + s.w / 2, 0, o.top ?? (s.h < 1.35 ? Math.min(s.h, 1.2) : s.h)))) continue;
        const sc = score(e, t, this.at(e, t, d / 2));
        if (sc > -Infinity) cands.push({ e, t, sc });
      }
    }
    let tries = o.tries ?? 30;
    for (const c of spread(cands, tries)) {
      const box = rectAt(this.at(c.e, c.t, 0.03 + d / 2), w, d);
      if (!this.clear(inset(box, 0.02), true)) continue;
      const bits = L.map((s, k) => bit(s, this.by(c.e, c.t + offs[k], s)));
      if (this.view > 0 && bits.some((b) => { const it = this.make(b.m, b.p); return !!it && this.glares(it); })) continue;
      if (--tries < 0) break;
      const use = o.use ?? 0.9;
      const items = this.put(bits, rectAt(this.at(c.e, c.t, d + 0.03 + use / 2), w - 0.1, use), o.loose);
      if (items) return { e: c.e, t: c.t, p: this.at(c.e, c.t, d / 2), items, t0: c.t - w / 2, t1: c.t + w / 2 };
    }
    return null;
  }

  float(w: number, d: number, score: (p: At) => number, build: (p: At) => Bit[], o: { pad?: number; dirs?: Dir[]; step?: number; tries?: number; loose?: boolean } = {}): { p: At; items: Item[] } | null {
    const cands: { p: At; sc: number }[] = [], pad = o.pad ?? 0.7, b = this.r.box;
    const step = o.step ?? Math.max(0.3, Math.sqrt(rArea(b) / 500));
    for (const f of o.dirs ?? [0, 1]) for (let x = b.x0 + 0.6; x < b.x1 - 0.6; x += step) for (let z = b.z0 + 0.6; z < b.z1 - 0.6; z += step) {
      const p = { x, z, f }, sc = score(p);
      if (sc > -Infinity) cands.push({ p, sc });
    }
    let tries = o.tries ?? 25;
    for (const c of spread(cands, tries)) {
      const core = rectAt(c.p, w, d);
      if (!this.clear(core, true) || !this.clear(inset(core, -pad))) continue;
      if (!o.loose && this.soft.some((t) => overlaps(t, core))) continue;
      if (--tries < 0) break;
      const items = this.put(build(c.p), undefined, o.loose);
      if (items) { if (pad > 0) this.soft.push(inset(core, -pad * 0.8)); return { p: c.p, items }; }
    }
    return null;
  }

  hang(m: M, e: Edge, t: number, y?: number, k = 1): Item | null {
    const s = this.m(m);
    if (!s) return null;
    const w = s.w * k, h = s.h * k, mid = (s.def.y ?? 1.2) + s.h / 2, yy = Math.min(y ?? mid - h / 2, this.r.h - h - 0.12);
    if (t - w / 2 < 0.15 || t + w / 2 > e.len - 0.15 || !this.bare(e, t - w / 2, t + w / 2, Math.max(yy, 0.6), yy + h)) return null;
    const it = this.make(s, this.at(e, t, s.d / 2 + 0.012), { y: yy, w, h, soft: true });
    if (!it || this.signed(it)) return null;
    const r = inset(itemRect(it), -0.04);
    if (this.items.some((o) => o.h > 0.05 && o.y < yy + h + 0.04 && o.y + o.h > yy - 0.04 && overlaps(itemRect(o), r))) return null;
    this.items.push(it);
    return it;
  }
  mount(m: M, e: Edge, t: number, y: number, w: number, h: number, d: number) {
    if (!this.bare(e, t - w / 2, t + w / 2, y, y + h)) return null;
    const it = this.make(m, this.at(e, t, d / 2 + 0.012), { y, w, h, d, soft: true });
    if (!it || this.items.some((o) => o.h > 0.05 && o.y < y + h && o.y + o.h > y && overlaps(itemRect(o), itemRect(it)))) return null;
    this.items.push(it);
    return it;
  }
  hangAny(m: M, y?: number, score: (e: Edge, t: number) => number = (e, t) => -Math.abs(t - e.len / 2) + e.len * 0.2, k = 1) {
    const c: { e: Edge; t: number; sc: number }[] = [];
    for (const e of this.edges) for (let t = 0.6; t < e.len - 0.5; t += 0.3) c.push({ e, t, sc: score(e, t) });
    c.sort((a, b) => b.sc - a.sc);
    for (const q of c) { const it = this.hang(m, q.e, q.t, y, k); if (it) return it; }
    return null;
  }
  sign(title: string, sub: string, bg: number, fg: number, w: number, h: number, y: number, score: (e: Edge, t: number) => number) {
    if (y + h > this.r.h - 0.1) return false;
    const c: { e: Edge; t: number; sc: number }[] = [];
    for (const e of this.edges) for (let t = w / 2 + 0.2; t < e.len - w / 2 - 0.2; t += 0.3) { const sc = score(e, t); if (sc > -Infinity) c.push({ e, t, sc }); }
    c.sort((a, b) => b.sc - a.sc);
    for (const { e, t } of c) {
      if (!this.bare(e, t - w / 2, t + w / 2, y, y + h)) continue;
      const r = inset(rectAt(this.at(e, t, 0.3), w, 0.6), -0.05);
      if (this.items.some((o) => o.y < y + h + 0.05 && o.y + o.h > y - 0.05 && overlaps(itemRect(o), r))) continue;
      this.signs.push({ e, t, y, w, h, title, sub, bg, fg });
      return true;
    }
    return false;
  }
  private signed(it: Item) { return this.signs.some((s) => it.y < s.y + s.h && it.y + it.h > s.y && overlaps(itemRect(it), rectAt(this.at(s.e, s.t, 0.1), s.w, 0.2))); }
  pictures(ids: string[], n: number, k = 1.15) {
    const done = this.items.filter((i) => i.kind === 'art').map((i) => ({ x: i.x, z: i.z }));
    for (let i = 0; i < n; i++) {
      const it = this.hangAny(this.pick(ids, i * 3), undefined, (e, t) => {
        const p = this.at(e, t), near = Math.min(6, ...done.map((q) => dist(p, q)));
        return near < 2.2 ? -99 : near + Math.min(e.len, 5) * 0.4 - Math.abs(t - e.len / 2) * 0.5;
      }, k);
      if (it) done.push(it);
    }
  }
  corner(m: M, near?: { x: number; z: number }) {
    const s = this.m(m);
    return s && this.seek(s, (e, t, p) => -this.edgewise(e, t, s.w) * 2 + (near ? -dist(p, near) : this.far(p) * 0.15), { top: 0, step: 0.3, tries: 10, loose: true });
  }
  stand(it: Item | null | undefined, role: Npc['role'] = 'staff', s = 0) {
    if (!it) return false;
    const f = YAW.indexOf(it.yaw) as Dir, p = mv({ x: it.x, z: it.z, f }, it.d / 2 + 0.4, s, 2), q = around(p.x, p.z, 0.25);
    if (!this.clear(q, true) || this.npcs.some((n) => dist(n, p) < 1.5)) return false;
    this.npcs.push({ x: p.x, z: p.z, yaw: YAW[p.f], role, room: this.r.i });
    this.soft.push(q);
    return true;
  }
  sit(it: Item | null | undefined) { if (it?.seat) this.npcs.push({ x: it.x, z: it.z, yaw: it.yaw, role: 'sit', room: this.r.i }); }

  tableSet(table: M, chair: M, p: At, per = 0, ends = false, sides = [1, -1]): Bit[] {
    const T = this.m(table), C = this.m(chair);
    if (!T || !C) return [];
    const n = per || Math.max(1, Math.floor(T.w / 0.7)), out = [bit(T, p)], off = T.d / 2 + C.d / 2 - 0.08;
    for (const sg of sides) for (let i = 0; i < n; i++) out.push(bit(C, mv(p, sg * off, ((i + 0.5) / n - 0.5) * T.w, sg > 0 ? 2 : 0), { soft: true }, true));
    if (ends) for (const sg of [1, -1]) out.push(maybe(C, mv(p, 0, sg * (T.w / 2 + C.d / 2 - 0.08), sg > 0 ? -1 : 1), { soft: true }));
    return out;
  }

  done() {
    for (const i of this.items) if (i.model && i.kind !== 'art' && i.src?.startsWith('furn_')) hold(this.f.plan, this.r.i, i.model);
    return { items: this.items, npcs: this.npcs };
  }
}
