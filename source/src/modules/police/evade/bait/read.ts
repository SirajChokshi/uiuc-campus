import { wrapAngle, yawForward, yawFromDir } from '../../../../core/geo.ts';
import { clamp } from '../../nav.ts';
import { sink } from '../../npolice/contact.ts';

export const BAIT = {
  speed: 14,
  chase: 11,
  close: 28,
  late: 1.6,
  swerve: 0.13,
  shift: 0.7,
  steady: 0.14,
  bend: 0.25,
  run: 2.4,
  turnSpeed: 16,
  turn: 0.85,
  turnTime: 1.3,
  spinSpeed: 19,
  meet: 42,
  cross: 0.9,
};

export interface Sample { t: number; x: number; z: number; fx: number; fz: number; v: number; yaw: number }
export interface Box { x: number; z: number; vx: number; vz: number; hw: number; hl: number; yaw: number; ref?: unknown }
export interface WallHit { d: number; nx: number; nz: number }

export interface Field {
  cars(x: number, z: number, r: number): Box[];
  wall(x: number, z: number, dx: number, dz: number, len: number): WallHit | null;
}

export interface Obstacle {
  kind: 'parked' | 'traffic' | 'wall';
  t: number;
  x: number; z: number;
  box: Box | null;
}

const ghost: Box = { x: 0, z: 0, vx: 0, vz: 0, hw: 0, hl: 0, yaw: 0 };

export class Trail {
  list: Sample[] = [];
  clear() { this.list.length = 0; }
  add(t: number, x: number, z: number, vx: number, vz: number) {
    const L = this.list, last = L[L.length - 1], v = Math.hypot(vx, vz);
    if (v < 5 || (last && (t < last.t || Math.hypot(x - last.x, z - last.z) > 12))) { L.length = 0; if (v < 5) return; }
    else if (last && t - last.t < 0.06) return;
    L.push({ t, x, z, fx: vx / v, fz: vz / v, v, yaw: yawFromDir(vx, vz) });
    while (L.length && t - L[0].t > 2.6) L.shift();
  }
  get now(): Sample | undefined { return this.list[this.list.length - 1]; }
  back(ago: number): Sample | null {
    const L = this.list, n = L[L.length - 1];
    if (!n || n.t - L[0].t < ago - 0.05) return null;
    for (let i = L.length - 1; i >= 0; i--) if (n.t - L[i].t >= ago - 0.03) return L[i];
    return L[0];
  }
  rate() {
    const n = this.now, b = this.back(0.25);
    return n && b && n.t > b.t ? wrapAngle(n.yaw - b.yaw) / (n.t - b.t) : 0;
  }
}

export function onset(tr: Trail, need = BAIT.swerve, within = 1.1): Sample | null {
  const n = tr.now, L = tr.list;
  if (!n) return null;
  let found: Sample | null = null;
  for (let i = L.length - 1; i >= 0; i--) {
    const s = L[i], ago = n.t - s.t;
    if (ago > within) break;
    if (ago < 0.15) continue;
    const swing = Math.abs(wrapAngle(n.yaw - s.yaw));
    if (swing < need) continue;
    const before = tr.back(ago + 0.45);
    if (!before) break;
    if (Math.abs(wrapAngle(s.yaw - before.yaw)) > BAIT.steady) continue;
    found = s;
    for (let j = i - 1; j >= 0 && n.t - L[j].t <= within + 0.3; j--) {
      const q = L[j], b = tr.back(n.t - q.t + 0.45);
      if (!b || Math.abs(wrapAngle(q.yaw - b.yaw)) > 0.06) break;
      found = q;
      if (Math.abs(wrapAngle(q.yaw - b.yaw)) < 0.025) break;
    }
    break;
  }
  return found;
}

export const off = (s: Sample, x: number, z: number) => -(x - s.x) * s.fz + (z - s.z) * s.fx;
export const ahead = (s: Sample, x: number, z: number) => (x - s.x) * s.fx + (z - s.z) * s.fz;

export function probe(F: Field, cars: readonly Box[], x: number, z: number, fx: number, fz: number, v: number, hw: number, hl: number, span: number, lag = 0): Obstacle | null {
  const yaw = yawFromDir(fx, fz);
  let best: Obstacle | null = null;
  for (const b of cars) {
    const closing = v - (b.vx * fx + b.vz * fz);
    if (closing < 7) continue;
    const ox = b.x - b.vx * lag - x, oz = b.z - b.vz * lag - z, al = ox * fx + oz * fz;
    if (al < 0 || al > closing * span + hl + b.hl + b.hw) continue;
    if (Math.abs(-ox * fz + oz * fx) > hw + b.hl + b.hw + Math.abs(-b.vx * fz + b.vz * fx) * span) continue;
    ghost.hw = b.hw; ghost.hl = b.hl; ghost.yaw = b.yaw;
    const end = best ? best.t : span, step = clamp(1.2 / closing, 0.03, 0.08);
    for (let t = 0; t <= end; t += step) {
      ghost.x = b.x + b.vx * (t - lag); ghost.z = b.z + b.vz * (t - lag);
      const px = x + fx * v * t, pz = z + fz * v * t;
      if (sink(px, pz, yaw, hw, hl, ghost) <= 0) continue;
      best = { kind: Math.hypot(b.vx, b.vz) < 2 ? 'parked' : 'traffic', t, x: px, z: pz, box: b };
      break;
    }
  }
  const len = v * (best ? best.t : span) + hl;
  for (const o of [0, -hw * 0.7, hw * 0.7]) {
    const h = F.wall(x - fz * o, z + fx * o, fx, fz, len);
    if (!h || -(h.nx * fx + h.nz * fz) < 0.55) continue;
    const t = Math.max(0, h.d - hl) / v;
    if (!best || t < best.t) best = { kind: 'wall', t, x: x + fx * v * t, z: z + fz * v * t, box: null };
  }
  return best;
}

