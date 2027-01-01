
import type { XZ } from '../../../core/data.ts';
import { clamp, dist, Heap, Path } from '../nav.ts';

export interface Spot { x: number; y: number; z: number }
export interface Built {
  floor(x: number, y: number, z: number): number;
  open(ax: number, az: number, bx: number, bz: number, y: number): boolean;
  ground(x: number, z: number, y: number): number;
  free(x: number, z: number, r: number): boolean;
  wet(x: number, z: number): boolean;
  route(ax: number, az: number, bx: number, bz: number): XZ[];
  parked(x: number, z: number, r: number): (x: number, z: number) => boolean;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const STEP = 0.5;
const spot = (s: Spot): Spot => ({ x: s.x, y: s.y, z: s.z });
const gap = (a: Spot, b: Spot) => dist(a.x, a.z, b.x, b.z);

export function tread(B: Built, a: Spot, bx: number, bz: number, taken?: (x: number, z: number) => boolean) {
  const l = dist(a.x, a.z, bx, bz), n = Math.max(1, Math.ceil(l / 0.6));
  let y = a.y, x0 = a.x, z0 = a.z;
  const boxed = !!taken?.(a.x, a.z);
  for (let i = 1; i <= n; i++) {
    const x = a.x + ((bx - a.x) * i) / n, z = a.z + ((bz - a.z) * i) / n, f = B.floor(x, y, z);
    if (!(Math.abs(f - y) < STEP) || (!boxed && taken?.(x, z)) || !B.open(x0, z0, x, z, Math.max(y, f))) return NaN;
    y = f; x0 = x; z0 = z;
  }
  return y;
}
const joins = (B: Built, a: Spot, b: Spot, taken?: (x: number, z: number) => boolean) => Math.abs(tread(B, a, b.x, b.z, taken) - b.y) < 0.4;

export interface Found { pts: Spot[]; whole: boolean }
interface Cell extends Spot { i: number; j: number; g: number; prev: Cell | null; done: boolean; out: number }

export function* seek(B: Built, a: Spot, b: XZ, near: number, most = 3000): Generator<void, Found | null> {
  const cell = 0.9, reach = 60, key = (i: number, j: number) => (i + 512) * 1024 + j + 512;
  const taken = B.parked(a.x, a.z, reach), boxed = taken(a.x, a.z);
  const cells: Cell[] = [{ ...spot(a), i: 0, j: 0, g: 0, prev: null, done: false, out: 0 }];
  const at = new Map([[key(0, 0), 0]]), heap = new Heap(), tried: XZ[] = [];
  heap.push(0, 0);
  let walls = 0, tries = 0, end: Cell | null = null, whole = false;
  for (let n = 0; heap.size && n < most;) {
    const c = cells[heap.pop()];
    if (c.done) continue;
    c.done = true; n++;
    yield;
    const left = dist(c.x, c.z, b[0], b[1]);
    if (left < near && (left < 0.3 || B.open(c.x, c.z, b[0], b[1], c.y) || near > 2)) { end = c; whole = true; break; }
    if (walls && tries < 8 && c.g >= 10 && c.out >= 3 && left > 10 && B.free(c.x, c.z, 1) && !tried.some((t) => dist(t[0], t[1], c.x, c.z) < 6)) {
      tried.push([c.x, c.z]);
      const k = Math.min(1, 8 / left);
      if (!B.open(c.x, c.z, c.x + (b[0] - c.x) * k, c.z + (b[1] - c.z) * k, c.y)) continue;
      tries++; yield;
      const p = B.route(c.x, c.z, b[0], b[1]), e = p[p.length - 1];
      yield;
      if (e && dist(e[0], e[1], b[0], b[1]) < 3 && new Path(p).len < left * 2 + 30 && (yield* onward(B, a, c, p, taken))) { end = c; break; }
    }
    for (let d = 0; d < 8; d++) {
      const [di, dj] = DIRS[d], i = c.i + di, j = c.j + dj, k = key(i, j);
      if (Math.abs(i) * cell > reach || Math.abs(j) * cell > reach) continue;
      const g = c.g + (d < 4 ? cell : cell * 1.414), old = at.get(k);
      if (old !== undefined && (cells[old].done || cells[old].g <= g)) continue;
      const x = a.x + i * cell, z = a.z + j * cell;
      if (!boxed && taken(x, z)) continue;
      const y = B.floor(x, c.y, z);
      if (!(Math.abs(y - c.y) < STEP) || !B.open(c.x, c.z, x, z, Math.max(y, c.y))) { walls++; continue; }
      if (B.wet(x, z)) continue;
      const off = !B.free(x, z, 0.3) || y - B.ground(x, z, y) > 0.35;
      let id = old;
      if (id === undefined) { id = cells.length; at.set(k, id); cells.push({ x, y, z, i, j, g, prev: c, done: false, out: 0 }); }
      const o = cells[id];
      o.g = g; o.prev = c; o.y = y; o.out = off ? 0 : c.out + 1;
      heap.push(id, g + dist(x, z, b[0], b[1]) * 1.2);
    }
  }
  if (!end) return null;
  const raw: Spot[] = [];
  for (let c: Cell | null = end; c; c = c.prev) raw.push(spot(c));
  raw.reverse();
  const pts = [raw[0]];
  for (let i = 0; i < raw.length - 1;) {
    let lo = i + 1, hi = Math.min(raw.length - 1, i + 14);
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (joins(B, raw[i], raw[m], taken)) lo = m; else hi = m - 1; yield; }
    pts.push(raw[lo]); i = lo;
  }
  return { pts, whole };
}

