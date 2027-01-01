import type { V3 } from '../../../core/physics.ts';
import type { CameraPose } from '../../player/api.ts';
import type { Arrest, Framing } from '../ncam/bustcam.ts';

export const SAFE = { side: 0.8, top: 0.5, bottom: -0.8 };
export const KNEELING = 1.3;
const HALF = 0.25;
const SLACK = 0.4;

export interface Hull { position: V3; yaw: number; size: V3 }
type Lens = { from: V3; at: V3; fov?: number };
interface View { frame(s: Arrest): Framing | null; poseAt(f: Framing, t: number, out: CameraPose): CameraPose; length: number }

const gap = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);

export function project(v: Lens, p: V3, aspect: number): [number, number] | null {
  let fx = v.at.x - v.from.x, fy = v.at.y - v.from.y, fz = v.at.z - v.from.z;
  const l = Math.hypot(fx, fy, fz) || 1, h = Math.hypot(fx, fz) || 1;
  const rx = -fz / h, rz = fx / h;
  fx /= l; fy /= l; fz /= l;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  const dx = p.x - v.from.x, dy = p.y - v.from.y, dz = p.z - v.from.z, d = dx * fx + dy * fy + dz * fz;
  if (d < 0.3) return null;
  const t = Math.tan(((v.fov ?? 50) * Math.PI) / 360);
  return [(dx * rx + dz * rz) / (d * t * aspect), (dx * ux + dy * uy + dz * uz) / (d * t)];
}

export function extent(v: Lens, me: V3, aspect: number, tall = KNEELING) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [ox, oz] of [[0, 0], [HALF, 0], [-HALF, 0], [0, HALF], [0, -HALF]]) for (const y of [0, tall]) {
    const q = project(v, { x: me.x + ox, y: me.y + y, z: me.z + oz }, aspect);
    if (!q) return null;
    x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
  }
  return { x0, x1, y0, y1 };
}

export function inside(v: Lens, me: V3, aspect: number, tall = KNEELING) {
  const e = extent(v, me, aspect, tall);
  return !!e && e.x0 >= -SAFE.side && e.x1 <= SAFE.side && e.y0 >= SAFE.bottom && e.y1 <= SAFE.top;
}

export function crosses(a: V3, b: V3, v: Hull) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  const ax = (a.x - v.position.x) * c - (a.z - v.position.z) * s, az = (a.x - v.position.x) * s + (a.z - v.position.z) * c;
  const bx = (b.x - v.position.x) * c - (b.z - v.position.z) * s, bz = (b.x - v.position.x) * s + (b.z - v.position.z) * c;
  let t0 = 0, t1 = 1;
  for (const [p, d, h] of [[ax, bx - ax, v.size.x / 2 - 0.1], [az, bz - az, v.size.z / 2 - 0.1]]) {
    if (Math.abs(d) < 1e-6) { if (Math.abs(p) > h) return false; continue; }
    const u = (-h - p) / d, w = (h - p) / d;
    t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w));
    if (t0 > t1) return false;
  }
  return Math.abs(v.position.y - a.y) < 2.5;
}

const shares = (me: V3, cop: V3, hulls: Hull[]) => gap(me, cop) < 3.5 && Math.abs(cop.y - me.y) < 1.2 && !hulls.some((v) => v.size.y > 1.2 && crosses(me, cop, v));

export function fit(pose: CameraPose, me: V3, aspect: number): CameraPose {
  for (let i = 0; i < 30; i++) {
    const e = extent(pose, me, aspect);
    if (!e) return pose;
    const fov = pose.fov ?? 50;
    if (e.y1 - e.y0 > SAFE.top - SAFE.bottom - 0.04 || e.x1 - e.x0 > SAFE.side * 2 - 0.04) {
      if (fov >= 84) return pose;
      pose.fov = fov + 4;
      continue;
    }
    const dy = e.y0 < SAFE.bottom ? e.y0 - SAFE.bottom - 0.01 : e.y1 > SAFE.top ? e.y1 - SAFE.top + 0.01 : 0;
    const dx = e.x0 < -SAFE.side ? e.x0 + SAFE.side - 0.01 : e.x1 > SAFE.side ? e.x1 - SAFE.side + 0.01 : 0;
    if (!dy && !dx) return pose;
    const ax = pose.at.x - pose.from.x, az = pose.at.z - pose.from.z, h = Math.hypot(ax, az) || 1;
    const k = Math.hypot(h, pose.at.y - pose.from.y) * Math.tan((fov * Math.PI) / 360);
    pose.at = { x: pose.at.x - (az / h) * dx * k * aspect, y: pose.at.y + dy * k, z: pose.at.z + (ax / h) * dx * k * aspect };
  }
  return pose;
}

export function keepIn(s: Arrest, aspect: number, view: View, hulls: Hull[] = [], now: V3 = s.me): ((t: number, out: CameraPose) => CameraPose) | null {
  const { me, cop } = s, probe: CameraPose = { from: me, at: me }, times = [0, 0.5, 1].map((u) => u * view.length);
  const holds = (f: Framing) => times.every((t) => {
    const e = extent(view.poseAt(f, t, probe), me, aspect);
    return !!e && e.y0 > SAFE.bottom - SLACK && e.y1 < SAFE.top + SLACK && e.x0 > -SAFE.side - SLACK && e.x1 < SAFE.side + SLACK;
  });
  let f: Framing | null = null;
  if (cop && shares(me, cop, hulls)) {
    f = view.frame(s);
    if (f && !holds(f)) {
      const g = { ...f, mid: { x: me.x + (f.mid.x - me.x) * 0.5, y: me.y, z: me.z + (f.mid.z - me.z) * 0.5 } };
      const chest = { x: me.x, y: me.y + 0.9, z: me.z };
      f = holds(g) && times.every((t) => s.clear(chest, view.poseAt(g, t, probe).from)) ? g : null;
    }
  }
  f ??= view.frame(cop ? { ...s, cop: undefined, others: [cop, ...s.others] } : s);
  if (!f) return null;
  const shot = f, at = { ...me };
  return (t, out) => {
    if (gap(now, me) < 1.5) { at.x += (now.x - at.x) * 0.25; at.y += (now.y - at.y) * 0.25; at.z += (now.z - at.z) * 0.25; }
    return fit(view.poseAt(shot, t, out), at, aspect);
  };
}
