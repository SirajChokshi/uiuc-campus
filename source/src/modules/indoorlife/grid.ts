import type { XZ } from '../../core/data.ts';
import type { SurveyGrid } from '../interiors/api.ts';
import { begin, expand, soften, Stores, trail } from './people-pfloor/search.ts';
import { backward, bestCells, bestOn, forward, passOf, settle } from './people-pfloor/study.ts';
import { along, skirts } from './people-pfloor/near.ts';

export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const yawTo = (a: XZ, b: XZ) => Math.atan2(a[0] - b[0], a[1] - b[1]);
export const beside = (at: XZ, yaw: number, fwd: number, right = 0): XZ => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [at[0] - s * fwd + c * right, at[1] - c * fwd - s * right];
};
export function segGap(p: XZ, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
}

export function finish<T>(job: Generator<void, T>): T { for (;;) { const r = job.next(); if (r.done) return r.value; } }
export function advance(job: Generator<void, unknown>, ms: number) {
  const end = performance.now() + ms;
  do { if (job.next().done) return true; } while (performance.now() < end);
  return false;
}

export interface Seam { a: number; b: number; at: XZ; width: number;   dir: XZ }

export interface RouteOptions {
  limit?: number;
  rooms?: (r: number) => boolean;
  avoid?: XZ[];
  careful?: boolean;
}

const SLICE = 40000;

export class Walks {
  readonly g: SurveyGrid;
  readonly gap: Uint8Array;
  readonly part: Int32Array;
  readonly spans: Int32Array;
  readonly seams: Seam[] = [];
  private job: Generator<void, void> | null;
  private c: number; private s: number;
  private keep: Uint8Array | null = null;
  private stores = new Stores();

  static later(g: SurveyGrid, rooms: number) { return new Walks(g, rooms, true); }
  constructor(g: SurveyGrid, rooms: number, later = false) {
    this.g = g; this.c = Math.cos(g.yaw); this.s = Math.sin(g.yaw);
    const n = g.w * g.h;
    this.gap = new Uint8Array(n); this.spans = new Int32Array(rooms * 5); this.part = new Int32Array(n);
    this.job = this.study(rooms);
    if (!later) { finish(this.job); this.job = null; }
  }
  work(ms: number) { if (this.job && advance(this.job, ms)) this.job = null; return !this.job; }

  private *study(rooms: number): Generator<void, void> {
    const { w, h, cell } = this.g, R = this.g.room, sp = this.spans;
    for (let r = 0; r < rooms; r++) { sp[r * 5] = w; sp[r * 5 + 1] = h; sp[r * 5 + 2] = -1; sp[r * 5 + 3] = -1; }
    const P = passOf(w, h, rooms, R, this.g.reach, this.gap, sp, this.part), edges = P.edges;
    const step = Math.max(4, Math.floor(SLICE / w));
    for (let j = 0; j < h; j += step) { forward(P, j, Math.min(h, j + step)); if (j + step <= h) yield; }
    this.sizes = settle(P);
    for (let j = h - 1; j >= 0;) { const j0 = j - (j % step); backward(P, j, j0); j = j0 - 1; yield; }
    let n = 0;
    for (const list of edges.values()) {
      const groups: { x: number; z: number; dx: number; dz: number; n: number; i0: number; i1: number; j0: number; j1: number; a: number; b: number }[] = [];
      for (const e of list) {
        const k = e >> 1, down = e & 1, o = down ? k - w : k - 1, i = k % w, j = (k - i) / w;
        const a = Math.min(R[k], R[o]), sgn = R[o] === a ? 1 : -1;
        let q = groups.find((q) => i >= q.i0 - 3 && i <= q.i1 + 3 && j >= q.j0 - 3 && j <= q.j1 + 3);
        if (!q) groups.push((q = { x: 0, z: 0, dx: 0, dz: 0, n: 0, i0: i, i1: i, j0: j, j1: j, a, b: Math.max(R[k], R[o]) }));
        q.i0 = Math.min(q.i0, i); q.i1 = Math.max(q.i1, i); q.j0 = Math.min(q.j0, j); q.j1 = Math.max(q.j1, j);
        q.x += (i + (down ? 0.5 : 0)) * cell; q.z += (j + (down ? 0 : 0.5)) * cell; q.n++;
        if (down) q.dz += sgn; else q.dx += sgn;
      }
      for (const q of groups) {
        if (q.n < 2 && cell < 0.3) continue;
        const at = this.world(q.x / q.n, q.z / q.n), l = Math.hypot(q.dx, q.dz) || 1, to = this.world(q.x / q.n + q.dx / l, q.z / q.n + q.dz / l);
        this.seams.push({ a: q.a, b: q.b, at, width: Math.hypot(q.i1 - q.i0 + 1, q.j1 - q.j0 + 1) * cell, dir: [to[0] - at[0], to[1] - at[1]] });
      }
      if (++n % 100 === 0) yield;
    }
  }
  crowd(cells: Iterable<number>) { this.keep ??= new Uint8Array(this.gap.length); for (const k of cells) if (k >= 0) this.keep[k] = 1; }

