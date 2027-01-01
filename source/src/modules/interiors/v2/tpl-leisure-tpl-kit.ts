import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { vocab, type ItemDef } from '../catalog.ts';
import { anchors, itemRect, stairRect, type Item, type Npc } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { Grid, inPoly, inset, overlaps, rArea, rectOf, segDist, type Rect } from '../geom.ts';
import { sideOf, wayIn, type Side } from '../looks/site.ts';
import type { Cut, Door, PRoom, Wall } from '../plan.ts';
import type { Floor, Laid } from './pass.ts';

export interface Piece { kind: string; src: string; def: ItemDef; model?: string; w: number; h: number; d: number }
export type Dir = 0 | 1 | 2 | 3;
export const SIDES: XZ[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const around = (p: XZ, e: number): Rect => ({ x0: p[0] - e, x1: p[0] + e, z0: p[1] - e, z1: p[1] + e });
export const union = (l: Rect[]): Rect => rectOf(l.flatMap((q): XZ[] => [[q.x0, q.z0], [q.x1, q.z1]]));
export const listed = (r: PRoom) => new Set((Array.isArray(r.src.furnishings) ? r.src.furnishings : []).map((f) => vocab(f?.item ?? '')));
export const words = (r: PRoom) => `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();

export class Frame {
  n: XZ; t: XZ; W: number; D: number; o: XZ;
  constructor(b: Rect, n: XZ) {
    this.n = n; this.t = [n[1], -n[0]];
    const c: XZ[] = [[b.x0, b.z0], [b.x1, b.z1]], u = c.map((p) => dot(p, this.t)), v = c.map((p) => dot(p, n));
    const u0 = Math.min(...u), v0 = Math.min(...v);
    this.W = Math.abs(u[1] - u[0]); this.D = Math.abs(v[1] - v[0]);
    this.o = [this.t[0] * u0 + n[0] * v0, this.t[1] * u0 + n[1] * v0];
  }
  at(u: number, v: number): XZ { return [this.o[0] + this.t[0] * u + this.n[0] * v, this.o[1] + this.t[1] * u + this.n[1] * v]; }
  of(p: XZ): [number, number] { const d: XZ = [p[0] - this.o[0], p[1] - this.o[1]]; return [dot(d, this.t), dot(d, this.n)]; }
  dir(f: Dir): XZ { return [this.n, this.t, [-this.n[0], -this.n[1]], [-this.t[0], -this.t[1]]][f] as XZ; }
  box(u0: number, v0: number, u1: number, v1: number) { return rectOf([this.at(u0, v0), this.at(u1, v1)]); }
}

function runs(r: PRoom): Side[] {
  const groups = new Map<string, { n: XZ; d: XZ; off: number; l: { a: number; b: number; cuts: Cut[]; w: Wall }[] }>();
  for (const w of new Set(r.walls)) {
    const s = sideOf(r, w), d: XZ = [s.n[1], -s.n[0]], p = s.at(0), q = s.at(s.len), off = dot(p, s.n), a = dot(p, d), b = dot(q, d);
    const key = `${Math.round(s.n[0] * 50)},${Math.round(s.n[1] * 50)},${Math.round(off * 10)}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { n: s.n, d, off, l: [] }));
    const sg = b >= a ? 1 : -1;
    g.l.push({ a: Math.min(a, b), b: Math.max(a, b), w, cuts: w.cuts.map((c) => ({ ...c, t0: Math.min(a + sg * c.t0, a + sg * c.t1), t1: Math.max(a + sg * c.t0, a + sg * c.t1) })) });
  }
  const out: Side[] = [];
  for (const { n, d, off, l } of groups.values()) {
    l.sort((p, q) => p.a - q.a);
    const at = (t: number, e = 0): XZ => [d[0] * t + n[0] * (off + e), d[1] * t + n[1] * (off + e)];
    for (let i = 0; i < l.length;) {
      const a = l[i].a, cuts = [...l[i].cuts], w0 = l[i].w;
      let b = l[i++].b;
      while (i < l.length && l[i].a - b < 0.3) { b = Math.max(b, l[i].b); cuts.push(...l[i++].cuts); }
      if (b - a < 0.8) continue;
      const w: Wall = { ...w0, a: at(a), b: at(b), dx: d[0], dz: d[1], len: b - a, cuts: cuts.map((c) => ({ ...c, t0: c.t0 - a, t1: c.t1 - a })) };
      out.push({ w, n, off: 0, len: b - a, at: (t, e = 0) => at(a + t, e) });
    }
  }
  return out;
}

