import { wrapAngle, yawFromDir } from '../../../../../core/geo.ts';
import type { Spot, V3 } from '../api.ts';

export interface Eye { at: V3; yaw: number; pitch: number }

export function eyeOf(cam: { position: V3; quaternion?: { x: number; y: number; z: number; w: number } } | undefined, fallback: number): Eye {
  const at = cam?.position ?? { x: 0, y: 0, z: 0 }, q = cam?.quaternion;
  if (!q) return { at, yaw: fallback, pitch: 0 };
  const fx = -2 * (q.x * q.z + q.w * q.y), fy = -2 * (q.y * q.z - q.w * q.x), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
  return { at, yaw: yawFromDir(fx, fz), pitch: Math.atan2(fy, Math.hypot(fx, fz)) };
}

export function offset(e: Eye, p: V3): [number, number] {
  const dx = p.x - e.at.x, dz = p.z - e.at.z;
  return [-wrapAngle(yawFromDir(dx, dz) - e.yaw), Math.atan2(p.y - e.at.y, Math.hypot(dx, dz)) - e.pitch];
}

const gap = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const apart = (a: Spot, b: Spot) => gap(a.src, b.src);

export function across(list: readonly Spot[], e: Eye): Spot[] {
  if (!list.length) return [];
  let x = 0, z = 0;
  for (const s of list) { const a = yawFromDir(s.src.x - e.at.x, s.src.z - e.at.z); x += Math.sin(a); z += Math.cos(a); }
  const mid = Math.atan2(x, z);
  const key = (s: Spot) => -wrapAngle(yawFromDir(s.src.x - e.at.x, s.src.z - e.at.z) - mid);
  return [...list].sort((a, b) => key(a) - key(b) || a.i - b.i);
}

export function step(row: readonly Spot[], from: Spot | null, dir: number): Spot | null {
  if (!row.length) return null;
  const i = from ? row.indexOf(from) : -1;
  if (i < 0) return row[dir > 0 ? 0 : row.length - 1];
  return row[(i + (dir > 0 ? 1 : -1) + row.length) % row.length];
}

export function offCentre(e: Eye, s: Spot) {
  const [x, y] = offset(e, s.src);
  return Math.hypot(x, y * 0.6);
}

export function lookedAt(list: readonly Spot[], e: Eye, held: Spot | null, cone = 0.35): Spot | null {
  let best: Spot | null = null, low = Infinity;
  for (const s of list) {
    const o = offCentre(e, s);
    if (o > cone) continue;
    const k = o - (s === held ? 0.04 : 0);
    if (k < low) { low = k; best = s; }
  }
  return best;
}

export function fallback(fires: readonly Spot[], last: Spot | null): Spot | null {
  let best: Spot | null = null, low = Infinity;
  for (const s of fires) {
    const k = last ? apart(s, last) : s.dist;
    if (k < low) { low = k; best = s; }
  }
  return best;
}
