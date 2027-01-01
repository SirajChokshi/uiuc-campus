import { LOWEST, type Ground, type Levels } from '../levels.ts';
import type { WalkNet, WEdge } from '../network.ts';
import type { Obstacles } from '../obstacles.ts';
import { isWidened } from './widened.ts';
import { Grid, crosses, dist, segCross, segT } from '../util.ts';

interface Rail { ax: number; az: number; bx: number; bz: number; lo: number; hi: number; walled?: boolean; boxed?: boolean }
interface Mesh { indices(): ArrayLike<number> | null | undefined; vertices(): ArrayLike<number>; translation(): { x: number; y: number; z: number } }
interface Box { halfExtents(): { x: number; y: number; z: number } | null | undefined; rotation(): { x: number; y: number; z: number; w: number }; translation(): { x: number; y: number; z: number } }
interface Body { x: number; y: number; z: number }

const BODY = 0.3;
const PIECE = 2;
const BOXED = 8;
const OPEN = 0.35;

const stops = (r: Rail, y: number) => (y + 1.2 > r.lo && y + 0.3 < r.hi) || (y !== y && !!r.walled);

export class Rails {
  private grid = new Grid<Rail>(6);
  private seen = new Set<string>();
  private taken = new WeakSet<object>();
  private waiting: Rail[] = [];
  any = false;
  private net?: WalkNet; private levels?: Levels;