  local(x: number, z: number): XZ { const dx = x - this.g.origin[0], dz = z - this.g.origin[1]; return [dx * this.c - dz * this.s, dx * this.s + dz * this.c]; }
  world(u: number, v: number): XZ { return [this.g.origin[0] + u * this.c + v * this.s, this.g.origin[1] - u * this.s + v * this.c]; }
  idx(x: number, z: number) {
    const g = this.g, dx = x - g.origin[0], dz = z - g.origin[1];
    const i = Math.floor((dx * this.c - dz * this.s) / g.cell), j = Math.floor((dx * this.s + dz * this.c) / g.cell);
    return i < 0 || j < 0 || i >= g.w || j >= g.h ? -1 : j * g.w + i;
  }
  at(k: number): XZ { const { w, cell } = this.g; return this.world(((k % w) + 0.5) * cell, (Math.floor(k / w) + 0.5) * cell); }
  roomAt(p: XZ) { const k = this.idx(p[0], p[1]); return k < 0 ? -1 : this.g.room[k]; }
  open(k: number) { return k >= 0 && this.gap[k] > 0; }
  free(p: XZ) { return this.open(this.idx(p[0], p[1])); }
  room(k: number) { return k < 0 || !this.gap[k] ? -1 : (this.gap[k] - 1) * this.g.cell; }
  taken(k: number) { return !!this.keep?.[k]; }
  openArea(r: number) { return this.spans[r * 5 + 4] * this.g.cell * this.g.cell; }
  anyIn(r: number, rnd: () => number) {
    const sp = this.spans, o = r * 5;
    if (sp[o + 2] < 0) return -1;
    return (sp[o + 1] + Math.floor(rnd() * (sp[o + 3] - sp[o + 1] + 1))) * this.g.w + sp[o] + Math.floor(rnd() * (sp[o + 2] - sp[o] + 1));
  }
  far(r: number, p: XZ) {
    const sp = this.spans, o = r * 5, c = this.g.cell, [u, v] = this.local(p[0], p[1]);
    return Math.hypot(Math.max(sp[o] * c - u, 0, u - (sp[o + 2] + 1) * c), Math.max(sp[o + 1] * c - v, 0, v - (sp[o + 3] + 1) * c));
  }

