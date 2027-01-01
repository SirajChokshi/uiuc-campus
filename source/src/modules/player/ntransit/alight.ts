import * as THREE from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import { kerbside } from '../../transit/ntransit/kerbside.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp, ease } from '../camrig/math.ts';
import type { Placement } from '../placement.ts';

const NUDGE = 4, RISE = 2.5;
const left = new WeakSet<Vehicle>();

export function alightAt(where: Placement, v: Vehicle): V3 | null {
  left.delete(v);
  const at = kerbside(v);
  if (!at) return null;
  const [x, z] = at;
  const s = where.guarded(x, where.groundY(x, z), z, false, undefined, () => where.outdoor(x, z, 30, 'checked'));
  if (s.yaw !== undefined || Math.hypot(s.x - x, s.z - z) > NUDGE || Math.abs(s.y - v.position.y) > RISE) return null;
  left.add(v);
  return s;
}

type Room = (from: V3, dir: V3, dist: number) => number;
const BENDS: [number, number, number][] = [[0.5, 0.5, 0], [0.8, 0.1, 0], [0.3, 0.9, 0], [0.6, 0.3, -3], [0.6, 0.3, 3], [1, -0.3, 0], [0.5, 0.6, -6], [0.5, 0.6, 6], [0.1, 1, 0]];
const STEPS = 12;

export class Glide {
  private bus: Vehicle | null = null;
  private t = 0;
  private time = 1;
  private fresh = false;
  private from = new THREE.Vector3();
  private bend = new THREE.Vector3();
  private pivot = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private mid = new THREE.Vector3();
  private rot = new THREE.Quaternion();
  private aim = new THREE.Quaternion();
  private fov = 60;

  begin(v: Vehicle, pivot: V3, cam: THREE.PerspectiveCamera) {
    this.bus = left.delete(v) ? v : null;
    if (!this.bus) return false;
    this.from.copy(cam.position); this.rot.copy(cam.quaternion); this.fov = cam.fov;
    this.pivot.set(pivot.x, pivot.y, pivot.z);
    this.t = 0; this.fresh = true;
    return true;
  }

  get on() { return !!this.bus; }

  private at(e: number, to: THREE.Vector3, out: THREE.Vector3) {
    const u = 1 - e, f = this.from, m = this.bend;
    return out.set(u * u * f.x + 2 * u * e * m.x + e * e * to.x, u * u * f.y + 2 * u * e * m.y + e * e * to.y, u * u * f.z + 2 * u * e * m.z + e * e * to.z);
  }

  private inBus(p: V3) {
    const v = this.bus!, [fx, fz] = yawForward(v.yaw), dx = p.x - v.position.x, dz = p.z - v.position.z;
    return p.y < v.position.y + v.size.y + 0.3 && Math.abs(dx * fx + dz * fz) < v.size.z / 2 + 0.4 && Math.abs(dz * fx - dx * fz) < v.size.x / 2 + 0.4;
  }

  private plan(to: THREE.Vector3, room: Room) {
    const f = this.from, dx = to.x - f.x, dy = to.y - f.y, dz = to.z - f.z, flat = Math.hypot(dx, dz) || 1;
    const v = this.bus!.position, side = Math.sign((v.x - f.x) * -dz + (v.z - f.z) * dx) || 1;
    for (const [along, down, aside] of BENDS) {
      const o = (-aside * side) / flat;
      this.bend.set(f.x + dx * along - dz * o, f.y + dy * down, f.z + dz * along + dx * o);
      let ok = true;
      this.a.copy(f);
      for (let k = 1; k <= STEPS && ok; k++) {
        this.at(k / STEPS, to, this.b);
        if (this.inBus(this.b)) { ok = false; break; }
        const l = this.mid.subVectors(this.b, this.a).length();
        if (l > 1e-3 && room(this.a, this.mid.divideScalar(l), l) < l) ok = false;
        this.a.copy(this.b);
      }
      if (ok) return true;
    }
    return false;
  }

  frame(dt: number, cam: THREE.PerspectiveCamera, origin: THREE.Vector3, fov: number, room: Room, cut: boolean, taken: boolean) {
    if (taken || (cut && !this.fresh)) { this.bus = null; return fov; }
    if (this.fresh) {
      this.fresh = false;
      if (!this.plan(cam.position, room)) { this.bus = null; return fov; }
      this.time = clamp(0.6 + this.from.distanceTo(cam.position) * 0.025, 0.7, 1.1);
    }
    this.t = Math.min(1, this.t + dt / this.time);
    if (this.t >= 1) { this.bus = null; return fov; }
    const e = ease(this.t);
    this.at(e, cam.position, cam.position);
    cam.quaternion.slerp(this.rot, 1 - e);
    this.mid.lerpVectors(this.pivot, origin, e);
    if (this.mid.distanceToSquared(cam.position) > 1) {
      this.aim.copy(cam.quaternion);
      cam.lookAt(this.mid);
      cam.quaternion.slerp(this.aim, 1 - Math.sin(e * Math.PI) * 0.6);
    }
    return this.fov + (fov - this.fov) * e;
  }
}