  read(c: Mesh) {
    if (this.taken.has(c)) return;
    this.taken.add(c);
    const idx = c.indices();
    if (!idx?.length) return;
    const v = c.vertices(), o = c.translation(), panels = new Map<string, Rail>();
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const k = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
      let a = 0, b = 1, len = -1;
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3, l = dist(v[k[j]] - v[k[i]], v[k[j] + 2] - v[k[i] + 2]);
        if (l > len) { len = l; a = i; b = j; }
      }
      if (len < 0.05) continue;
      const A = k[a], B = k[b], C = k[3 - a - b];
      if (Math.abs(((v[B] - v[A]) * (v[C + 2] - v[A + 2]) - (v[B + 2] - v[A + 2]) * (v[C] - v[A])) / len) > 0.1) continue;
      let ax = v[A] + o.x, az = v[A + 2] + o.z, bx = v[B] + o.x, bz = v[B + 2] + o.z;
      if (bx < ax || (bx === ax && bz < az)) [ax, az, bx, bz] = [bx, bz, ax, az];
      const lo = Math.min(v[A + 1], v[B + 1], v[C + 1]) + o.y, hi = Math.max(v[A + 1], v[B + 1], v[C + 1]) + o.y;
      const key = `${Math.round(ax * 50)},${Math.round(az * 50)},${Math.round(bx * 50)},${Math.round(bz * 50)}`;
      const had = panels.get(key);
      if (had) { had.lo = Math.min(had.lo, lo); had.hi = Math.max(had.hi, hi); } else panels.set(key, { ax, az, bx, bz, lo, hi });
    }
    for (const [key, r] of panels) {
      this.add(key, r);
    }
  }

  readBox(c: Box) {
    if (this.taken.has(c)) return;
    this.taken.add(c);
    const e = c.halfExtents(), q = c.rotation(), t = c.translation();
    if (!e || Math.abs(q.x) + Math.abs(q.z) > 0.1) return;
    const ux = 1 - 2 * q.y * q.y, uz = -2 * q.y * q.w, long = e.x >= e.z, L = long ? e.x : e.z, W = long ? e.z : e.x;
    if (L < 0.05 || W > 0.6) return;
    const dx = (long ? ux : -uz) * L, dz = (long ? uz : ux) * L;
    const r: Rail = { ax: t.x - dx, az: t.z - dz, bx: t.x + dx, bz: t.z + dz, lo: t.y - e.y, hi: t.y + e.y, boxed: true };
    this.add(`b${Math.round(t.x * 50)},${Math.round(t.z * 50)},${Math.round(t.y * 10)}`, r);
  }

  private add(key: string, r: Rail) {
    if (this.seen.has(key) || r.hi - r.lo < 0.4) return;
    this.seen.add(key);
    const n = Math.ceil(dist(r.bx - r.ax, r.bz - r.az) / PIECE);
    for (let i = 0; i < n; i++) this.waiting.push({
      ax: r.ax + ((r.bx - r.ax) * i) / n, az: r.az + ((r.bz - r.az) * i) / n,
      bx: r.ax + ((r.bx - r.ax) * (i + 1)) / n, bz: r.az + ((r.bz - r.az) * (i + 1)) / n, lo: r.lo, hi: r.hi, boxed: r.boxed,
    });
  }

  *settle(net: WalkNet, levels: Levels, obs: Obstacles, ground: Ground): Generator<void> {
    if (!this.waiting.length) return;
    const first = this.waiting[0];
    this.net = net; this.levels = levels;
    yield* levels.surveying(first.ax, first.az, 0);
    let n = 0;
    while (this.waiting.length) {
      const r = this.waiting.pop()!, mx = (r.ax + r.bx) / 2, mz = (r.az + r.bz) / 2, len = dist(r.bx - r.ax, r.bz - r.az) || 1;
      let open = false, under = false;
      if (r.boxed && !net.nearest(mx, mz, BOXED, (e) => !!e.bridge && stops(r, levels.on(e, e.line.project(mx, mz))))) { if (++n % 24 === 0) yield; continue; }
      for (const e of net.edgesNear(mx, mz, len / 2 + 1)) {
        const p = e.line.p;
        for (let i = 2; i < p.length && !open; i += 2) {
          const cx = p[i - 2], cz = p[i - 1], dx = p[i], dz = p[i + 1];
          if (!near(r, cx, cz, dx, dz)) continue;
          const s = e.line.project(mx, mz);
          if (stops(r, levels.on(e, s))) open = true; else under = true;
        }
        if (open) break;
      }
      if (!open) {
        const m = 1.5;
        this.grid.insert(r, Math.min(r.ax, r.bx) - m, Math.min(r.az, r.bz) - m, Math.max(r.ax, r.bx) + m, Math.max(r.az, r.bz) + m);
        this.any = true;
        const nx = (-(r.bz - r.az) / len) * 0.8, nz = ((r.bx - r.ax) / len) * 0.8;
        if (!under && stops(r, ground(mx + nx, mz + nz, LOWEST)) && stops(r, ground(mx - nx, mz - nz, LOWEST))) { r.walled = true; obs.addOutline([r.ax, r.az, r.bx, r.bz]); }
      }
      if (++n % 24 === 0) yield;
    }
  }

  under(p: Body): WEdge | null {
    if (!this.any || !this.grid.at(p.x, p.z)) return null;
    const level = (e: WEdge) => Math.abs(this.levels!.on(e, e.line.project(p.x, p.z)) - p.y) < 1;
    const h = this.net!.nearest(p.x, p.z, 3, (e) => (e.through || !!e.deck) && level(e)) ?? this.net!.nearest(p.x, p.z, BOXED, (e) => isWidened(e) && level(e));
    return h && !this.crosses(p.x, p.z, h.x, h.z, p.y) ? h.edge : null;
  }

  breaks(pts: readonly (readonly [number, number])[]) {
    if (this.any) for (let i = 1; i < pts.length; i++) if (this.crosses(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], NaN)) return true;
    return false;
  }

  crosses(ax: number, az: number, bx: number, bz: number, y: number) {
    if (!this.any) return false;
    const steps = Math.max(1, Math.ceil(dist(bx - ax, bz - az) / 2.5));
    let last: Rail[] | undefined;
    for (let i = 0; i <= steps; i++) {
      const c = this.grid.at(ax + ((bx - ax) * i) / steps, az + ((bz - az) * i) / steps);
      if (!c || c === last) continue;
      last = c;
      for (const r of c) if (stops(r, y) && crosses(ax, az, bx, bz, r.ax, r.az, r.bx, r.bz)) return true;
    }
    return false;
  }

  bars(p: Body, x: number, z: number, room = BODY) {
    if (!this.any) return false;
    const c = this.grid.at(x, z);
    if (c) for (const r of c) {
      if (!stops(r, p.y)) continue;
      const t = segT(x, z, r.ax, r.az, r.bx, r.bz);
      if (dist(r.ax + (r.bx - r.ax) * t - x, r.az + (r.bz - r.az) * t - z) < room) return true;
    }
    return this.crosses(p.x, p.z, x, z, p.y);
  }

  reach(x: number, z: number, y: number, dx: number, dz: number, max: number) {
    if (!this.any) return max;
    const steps = Math.max(1, Math.ceil(max / 2.5));
    let best = max, last: Rail[] | undefined;
    for (let i = 0; i <= steps; i++) {
      const d = (max * i) / steps;
      if (d - max / steps > best) break;
      const c = this.grid.at(x + dx * d, z + dz * d);
      if (!c || c === last) continue;
      last = c;
      for (const r of c) {
        if (!stops(r, y)) continue;
        const hit = segCross(x, z, x + dx * max, z + dz * max, r.ax, r.az, r.bx, r.bz);
        if (hit && hit[0] * max < best) best = hit[0] * max;
      }
    }
    return best;
  }

  dodgeSide(p: Body, mx: number, mz: number, lat: number, s: number, need: number) {
    if (!this.any) return s;
    const far = 3, room = (k: number) => lat * k + this.reach(p.x, p.z, p.y, -mz * k, mx * k, far) - BODY;
    const mine = room(s);
    if (mine >= need) return s;
    const other = room(-s);
    return other >= need || other > mine + 0.4 ? -s : s;
  }

  hold(p: Body, ox: number, oz: number, y = p.y) {
    if (!this.any) return false;
    const c = this.grid.at(ox, oz);
    if (!c) return false;
    let held = false;
    for (let pass = 0; pass < 2; pass++) for (const r of c) {
      if (!stops(r, y)) continue;
      const ex = r.bx - r.ax, ez = r.bz - r.az, len = dist(ex, ez), nx = -ez / len, nz = ex / len;
      const was = (ox - r.ax) * nx + (oz - r.az) * nz, side = was < 0 ? -1 : 1;
      if (crosses(ox, oz, p.x, p.z, r.ax, r.az, r.bx, r.bz)) {
        const now = ((p.x - r.ax) * nx + (p.z - r.az) * nz) * side;
        p.x += nx * side * (BODY - now); p.z += nz * side * (BODY - now);
        held = true;
        continue;
      }
      const t = segT(p.x, p.z, r.ax, r.az, r.bx, r.bz), qx = r.ax + ex * t, qz = r.az + ez * t;
      let dx = p.x - qx, dz = p.z - qz;
      const d = dist(dx, dz);
      if (d >= BODY) continue;
      if (d < 1e-4 || (t > 0 && t < 1 && (dx * nx + dz * nz) * side < 0)) { dx = nx * side; dz = nz * side; } else { dx /= d; dz /= d; }
      p.x = qx + dx * BODY; p.z = qz + dz * BODY;
      held = true;
    }
    return held;
  }
}

function near(r: Rail, cx: number, cz: number, dx: number, dz: number) {
  if (Math.max(cx, dx) < Math.min(r.ax, r.bx) - OPEN || Math.min(cx, dx) > Math.max(r.ax, r.bx) + OPEN) return false;
  if (Math.max(cz, dz) < Math.min(r.az, r.bz) - OPEN || Math.min(cz, dz) > Math.max(r.az, r.bz) + OPEN) return false;
  if (crosses(r.ax, r.az, r.bx, r.bz, cx, cz, dx, dz)) return true;
  const gap = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => { const t = segT(x, z, ax, az, bx, bz); return dist(ax + (bx - ax) * t - x, az + (bz - az) * t - z); };
  return gap(r.ax, r.az, cx, cz, dx, dz) < OPEN || gap(r.bx, r.bz, cx, cz, dx, dz) < OPEN || gap(cx, cz, r.ax, r.az, r.bx, r.bz) < OPEN || gap(dx, dz, r.ax, r.az, r.bx, r.bz) < OPEN;
}
