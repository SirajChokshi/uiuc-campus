import { cloaked } from '../climb/parade/cloak.ts';
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { VehicleShadows } from '../shadow.ts';
import type { Car } from '../vehicle.ts';

interface Cascades { splits?: number[]; coarse?: boolean; soft?: { cull: number[] } | null }

const SLACK = 1, DRIFT = 0.06;
const SINK = 0.5;

export class Throw {
  rx = 0; rz = 0;
  private planes = new Float64Array(24);
  private fx = 0; private fy = 0; private fz = 0; private ex = 0; private ey = 0; private ez = 0;

  set(light: THREE.Vector3, view: THREE.Frustum, cam: THREE.Camera) {
    const y = Math.max(light.y, 0.1);
    this.rx = -light.x / y; this.rz = -light.z / y;
    const e = cam.matrixWorld.elements;
    this.fx = -e[8]; this.fy = -e[9]; this.fz = -e[10]; this.ex = e[12]; this.ey = e[13]; this.ez = e[14];
    for (let i = 0; i < 6; i++) {
      const p = view.planes[i], o = i * 4, P = this.planes;
      P[o] = p.normal.x; P[o + 1] = p.normal.y; P[o + 2] = p.normal.z; P[o + 3] = p.constant;
    }
  }

  enters(x: number, y: number, z: number, ax: number, az: number, half: number, wide: number, h: number, dist: number, far: number) {
    const dx = this.rx * (h + SINK), dz = this.rz * (h + SINK), rise = (h + SINK) / 2, cy = y + (h - SINK) / 2;
    const P = this.planes, pad = SLACK + dist * DRIFT;
    let t0 = 0, t1 = 1;
    for (let o = 0; o < 24; o += 4) {
      const nx = P[o], ny = P[o + 1], nz = P[o + 2];
      const r = pad + Math.abs(nx * ax + nz * az) * half + Math.abs(nz * ax - nx * az) * wide + Math.abs(ny) * rise;
      const a = nx * x + ny * cy + nz * z + P[o + 3] + r, b = nx * dx + nz * dz;
      if (b === 0) { if (a < 0) return false; continue; }
      const t = -a / b;
      if (b > 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
      if (t0 > t1) return false;
    }
    const a = (x - this.ex) * this.fx + (y - this.ey) * this.fy + (z - this.ez) * this.fz, b = dx * this.fx + dz * this.fz;
    return Math.min(a + b * t0, a + b * t1) - half < far;
  }
}

export function castLimit(c: Cascades | undefined, r: number) {
  const S = c?.splits;
  if (!S?.length) return Infinity;
  for (let i = S.length - 1; i >= 0; i--) {
    const least = c!.soft ? c!.soft.cull[i] : i === 0 ? 0 : S[i - 1] >= 60 ? 3.2 : 0.6;
    if (r >= least) return S[i];
  }
  return 0;
}

const ball = new THREE.Sphere();

export class UnseenCast {
  private ctx: Ctx;
  private throw = new Throw();
  private light: THREE.DirectionalLight | null | undefined;
  private mid: number;

  constructor(ctx: Ctx, mid: number) { this.ctx = ctx; this.mid = mid; }

  add(shadows: VehicleShadows, cars: readonly Car[], mine: Car | null, view: THREE.Frustum) {
    if (this.light === undefined) this.light = (this.ctx.scene.children.find((o) => o.name === 'env.sun') as THREE.DirectionalLight | undefined) ?? null;
    const L = this.light;
    if (!L?.castShadow || !(L.intensity > 0) || L.position.y <= 0) return;
    const C = L.shadow as unknown as Cascades | undefined;
    if (C?.coarse) return;
    const { camera, time } = this.ctx, eye = camera.position;
    this.throw.set(L.position, view, camera);
    for (let i = 0; i < cars.length; i++) {
      const v = cars[i], o = v.object, p = o.position, dist = p.distanceTo(eye);
      if (v === mine || !shadows.casts(v, dist)) continue;
      const s = v.spec;
      ball.center.set(p.x, p.y + 1, p.z); ball.radius = s.l * 0.6 + 6;
      if (view.intersectsSphere(ball)) continue;
      if (v.sheltered || cloaked(v) || (v.waiting && time - v.waiting.since < 4)) continue;
      if (dist >= this.mid * (s.two ? 0.45 : s.l > 7 ? 1.5 : 1) * v.model.detail) continue;
      const far = castLimit(C, Math.hypot(s.l, s.h, s.w) / 2);
      const q = o.quaternion, ax = 2 * (q.x * q.z + q.w * q.y), az = 1 - 2 * (q.x * q.x + q.y * q.y);
      const wide = s.w / 2 + (v.trailer ? Math.abs(v.trailer.bend) * (s.l / 2 - v.trailer.joint.z) : 0);
      if (!this.throw.enters(p.x, p.y, p.z, ax, az, s.l / 2, wide, s.h, dist, far)) continue;
      o.updateMatrix();
      shadows.add(v, dist);
    }
  }
}
