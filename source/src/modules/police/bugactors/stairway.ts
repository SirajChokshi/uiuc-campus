import type { XZ } from '../../../core/data.ts';
import { clamp, dist, Path } from '../nav.ts';

export interface Spot { x: number; y: number; z: number }
export interface Floor {
  floor(x: number, y: number, z: number): number;
  open(ax: number, az: number, bx: number, bz: number, y: number): boolean;
  ground(x: number, z: number, y: number): number;
  free(x: number, z: number): boolean;
  covered(x: number, z: number): boolean;
}

const RAISED = 0.4, STEP = 0.45;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function tread(F: Floor, ax: number, ay: number, az: number, bx: number, bz: number) {
  const l = dist(ax, az, bx, bz), n = Math.max(1, Math.ceil(l / 0.4));
  let y = ay, x0 = ax, z0 = az;
  for (let i = 1; i <= n; i++) {
    const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n, f = F.floor(x, y, z);
    if (!(Math.abs(f - y) < STEP) || !F.open(x0, z0, x, z, Math.max(y, f))) return NaN;
    y = f; x0 = x; z0 = z;
  }
  return y;
}
export const joins = (F: Floor, a: Spot, b: Spot) => Math.abs(tread(F, a.x, a.y, a.z, b.x, b.z) - b.y) < 0.35;

const off = (F: Floor, x: number, y: number, z: number) => y - F.ground(x, z, y) > 0.25 || F.covered(x, z);

interface Cell extends Spot { i: number; j: number; prev: number; n: number; out: number }

export function* waysDown(F: Floor, a: Spot): Generator<void, Spot[][]> {
  const cell = 0.4, reach = 18, most = 1600, key = (i: number, j: number) => (i + 256) * 512 + j + 256;
  const cells: Cell[] = [{ x: a.x, y: a.y, z: a.z, i: 0, j: 0, prev: -1, n: 0, out: 0 }], seen = new Set([key(0, 0)]), ends: number[] = [];
  let limit = most;
  for (let n = 0; n < cells.length && n < most; n++) {
    const c = cells[n];
    if (c.n > limit) break;
    if (n % 4 === 3) yield;
    if (c.out * cell >= 1.2 && F.free(c.x, c.z)) {
      if (!ends.some((e) => dist(cells[e].x, cells[e].z, c.x, c.z) < 6)) {
        if (!ends.length) limit = c.n + 15;
        ends.push(n);
        if (ends.length === 3) break;
      }
      continue;
    }
    for (const [di, dj] of DIRS) {
      const i = c.i + di, j = c.j + dj, k = key(i, j);
      if (seen.has(k) || Math.abs(i) * cell > reach || Math.abs(j) * cell > reach) continue;
      const x = a.x + i * cell, z = a.z + j * cell, y = F.floor(x, c.y, z);
      if (!(Math.abs(y - c.y) < STEP) || !F.open(c.x, c.z, x, z, Math.max(y, c.y))) continue;
      seen.add(k);
      cells.push({ x, y, z, i, j, prev: n, n: c.n + 1, out: off(F, x, y, z) ? 0 : c.out + 1 });
    }
  }
  const ways: Spot[][] = [];
  for (const e of ends) {
    const raw: Spot[] = [];
    for (let k = e; k >= 0; k = cells[k].prev) raw.unshift(cells[k]);
    const way: Spot[] = [{ x: raw[0].x, y: raw[0].y, z: raw[0].z }];
    for (let i = 0; i < raw.length - 1;) {
      let j = i + 1;
      while (j + 1 < raw.length && j - i < 20 && joins(F, raw[i], raw[j + 1])) { j++; if (j % 4 === 0) yield; }
      way.push({ x: raw[j].x, y: raw[j].y, z: raw[j].z }); i = j;
      yield;
    }
    ways.push(way);
  }
  return ways;
}

export interface Climber {
  id: number; position: Spot; yaw: number; state: string; path: Path | null; s: number; goal: XZ; barred: boolean; repath: number;
  speed: number; wait: number; age: number; timer: number; stuck: number; anchor: XZ; anchorT: number; grab: number;
}
export interface Scene {
  F: Floor;
  player: { position: Spot; mode: string; grounded?: boolean };
  known(): XZ;
  indoors(): boolean;
  findPath(ax: number, az: number, bx: number, bz: number): XZ[];
  straight(c: Climber): boolean;
  above(x: number, y: number, z: number, top: number): number;
  parked(ax: number, az: number, bx: number, bz: number): boolean;
  show(c: Climber, pose: 'move' | 'interact' | 'idle', dt: number): void;
}

interface Site { at: Spot; ways: Spot[][]; job: Generator<void, Spot[][]> | null; until: number }
interface Walk { pts: Spot[]; i: number; back: boolean; off: number }

const approach = (v: number, t: number, d: number) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