function* onward(B: Built, a: Spot, c: Spot, p: XZ[], taken: (x: number, z: number) => boolean): Generator<void, boolean> {
  let left = 35, from: Spot = c;
  for (let i = 1; i < p.length && left > 0; i++) {
    const l = dist(from.x, from.z, p[i][0], p[i][1]) || 1e-3, k = Math.min(1, left / l);
    const x = from.x + (p[i][0] - from.x) * k, z = from.z + (p[i][1] - from.z) * k;
    const u = clamp(((a.x - from.x) * (x - from.x) + (a.z - from.z) * (z - from.z)) / ((l * k) ** 2 || 1), 0, 1);
    if (dist(a.x, a.z, from.x + (x - from.x) * u, from.z + (z - from.z) * u) < 5) return false;
    const y = tread(B, from, x, z, taken);
    if (Number.isNaN(y)) return false;
    from = { x, y, z }; left -= l;
    yield;
  }
  return true;
}

export interface Led {
  id: number; position: Spot; yaw: number; state: string; path: Path | null; s: number; goal: XZ; barred: boolean; repath: number;
  speed: number; wait: number; age: number; timer: number; stuck: number; anchor: XZ; anchorT: number;
}
export interface Beat {
  B: Built;
  player(): { position: Spot; mode: string; grounded?: boolean };
  indoors(): boolean;
  home(c: Led): { x: number; z: number; near: number } | null;
  waiting(c: Led): boolean;
  rouse(c: Led): void;
  exempt(c: Led): boolean;
  pace(c: Led, d: number, dt: number): number;
  giveUp(c: Led): void;
  show(c: Led, pose: 'move' | 'interact' | 'idle', dt: number): void;
}

interface Watch { x: number; z: number; t: number; rest: number; tries: number; legs: number; state: string }
interface Job { c: Led; state: string; inward: boolean; from: Spot; gen: Generator<void, Found | null> }
interface Walk { pts: Spot[]; i: number; state: string; whole: boolean; off: number; look: number; path: Path }
interface Court { pts: Spot[]; until: number }

const approach = (v: number, t: number, d: number) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

