import { clamp, wrap, yawOf } from '../path.ts';

export interface Pose { x: number; z: number; yaw: number; dir: 1 | -1; d: number }
export interface Manoeuvre { poses: Pose[]; legs: number; secs: number;   lo: number; hi: number }

export type Clear = (x: number, z: number, dx: number, dz: number) => boolean;

const STEP = 0.15;
export const FWD = 3.6, REV = 2.4, PAUSE = 0.3, PULL = 2.6;

export function manoeuvre(x: number, z: number, yaw: number, tx: number, tz: number, fx: number, fz: number, hl: number, clear: Clear, side: 1 | -1 = 1): Manoeuvre | null {
  const arm = hl * 0.6, goal = yawOf(fx, fz);
  let best: Manoeuvre | null = null;
  for (const lock of [4.3, 3.8, 3.3]) {
    const m = plan(x, z, yaw, tx, tz, fx, fz, goal, arm, 1 / (lock * clamp(hl / 2.4, 0.85, 1.3)), clear, side);
    if (m && m.legs <= 3) return m;
    if (m && (!best || m.legs < best.legs)) best = m;
  }
  return best;
}

function plan(x: number, z: number, yaw: number, tx: number, tz: number, fx: number, fz: number, goal: number, arm: number, k: number, clear: Clear, side: 1 | -1): Manoeuvre | null {
  let th = yaw, rx = x + Math.sin(th) * arm, rz = z + Math.cos(th) * arm;
  const poses: Pose[] = [{ x, z, yaw, dir: 1, d: 0 }];
  let d = 0, legs = 0, secs = 0, dir: 1 | -1 = 1, lo = 0, hi = 0;
  const left = () => { const r = wrap(goal - th) * side; return r < -0.6 ? r + 2 * Math.PI : r; };
  const across = () => -((rz - tz) * fx - (rx - tx) * fz) * side;

  const roll = (curv: number, way: 1 | -1) => {
    const nth = th + curv * STEP * way, mid = (th + nth) / 2;
    const nx = rx - Math.sin(mid) * STEP * way, nz = rz - Math.cos(mid) * STEP * way;
    const dx = -Math.sin(nth), dz = -Math.cos(nth), cx = nx + dx * arm, cz = nz + dz * arm;
    if (!clear(cx, cz, dx, dz)) return false;
    th = nth; rx = nx; rz = nz; d += STEP;
    const along = (cx - x) * fx + (cz - z) * fz;
    lo = Math.min(lo, along); hi = Math.max(hi, along);
    poses.push({ x: cx, z: cz, yaw: wrap(th), dir: way, d });
    return true;
  };
  const end = (from: number, way: 1 | -1) => { const len = d - from; if (len > 0) { legs++; secs += legTime(len, way) + PAUSE; } };

  const settle = () => {
    const r = left(), c = across();
    const need = (1 - Math.cos(r)) / Math.max(c, 0.05);
    if (c <= 0.05) return k;
    return clamp(need, r > 1.9 ? 0.1 : 0.02, k);
  };

  let fails = 0;
  while (left() > 0.03 && legs < 7) {
    const from = d;
    if (dir > 0) {
      while (left() > 0.03 && d - from < 30) {
        const c = settle();
        if (!roll(c * side, 1)) break;
      }
    } else {
      while (left() > 0.5 && d - from < 9) {
        const r = left(), c = across();
        if (r < 1.7 && c > (1 - Math.cos(r)) / k + 0.3 && d - from > 1) break;
        if (!roll(-k * side, -1)) break;
      }
    }
    if (d - from < 0.4) { if (++fails > 1) return null; } else fails = 0;
    end(from, dir);
    if (left() <= 0.03) break;
    dir = dir > 0 ? -1 : 1;
  }
  if (left() > 0.05) return null;
  const from = d;
  for (let i = 0; i < 30; i++) {
    const c = across(), r = wrap(goal - th) * side;
    if (Math.abs(c) < 0.08 && Math.abs(r) < 0.02) break;
    const want = clamp(-c * 0.3, -0.35, 0.35), curv = clamp((want + r) * 0.8, -k, k);
    if (!roll(curv * side, 1)) break;
  }
  if (dir > 0 || legs === 0) secs += (d - from) / FWD; else end(from, 1);
  return { poses, legs, secs, lo, hi };
}

export function legTime(len: number, dir: 1 | -1) {
  const top = dir > 0 ? FWD : REV, ramp = (top * top) / PULL;
  return len < ramp ? 2 * Math.sqrt(len / PULL) : len / top + top / PULL;
}