export class Missing extends Error {}

export class Room {
  f: Floor; r: PRoom; R: () => number; low: boolean; has: Set<string>; text: string;
  items: Item[] = []; npcs: Npc[] = [];
  zones: Rect[];
  taken: Rect[] = [];
  ways: XZ[]; door: Door | undefined; sides: Side[];
  open = false;
  want = 0; full = false; long = false;
  shows?: number;
  private stock = new Map<string, Piece>();

  constructor(f: Floor, r: PRoom, clear = 1.9) {
    this.f = f; this.r = r; this.R = makeRng(11, `leisure:${f.b.id}:${r.src.id}`);
    this.low = (f.opts.density ?? 1) < 0.8; this.has = listed(r); this.text = words(r);
    this.ways = anchors(f.plan, r, f.keep);
    this.door = wayIn(f.plan, r);
    this.sides = runs(r);
    this.zones = this.ways.map((p) => around(p, 0.6));
    for (const d of r.doors) if (d.kind !== 'window') this.zones.push(approach(d, r.i, d.gap + clear, -0.15));
    for (const e of f.plan.exits) {
      if (e.door.a === r.i) this.zones.push(around(e.spot, 1.1));
      if (e.land && f.plan.roomAt(e.land[0], e.land[1]) === r.i) this.zones.push(around(e.land, 1.6));
    }
    for (const s of f.stairs) if (s.link.room === r.i) this.zones.push(stairRect(s, 0.6));
    for (const l of f.plan.links) if (l.room === r.i) this.zones.push(around(l.spot, 1.2), around(l.at, 1.2));
  }
  asks(re: RegExp) { for (const k of this.has) if (re.test(k)) return true; return false; }

  m(asset: string, kind = 'custom', src = kind === 'custom' ? asset.replace(/^[a-z]+_/, '') : kind): Piece {
    const key = `${asset}|${kind}|${src}`;
    let p = this.stock.get(key);
    if (!p) {
      const g = this.f.exact(`furn_${asset}`, kind);
      if (!g) throw new Missing(asset);
      const [w, h, d] = g.def.size;
      this.stock.set(key, (p = { kind, src, def: g.def, model: g.key, w, h, d }));
    }
    return p;
  }
  own(name: string, w: number, h: number, d: number, ghost = true): Piece { return { kind: 'custom', src: `leisure-tpl:${name}`, def: { size: [w, h, d], ghost }, w, h, d }; }

  make(p: Piece, at: XZ, face: XZ, o: { y?: number; tint?: number; solid?: boolean; w?: number; h?: number; d?: number } = {}): Item {
    const y = o.y ?? (p.def.hang ? this.r.h - p.h : p.def.y ?? 0), h = o.h ?? p.h;
    const it: Item = { kind: p.kind, src: p.src, x: at[0], z: at[1], y, yaw: yawFromDir(face[0], face[1]), w: o.w ?? p.w, h, d: o.d ?? p.d, solid: o.solid ?? (!p.def.ghost && h > 0.3 && y < 1 && !p.def.hang), tint: o.tint ?? 0, room: this.r.i };
    if (p.def.seat) it.seat = true;
    if (p.model) it.model = p.model;
    if (p.def.parts && it.w === p.def.size[0]) it.parts = p.def.parts;
    return it;
  }
  put(F: Frame, p: Piece, u: number, v: number, f: Dir, o?: Parameters<Room['make']>[3]) { return this.make(p, F.at(u, v), F.dir(f), o); }