export class Guide {
  private K: Beat;
  private watch = new WeakMap<Led, Watch>();
  private walks = new Map<Led, Walk>();
  private bound = new Map<Led, { court: Court; look: number; until: number }>();
  private job: Job | null = null;
  private court: Court | null = null;
  private shut: { x: number; z: number; until: number } | null = null;
  private now = 0;
  readonly tally = { found: 0, none: 0, gaveUp: 0 };
  constructor(K: Beat) { this.K = K; }
  has(c: Led) { return this.walks.has(c); }
  get knows() { return !!this.court; }

  update(dt: number, live: readonly Led[]) {
    this.now += dt;
    if (this.court && this.now > this.court.until) this.court = null;
    for (const m of [this.walks, this.bound] as Map<Led, unknown>[]) if (m.size) for (const c of m.keys()) if (!live.includes(c)) m.delete(c);
    const j = this.job;
    if (!j) return;
    if (j.c.state !== j.state || !live.includes(j.c)) { this.job = null; return; }
    const end = performance.now() + 0.6;
    for (let i = 0; i < 60 && (i < 3 || performance.now() < end); i++) {
      const r = j.gen.next();
      if (r.done) { this.job = null; this.found(j, r.value); return; }
    }
  }

  private found(j: Job, f: Found | null) {
    const c = j.c, w = this.watch.get(c)!;
    if (!f || f.pts.length < 2) {
      this.tally.none++; w.rest = this.now + 6;
      if (j.inward) this.shut = { x: j.from.x, z: j.from.z, until: this.now + 40 };
      else if (c.state === 'return' && w.tries >= 1) this.abandon(c);
      return;
    }
    this.tally.found++;
    if (j.inward) {
      this.court = { pts: f.pts, until: this.now + 60 };
      this.lead(c, this.court);
      return;
    }
    const pts = gap(c.position, f.pts[0]) < 0.3 ? f.pts : this.onto(c.position, f.pts);
    if (pts) this.start(c, pts, f.whole);
  }

  private abandon(c: Led) { this.tally.gaveUp++; this.watch.delete(c); this.K.giveUp(c); }

  private onto(o: Spot, pts: Spot[]): Spot[] | null {
    for (let i = pts.length - 1; i >= 0; i--) if (gap(o, pts[i]) < 18 && joins(this.K.B, o, pts[i])) return [spot(o), ...pts.slice(i)];
    return null;
  }

  private start(c: Led, pts: Spot[], whole: boolean) {
    const path = new Path(pts.map((p): XZ => [p.x, p.z]));
    this.bound.delete(c);
    this.walks.set(c, { pts, i: 1, state: c.state, whole, off: 0, look: 0.5, path });
        this.K.rouse(c); c.path = path; c.s = 0; c.barred = false; c.stuck = 0;
  }

  private end(c: Led, rest = 0.5) {
    const o = c.position, w = this.watch.get(c);
    this.walks.delete(c);
    if (w) { w.x = o.x; w.z = o.z; w.t = 0; w.rest = this.now + rest; }
    o.y = this.K.B.ground(o.x, o.z, o.y); c.path = null; c.repath = 0; c.stuck = 0;
    return false;
  }

  private lead(c: Led, court: Court) {
    const B = this.K.B, o = c.position, q = this.K.player().position, back = court.pts.slice().reverse();
    if (gap(q, court.pts[0]) > 0.5) {
      if (gap(q, court.pts[0]) > 20 || !joins(B, court.pts[0], q)) return false;
      back.push(spot(q));
    }
    const pts = this.onto(o, back);
    if (pts) { this.start(c, pts, true); return true; }
    const e = back[0], p = B.route(o.x, o.z, e.x, e.z), l = p[p.length - 1];
    if (!l || dist(l[0], l[1], e.x, e.z) > 3) return false;
    this.K.rouse(c);
    this.bound.set(c, { court, look: 0.3, until: this.now + 25 });
    c.path = new Path([...p, [e.x, e.z]]); c.s = 0; c.barred = false; c.repath = Math.max(c.repath, 2);
    return true;
  }

