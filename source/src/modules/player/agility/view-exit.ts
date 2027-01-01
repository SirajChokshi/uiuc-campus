import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { CameraRig } from '../camera.ts';

export type Leaving = 'plain' | 'hood' | 'back';

export function leaving(cam: CameraRig, car: Vehicle | undefined): Leaving {
  const view = (cam as unknown as { view?: number }).view ?? 0;
  if (!car || !view || car.size.x < 1.2) return 'plain';
  return view & 1 ? 'hood' : 'back';
}

export function crosses(v: Vehicle, a: V3, b: V3, pad = 0) {
  const s = Math.sin(v.yaw), c = Math.cos(v.yaw), p = v.position;
  const ax = a.x - p.x, az = a.z - p.z, bx = b.x - p.x, bz = b.z - p.z;
  const x0 = ax * c - az * s, z0 = ax * s + az * c, x1 = bx * c - bz * s, z1 = bx * s + bz * c, y0 = a.y - p.y, y1 = b.y - p.y;
  const w = v.size.x / 2 + pad, l = v.size.z / 2 + pad, h = v.size.y;
  return slab(x0, y0, z0, x1 - x0, y1 - y0, z1 - z0, w, 0.2, h * 0.62 + pad, -l, l)
    || slab(x0, y0, z0, x1 - x0, y1 - y0, z1 - z0, w * 0.85, h * 0.6, h + pad, -l * 0.25, l * 0.65);
}

let t0 = 0, t1 = 1;
function clip(o: number, d: number, lo: number, hi: number) {
  if (Math.abs(d) < 1e-6) return o >= lo && o <= hi;
  let u = (lo - o) / d, w = (hi - o) / d;
  if (u > w) { const q = u; u = w; w = q; }
  if (u > t0) t0 = u;
  if (w < t1) t1 = w;
  return t0 <= t1;
}
function slab(x: number, y: number, z: number, dx: number, dy: number, dz: number, w: number, lo: number, hi: number, z0: number, z1: number) {
  t0 = 0; t1 = 1;
  return clip(x, dx, -w, w) && clip(y, dy, lo, hi) && clip(z, dz, z0, z1);
}

export class Swoop {
  t = 1;
  private span = 0.5;
  private yaw = 0; private flat = 0; private up = 0; private fov = 60; private arc = 0;
  private off = { x: 0, y: 0, z: 0 };

  begin(eye: V3, look: V3, fov: number, at: V3, span: number, arc: number) {
    const dx = at.x - eye.x, dy = at.y - eye.y, dz = at.z - eye.z, far = Math.max(1, dx * look.x + dy * look.y + dz * look.z);
    const o = this.off;
    o.x = look.x * far - dx; o.y = look.y * far - dy; o.z = look.z * far - dz;
    if (Math.hypot(o.x, o.y, o.z) > 4 || Math.hypot(dx, dz) > 16) { this.t = 1; return false; }
    this.yaw = Math.atan2(-look.x, -look.z); this.flat = Math.hypot(look.x, look.z) * far; this.up = -look.y * far;
    this.fov = fov; this.span = span; this.arc = arc; this.t = 0;
    return true;
  }

  apply(dt: number, from: V3, at: V3, fov: number) {
    if (this.t >= 1) return fov;
    this.t = Math.min(1, this.t + dt / this.span);
    const q = this.t, r = 1 - (1 - q) * (1 - q * 0.6), e = r * r * (3 - 2 * r), k = 1 - e;
    const dx = from.x - at.x, dz = from.z - at.z, dy = from.y - at.y;
    let turn = Math.atan2(dx, dz) - this.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const yaw = this.yaw + turn * e, flat = this.flat * k + Math.hypot(dx, dz) * e;
    const up = this.up * k + dy * e + this.arc * 16 * e * e * k * k;
    at.x += this.off.x * k; at.y += this.off.y * k; at.z += this.off.z * k;
    from.x = at.x + Math.sin(yaw) * flat; from.y = at.y + up; from.z = at.z + Math.cos(yaw) * flat;
    return this.fov * k + fov * e;
  }
}