  near(p: XZ, max = 3, ok: (k: number) => boolean = () => true) {
    const { w, h, cell, origin } = this.g, gap = this.gap, dx = p[0] - origin[0], dz = p[1] - origin[1], u = dx * this.c - dz * this.s, v = dx * this.s + dz * this.c;
    const ci = Math.floor(u / cell), cj = Math.floor(v / cell), R = Math.ceil(max / cell);
    let best = -1, bd = max * max + 1e-6;
    for (let r = 0; r <= R; r++) {
      if (best >= 0 && (r - 1) * cell > Math.sqrt(bd)) break;
      for (let j = Math.max(0, cj - r), j1 = Math.min(h - 1, cj + r); j <= j1; j++) {
        const full = j === cj - r || j === cj + r || r === 0, step = full ? 1 : 2 * r, row = j * w, ev = (j + 0.5) * cell - v, dv = ev ** 2;
        for (let i = full && ci - r < 0 ? 0 : ci - r, i1 = Math.min(w - 1, ci + r); i <= i1; i += step) {
          if (i < 0 || !gap[row + i]) continue;
          const eu = (i + 0.5) * cell - u, d = eu ** 2 + dv;
          if (d < bd && ok(row + i)) { bd = d; best = row + i; }
        }
      }
    }
    return best;
  }
  pocket(p: XZ, r: number) {
    const { w, room, block } = this.g, k = this.idx(p[0], p[1]);
    if (this.gap[k] || this.taken(k)) return false;
    for (const o of [0, 1, -1, 2, -2, w, -w, 2 * w, -2 * w, w + 1, w - 1, -w + 1, -w - 1]) if (room[k + o] !== r || block[k + o]) return false;
    return true;
  }
  partAt(p: XZ) { const k = this.near(p, 1.5); return k < 0 ? 0 : this.part[k]; }

  partNear(p: XZ, max = 4) { const k = this.near(p, max); return k < 0 ? 0 : this.part[k]; }

  private sizes: Int32Array | null = null;
  partArea(part: number) {
    return ((part > 0 && this.sizes?.[part]) || 0) * this.g.cell * this.g.cell;
  }
  private best: (number[] | undefined)[] = [];
  private holdsIn = new Map<number, boolean>();
  holds(r: number, part: number) {
    if (r < 0 || r * 5 >= this.spans.length || !this.spans[r * 5 + 4]) return false;
    if (part > 0 && this.best[r]) return bestOn(this.best[r]!, part) >= 0;
    const key = r * 1e6 + part, had = this.holdsIn.get(key);
    if (had !== undefined) return had;
    const sp = this.spans, o = r * 5;
    let yes = false;
    find: for (let j = sp[o + 1]; j <= sp[o + 3]; j++) for (let i = sp[o]; i <= sp[o + 2]; i++) { const k = j * this.g.w + i; if (this.part[k] === part && this.g.room[k] === r) { yes = true; break find; } }
    this.holdsIn.set(key, yes);
    return yes;
  }
  cellIn(r: number, part = 0) {
    const sp = this.spans, o = r * 5;
    if (r < 0 || !sp[o + 4]) return -1;
    return bestOn((this.best[r] ??= bestCells(this.g.w, this.g.room, this.gap, this.part, sp, r)), part || 0);
  }
  across(p: XZ, yaw: number, max = 3) {
    const step = this.g.cell * 0.5;
    let n = 0;
    for (const s of [1, -1]) for (let d = step; d <= max && this.free(beside(p, yaw, 0, s * d)); d += step) n += step;
    return n;
  }

  clear(a: XZ, b: XZ, margin = 0, room = -1) {
    const d = dist(a, b), n = Math.max(1, Math.ceil(d / (this.g.cell * 0.9))), need = 1 + Math.round(margin / this.g.cell), gap = this.gap, R = this.g.room;
    const ax = a[0], az = a[1], ex = b[0] - ax, ez = b[1] - az;
    for (let i = 1; i < n; i++) {
      const t = i / n, k = this.idx(ax + ex * t, az + ez * t);
      if (k < 0 || !gap[k] || (room >= 0 && R[k] !== room)) return false;
      if (gap[k] < need && Math.min(t, 1 - t) * d > 0.8) return false;
    }
    return true;
  }
  sight(a: XZ, b: XZ) {
    const n = Math.ceil(dist(a, b) / (this.g.cell * 0.7)), block = this.g.block, R = this.g.room;
    const ax = a[0], az = a[1], ex = b[0] - ax, ez = b[1] - az;
    for (let i = 1; i < n; i++) {
      const t = i / n, k = this.idx(ax + ex * t, az + ez * t);
      if (k < 0 || block[k] === 1 || R[k] < 0) return false;
    }
    return true;
  }

