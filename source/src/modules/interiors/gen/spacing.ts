import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import { Grid, clamp, inRect, inset, rArea, rCenter, rd, rw, segDist, type Rect } from '../geom.ts';
import type { Door, Plan, PRoom } from '../plan.ts';

export const WALK = 1.7;

export type Zone = 'commons' | 'nook';
export function zoneOf(r: PRoom): Zone | undefined {
  const z = (r.src as { zone?: unknown }).zone ?? (r as { zone?: unknown }).zone;
  return z === 'commons' || z === 'nook' ? z : undefined;
}

export function foot(i: { x: number; z: number; w: number; d: number; yaw: number }): Rect {
  const c = Math.abs(Math.cos(i.yaw)), s = Math.abs(Math.sin(i.yaw)), hx = (c * i.w + s * i.d) / 2, hz = (s * i.w + c * i.d) / 2;
  return { x0: i.x - hx, z0: i.z - hz, x1: i.x + hx, z1: i.z + hz };
}
export const union = (a: Rect, b: Rect): Rect => ({ x0: Math.min(a.x0, b.x0), z0: Math.min(a.z0, b.z0), x1: Math.max(a.x1, b.x1), z1: Math.max(a.z1, b.z1) });
const gapOf = (a: Rect, b: Rect) => Math.hypot(Math.max(a.x0 - b.x1, b.x0 - a.x1, 0), Math.max(a.z0 - b.z1, b.z0 - a.z1, 0));
const onFloor = (i: Item) => (i.solid || !!i.seat) && i.y < 0.5;
export const inwardOf = (d: Door, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);

const EASED = new Set<string>(['office', 'open_office', 'lab', 'computer_lab', 'meeting', 'library', 'lounge', 'lobby', 'dining', 'ballroom', 'classroom', 'studio', 'game_room', 'gallery', 'kitchen', 'bank']);
export function eased(r: PRoom, raw: string, special: boolean) {
  if (zoneOf(r)) return true;
  return !special && EASED.has(r.kind) && !(r.src.tenant && /dining|ballroom/.test(r.kind)) && !r.src.unit && !r.src.home && raw !== 'stacks' && raw !== 'observatory_dome';
}

export function walkWidth(r: PRoom) {
  const side = Math.min(rw(r.inner), rd(r.inner));
  if (r.area > 250) return Math.min(2.0, Math.max(1.5, side / 4));
  return r.doors.length > 1 || r.area > 40 ? clamp(side * 0.52, 1.5, WALK) : clamp(side * 0.4, 1.1, WALK);
}

export function routeOf(plan: Plan): { a: XZ; b: XZ; width: number }[] {
  const runs = (plan.floor as { route?: { runs?: { a: XZ; b: XZ; width: number }[] } }).route?.runs;
  return Array.isArray(runs) ? runs.filter((q) => q?.a && q.b).map((q) => ({ a: plan.frame.toLocal(q.a[0], q.a[1]), b: plan.frame.toLocal(q.b[0], q.b[1]), width: Number(q.width) || WALK })) : [];
}

const OUT = -1, OPEN = 0;

export class Space {
  g: Grid; r: PRoom;
  m: Int32Array;
  keep: Uint8Array;
  clear: Float32Array;
  edge: Float32Array;
  ends: number[] = [];
  inner: number[] = [];
  width: number;
  groups: Group[] = [];

