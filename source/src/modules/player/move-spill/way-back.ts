import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Character } from '../../characters/api.ts';
import type { Lot, Spot } from './ground.ts';

const CELL = 0.6, MOST = 420, REACH = 1.0, NEAR = 1.45;
const TOP = 8.5, LONGEST = 2.8;

interface Node { i: number; j: number; x: number; y: number; z: number; g: number; f: number; from: Node | null }

function roundCars(lot: Lot, a: V3, b: V3): Spot[] | null {
  const pts = lot.corners(a, b);
  if (!pts.length || pts.length > 24) return null;
  const all: V3[] = [a, ...pts.map((p) => ({ x: p.x, y: lot.floor(p.x, a.y, p.z, 1.2, 1.5), z: p.z })), b];
  const n = all.length, cost = all.map(() => Infinity), prev = all.map(() => -1), shut = all.map((p) => Number.isNaN(p.y));
  cost[0] = 0;
  for (;;) {
    let i = -1;
    for (let k = 0; k < n; k++) if (!shut[k] && cost[k] < Infinity && (i < 0 || cost[k] < cost[i])) i = k;
    if (i < 0) return null;
    if (i === n - 1) break;
    shut[i] = true;
    const p = all[i];
    for (let k = 1; k < n; k++) {
      const q = all[k], c = cost[i] + Math.hypot(q.x - p.x, q.z - p.z);
      if (shut[k] || c >= cost[k] || !lot.open(p.x, p.y, p.z, q.x, q.y, q.z, k === n - 1 ? 0.05 : 0.2)) continue;
      cost[k] = c; prev[k] = i;
    }
  }
  if (cost[n - 1] > Math.hypot(b.x - a.x, b.z - a.z) + 14) return null;
  const out: Spot[] = [];
  for (let k = n - 1; k > 0; k = prev[k]) out.unshift({ x: all[k].x, z: all[k].z });
  return out;
}

export function route(lot: Lot, a: V3, b: V3): Spot[] | null {
  return roundCars(lot, a, b) ?? search(lot, a, b);
}

function search(lot: Lot, a: V3, b: V3): Spot[] | null {
  const dist = (p: Spot) => Math.hypot(p.x - b.x, p.z - b.z);
  const start: Node = { i: 0, j: 0, x: a.x, y: a.y, z: a.z, g: 0, f: dist(a), from: null };
  const seen = new Map<number, Node>([[0, start]]), open = [start];
  const limit = dist(a) + 9, inside = lot.inCar(a.x, a.z, 0.25);
  let end: Node | null = null, close: Node = start;
  for (let n = 0; n < MOST && open.length; n++) {
    let k = 0;
    for (let m = 1; m < open.length; m++) if (open[m].f < open[k].f) k = m;
    const q = open[k]; open[k] = open[open.length - 1]; open.pop();
    const left = dist(q);
    if (left < dist(close)) close = q;
    if (left <= REACH || (left < 3 && lot.open(q.x, q.y, q.z, b.x, b.y, b.z, 0.05))) { end = q; break; }
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const i = q.i + di, j = q.j + dj, key = i * 1000 + j, cost = q.g + CELL * (di && dj ? Math.SQRT2 : 1);
      const had = seen.get(key);
      if (had && had.g <= cost) continue;
      const x = a.x + i * CELL, z = a.z + j * CELL, h = Math.hypot(x - b.x, z - b.z);
      if (cost + h > limit) continue;
      const y = had ? had.y : lot.floor(x, q.y, z, 0.6, 0.8);
      if (!(Math.abs(y - q.y) < 0.5) || (lot.inCar(x, z, 0.25) && !(inside && !lot.inCar(x, z, 0))) || !lot.open(q.x, q.y, q.z, x, y, z, 0.2)) continue;
      if (had) { had.g = cost; had.f = cost + h * 1.2; had.from = q; continue; }
      const m: Node = { i, j, x, y, z, g: cost, f: cost + h * 1.2, from: q };
      seen.set(key, m); open.push(m);
    }
  }
  if (!end && close !== start && dist(close) < NEAR) end = close;
  if (!end) return null;
  const cells: Node[] = [];
  for (let q: Node | null = end; q; q = q.from) cells.unshift(q);
  const pts: V3[] = cells.map(({ x, y, z }) => ({ x, y, z }));
  if (dist(end) > 0.3 && lot.open(end.x, end.y, end.z, b.x, b.y, b.z, 0.05)) pts.push({ x: b.x, y: b.y, z: b.z });
  const out: Spot[] = [];
  for (let i = 0; i < pts.length - 1;) {
    let j = pts.length - 1;
    while (j > i + 1 && !lot.open(pts[i].x, pts[i].y, pts[i].z, pts[j].x, pts[j].y, pts[j].z, 0.2)) j--;
    out.push({ x: pts[j].x, z: pts[j].z });
    i = j;
  }
  return out;
}

interface Runner { pos: V3; yaw: number; over: number; who: Character | null }

export class WayBack {
  private lot: Lot;
  private bike: V3;
  private path: Spot[] = [];
  private t = 0;
  private span = 1.5;
  private pace = 6;
  private aim = { x: 0, z: 0 };
  private tries = 0;
  private again = 0;
  private hop: { from: V3; to: V3; lift: number; t: number; span: number } | null = null;
  private done = false;