  holds(q: Rect) {
    const { plan } = this.f, k = plan.grid.idx((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2);
    if (k < 0 || plan.cellRoom[k] !== this.r.i) return false;
    const b = this.r.inner;
    if (q.x0 >= b.x0 - 0.01 && q.x1 <= b.x1 + 0.01 && q.z0 >= b.z0 - 0.01 && q.z1 <= b.z1 + 0.01) return true;
    return inPoly(this.r.poly, q.x0, q.z0) && inPoly(this.r.poly, q.x1, q.z0) && inPoly(this.r.poly, q.x0, q.z1) && inPoly(this.r.poly, q.x1, q.z1) && inPoly(this.r.poly, (q.x0 + q.x1) / 2, q.z0) && inPoly(this.r.poly, (q.x0 + q.x1) / 2, q.z1) && inPoly(this.r.poly, q.x0, (q.z0 + q.z1) / 2) && inPoly(this.r.poly, q.x1, (q.z0 + q.z1) / 2);
  }
  free(q: Rect, gap = 0) {
    if (!this.holds(q) || this.zones.some((z) => overlaps(z, q))) return false;
    const g = gap ? inset(q, -gap) : q;
    return !this.taken.some((t) => overlaps(t, g));
  }
  add(...its: Item[]) { for (const i of its) { this.items.push(i); if ((i.solid || i.seat) && i.y < 0.5) this.taken.push(itemRect(i)); } return its[0]; }
  try(its: Item[], gap = 0) {
    const q = union(its.map(itemRect));
    if (!this.free(q, gap)) return false;
    for (const i of its) this.items.push(i);
    this.taken.push(q);
    return true;
  }
  one(it: Item, gap = 0) { return this.try([it], gap) ? it : null; }

  walks(width = 1.4, avoid: Rect[] = [], hug = 3) {
    const { plan } = this.f, r = this.r;
    if (this.open) return;
    const pts: XZ[] = [];
    for (const p of this.ways) if (!pts.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.2)) pts.push(p);
    if (pts.length < 2) return;
    const g = new Grid(r.box, Math.max(0.4, Math.sqrt(rArea(r.box) / 5000))), n = g.n;
    const open = new Uint8Array(n), cost = new Float32Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), edge = new Uint8Array(n);
    g.fill(r.poly, (k) => { const c = plan.grid.idx(g.cx(k), g.cz(k)); if (c >= 0 && plan.cellRoom[c] === r.i && plan.block[c] !== 1) open[k] = 1; });
    for (const q of avoid) g.forRect(inset(q, -width / 2), (k) => { open[k] = 0; });
    const reach = Math.max(1, Math.round(1.6 / g.cell));
    for (let k = 0; k < n; k++) if (open[k] && (!open[k - reach] || !open[k + reach] || !open[k - reach * g.w] || !open[k + reach * g.w])) edge[k] = 1;
    const cell = (p: XZ) => {
      let best = -1, bd = Infinity;
      g.forRect(around(p, 2), (k) => { if (!open[k]) return; const d = Math.hypot(g.cx(k) - p[0], g.cz(k) - p[1]); if (d < bd) { bd = d; best = k; } });
      return best;
    };
    const ends = pts.map(cell).filter((k) => k >= 0);
    if (ends.length < 2) return;
    const tree = new Uint8Array(n);
    tree[ends[0]] = 1;
    const nb = [1, -1, g.w, -g.w];
    for (const goal of ends.slice(1)) {
      if (tree[goal]) continue;
      cost.fill(Infinity); prev.fill(-1);
      const buckets: number[][] = [[goal]];
      cost[goal] = 0;
      let hit = -1;
      for (let b = 0; b < buckets.length && hit < 0; b++) for (const k of buckets[b] ?? []) {
        if (cost[k] < b) continue;
        if (tree[k]) { hit = k; break; }
        for (const o of nb) {
          const m = k + o;
          if (!open[m]) continue;
          const c = b + (edge[m] ? 2 : hug);
          if (c < cost[m]) { cost[m] = c; prev[m] = k; (buckets[c] ??= []).push(m); }
        }
      }
      if (hit < 0) continue;
      let a = hit, k = hit, dir = 0;
      const close = (p: number, q: number) => this.zones.push(inset(rectOf([[g.cx(p), g.cz(p)], [g.cx(q), g.cz(q)]]), -width / 2));
      while (prev[k] >= 0) {
        const m = prev[k];
        tree[m] = 1;
        if (dir && m - k !== dir) { close(a, k); a = k; }
        dir = m - k; k = m;
      }
      close(a, k);
    }
    for (let i = 0; i < pts.length; i++) { const k = cell(pts[i]); if (k >= 0) this.zones.push(inset(rectOf([pts[i], [g.cx(k), g.cz(k)]]), -0.5)); }
  }

  joined() {
    if (this.ways.length < 2) return true;
    const { plan } = this.f, r = this.r, g = new Grid(r.box, Math.max(0.3, Math.sqrt(rArea(r.box) / 8000))), ok = new Uint8Array(g.n);
    g.fill(r.poly, (k) => { const c = plan.grid.idx(g.cx(k), g.cz(k)); if (c >= 0 && plan.cellRoom[c] === r.i && plan.block[c] !== 1) ok[k] = 1; });
    for (const i of this.items) if (i.solid && i.y < 1) g.forRect(inset(itemRect(i), -0.3), (k) => { ok[k] = 0; });
    const cell = (p: XZ) => { let best = -1, bd = Infinity; g.forRect(around(p, 1.2), (k) => { const d = Math.hypot(g.cx(k) - p[0], g.cz(k) - p[1]); if (ok[k] && d < bd) { bd = d; best = k; } }); return best; };
    const ends = this.ways.map(cell);
    if (ends.some((k) => k < 0)) return false;
    const seen = new Uint8Array(g.n), todo = [ends[0]];
    seen[ends[0]] = 1;
    while (todo.length) { const k = todo.pop()!; for (const m of [k + 1, k - 1, k + g.w, k - g.w]) if (ok[m] && !seen[m]) { seen[m] = 1; todo.push(m); } }
    return ends.every((k) => seen[k]);
  }

  ranked(score: (F: Frame) => number = () => 0, b = this.r.inner): Frame[] {
    const all: [Frame, number][] = [];
    for (const n of SIDES) {
      const F = new Frame(b, n);
      let s = score(F) + Math.min(1.6, F.D / F.W) * 4;
      if (this.door) s += (F.of(this.door.at)[1] / F.D) * 6;
      for (const d of this.r.doors) {
        const [u, v] = F.of(d.at);
        if (v < 1.5 && u > -0.5 && u < F.W + 0.5) s -= 3 + (Math.abs(u - F.W / 2) < F.W / 4 ? 3 : 0);
      }
      all.push([F, s]);
    }
    return all.sort((p, q) => q[1] - p[1]).map((p) => p[0]);
  }

  wallAt(F: Frame, u: number, f: Dir = 0, v = 0): { s: Side; t: number; v: number; off: number } | null {
    const n = F.dir(f), p = F.at(u, v);
    let best: { s: Side; t: number; v: number; off: number } | null = null;
    for (const s of this.sides) {
      if (dot(s.n, n) < 0.95) continue;
      const { t } = segDist(p[0], p[1], s.w.a, s.w.b), q = s.at(t * s.len), d: XZ = [p[0] - q[0], p[1] - q[1]], off = dot(d, s.n);
      if (Math.abs(d[0] * s.w.dx + d[1] * s.w.dz) > 0.05 || off < -0.5) continue;
      if (!best || off < best.off) best = { s, t: t * s.len, v: F.of(q)[1], off };
    }
    return best;
  }
  mount(F: Frame, p: Piece, u: number, y: number, o: { tint?: number; w?: number; h?: number } = {}, cover = false) {
    const w = this.wallAt(F, u);
    if (!w) return null;
    for (const k of [0, 0.6, -0.6, 1.2, -1.2, 2, -2, 3, -3]) { const it = this.hang(w.s, p, w.t + k, y, o, false, cover); if (it) return it; }
    return null;
  }
  clear(s: Side, y0 = 0, y1 = 2.2, pad = 0.25, cover = false): [number, number][] {
    const out: [number, number][] = [];
    let t = pad;
    for (const c of s.w.cuts.filter((c) => c.y0 < y1 && c.y1 > y0 && !(cover && c.kind === 'window')).sort((a, b) => a.t0 - b.t0)) { if (c.t0 - pad > t) out.push([t, c.t0 - pad]); t = Math.max(t, c.t1 + pad); }
    if (s.len - pad > t) out.push([t, s.len - pad]);
    return out;
  }
  private hung: { x: number; z: number; e: number }[] = [];
  hang(s: Side, p: Piece, t: number, y = p.def.y ?? 1.2, o: { tint?: number; w?: number; h?: number } = {}, behind = false, cover = false) {
    const w = o.w ?? p.w, h = o.h ?? p.h, at = s.at(t, p.d / 2 + 0.01);
    if (y + h > this.r.h - 0.1 || !this.clear(s, y - 0.1, y + h + 0.1, 0.15, cover).some(([a, b]) => t - w / 2 >= a && t + w / 2 <= b)) return null;
    if (this.hung.some((q) => Math.hypot(q.x - at[0], q.z - at[1]) < q.e + w / 2 - 0.01)) return null;
    if (!behind && this.items.some((i) => i.y + i.h > y && i.solid && i.y < y + h && overlaps(itemRect(i), around(s.at(t, 0.3), Math.min(0.5, w / 2))))) return null;
    this.hung.push({ x: at[0], z: at[1], e: w / 2 });
    return this.add(this.make(p, at, s.n, { y, solid: false, ...o }));
  }
  against(p: Piece, goal?: XZ, o: { sides?: Side[]; gap?: number; front?: number; windows?: boolean } = {}) {
    const cand: { s: Side; t: number; v: number }[] = [];
    for (const s of o.sides ?? this.sides) {
      if (Math.min(Math.abs(s.n[0]), Math.abs(s.n[1])) > 0.05) continue;
      for (const [a, b] of this.clear(s, 0, o.windows ? 0.3 : Math.min(p.h, 2), 0.15)) for (let t = a + p.w / 2; t <= b - p.w / 2 + 1e-6; t += 0.4) {
        const q = s.at(t);
        cand.push({ s, t, v: goal ? Math.hypot(q[0] - goal[0], q[1] - goal[1]) : -s.len + Math.abs(t - s.len / 2) * 0.1 });
      }
    }
    cand.sort((m, n) => m.v - n.v);
    const low = this.items.filter((i) => i.kind === 'fountain');
    for (const { s, t } of cand) {
      const it = this.make(p, s.at(t, p.d / 2 + 0.05), s.n), ahead = rectOf([s.at(t - p.w / 2, p.d + 0.1), s.at(t + p.w / 2, p.d + (o.front ?? 0.9))]);
      if (low.some((i) => overlaps(inset(itemRect(i), -0.2), itemRect(it)))) continue;
      if (this.holds(ahead) && !this.taken.some((q) => overlaps(q, ahead)) && this.one(it, o.gap ?? 0.2)) return it;
    }
    return null;
  }
  sit(it: Item, off = 0) {
    const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
    this.npcs.push({ x: it.x + c * off, z: it.z - s * off, yaw: it.yaw, role: 'sit', room: this.r.i });
  }
  lead(at: XZ, face: XZ) {
    const off: XZ[] = [];
    for (let a = -2.5; a <= 2.5; a += 0.5) for (let b = -2.5; b <= 2.5; b += 0.5) off.push([a, b]);
    off.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
    const solid = this.items.filter((i) => i.y < 1.4 && i.h > 0.3).map((i) => inset(itemRect(i), -0.4));
    for (const [a, b] of off) {
      const p: XZ = [at[0] + a, at[1] + b];
      if (!this.holds(around(p, 0.5)) || solid.some((q) => overlaps(q, around(p, 0.05))) || this.r.doors.some((d) => Math.hypot(d.at[0] - p[0], d.at[1] - p[1]) < 2.2)) continue;
      this.npcs.push({ x: p[0], z: p[1], yaw: yawFromDir(face[0], face[1]), role: 'staff', room: this.r.i });
      return true;
    }
    return false;
  }
  done(): Laid { return { items: this.items, npcs: this.npcs }; }
}