  constructor(plan: Plan, r: PRoom, ways: XZ[]) {
    this.r = r; this.width = walkWidth(r);
    const g = (this.g = new Grid(r.box, Math.max(0.2, Math.sqrt(rArea(r.box) / 16000)), 1)), pg = plan.grid;
    const m = (this.m = new Int32Array(g.n).fill(OUT));
    this.keep = new Uint8Array(g.n);
    g.fill(r.poly, (k) => { const q = pg.idx(g.cx(k), g.cz(k)); if (q >= 0 && plan.cellRoom[q] === r.i) m[k] = OPEN; });
    this.edge = this.field();
    this.clear = this.edge;
    const half = this.width / 2, deep = clamp(r.area / 18, 1.3, 2.2);
    const stops: XZ[] = [];
    for (const d of r.doors) {
      const n = inwardOf(d, r.i), hw = Math.max(Math.min(d.w, 3) / 2 + 0.2, half), o = (d.a === r.i ? 0 : d.gap || 0) + deep / 2, c: XZ = [d.at[0] + n[0] * o, d.at[1] + n[1] * o];
      const ax = Math.abs(n[0]), az = Math.abs(n[1]), ex = (ax * deep) / 2 + az * hw, ez = (az * deep) / 2 + ax * hw;
      this.reserve({ x0: c[0] - ex, x1: c[0] + ex, z0: c[1] - ez, z1: c[1] + ez });
      if (d.kind === 'open' && d.w > 4 && zoneOf(r)) for (let t = -d.w / 2 + 1; t <= d.w / 2 - 1; t += 1) {
        const x = d.at[0] - n[1] * t + n[0] * 0.6, z = d.at[1] + n[0] * t + n[1] * 0.6;
        this.reserve({ x0: x - 0.6, x1: x + 0.6, z0: z - 0.6, z1: z + 0.6 });
      }
      const s = (d.a === r.i ? 0 : d.gap || 0) + half + 0.25;
      stops.push([d.at[0] + n[0] * s, d.at[1] + n[1] * s]);
    }
    for (const w of ways) {
      this.reserve({ x0: w[0] - 0.75, x1: w[0] + 0.75, z0: w[1] - 0.75, z1: w[1] + 0.75 });
      if (!r.doors.some((d) => Math.hypot(d.at[0] - w[0], d.at[1] - w[1]) < 1.8)) stops.push(w);
    }
    let unreached = 0;
    const ends = () => { this.ends = []; unreached = 0; for (const s of stops) { const k = this.stand(s); if (k < 0) unreached++; else if (!this.ends.includes(k)) this.ends.push(k); } };
    ends();
    if (stops.length === 1 && this.ends.length === 1 && Math.max(rw(r.inner), rd(r.inner)) > 4.5) {
      const b = r.inner, c = rCenter(b), far = Math.hypot(c[0] - stops[0][0], c[1] - stops[0][1]);
      const core = { x0: c[0] - rw(b) * 0.3, x1: c[0] + rw(b) * 0.3, z0: c[1] - rd(b) * 0.3, z1: c[1] + rd(b) * 0.3 };
      g.forRect(core, (k) => { if (this.edge[k] >= half && Math.hypot(g.cx(k) - stops[0][0], g.cz(k) - stops[0][1]) > far * 0.8) this.inner.push(k); });
      const mid = this.stand(c);
      if (this.inner.length && mid >= 0) this.ends.push(this.inner.includes(mid) ? mid : this.inner[0]); else this.inner = [];
    }
    let seen = this.reach();
    const count = () => this.ends.filter((k) => seen[k]).length;
    if (!this.inner.length && stops.length > 1 && (unreached > 0 || count() < this.ends.length)) {
      const at = (w: number) => { this.width = w; ends(); seen = this.reach(); return count(); };
      let w = this.width;
      const most = at(1.1);
      while (at(w) < most && w > 1.1) w = Math.max(1.1, w - 0.15);
    }
    if (r.kind !== 'stairs' && plan.links.some((l) => l.room === r.i)) for (let k = 0; k < g.n; k++) if (this.edge[k] > 1 && plan.block[pg.idx(g.cx(k), g.cz(k))] === 1) this.keep[k] = 1;
    if (zoneOf(r) || r.kind === 'lobby') for (const q of routeOf(plan)) {
      const hw = clamp(q.width, 2, 2.8) / 2;
      const box = { x0: Math.min(q.a[0], q.b[0]) - hw, x1: Math.max(q.a[0], q.b[0]) + hw, z0: Math.min(q.a[1], q.b[1]) - hw, z1: Math.max(q.a[1], q.b[1]) + hw };
      if (box.x1 < r.box.x0 || box.x0 > r.box.x1 || box.z1 < r.box.z0 || box.z0 > r.box.z1) continue;
      g.forRect(box, (k) => { if (m[k] === OPEN && segDist(g.cx(k), g.cz(k), q.a, q.b).d < hw) this.keep[k] = 1; });
    }

    this.ends = this.ends.filter((k) => seen[k]);
    this.inner = this.ends.length > 1 ? this.inner.filter((k) => seen[k]) : [];
  }