export function clears(F: Field, o: Obstacle, n: Sample, w: number, hw: number, hl: number, span: number) {
  let x = n.x, z = n.z, yaw = n.yaw;
  const dt = 0.1, turn = clamp(w, -1.5, 1.5);
  for (let t = 0; t < span; t += dt) {
    yaw += turn * dt * Math.max(0, 1 - t / 0.5);
    const [fx, fz] = yawForward(yaw), nx = x + fx * n.v * dt, nz = z + fz * n.v * dt;
    if (o.box) {
      const b = o.box;
      ghost.x = b.x + b.vx * t; ghost.z = b.z + b.vz * t; ghost.hw = b.hw; ghost.hl = b.hl; ghost.yaw = b.yaw;
      if (sink(nx, nz, yaw, hw, hl, ghost) > 0) return false;
    } else if (F.wall(x, z, fx, fz, n.v * dt + hl * 0.8)) return false;
    x = nx; z = nz;
  }
  return true;
}

export interface Course { x: number; z: number; t: number; v: number }

export function course(F: Field, o: Obstacle, s: Sample, x: number, z: number, yaw: number, v: number, hw: number, hl: number, bend = BAIT.bend): Course | null {
  const [fx, fz] = yawForward(yaw);
  let tx: number, tz: number, t: number;
  if (o.box) {
    const b = o.box, [gx, gz] = yawForward(b.yaw), cs = Math.abs(gx * s.fx + gz * s.fz), sn = Math.sqrt(Math.max(0, 1 - cs * cs));
    const wide = b.hw * cs + b.hl * sn, deep = b.hl * cs + b.hw * sn;
    const room = Math.max(0, wide - hw * 0.6), side = clamp(off(s, x, z) - off(s, b.x, b.z), -room, room);
    const closing = Math.max(6, v - (b.vx * s.fx + b.vz * s.fz));
    t = Math.max(0, (ahead(s, b.x, b.z) - ahead(s, x, z) - deep - hl) / closing);
    const back = deep + hl;
    tx = b.x + b.vx * t - s.fz * side - s.fx * back; tz = b.z + b.vz * t + s.fx * side - s.fz * back;
  } else {
    let h = F.wall(x, z, fx, fz, v * BAIT.run + hl);
    if (h && -(h.nx * fx + h.nz * fz) >= 0.55 && Math.hypot(x + fx * (h.d - hl) - o.x, z + fz * (h.d - hl) - o.z) < 8) {
      t = Math.max(0, h.d - hl) / v;
      return { x: x + fx * v * t, z: z + fz * v * t, t, v };
    }
    const l = Math.hypot(o.x - x, o.z - z) || 1, dx = (o.x - x) / l, dz = (o.z - z) / l;
    h = F.wall(x, z, dx, dz, l + hl + 3);
    if (!h || -(h.nx * dx + h.nz * dz) < 0.55) return null;
    t = Math.max(0, h.d - hl) / v;
    tx = x + dx * v * t; tz = z + dz * v * t;
  }
  if (t > BAIT.run || t < 0.25) return null;
  if (Math.abs(wrapAngle(yawFromDir(tx - x, tz - z) - yaw)) > bend) return null;
  const l = Math.hypot(tx - x, tz - z) || 1;
  if (o.box && F.wall(x, z, (tx - x) / l, (tz - z) / l, l)) return null;
  return { x: tx, z: tz, t, v };
}

export interface Mover { x: number; z: number; yaw: number; v: number }

export function meeting(a: Mover, b: Mover, near?: { x: number; z: number }, ok?: (x: number, z: number, t: number) => boolean): { x: number; z: number; t: number; va: number; vb: number } | null {
  const [ax, az] = yawForward(a.yaw), [bx, bz] = yawForward(b.yaw);
  const den = ax * bz - az * bx;
  if (Math.abs(wrapAngle(a.yaw - b.yaw)) < BAIT.cross) return null;
  const spots: [number, number][] = [];
  if (Math.abs(den) > 0.35) {
    const k = ((b.x - a.x) * bz - (b.z - a.z) * bx) / den;
    spots.push([a.x + ax * k, a.z + az * k]);
  }
  const k = a.v / (a.v + b.v);
  for (const f of [k, k - 0.1, k + 0.1]) spots.push([a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f]);
  if (near) spots.push([near.x, near.z]);
  for (const [x, z] of spots) {
    const da = Math.hypot(x - a.x, z - a.z), db = Math.hypot(x - b.x, z - b.z);
    if (da < 6 || db < 6) continue;
    if (Math.abs(wrapAngle(yawFromDir(x - a.x, z - a.z) - a.yaw)) > 0.35 || Math.abs(wrapAngle(yawFromDir(x - b.x, z - b.z) - b.yaw)) > 0.35) continue;
    const ta = da / a.v, tb = db / b.v, t = Math.max((ta + tb) / 2, Math.max(ta, tb) * 0.85);
    if (t > 2.4 || Math.abs(ta - tb) > 1.1 || (ok && !ok(x, z, t))) continue;
    return { x, z, t, va: da / t, vb: db / t };
  }
  return null;
}