export function tableSet(R: Room, F: Frame, table: Piece, chair: Piece, u: number, v: number, f: Dir = 0, ends = false): Item[] {
  const t = R.put(F, table, u, v, f), out = [t], per = Math.max(1, Math.floor((table.w + 0.1) / (R.full ? 0.62 : 0.75))), a = F.dir(f), b: XZ = [-a[1], a[0]];
  const off = table.d / 2 + chair.d / 2 - 0.08;
  for (const s of [-1, 1]) for (let i = 0; i < per; i++) {
    const o = ((i + 0.5) / per - 0.5) * table.w;
    out.push(R.make(chair, [t.x + a[0] * off * s + b[0] * o, t.z + a[1] * off * s + b[1] * o], [-a[0] * s, -a[1] * s]));
  }
  if (ends) for (const s of [-1, 1]) { const e = table.w / 2 + chair.d / 2 - 0.05; out.push(R.make(chair, [t.x + b[0] * e * s, t.z + b[1] * e * s], [-b[0] * s, -b[1] * s])); }
  return out;
}

export function ring(R: Room, at: XZ, table: Piece, chair: Piece, n: number, e: number, skip = -1): Item[] {
  const out = [R.make(table, at, [0, 1])];
  for (let i = 0; i < n; i++) {
    if (i === skip) continue;
    const a = (i / n) * Math.PI * 2, d: XZ = [Math.cos(a), Math.sin(a)];
    out.push(R.make(chair, [at[0] + d[0] * e, at[1] + d[1] * e], [-d[0], -d[1]]));
  }
  return out;
}