  private stand(p: XZ) {
    const g = this.g, need = this.width / 2;
    let best = -1, bd = Infinity;
    for (const far of [1.2, 2.5]) {
      g.forRect({ x0: p[0] - far, x1: p[0] + far, z0: p[1] - far, z1: p[1] + far }, (k) => {
        if (this.edge[k] < need) return;
        const d = Math.hypot(g.cx(k) - p[0], g.cz(k) - p[1]);
        if (d < bd) { bd = d; best = k; }
      });
      if (best >= 0) break;
    }
    return best;
  }

  widen(w: number) { if (w !== this.width) { this.width = w; this.refresh(); } }

  reserve(q: Rect) { this.g.forRect(inset(q, this.g.cell * 0.4), (k) => { this.keep[k] = 1; }); }

  field() {
    const { w, h, n, cell } = this.g, m = this.m, f = new Float32Array(n), D = Math.SQRT2;
    for (let k = 0; k < n; k++) f[k] = m[k] === OPEN ? 1e9 : 0;
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      if (f[k]) f[k] = Math.min(f[k - 1] + 1, f[k - w] + 1, f[k - w - 1] + D, f[k - w + 1] + D);
    }
    for (let j = h - 2; j > 0; j--) for (let i = w - 2; i > 0; i--) {
      const k = j * w + i;
      if (f[k]) f[k] = Math.min(f[k], f[k + 1] + 1, f[k + w] + 1, f[k + w + 1] + D, f[k + w - 1] + D);
    }
    for (let k = 0; k < n; k++) if (f[k]) f[k] = (f[k] - 0.5) * cell;
    return f;
  }

  reach() {
    const { w, n } = this.g, seen = new Uint8Array(n), need = this.width / 2;
    if (!this.ends.length || this.clear[this.ends[0]] < need) return seen;
    const q = [this.ends[0]];
    seen[q[0]] = 1;
    for (let h = 0; h < q.length; h++) for (const k of [q[h] + 1, q[h] - 1, q[h] + w, q[h] - w]) if (!seen[k] && this.clear[k] >= need) { seen[k] = 1; q.push(k); }
    return seen;
  }

  joined() {
    if (this.ends.length < 2) return true;
    const need = this.width / 2, w = this.g.w;
    if (this.ends.some((k, i) => !(i && this.inner.length) && this.clear[k] < need)) { this.trail = undefined; return false; }
    const seen = (this.seen ??= new Uint32Array(this.g.n)), q = (this.queue ??= new Int32Array(this.g.n)), from = (this.from ??= new Int32Array(this.g.n)), tag = ++this.tag;
    const trail = (this.trail ??= new Uint8Array(this.g.n));
    trail.fill(0); trail[this.ends[0]] = 1; from[this.ends[0]] = -1;
    let left = this.ends.length - 1, t = 1;
    const goal = (this.goal ??= (() => { const a = new Uint8Array(this.g.n); for (const k of this.inner.length ? this.inner : this.ends.slice(1)) a[k] = 1; return a; })());
    q[0] = this.ends[0]; seen[q[0]] = tag;
    for (let h = 0; h < t; h++) {
      const c = q[h];
      for (let s = 0; s < 4; s++) {
        const k = c + (s === 0 ? 1 : s === 1 ? -1 : s === 2 ? w : -w);
        if (seen[k] === tag || this.clear[k] < need) continue;
        seen[k] = tag; from[k] = c; q[t++] = k;
        if (goal[k]) {
          for (let m = k; !trail[m]; m = from[m]) trail[m] = 1;
          if (--left === 0) return true;
        }
      }
    }
    this.trail = undefined;
    return false;
  }
  private seen?: Uint32Array; private queue?: Int32Array; private from?: Int32Array; private goal?: Uint8Array; private tag = 0;

  private near(q: Rect) {
    if (!this.trail && !this.joined()) return true;
    let hit = false;
    this.g.forRect(inset(q, -(this.width / 2 + this.g.cell)), (k) => { if (this.trail![k]) hit = true; });
    return hit;
  }
  private trail?: Uint8Array;

  private cells(q: Rect, f: (k: number) => void) {
    const c = this.g.cell, cut = (v: number) => Math.min(c * 0.35, v / 4);
    const a = cut(rw(q)), b = cut(rd(q));
    this.g.forRect({ x0: q.x0 + a, x1: q.x1 - a, z0: q.z0 + b, z1: q.z1 - b }, f);
  }

  private shade(q: Rect, undo?: number[], into = this.clear, R = this.width / 2 + this.g.cell) {
    const g = this.g;
    g.forRect(inset(q, -R), (k) => {
      const x = g.cx(k), z = g.cz(k), d = Math.hypot(Math.max(q.x0 - x, x - q.x1, 0), Math.max(q.z0 - z, z - q.z1, 0));
      if (d < into[k]) { undo?.push(k, into[k]); into[k] = d; }
    });
  }

  room(q: Rect, gap: number, wall = 0) {
    const g = this.g;
    if (q.x0 < g.x0 || q.z0 < g.z0 || q.x1 > g.x0 + g.w * g.cell || q.z1 > g.z0 + g.h * g.cell) return false;
    for (const o of this.groups) if (!o.gone && gapOf(o.box, q) < gap && (gap > 0 || (o.box.x0 < q.x1 && q.x0 < o.box.x1 && o.box.z0 < q.z1 && q.z0 < o.box.z1))) return false;
    let ok = true;
    this.cells(wall > 0 ? inset(q, -wall) : q, (k) => { if (this.m[k] === OUT) ok = false; });
    if (ok) g.forRect(inset(q, 0.05), (k) => { if (this.keep[k] && this.m[k] !== OUT) ok = false; });
    return ok;
  }

  add(items: Item[], force = false, box?: Rect): Group | null {
    const solid = items.filter(onFloor), parts = (solid.length ? solid : items).map(foot);
    const g: Group = { items, box: box ?? parts.reduce(union), parts };
    if (this.clear === this.edge) this.clear = this.edge.slice();
    const undo: number[] = [], test = !force && this.ends.length > 1 && this.near(g.box);
    if (force) this.trail = undefined;
    for (const p of parts.length > 1 && rArea(g.box) < 6 ? [g.box] : parts) this.shade(p, test ? undo : undefined);
    if (test && !this.joined()) {
      for (let i = undo.length - 2; i >= 0; i -= 2) this.clear[undo[i]] = undo[i + 1];
      return null;
    }
    if (parts.length > 1 && rArea(g.box) < 6) g.parts = [g.box];
    this.groups.push(g);
    for (const p of g.parts) this.cells(p, (k) => { if (this.m[k] === OPEN) this.m[k] = this.groups.length; });
    return g;
  }

  refresh() {
    this.trail = undefined;
    this.clear = this.edge.slice();
    for (const g of this.groups) if (!g.gone) for (const p of g.parts) this.shade(p);
  }

  open(keep: (g: Group) => boolean = () => false) {
    if (this.joined() || this.ends.length < 2) return;
    const { w, n } = this.g, need = this.width / 2, cost = new Float32Array(n), by = new Int32Array(n);
    this.groups.forEach((g, gi) => {
      if (g.gone) return;
      const c = keep(g) ? 400 : 12 + rArea(g.box) * 3;
      for (const p of g.parts) this.g.forRect(inset(p, -need), (k) => {
        const x = this.g.cx(k), z = this.g.cz(k);
        if (Math.hypot(Math.max(p.x0 - x, x - p.x1, 0), Math.max(p.z0 - z, z - p.z1, 0)) < need && c > cost[k]) { cost[k] = c; by[k] = gi + 1; }
      });
    });
    const dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), heap: [number, number][] = [[0, this.ends[0]]];
    dist[this.ends[0]] = 0;
    const push = (e: [number, number]) => { let i = heap.push(e) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
    const pop = () => { const top = heap[0], e = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return top; };
    const todo = new Set(this.inner.length ? this.inner : this.ends.slice(1)), reached = this.inner.length ? [] : this.ends.slice(1);
    while (heap.length && todo.size) {
      const [d, k] = pop();
      if (d > dist[k]) continue;
      if (todo.delete(k) && this.inner.length) { reached.push(k); break; }
      for (const o of [1, -1, w, -w]) {
        const q = k + o;
        if (this.edge[q] < need) continue;
        const next = d + 1 + cost[q] + (prev[k] >= 0 && k - prev[k] !== o ? 0.6 : 0);
        if (next < dist[q]) { dist[q] = next; prev[q] = k; push([next, q]); }
      }
    }
    const half = need, path: Rect[] = [];
    for (const e of reached) for (let k = e; prev[k] >= 0; k = prev[k]) if (by[k]) {
      path.push({ x0: this.g.cx(k), x1: this.g.cx(k), z0: this.g.cz(k), z1: this.g.cz(k) });
    }
    const e0 = this.ends[0];
    if (cost[e0]) path.push({ x0: this.g.cx(e0), x1: this.g.cx(e0), z0: this.g.cz(e0), z1: this.g.cz(e0) });
    for (const g of this.groups) if (!g.gone && !keep(g) && path.some((p) => gapOf(p, g.box) < half && g.parts.some((q) => gapOf(p, q) < half))) g.gone = true;
    this.refresh();
  }

  widest() {
    if (this.ends.length < 2) return NaN;
    const { w, n } = this.g, best = new Float32Array(n), c = this.edge.slice();
    for (const g of this.groups) if (!g.gone) for (const p of g.parts) this.shade(p, undefined, c, 2.5);
    const q = (v: number) => Math.round((v / this.g.cell) * 4), buckets: number[][] = [];
    best[this.ends[0]] = c[this.ends[0]];
    buckets[q(best[this.ends[0]])] = [this.ends[0]];
    for (let b = buckets.length - 1; b > 0; b--) {
      const l = buckets[b];
      if (!l) continue;
      for (let h = 0; h < l.length; h++) {
        const k = l[h];
        if (q(best[k]) !== b) continue;
        for (const o of [1, -1, w, -w]) {
          const m = k + o, v = Math.min(best[k], c[m]);
          if (v > best[m]) { best[m] = v; (buckets[q(v)] ??= []).push(m); }
        }
      }
    }
    return 2 * (this.inner.length ? this.inner.reduce((m, k) => Math.max(m, best[k]), 0) : Math.min(...this.ends.map((k) => best[k])));
  }
}