  constructor(lot: Lot, bike: V3) { this.lot = lot; this.bike = bike; }

  blocked(p: V3) {
    const B = this.bike, d = Math.hypot(B.x - p.x, B.z - p.z);
    if (d < 1.2) return false;
    this.lot.gather((p.x + B.x) / 2, p.y, (p.z + B.z) / 2, d / 2 + 10);
    const k = (d - 0.6) / d;
    return !this.lot.open(p.x, p.y, p.z, p.x + (B.x - p.x) * k, B.y, p.z + (B.z - p.z) * k, 0.05);
  }

  private plan(f: Runner) {
    const p = f.pos, B = this.bike, d = Math.hypot(B.x - p.x, B.z - p.z);
    this.aim.x = B.x; this.aim.z = B.z;
    this.lot.gather((p.x + B.x) / 2, p.y, (p.z + B.z) / 2, d / 2 + 12);
    const way = this.lot.open(p.x, p.y, p.z, B.x, B.y, B.z, 0.1) ? [{ x: B.x, z: B.z }] : route(this.lot, p, B);
    if (!way || !way.length) {
      const top = this.lot.top(p, B), k = Math.max(0, d - 0.85) / (d || 1);
      const to = { x: p.x + (B.x - p.x) * k, y: B.y, z: p.z + (B.z - p.z) * k };
      if (top === Infinity || this.lot.inCar(to.x, to.z, 0)) {
        if (d < 1.55) { this.done = true; return; }
        this.path = [{ x: B.x, z: B.z }]; this.tries = 9;
      } else {
        const span = Math.min(1.4, Math.max(0.6, d / 6));
        this.hop = { from: { x: p.x, y: p.y, z: p.z }, to, lift: Math.max(0, top - 0.25 - Math.min(p.y, B.y)), t: 0, span };
        f.who?.oneShot?.('vault', { seconds: span });
        return;
      }
    } else this.path = way;
    let len = 0, x = p.x, z = p.z;
    for (const q of this.path) { len += Math.hypot(q.x - x, q.z - z); x = q.x; z = q.z; }
    this.pace = Math.min(TOP, Math.max(6, len / 1.3));
    this.span = Math.min(LONGEST, Math.max(this.span, this.t + len / this.pace + 0.3));
  }

  step(f: Runner, dt: number) {
    const p = f.pos, B = this.bike;
    if (this.t === 0) this.plan(f);
    if (this.done) return false;
    this.t += dt;
    f.over = Math.max(0, f.over - dt * 3);
    const H = this.hop;
    if (H) {
      H.t += dt;
      const u = Math.min(1, H.t / H.span), up = Math.min(1, Math.sin(Math.PI * u) * 1.6);
      p.x = H.from.x + (H.to.x - H.from.x) * u; p.z = H.from.z + (H.to.z - H.from.z) * u;
      p.y = H.from.y + (H.to.y - H.from.y) * u + H.lift * up;
      this.face(f, H.to.x - H.from.x, H.to.z - H.from.z, dt);
      return u < 1;
    }
    const gap = Math.hypot(B.x - p.x, B.z - p.z);
    if (gap < 0.9 || this.t > this.span) return false;
    if (this.tries < 3 && Math.hypot(B.x - this.aim.x, B.z - this.aim.z) > 1 && (this.t - this.again > 0.3)) { this.tries++; this.again = this.t; this.plan(f); if (this.done) return false; if (this.hop) return true; }
    let q = this.path[0];
    if (!q) return false;
    const last = this.path.length === 1;
    const tx = last && this.tries < 9 && Math.hypot(q.x - this.aim.x, q.z - this.aim.z) < 0.01 ? B.x : q.x;
    const tz = last && this.tries < 9 && Math.hypot(q.x - this.aim.x, q.z - this.aim.z) < 0.01 ? B.z : q.z;
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), step = Math.min(d, this.pace * dt, Math.max(0, gap - 0.85));
    if (d > 1e-4) {
      const nx = p.x + (dx / d) * step, nz = p.z + (dz / d) * step;
      if (this.tries < 3) {
        this.lot.gather(p.x, p.y, p.z, 12);
        const ahead = Math.min(d, 0.5);
        if (!this.lot.open(p.x, p.y, p.z, p.x + (dx / d) * ahead, p.y, p.z + (dz / d) * ahead, 0)) { this.tries++; this.plan(f); return !this.done; }
      }
      p.x = nx; p.z = nz;
      this.face(f, dx, dz, dt);
    }
    if (d - step < 0.05) {
      if (!last) this.path.shift();
      else if (gap > 1.55 && this.tries < 3) { this.tries++; this.plan(f); return !this.done; }
      else return false;
    }
    const y = this.lot.floor(p.x, Math.max(p.y, Math.min(B.y, p.y + 0.5)), p.z, 0.8, 2);
    p.y += ((Number.isNaN(y) ? B.y : y) - p.y) * Math.min(1, dt * 14);
    f.who?.play('run', this.pace);
    return true;
  }

  private face(f: Runner, dx: number, dz: number, dt: number) {
    f.yaw = wrapAngle(f.yaw + wrapAngle(yawFromDir(dx, dz) - f.yaw) * Math.min(1, dt * 16));
  }
}