  planned(c: Led) {
    if (!this.court || c.state !== 'chase') return;
    const q = this.K.player().position;
    if (this.K.indoors() || dist(c.goal[0], c.goal[1], q.x, q.z) > 3 || gap(q, this.court.pts[0]) > 20 || gap(c.position, q) > 120) return;
    if (this.lead(c, this.court)) this.court.until = this.now + 60;
  }

  private ask(c: Led, w: Watch) {
    const K = this.K, B = K.B, o = c.position, p = K.player(), q = p.position;
    if (c.state === 'chase' && this.court && gap(q, this.court.pts[0]) < 20 && this.lead(c, this.court)) { w.t = 0; return; }
    if (this.job) return;
    w.tries++; w.legs = 0; w.t = 0; w.rest = this.now + 3;
    if (c.state === 'return') {
      const h = K.home(c);
      if (!h) return;
      if (w.tries > 3) { this.abandon(c); return; }
      this.job = { c, state: c.state, inward: false, from: spot(o), gen: seek(B, spot(o), [h.x, h.z], h.near) };
      return;
    }
    if (this.shut && this.now < this.shut.until && dist(q.x, q.z, this.shut.x, this.shut.z) < 6) return;
    if (gap(o, q) < 30 && !c.barred && B.free(q.x, q.z, 0.5) && w.tries % 2 === 0) { this.job = { c, state: c.state, inward: false, from: spot(o), gen: seek(B, spot(o), [q.x, q.z], 1.3, 1500) }; return; }
    this.job = { c, state: c.state, inward: true, from: spot(q), gen: seek(B, spot(q), [o.x, o.z], 1.5, 2500) };
  }

  private observe(c: Led, dt: number) {
    if (c.state !== 'return' && c.state !== 'chase') return;
    const K = this.K, o = c.position, p = K.player(), q = p.position, d = gap(o, q);
    let w = this.watch.get(c);
    if (!w || w.state !== c.state) { this.watch.set(c, { x: o.x, z: o.z, t: 0, rest: 0, tries: 0, legs: 0, state: c.state }); return; }
    if (dist(o.x, o.z, w.x, w.z) > 3) { w.x = o.x; w.z = o.z; w.t = 0; if (++w.legs > 5) { w.legs = 0; w.tries = 0; } return; }
    if (c.wait > 0 || d > 110) return;
    if (c.state === 'chase') {
      if (d < 4 || p.mode !== 'foot' || K.indoors() || dist(c.goal[0], c.goal[1], q.x, q.z) > 4) { w.t = 0; return; }
    }
    w.t += dt;
    const due = c.state === 'return' ? 2 : c.barred || K.waiting(c) ? 0.6 : 3.5;
    if (w.t < due || this.now < w.rest || (this.job && !(this.court && c.state === 'chase'))) return;
    if (c.state === 'chase') {
      const B = K.B;
      if (p.grounded === false || B.wet(q.x, q.z) || Math.abs(q.y - B.ground(q.x, q.z, q.y)) > 0.4 || K.exempt(c)) { w.t = 0; return; }
      if (d < 25 && joins(B, o, q) && !c.barred) { w.t = 0; return; }
    }
    this.ask(c, w);
  }