export interface Group { items: Item[]; box: Rect; parts: Rect[]; gone?: boolean }

export function cluster(items: Item[]): Item[][] {
  const hosts: { items: Item[]; box: Rect }[] = [], seats: Item[] = [], tops: Item[] = [];
  for (const i of items) {
    if (onFloor(i) && i.solid && !i.seat) hosts.push({ items: [i], box: foot(i) });
    else if (onFloor(i)) seats.push(i);
    else if ((i.src === 'clutter') || (i.y > 0.3 && i.y < 1.3 && !i.solid && !/art|board|screen|tv|poster|mirror|menu|clock|neon|mail|fountain|photo/.test(i.kind) && i.d > 0.12) || i.kind === 'rug') tops.push(i);
  }
  const near = (b: Rect, lim: number) => { let best: (typeof hosts)[0] | undefined, bd = lim; for (const h of hosts) { const d = gapOf(h.box, b); if (d < bd) { bd = d; best = h; } } return best; };
  for (const s of seats) {
    const b = foot(s), h = near(b, s.solid ? 0.75 : 0.55);
    if (h && (!s.solid || /table/.test(h.items[0].kind))) h.items.push(s); else hosts.push({ items: [s], box: b });
  }
  for (const t of tops) {
    const h = hosts.find((q) => inRect(q.box, t.x, t.z, 0.1)) ?? (t.kind === 'rug' ? near(foot(t), 0.8) : undefined);
    h?.items.push(t);
  }
  return hosts.map((h) => h.items);
}