export class Stairway {
  private S: Scene;
  private site: Site | null = null;
  private walks = new Map<Climber, Walk>();
  private next = new WeakMap<Climber, number>();
  private led = new WeakMap<Climber, number>();
  private now = 0;
  count = 0;

  constructor(S: Scene) { this.S = S; }
  reset() { this.site = null; this.next = new WeakMap(); }
  has(c: Climber) { return this.walks.has(c); }
  raised(c: Climber) { const o = c.position; return this.walks.has(c) && o.y - this.S.F.ground(o.x, o.z, o.y) > 0.3; }

  private wanted() {
    const S = this.S, p = S.player, q = p.position, k = S.known();
    if (p.mode !== 'foot' || S.indoors() || dist(k[0], k[1], q.x, q.z) > 3) return false;
    return q.y - S.F.ground(q.x, q.z, q.y) > RAISED;
  }

  private ways(): Spot[][] | null {
    const q = this.S.player.position;
    let s = this.site;
    if (s && (Math.abs(s.at.y - q.y) > 1.2 || dist(s.at.x, s.at.z, q.x, q.z) > (s.ways.length ? 6 : 2) || (!s.job && this.now > s.until))) s = null;
    if (!s) {
      if (this.S.player.grounded === false) return null;
      const at = { x: q.x, y: q.y, z: q.z };
      s = this.site = { at, ways: [], job: waysDown(this.S.F, at), until: 0 };
    }
    return s.job ? null : s.ways;
  }

  update(dt: number) {
    this.now += dt;
    const s = this.site;
    if (!s?.job) return;
    const end = performance.now() + 0.5;
    for (let i = 0; i < 20 && (i < 2 || performance.now() < end); i++) {
      const r = s.job.next();
      if (r.done) { s.job = null; s.ways = r.value; s.until = this.now + (s.ways.length ? 30 : 6); return; }
    }
  }

  private onto(ways: Spot[][], o: Spot): Spot[] | null {
    const F = this.S.F, q = this.S.player.position;
    let best: Spot[] | null = null, bl = Infinity;
    for (const w of ways) {
      let top: Spot[] | null = null;
      for (let i = w.length - 1; i >= 0; i--) if (joins(F, q, w[i])) { top = [{ x: q.x, y: q.y, z: q.z }, ...w.slice(i)]; break; }
      if (!top) continue;
      for (let i = 0; i < top.length; i++) {
        const d = dist(o.x, o.z, top[i].x, top[i].z);
        if (d > 14 || !joins(F, o, top[i])) continue;
        const pts = [{ x: o.x, y: o.y, z: o.z }, ...top.slice(0, i + 1).reverse()];
        let l = 0;
        for (let k = 1; k < pts.length; k++) l += dist(pts[k - 1].x, pts[k - 1].z, pts[k].x, pts[k].z);
        if (l < bl) { bl = l; best = pts; }
        break;
      }
    }
    return best;
  }

  forget(live: readonly Climber[]) { for (const c of this.walks.keys()) if (!live.includes(c)) this.walks.delete(c); }

  planned(c: Climber) {
    const s = this.site, o = c.position, q = this.S.player.position;
    if (c.state !== 'chase' || !s?.ways.length || dist(c.goal[0], c.goal[1], q.x, q.z) > 3 || dist(s.at.x, s.at.z, q.x, q.z) > 6 || dist(o.x, o.z, q.x, q.z) > 80) return;
    if (!this.wanted() || this.S.F.covered(o.x, o.z) || this.S.straight(c)) return;
    let foot = s.ways[0][s.ways[0].length - 1];
    for (const w of s.ways) { const e = w[w.length - 1]; if (dist(o.x, o.z, e.x, e.z) < dist(o.x, o.z, foot.x, foot.z)) foot = e; }
    if (dist(o.x, o.z, foot.x, foot.z) < 1) return;
    const pts = this.S.findPath(o.x, o.z, foot.x, foot.z), e = pts[pts.length - 1];
    if (pts.length < 2 || !e || dist(e[0], e[1], foot.x, foot.z) > 2) return;
    c.path = new Path([...pts, [foot.x, foot.z]]); c.s = 0; c.barred = false; c.repath = Math.max(c.repath, 1.5);
    this.led.set(c, this.now + 3);
  }

  private offer(c: Climber) {
    const S = this.S, o = c.position, p = S.player, q = p.position;
    if (c.state !== 'chase' || c.wait > 0 || (this.next.get(c) ?? 0) > this.now) return;
    const d = dist(o.x, o.z, q.x, q.z);
    if (d > 30) return;
    this.next.set(c, this.now + 0.25 + (c.id % 3) * 0.05);
    if (p.grounded === false || Math.abs(q.y - o.y) > 4 || !this.wanted()) return;
    if (d < 14 && S.straight(c)) return;
    const ways = this.ways();
    if (!ways?.length) return;
    let from: Spot = o;
    const up = q.y - o.y > 0.3 ? S.above(o.x, o.y, o.z, q.y) : NaN;
    if (up - o.y > 0.2) from = { x: o.x, y: up, z: o.z };
    const pts = d < 16 ? this.onto(ways, from) : null;
    if (pts && !S.parked(o.x, o.z, pts[1].x, pts[1].z)) {
      o.y = from.y; c.path = null; this.count++;
      this.walks.set(c, { pts, i: 1, back: false, off: 0 });
      return;
    }
    this.next.set(c, this.now + 0.5);
    if (!c.path || (this.led.get(c) ?? 0) < this.now) { c.goal = [q.x, q.z]; this.planned(c); }
  }

