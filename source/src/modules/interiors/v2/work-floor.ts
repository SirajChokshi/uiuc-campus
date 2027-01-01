import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { CATALOG, type ItemDef } from '../catalog.ts';
import { anchors, resolve, stairRect, type Item, type Npc } from '../furnish.ts';
import { keepOut } from '../gen/ease-clear.ts';
import { foot, inwardOf, routeOf } from '../gen/spacing.ts';
import { Grid, clamp, inPoly, inset, overlaps, rArea, rd, rectOf, rw, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import { HALF, type Door, type PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { built, sizeOf, type Piece } from './work-models.ts';

export type Size = [number, number, number];
export interface Kit { w: number; h: number; d: number; at: (p: XZ, face: XZ, tint?: number) => Item }
export interface Run { len: number; n: XZ; outer: boolean;   sill: number; sillAt: (t0: number, t1: number) => number; at: (t: number, off: number) => XZ }
export interface Mark { r: Rect; c: number }

export const YELLOW = 0xd8a820, WHITE = 0xdcdcd4;
const around = (p: XZ, r: number): Rect => ({ x0: p[0] - r, z0: p[1] - r, x1: p[0] + r, z1: p[1] + r });
export const add = (p: XZ, d: XZ, k: number): XZ => [p[0] + d[0] * k, p[1] + d[1] * k];

export function axis(X: boolean) {
  return {
    X,
    pt: (a: number, c: number): XZ => (X ? [a, c] : [c, a]),
    of: (p: XZ): [number, number] => (X ? [p[0], p[1]] : [p[1], p[0]]),
    rect: (a0: number, a1: number, c0: number, c1: number): Rect => (X ? { x0: Math.min(a0, a1), x1: Math.max(a0, a1), z0: Math.min(c0, c1), z1: Math.max(c0, c1) } : { z0: Math.min(a0, a1), z1: Math.max(a0, a1), x0: Math.min(c0, c1), x1: Math.max(c0, c1) }),
    span: (r: Rect): [number, number, number, number] => (X ? [r.x0, r.x1, r.z0, r.z1] : [r.z0, r.z1, r.x0, r.x1]),
  };
}
export type Axis = ReturnType<typeof axis>;

export class Yard {
  f: Floor; r: PRoom; items: Item[] = []; npcs: Npc[] = []; marks: Mark[] = [];
  held: Rect[];
  taken: Rect[] = [];
  seed: number; door: Door | undefined; low: boolean;   defer = false;
  private g: Grid; private sum: Int32Array; ways: XZ[];

  constructor(f: Floor, r: PRoom) {
    this.f = f; this.r = r; this.low = (f.opts.density ?? 1) < 1;
    const plan = f.plan;
    this.seed = [...`${f.b.id}:${r.src.id}`].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
    this.ways = anchors(plan, r, f.keep);
    this.held = [...keepOut(r).map((q) => inset(q, -0.25)), ...this.ways.map((p) => around(p, 0.9))];
    for (const e of plan.exits) {
      if (e.door.a === r.i) this.held.push(around(e.spot, 1.2), around(add(e.spot, e.door.n, 1.5), 0.9));
      if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) this.held.push(around(e.land, 1.6));
    }
    for (const l of plan.links) if (l.room === r.i) this.held.push(around(l.at, 1.3));
    for (const s of f.stairs) if (s.link.room === r.i) this.held.push(stairRect(s, 1));
    for (const q of routeOf(plan)) {
      const hw = clamp(q.width, 1.6, 2.6) / 2, len = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]);
      if (!overlaps(inset(rectOf([q.a, q.b]), -hw), r.box)) continue;
      const n = Math.max(1, Math.ceil(len / 2));
      for (let i = 0; i < n; i++) {
        const P = (k: number): XZ => [q.a[0] + ((q.b[0] - q.a[0]) * k) / n, q.a[1] + ((q.b[1] - q.a[1]) * k) / n];
        this.held.push(inset(rectOf([P(i), P(i + 1)]), -hw));
      }
    }
    const score = (d: Door) => {
      const o = plan.rooms[d.a === r.i ? d.b : d.a], main = plan.exits.some((e) => e.door === d && e.out.main);
      return (main ? 200 : o && isCirculation(o.kind) ? 100 : d.kind === 'exit' ? 60 : o && !/stairs|restroom|storage|mechanical/.test(o.kind) ? 50 : 0) + Math.min(d.w, 10);
    };
    this.door = r.doors.filter((d) => d.kind !== 'window').reduce<Door | undefined>((m, d) => (!m || score(d) > score(m) ? d : m), undefined);
    const g = (this.g = new Grid(r.box, Math.max(0.2, Math.sqrt(rArea(r.box) / 40000)), 1)), inside = new Uint8Array(g.n);
    g.fill(r.poly, (k) => { inside[k] = 1; });
    const W = g.w + 1, sum = (this.sum = new Int32Array(W * (g.h + 1)));
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) sum[(j + 1) * W + i + 1] = (inside[j * g.w + i] ? 0 : 1) + sum[j * W + i + 1] + sum[(j + 1) * W + i] - sum[j * W + i];
  }

  rand(i: number) { return ((Math.imul(this.seed ^ Math.imul(i + 1, 40503), 2654435761) >>> 8) % 10000) / 10000; }
  get long() { return axis(rw(this.r.inner) >= rd(this.r.inner)); }
  get clear() {
    const h = this.r.h, open = this.r.kind === 'workshop';
    return h - (open ? (h > 5 ? clamp(h * 0.1, 0.35, 1.4) + 0.75 : 0.9) : Math.max(0.6, h * 0.08));
  }

  inside(q: Rect) {
    const g = this.g, W = g.w + 1, e = g.cell * 0.5;
    const i0 = g.ci(q.x0 + e), i1 = g.ci(q.x1 - e) + 1, j0 = g.cj(q.z0 + e), j1 = g.cj(q.z1 - e) + 1;
    if (i0 < 0 || j0 < 0 || i1 > g.w || j1 > g.h) return false;
    if (i1 <= i0 || j1 <= j0) return inPoly(this.r.poly, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2);
    const s = this.sum;
    return s[j1 * W + i1] - s[j0 * W + i1] - s[j1 * W + i0] + s[j0 * W + i0] === 0;
  }
  free(q: Rect, gap = 0) {
    const o = gap ? inset(q, -gap) : inset(q, 0.01);
    return this.inside(q) && !this.held.some((h) => overlaps(h, q)) && !this.taken.some((h) => overlaps(h, o));
  }
  put(it: Item, gap = 0) {
    const q = foot(it);
    if (!this.free(q, gap)) return false;
    this.items.push(it); this.taken.push(q);
    return true;
  }
  canPark(it: Item) {
    const q = foot(it);
    return this.inside(q) && !this.taken.some((h) => overlaps(h, q)) && !this.ways.some((p) => overlaps(around(p, 0.6), q));
  }
  park(it: Item) {
    const q = foot(it);
    if (!this.canPark(it)) return false;
    this.items.push(it); this.taken.push(q);
    return true;
  }
  private lanes?: Rect[];
  canDrive(it: Item) {
    const { plan } = this.f, r = this.r;
    this.lanes ??= [...keepOut(r), ...r.doors.filter((d) => d.kind !== 'open').map((d) => around(add(d.at, inwardOf(d, r.i), 0.8), 0.9)),
      ...[...plan.exits.filter((e) => e.door.a === r.i).flatMap((e) => (e.land ? [e.spot, e.land] : [e.spot])), ...plan.links.filter((l) => l.room === r.i).map((l) => l.spot), ...this.f.keep.filter((p) => plan.roomAt(p[0], p[1]) === r.i)].map((p) => around(p, 1.1))];
    const q = foot(it), wide = inset(q, -0.25);
    return this.inside(inset(q, -0.2)) && !this.lanes.some((h) => overlaps(h, q)) && !this.held.some((h) => this.walks.has(h) && overlaps(h, q)) && !this.taken.some((h) => overlaps(h, wide));
  }
  drive(it: Item) {
    if (!this.canDrive(it)) return false;
    const { w, h, d } = this.stock('parked_car');
    this.items.push({ ...it, w, h, d, src: undefined });
    this.taken.push(inset(foot(it), -0.25));
    return true;
  }
  private walks = new Set<Rect>();
  hold(q: Rect) { this.held.push(q); }

  kit(p: Piece, size: Size = sizeOf(p)): Kit {
    const [w, h, d] = size;
    return { w, h, d, at: (c, n, t = 0) => built(p, this.r.i, c[0], c[1], yawFromDir(n[0], n[1]), size, t) };
  }
  model(id: string, kind: string): Kit | null {
    const m = this.f.exact(id, kind);
    return m && m.def.size[1] < this.r.h - 0.15 ? this.stock(kind, m.def, m.key, id) : null;
  }
  stock(kind: string, def: ItemDef = CATALOG[kind], model?: string, src = kind): Kit {
    const [w, h, d] = def.size;
    return { w, h, d, at: (c, n, t = 0) => ({ kind, src, x: c[0], z: c[1], y: 0, yaw: yawFromDir(n[0], n[1]), w, h, d, solid: !def.ghost && h > 0.3, seat: def.seat, tint: t, room: this.r.i, model, parts: def.parts }) };
  }
  named(src: string): Kit | null {
    const m = resolve(src, this.f.opts, this.r);
    return m.model && m.def.size[1] < this.r.h - 0.15 && !m.def.hang && m.def.y === undefined ? this.stock(m.kind, m.def, m.model, src) : null;
  }

  runs(least = 1.5): Run[] {
    const out: Run[] = [], r = this.r;
    for (const w of new Set(r.walls)) {
      if (w.gap || w.len < least || Math.min(Math.abs(w.dx), Math.abs(w.dz)) > 0.03) continue;
      const s = w.left === r.i ? 1 : -1, outer = w.left < 0 || w.right < 0, face = outer ? 0.02 : HALF + 0.02;
      const n: XZ = Math.abs(w.dx) > 0.5 ? [0, Math.sign(w.dx) * s] : [-Math.sign(w.dz) * s, 0];
      const cuts = w.cuts.filter((c) => c.kind !== 'window' || c.y0 < 0.8).sort((a, b) => a.t0 - b.t0);
      let t = 0.15;
      for (const c of [...cuts, { t0: w.len + 0.25, t1: w.len }]) {
        const t0 = t, t1 = c.t0 - 0.4;
        t = Math.max(t, c.t1 + 0.4);
        if (t1 - t0 < least) continue;
        const wins = w.cuts.filter((q) => q.kind === 'window' && q.t0 < t1 && q.t1 > t0), sillAt = (u0: number, u1: number) => Math.min(r.h, ...wins.filter((q) => q.t0 < t0 + u1 && q.t1 > t0 + u0).map((q) => q.y0));
        out.push({ len: t1 - t0, n, outer, sill: sillAt(0, t1 - t0), sillAt, at: (u, off) => [w.a[0] + w.dx * (t0 + u) + n[0] * (face + off), w.a[1] + w.dz * (t0 + u) + n[1] * (face + off)] });
      }
    }
    return out.sort((a, b) => b.len - a.len);
  }

  lean(run: Run, k: Kit, t: number, front = 1.2, tint = 0, gap = 0) {
    if (t < k.w / 2 - 0.01 || t > run.len - k.w / 2 + 0.01) return false;
    const it = k.at(run.at(t, k.d / 2 + 0.03), run.n, tint);
    const apron = rectOf([run.at(t - k.w / 2, k.d + 0.1), run.at(t + k.w / 2, k.d + front)]);
    if (!this.inside(apron) || this.taken.some((q) => overlaps(q, apron))) return false;
    return this.put(it, gap);
  }
  line(run: Run, pick: (i: number, t: number) => Kit | null, most: number, o: { gap?: number; front?: number; from?: number; to?: number } = {}) {
    const to = o.to ?? run.len;
    let t = o.from ?? 0, n = 0;
    for (let i = 0; n < most && i < 200; i++) {
      const k = pick(n, t);
      if (!k || t + k.w > to + 0.01) break;
      if (this.lean(run, k, t + k.w / 2, o.front ?? 1.2, n % 4)) { n++; t += k.w + (o.gap ?? 0.05); } else t += 0.5;
    }
    return n;
  }
  anywhere(k: Kit, runs = this.runs(k.w), front = 1.2) {
    for (const run of runs) for (let t = k.w / 2; t <= run.len - k.w / 2 + 0.01; t += 0.6) if (this.lean(run, k, t, front, this.items.length % 4, 0.1)) return true;
    return false;
  }

  paint(r: Rect, c = YELLOW) { if (this.inside(r)) this.marks.push({ r, c }); }
  outline(q: Rect, c = YELLOW, s = 0.1) {
    if (!this.inside(q)) return;
    this.marks.push({ r: { ...q, z1: q.z0 + s }, c }, { r: { ...q, z0: q.z1 - s }, c }, { r: { x0: q.x0, x1: q.x0 + s, z0: q.z0 + s, z1: q.z1 - s }, c }, { r: { x0: q.x1 - s, x1: q.x1, z0: q.z0 + s, z1: q.z1 - s }, c });
  }

  worker(it: Item | undefined) {
    if (!it) return;
    const n = yawForward(it.yaw), p = add([it.x, it.z], n, it.d / 2 + 0.55), q = around(p, 0.3);
    if (this.inside(q) && !this.taken.some((o) => overlaps(o, q)) && !this.npcs.some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < 4)) this.npcs.push({ x: p[0], z: p[1], yaw: it.yaw + Math.PI, role: 'staff', room: this.r.i });
  }

  walkable() {
    const plan = this.f.plan, g = plan.grid, box = inset(this.r.box, -1), i0 = Math.max(0, g.ci(box.x0)), j0 = Math.max(0, g.cj(box.z0));
    const W = Math.min(g.w - 1, g.ci(box.x1)) - i0 + 1, H = Math.min(g.h - 1, g.cj(box.z1)) - j0 + 1, m = new Uint8Array(W * H);
    let open = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = (j + j0) * g.w + i + i0; if (plan.cellRoom[k] === this.r.i && plan.reach[k] && !plan.block[k]) m[j * W + i] = 1; }
    const ends = this.ways.map((p) => (g.cj(p[1]) - j0) * W + g.ci(p[0]) - i0).filter((k) => m[k]);
    if (!ends.length) return true;
    const fill = (k0: number, from: number, to: number) => {
      const q = [k0];
      m[k0] = to;
      for (let h = 0; h < q.length; h++) {
        const k = q[h], i = k % W;
        for (const o of [i < W - 1 ? k + 1 : -1, i > 0 ? k - 1 : -1, k + W, k - W]) if (m[o] === from) { m[o] = to; q.push(o); }
      }
      return q.length;
    };
    const joined = ends.filter((k) => m[k] === 3 || (k === ends[0] && fill(k, 1, 3) > 0));
    for (let k = 0; k < m.length; k++) m[k] = m[k] === 3 ? 1 : 0;
    for (const it of this.items) if (it.solid) g.forRect(inset(foot(it), -0.3), (_, i, j) => { if (i >= i0 && j >= j0 && i < i0 + W && j < j0 + H) m[(j - j0) * W + i - i0] = 0; });
    for (let k = 0; k < m.length; k++) open += m[k];
    if (joined.some((k) => !m[k])) return false;
    const got = fill(ends[0], 1, 2);
    return joined.every((k) => m[k] === 2) && got >= open * 0.88;
  }

  openWalks(A: Axis, mid: number, half = 0.9) {
    const walk = (q: Rect) => { this.hold(q); this.walks.add(q); };
    for (const p of this.ways) { const [a, c] = A.of(p); walk(A.rect(a - half, a + half, Math.min(c, mid) - half, Math.max(c, mid) + half)); }
    const [a0, a1] = A.span(this.r.inner);
    walk(A.rect(a0 + 0.5, a1 - 0.5, mid - half, mid + half));
  }

}

export const inward = (Y: Yard): XZ | undefined => (Y.door ? inwardOf(Y.door, Y.r.i) : undefined);
