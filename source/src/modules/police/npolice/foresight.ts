import { yawForward } from '../../../core/geo.ts';
import { clamp, type Path } from '../nav.ts';
import { sink } from './contact.ts';

interface Box { x: number; z: number; vx: number; vz: number; hw: number; hl: number; yaw: number; stop?: boolean; peer?: boolean }
interface Car { x: number; z: number; yaw: number; speed: number; hw: number; hl: number; path: Path | null; s: number; steer: number }

const BRAKE = 11;
const ghost: Box = { x: 0, z: 0, vx: 0, vz: 0, hw: 0, hl: 0, yaw: 0 };

export interface Foresight {
  cap: number;
  to: number | null;
}

export function foresee(c: Car, here: number, to: number, lo: number, hi: number, bodies: readonly Box[]): Foresight | null {
  const path = c.path, v = c.speed;
  if (!path || v < 8) return null;
  const span = Math.min(1.8, 0.5 + v / 22);
  const near: Box[] = [];
  for (const b of bodies) {
    if (b.stop || b.hl < 1) continue;
    const r = (v + Math.hypot(b.vx, b.vz)) * span + 8;
    if (Math.abs(b.x - c.x) < r && Math.abs(b.z - c.z) < r) near.push(b);
  }
  if (!near.length) return null;
  const shift = clamp(v * 0.16, 2, 5);
  const [fx, fz] = yawForward(c.yaw);
  const meet = (target: number, rate: number): { b: Box; t: number } | null => {
    for (let t = 0.1; t <= span + 1e-6; t += 0.15) {
      const q = path.at(c.s + v * t), off = here + clamp(target - here, -rate * t, rate * t);
      const k = Math.min(1, t / 0.5);
      const x = (c.x + fx * v * t) * (1 - k) + (q.x - q.dz * off) * k, z = (c.z + fz * v * t) * (1 - k) + (q.z + q.dx * off) * k;
      const yaw = k < 1 ? c.yaw : Math.atan2(-q.dx, -q.dz);
      for (const b of near) {
        ghost.x = b.x + b.vx * t; ghost.z = b.z + b.vz * t; ghost.hw = b.hw; ghost.hl = b.hl; ghost.yaw = b.yaw;
        if (sink(x, z, yaw, c.hw + 0.15, c.hl + 0.3, ghost) > 0) return { b, t };
      }
      if (c.s + v * t > path.len) break;
    }
    return null;
  };
  const hit = meet(to, shift);
  if (!hit) return null;
  const { b, t } = hit;
  const q = path.at(c.s + v * t), along = b.vx * q.dx + b.vz * q.dz;
  const closing = v - along, gap = Math.max(0, closing * (t - 0.1));
  const lat = -(b.x - q.x) * q.dz + (b.z - q.z) * q.dx;
  const [bx, bz] = yawForward(b.yaw), cs = Math.abs(bx * q.dx + bz * q.dz);
  const ext = b.hw * cs + b.hl * Math.sqrt(Math.max(0, 1 - cs * cs)) + c.hw + 0.5;
  let pick: number | null = null;
  if (!b.peer || Math.abs(along) < 3 || cs < 0.7) {
    const opts = [lat - ext, lat + ext].sort((m, n) => Math.abs(m - to) - Math.abs(n - to));
    for (const o of opts) {
      if (o < Math.min(lo, here) - 1.5 || o > Math.max(hi, here) + 1.5) continue;
      if (Math.abs(o - here) > shift * 1.3 * t + 0.3) continue;
      if (!meet(o, shift * 1.3)) { pick = o; break; }
    }
  }
  const stop = Math.max(0, along) + Math.sqrt(2 * BRAKE * Math.max(0, gap - 1 - Math.max(0, -along) * 0.5));
  if (pick !== null) return { cap: t < 0.5 ? Math.max(stop, v * 0.8) : Infinity, to: pick };
  return { cap: stop, to: null };
}