export class Playback {
  readonly m: Manoeuvre;
  private i = 0;
  private cuts: number[] = [0];
  private leg = 0;
  private t = 0;
  private wait = 0;
  v = 0;
  readonly at: Pose;

  constructor(m: Manoeuvre) {
    this.m = m;
    for (let i = 2; i < m.poses.length; i++) if (m.poses[i].dir !== m.poses[i - 1].dir) this.cuts.push(i - 1);
    this.cuts.push(m.poses.length - 1);
    this.at = { ...m.poses[0] };
  }

  get done() { return this.leg >= this.cuts.length - 1; }
  ahead(by: number) {
    const P = this.m.poses, end = this.cuts[Math.min(this.leg + 1, this.cuts.length - 1)];
    let i = this.i;
    while (i < end && P[i].d < this.at.d + by) i++;
    return P[i];
  }

  retrace(by: number): Pose[] {
    const P = this.m.poses, a = this.cuts[Math.min(this.leg, this.cuts.length - 1)], dir = this.at.dir > 0 ? -1 : 1;
    const out: Pose[] = [{ ...this.at, dir, d: 0 }];
    for (let i = this.i; i >= a && out[out.length - 1].d < by; i--) {
      const d = this.at.d - P[i].d;
      if (d > 0.01) out.push({ x: P[i].x, z: P[i].z, yaw: P[i].yaw, dir, d });
    }
    if (a === 0 && dir < 0) for (let q = out[out.length - 1]; q.d < by; q = out[out.length - 1]) out.push({ x: q.x + Math.sin(q.yaw) * 0.3, z: q.z + Math.cos(q.yaw) * 0.3, yaw: q.yaw, dir, d: q.d + 0.3 });
    return out;
  }

  step(dt: number, go: boolean) {
    if (this.done) return;
    if (this.wait > 0) { this.wait -= dt; return; }
    const P = this.m.poses, a = this.cuts[this.leg], b = this.cuts[this.leg + 1], len = P[b].d - P[a].d, dir = P[b].dir;
    const top = dir > 0 ? FWD : REV, last = this.leg === this.cuts.length - 2;
    const rest = len - this.t, cap = Math.min(top, Math.sqrt(2 * PULL * Math.max(0, rest)) + (last ? 1.2 : 0.25));
    this.v = go ? Math.min(cap, this.v + PULL * dt) : Math.max(0, this.v - 6 * dt);
    this.t = Math.min(len, this.t + this.v * dt);
    const d = P[a].d + this.t;
    while (this.i < b - 1 && P[this.i + 1].d < d) this.i++;
    const p = P[this.i], q = P[Math.min(b, this.i + 1)], u = q.d > p.d ? clamp((d - p.d) / (q.d - p.d), 0, 1) : 1;
    this.at.x = p.x + (q.x - p.x) * u; this.at.z = p.z + (q.z - p.z) * u; this.at.yaw = wrap(p.yaw + wrap(q.yaw - p.yaw) * u); this.at.d = d; this.at.dir = dir;
    if (this.t >= len - 1e-6) {
      this.leg++; this.i = b; this.t = 0;
      if (!last) { this.v = 0; this.wait = PAUSE; }
    }
  }
}

export function after(lead: Pose[], m: Manoeuvre): Manoeuvre {
  const d = lead[lead.length - 1].d;
  if (d <= 0) return m;
  return { poses: [...lead, ...m.poses.slice(1).map((p) => ({ ...p, d: p.d + d }))], legs: m.legs + 1, secs: m.secs + legTime(d, lead[0].dir) + PAUSE, lo: m.lo, hi: m.hi };
}

export function touch(x: number, z: number, fx: number, fz: number, hw: number, hl: number, o: { x: number; z: number; dx: number; dz: number; hw: number; hl: number }) {
  const rx = o.x - x, rz = o.z - z, r = hl + o.hl + hw;
  if (rx * rx + rz * rz > r * r) return false;
  const c = Math.abs(fx * o.dx + fz * o.dz), sn = Math.abs(fx * o.dz - fz * o.dx);
  if (Math.abs(rx * fx + rz * fz) > hl + o.hl * c + o.hw * sn) return false;
  if (Math.abs(-rx * fz + rz * fx) > hw + o.hl * sn + o.hw * c) return false;
  if (Math.abs(rx * o.dx + rz * o.dz) > o.hl + hl * c + hw * sn) return false;
  return Math.abs(-rx * o.dz + rz * o.dx) <= o.hw + hl * sn + hw * c;
}