  move(c: Led, dt: number) {
    let w = this.walks.size ? this.walks.get(c) : undefined;
    const K = this.K, o = c.position;
    if (!w) {
      const b = this.bound.size ? this.bound.get(c) : undefined;
      if (b) {
        if (c.state !== 'chase' || this.now > b.until) this.bound.delete(c);
        else if ((b.look -= dt) <= 0 && c.wait <= 0) {
          b.look = 0.3;
          if (gap(o, b.court.pts[b.court.pts.length - 1]) < 18 && !this.lead(c, b.court)) this.bound.delete(c);
          w = this.walks.get(c);
        }
        if (!w) return false;
      } else { this.observe(c, dt); w = this.walks.get(c); if (!w) return false; }
    }
    const B = K.B, q = K.player().position, d = gap(o, q);
    if (c.state === 'down' || c.state === 'hold' || K.exempt(c)) return this.end(c);
    const inside = !B.free(o.x, o.z, 0.3);
    const turn = () => { w!.pts = [spot(o), ...w!.pts.slice(0, w!.i).reverse()]; w!.i = 1; w!.whole = false; w!.path = new Path(w!.pts.map((s): XZ => [s.x, s.z])); c.path = w!.path; c.s = 0; };
    if (c.state !== w.state) {
      if (!inside) return this.end(c);
      if (w.state === 'chase' && w.whole) turn();
      w.state = c.state;
    }
    const chase = c.state === 'chase' && w.whole;
    if (chase && (w.look -= dt) <= 0) {
      w.look = 0.4;
      const t = w.pts[w.pts.length - 1];
      if (K.indoors() || K.player().mode !== 'foot') { if (!inside) return this.end(c); turn(); }
      else if (gap(t, q) > 1) {
        if (d < 20 && joins(B, o, q)) { w.pts = [...w.pts.slice(0, w.i), spot(o), spot(q)]; w.i++; }
        else if (gap(t, q) < 20 && joins(B, t, q)) w.pts.push(spot(q));
        else if (!inside) return this.end(c);
        else if (w.i === w.pts.length - 1 && gap(o, t) < 2) turn();
      }
    }
    let t = w.pts[w.i];
    while (gap(o, t) < 0.2) {
      if (w.i < w.pts.length - 1) t = w.pts[++w.i];
      else { if (!(c.state === 'chase' && w.whole)) return this.end(c); break; }
    }
    const dx = t.x - o.x, dz = t.z - o.z, l = Math.hypot(dx, dz) || 1e-3, after = c.state === 'chase' && w.whole;
    let go = c.wait <= 0 && l > 0.05 && !(after && (d < 1.2 || (w.i === w.pts.length - 1 && l < 1.1)));
    if (go && after && d < 6) for (const k of this.walks.keys()) if (k !== c && gap(k.position, o) < 0.9 && gap(k.position, q) < d) { go = false; break; }
    const want = !go ? 0 : c.state === 'chase' ? Math.min(K.pace(c, d, dt), Math.max(2.5, d * 1.5 + 2)) : c.state === 'return' ? 5 : 2;
    c.speed = approach(c.speed, want, dt * 12);
    if (c.speed > 0.05 && l > 0.01) {
      const s = Math.min(l, c.speed * dt), nx = o.x + (dx / l) * s, nz = o.z + (dz / l) * s, f = B.floor(nx, o.y, nz);
      if (Number.isNaN(f) || !B.open(o.x, o.z, o.x + (dx / l) * Math.min(l, 0.3), o.z + (dz / l) * Math.min(l, 0.3), Math.max(o.y, f))) {
        c.speed = 0;
        if ((w.off += dt) > 0.8) return this.end(c, 2);
      } else { w.off = 0; o.x = nx; o.z = nz; o.y += (f - o.y) * Math.min(1, dt * 14); }
    }
    const face = go || !after ? (l > 0.05 ? Math.atan2(-dx, -dz) : c.yaw) : Math.atan2(-(q.x - o.x), -(q.z - o.z)), a = Math.atan2(Math.sin(face - c.yaw), Math.cos(face - c.yaw));
    c.yaw += clamp(a, -8 * dt, 8 * dt);
    c.age += dt; c.wait -= dt; c.timer -= dt; c.stuck = 0; c.barred = false; c.anchor = [o.x, o.z]; c.anchorT = 0;
    c.path = w.path; c.s = Math.max(c.s, w.path.project(o.x, o.z, c.s, 8).s);
    K.show(c, c.speed > 0.4 ? 'move' : after ? 'interact' : 'idle', dt);
    return true;
  }
}