const FIXED = /^(reception|counter|serving_counter|bar_counter|back_bar|instructor|lectern|pillar|column|stage|piano|fireplace|fume_hood|kitchen_counter|stove|fridge|stacks|custom|partition)$/;

const cover = (r: PRoom) => (r.area > 250 ? 0.4 : r.area > 120 ? 0.3 : 0.26);

export function ease(plan: Plan, r: PRoom, items: Item[], ways: XZ[]): Item[] {
  if (r.area < 8 || !items.some(onFloor)) return items;
  const s = new Space(plan, r, ways), groups = cluster(items);
  for (const g of groups) s.add(g, true);
  const fixed = (g: Group) => FIXED.test(g.items[0].kind) || g.parts.some((p) => rArea(p) > 16);
  const heart = s.groups.filter((g) => !fixed(g)).sort((m, n) => n.items.length - m.items.length)[0], held = (g: Group) => g === heart || fixed(g);
  const approaches = r.doors.map((d) => {
    const n = inwardOf(d, r.i), hw = Math.min(d.w, 3) / 2 + 0.15, L = clamp(r.area / 20, 1.1, 1.7), c: XZ = [d.at[0] + (n[0] * L) / 2, d.at[1] + (n[1] * L) / 2];
    const ex = Math.abs(n[0]) * L / 2 + Math.abs(n[1]) * hw, ez = Math.abs(n[1]) * L / 2 + Math.abs(n[0]) * hw;
    return { x0: c[0] - ex, x1: c[0] + ex, z0: c[1] - ez, z1: c[1] + ez };
  });
  let left = s.groups.length;
  const drop = (g: Group) => { g.gone = true; left--; };
  if (r.kind !== 'classroom') for (const g of s.groups) {
    if (!held(g) && approaches.some((a) => g.parts.some((p) => rArea({ x0: Math.max(a.x0, p.x0), x1: Math.min(a.x1, p.x1), z0: Math.max(a.z0, p.z0), z1: Math.min(a.z1, p.z1) }) > 0.08))) drop(g);
  }
  s.refresh();
  s.open(held);
  left = s.groups.filter((g) => !g.gone).length;

  if (r.kind !== 'classroom') {
    const size = (g: Group) => g.items.filter(onFloor).reduce((t, i) => t + i.w * i.d, 0);
    let used = s.groups.reduce((t, g) => t + (g.gone ? 0 : size(g)), 0);
    const most = r.area * cover(r), count = new Map<string, number>();
    for (const g of s.groups) if (!g.gone) count.set(g.items[0].kind, (count.get(g.items[0].kind) ?? 0) + 1);
    while (used > most && left > 2) {
      let pick: Group | undefined, worst = -1;
      for (const g of s.groups) {
        if (g.gone || held(g) || (count.get(g.items[0].kind) ?? 0) < 2) continue;
        let crowd = 0;
        for (const o of s.groups) if (o !== g && !o.gone) crowd += Math.max(0, 1.6 - gapOf(o.box, g.box));
        crowd += count.get(g.items[0].kind)! * 0.2;
        if (crowd > worst) { worst = crowd; pick = g; }
        if (s.groups.length > 150 && worst > 2) break;
      }
      if (!pick) break;
      used -= size(pick); count.set(pick.items[0].kind, count.get(pick.items[0].kind)! - 1); drop(pick);
    }
  }
  if (left === s.groups.length) return items;
  const gone = new Set(s.groups.filter((g) => g.gone).flatMap((g) => g.items));
  return items.filter((i) => !gone.has(i));
}