  path(a: XZ, b: XZ, o: number | RouteOptions = {}): XZ[] | null { return finish(this.routing(a, b, typeof o === 'number' ? { limit: o } : o, false)); }

  *routing(a: XZ, b: XZ, o: RouteOptions = {}, sliced = true): Generator<void, XZ[] | null> {
    const s = this.near(a, 3), e = this.near(b, 3);
    if (s < 0 || e < 0 || this.part[s] !== this.part[e]) return null;
    const { w, h, room, cell } = this.g, gap = this.gap, keep = o.careful ? this.keep : null, limit = o.limit ?? 120000;
    const si = s % w, sj = (s - si) / w, ei = e % w, ej = (e - ei) / w;
    const pad = o.careful ? Math.ceil((10 + dist(a, b) * 0.5) / cell) : w + h;
    const i0 = Math.max(0, Math.min(si, ei) - pad), i1 = Math.min(w - 1, Math.max(si, ei) + pad), j0 = Math.max(0, Math.min(sj, ej) - pad), j1 = Math.min(h - 1, Math.max(sj, ej) + pad);
    const wide = o.careful ? Math.max(2, Math.round(0.45 / cell) + 1) : 3, lean = o.careful ? 1.2 : 1.5;
    const Q = begin(this.stores, gap, room, keep, o.rooms, w, i0, j0, i1, j1, si, sj, ei, ej, wide, lean, limit);
    for (const q of o.avoid ?? []) {
      const c = this.idx(q[0], q[1]);
      if (c < 0) continue;
      const ci = c % w, cj = (c - ci) / w, r = Math.ceil(0.5 / cell);
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
        const i = ci + x, j = cj + y;
        if (i >= i0 && i <= i1 && j >= j0 && j <= j1 && x * x + y * y <= r * r) soften(Q, i - i0, j - j0);
      }
    }
    let got = expand(Q, sliced);
    while (got === 0) { yield; got = expand(Q, sliced); }
    const cells = got > 0 ? trail(Q) : null;
    this.stores.give(Q.S);
    if (!cells) return null;
    const pts: XZ[] = [];
    for (let i = 0; i < cells.length; i++) pts.push(this.at(cells[i]));
    const out: XZ[] = [pts[0]];
    const margin = o.careful ? cell : 0.2, avoid = o.avoid?.length ? along(o.avoid, pts, 0.5) : null;
    const fits = (m: number, n: number) => {
      if (!this.clear(pts[m], pts[n], margin)) return false;
      if (!avoid) return true;
      const A = pts[m], B = pts[n];
      for (let i = 0; i < avoid.length; i++) { const p = avoid[i]; if (skirts(p, A, B, 0.5) && segGap(p, A, B) < 0.5 && dist(p, A) > 0.7 && dist(p, B) > 0.7) return false; }
      return true;
    };
    for (let i = 0; i < pts.length - 1;) {
      let lo = i + 1, hi = pts.length, j = Math.min(pts.length - 1, i + 8);
      while (fits(i, j)) { lo = j; if (j === pts.length - 1) break; j = Math.min(pts.length - 1, i + (j - i) * 2); }
      if (lo !== j) hi = j;
      while (lo < pts.length - 1 && hi - lo > 1) { const m = (lo + hi) >> 1; if (fits(i, m)) lo = m; else hi = m; }
      if (o.careful && lo === i + 1) for (let m = lo + 1; m < Math.min(pts.length, i + 12); m++) { if (!this.clear(pts[i], pts[m])) break; lo = m; }
      out.push(pts[lo]); i = lo;
      if (sliced) yield;
    }
    return out;
  }
}