  move(c: Climber, dt: number) {
    let w = this.walks.size ? this.walks.get(c) : undefined;
    if (!w) { this.offer(c); w = this.walks.size ? this.walks.get(c) : undefined; if (!w) return false; }
    const S = this.S, F = S.F, o = c.position, q = S.player.position, d = dist(o.x, o.z, q.x, q.z);
    if (c.state === 'down') return this.end(c);
    const top = w.pts[w.pts.length - 1];
    if (c.state === 'hold') {
      if (o.y - F.ground(o.x, o.z, o.y) <= 0.3) return this.end(c);
      c.speed = 0; S.show(c, 'interact', dt); return true;
    }
    const follow = !w.back && c.state === 'chase' && !S.indoors() && S.player.mode === 'foot' && d < 34 && q.y - F.ground(q.x, q.z, q.y) > 0.3;
    if (follow && dist(top.x, top.z, q.x, q.z) > 1 && (this.next.get(c) ?? 0) <= this.now) {
      this.next.set(c, this.now + 0.4);
      const to = { x: q.x, y: q.y, z: q.z };
      if (joins(F, o, to)) { w.pts = [...w.pts.slice(0, w.i), { x: o.x, y: o.y, z: o.z }, to]; w.i++; }
      else if (joins(F, top, to)) w.pts.push(to);
      else { w.back = true; w.i--; }
    }
    if (!follow && !w.back) { w.back = true; w.i--; }
    if (w.back) {
      if (w.i < 0 || (o.y - F.ground(o.x, o.z, o.y) <= 0.3 && !F.covered(o.x, o.z))) return this.end(c);
    }
    let t = w.pts[w.i];
    while (dist(o.x, o.z, t.x, t.z) < 0.15) {
      if (w.back) { if (--w.i < 0) return this.end(c); } else if (w.i < w.pts.length - 1) w.i++; else break;
      t = w.pts[w.i];
    }
    const last = !w.back && w.i === w.pts.length - 1;
    const dx = t.x - o.x, dz = t.z - o.z, l = Math.hypot(dx, dz) || 1e-3;
    const stop = last ? (q.y - o.y > 0.25 ? 0.9 : 1.1 + (c.id % 3) * 0.15) : 0;
    const go = l > stop && c.wait <= 0 && (w.back || d > (q.y - o.y > 0.25 ? 0.9 : 1.05));
    c.speed = approach(c.speed, go ? (w.back ? 3 : clamp(1.5 + d, 2.5, 7)) : 0, dt * 12);
    if (c.speed > 0.05 && l > 0.01) {
      const s = Math.min(l, c.speed * dt), nx = o.x + (dx / l) * s, nz = o.z + (dz / l) * s, f = F.floor(nx, o.y, nz);
      if (Number.isNaN(f) || !F.open(o.x, o.z, o.x + (dx / l) * 0.3, o.z + (dz / l) * 0.3, o.y)) {
        c.speed = 0;
        if ((w.off += dt) > 0.6) {
          if (w.back) return this.end(c, 3);
          w.back = true; w.i--; w.off = 0;
        }
      } else { w.off = 0; o.x = nx; o.z = nz; o.y += (f - o.y) * Math.min(1, dt * 14); }
    } else { const f = F.floor(o.x, o.y, o.z); if (!Number.isNaN(f)) o.y += (f - o.y) * Math.min(1, dt * 10); }
    const face = go ? Math.atan2(-dx, -dz) : w.back ? c.yaw : Math.atan2(-(q.x - o.x), -(q.z - o.z)), a = Math.atan2(Math.sin(face - c.yaw), Math.cos(face - c.yaw));
    c.yaw += clamp(a, -8 * dt, 8 * dt);
    c.age += dt; c.wait -= dt; c.timer -= dt; c.stuck = 0; c.barred = false; c.anchor = [o.x, o.z]; c.anchorT = 0; c.path = null;
    S.show(c, c.speed > 0.4 ? 'move' : w.back ? 'idle' : 'interact', dt);
    return true;
  }

  private end(c: Climber, rest = 0.5) {
    const o = c.position;
    this.walks.delete(c); this.next.set(c, this.now + rest);
    o.y = this.S.F.ground(o.x, o.z, o.y); c.path = null; c.repath = 0; c.grab = 0;
    return false;
  }
}