export function atop(R: Room, t: Item, p: Piece, y = t.h, off = 0) {
  return R.add(R.make(p, [t.x + Math.cos(t.yaw) * off, t.z - Math.sin(t.yaw) * off], [-Math.sin(t.yaw), -Math.cos(t.yaw)], { y, solid: false }));
}

export type Make = (u: number, v: number, i: number) => Item[];
export function grid(R: Room, F: Frame, make: Make, su: number, sv: number, most: number, gap: number, o: { u0?: number; u1?: number; v0?: number; v1?: number; stagger?: boolean } = {}): Item[][] {
  const u0 = o.u0 ?? 0, u1 = o.u1 ?? F.W, v0 = o.v0 ?? 0, v1 = o.v1 ?? F.D;
  if (most <= 0 || u1 <= u0 || v1 <= v0) return [];
  let best: Item[][] = [];
  const nu = Math.max(1, Math.floor((u1 - u0) / su + 0.35)), nv = Math.max(1, Math.floor((v1 - v0) / sv + 0.35));
  const du = Math.max(su, (u1 - u0) / nu), dv = Math.max(sv, (v1 - v0) / nv);
  for (const [a, b] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5], [0.25, 0.25], [-0.25, -0.25]]) {
    const got: Item[][] = [], mark = R.taken.length, had = R.items.length;
    for (let j = -1; j <= nv; j++) for (let i = -1; i <= nu; i++) {
      if (got.length >= most) break;
      const u = (u0 + u1) / 2 + (i - (nu - 1) / 2 + a + (o.stagger && j % 2 ? 0.5 : 0)) * du, v = (v0 + v1) / 2 + (j - (nv - 1) / 2 + b) * dv;
      if (u < u0 || u > u1 || v < v0 || v > v1) continue;
      const g = make(u, v, got.length);
      if (R.try(g, gap)) got.push(g);
    }
    R.taken.length = mark; R.items.length = had;
    if (got.length > best.length) best = got;
    if (best.length >= most) break;
  }
  for (const g of best) R.try(g, gap);
  return best;
}

export function near(R: Room, make: (u: number, v: number) => Item[], u: number, v: number, gap = 0.3, reach = 3): Item[] | null {
  const offs: [number, number][] = [];
  for (let a = -reach; a <= reach; a += 0.5) for (let b = -reach; b <= reach; b += 0.5) offs.push([a, b]);
  offs.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
  for (const [a, b] of offs) { const g = make(u + a, v + b); if (R.try(g, gap)) return g; }
  return null;
}

export function backing(R: Room, F: Frame, need: number, cover = false) {
  let best = 0;
  for (const s of R.sides) {
    if (dot(s.n, F.n) < 0.95) continue;
    const v = F.of(s.at(s.len / 2))[1];
    if (v > 1 || v < -3) continue;
    for (const [a, b] of R.clear(s, 0.3, 2.4, 0.25, cover)) {
      const u = F.of(s.at((a + b) / 2))[0];
      if (Math.abs(u - F.W / 2) < F.W * 0.35) best = Math.max(best, Math.min(need, b - a));
    }
  }
  return best / need;
}
