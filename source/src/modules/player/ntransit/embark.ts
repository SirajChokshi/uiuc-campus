import * as THREE from 'three/webgpu';
import { wrapAngle, yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { ease } from '../camrig/math.ts';

type Room = (from: V3, dir: V3, dist: number) => number;

interface Way { arc?: boolean; rise?: number; along?: number; up?: number; lift?: number; aside?: number;   out?: number; dir?: number }
const WAYS: Way[] = [
  { arc: true, rise: 1 }, { arc: true, rise: 0.5 },
  { along: 0.5, up: 0.5 }, { along: 0.2, up: 1.1 }, { along: 0.4, up: 1, lift: 3 }, { along: 0.1, up: 1, lift: 4 },
  { along: 0.7, up: 1, lift: 3 }, { along: 0.3, up: 1, lift: 7 }, { along: 0.6, up: 0.2 },
  { along: 0.4, up: 0.9, aside: 4 }, { along: 0.4, up: 0.9, aside: -4 }, { along: 0.3, up: 1, lift: 4, aside: 5 }, { along: 0.3, up: 1, lift: 4, aside: -5 },
  { along: 0.9, up: 1, lift: 5 }, { along: -0.2, up: 1, lift: 5 },
  ...[3, 5, 8].flatMap((out) => [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI].map((dir) => ({ out, dir }))),
];
const STRETCH = 1.7, SLACK = 6;
const STEPS = 16;

export class Embark {
  private bus: Vehicle | null = null;
  private way: Way = WAYS[0];
  private t = 0;
  private time = 1;
  private fov = 60;
  private from = new THREE.Vector3();
  private pivot = new THREE.Vector3();
  private base = new THREE.Vector3();
  private to = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private d = new THREE.Vector3();
  private rot = new THREE.Quaternion();
  private aim = new THREE.Quaternion();

  get on() { return !!this.bus; }

  private at(w: Way, e: number, to: THREE.Vector3, out: THREE.Vector3) {
    const f = this.from, o = this.base;
    if (w.arc) {
      const fx = f.x - o.x, fz = f.z - o.z, tx = to.x - o.x, tz = to.z - o.z, a0 = Math.atan2(fx, fz);
      const turn = wrapAngle(Math.atan2(tx, tz) - a0);
      const r0 = Math.hypot(fx, fz), r = r0 + (Math.hypot(tx, tz) - r0) * e, a = a0 + turn * e;
      return out.set(o.x + Math.sin(a) * r, f.y + (to.y - f.y) * Math.pow(e, w.rise!), o.z + Math.cos(a) * r);
    }
    const dx = to.x - f.x, dz = to.z - f.z;
    if (w.out) {
      const h = Math.atan2(dx, dz) + w.dir!, ox = f.x + Math.sin(h) * w.out * 1.6, oz = f.z + Math.cos(h) * w.out * 1.6;
      const u = 1 - e, A = u * u * u, B = 3 * u * u * e, C = 3 * u * e * e, D = e * e * e;
      return out.set(A * f.x + (B + C) * ox + D * to.x, (A + B) * f.y + C * (to.y + 2) + D * to.y, A * f.z + (B + C) * oz + D * to.z);
    }
    const k = (w.aside ?? 0) / (Math.hypot(dx, dz) || 1);
    const mx = f.x + dx * w.along! - dz * k, my = f.y + (to.y - f.y) * w.up! + (w.lift ?? 0), mz = f.z + dz * w.along! + dx * k, u = 1 - e;
    return out.set(u * u * f.x + 2 * u * e * mx + e * e * to.x, u * u * f.y + 2 * u * e * my + e * e * to.y, u * u * f.z + 2 * u * e * mz + e * e * to.z);
  }

  private length(w: Way, v: Vehicle, to: THREE.Vector3, room: Room) {
    const o = this.base, f = this.from, most = f.distanceTo(to) * STRETCH + SLACK;
    if (w.arc && Math.hypot(f.x - o.x, f.z - o.z) < 1) return Infinity;
    const [fx, fz] = yawForward(v.yaw);
    const inside = (p: V3, m: number) => {
      const dx = p.x - v.position.x, dz = p.z - v.position.z;
      return p.y < v.position.y + v.size.y + m && Math.abs(dx * fx + dz * fz) < v.size.z / 2 + m && Math.abs(dz * fx - dx * fz) < v.size.x / 2 + m;
    };
    const tight = inside(f, 0.3);
    let len = 0;
    this.a.copy(f);
    for (let k = 1; k <= STEPS; k++) {
      const p = this.at(w, k / STEPS, to, this.b);
      if (!(tight && k < 4) && inside(p, 0.2)) return Infinity;
      const l = this.d.subVectors(p, this.a).length();
      if ((len += l) > most || (l > 1e-3 && room(this.a, this.d.divideScalar(l), l) < l)) return Infinity;
      this.a.copy(p);
    }
    return len;
  }

  begin(v: Vehicle, cam: THREE.PerspectiveCamera, pivot: THREE.Vector3, offset: THREE.Vector3, rot: THREE.Quaternion, fov: number, time: number, room: Room) {
    this.from.addVectors(pivot, offset); this.pivot.copy(pivot); this.base.copy(v.position);
    let len = Infinity;
    const way = WAYS.find((w) => (len = this.length(w, v, cam.position, room)) < Infinity);
    this.bus = way ? v : null;
    if (!way) return false;
    this.way = way; this.rot.copy(rot); this.fov = fov; this.t = 0; this.time = Math.max(time, Math.min(1.5, len / 24));
    return true;
  }

  frame(dt: number, v: Vehicle | null, cam: THREE.PerspectiveCamera, origin: THREE.Vector3, fov: number, cut: boolean, taken: boolean) {
    taken ||= cut && this.t > 0;
    this.t = Math.min(1, this.t + dt / this.time);
    if (taken || v !== this.bus || this.t >= 1) { this.bus = null; return fov; }
    const e = ease(this.t);
    this.d.subVectors(v!.position, this.base);
    this.from.add(this.d); this.pivot.add(this.d); this.base.add(this.d);
    this.at(this.way, e, this.to.copy(cam.position), cam.position);
    cam.quaternion.slerp(this.rot, 1 - e);
    this.d.lerpVectors(this.pivot, origin, e);
    if (this.d.distanceToSquared(cam.position) > 1) {
      this.aim.copy(cam.quaternion);
      cam.lookAt(this.d);
      cam.quaternion.slerp(this.aim, 1 - Math.sin(e * Math.PI) * 0.6);
    }
    return this.fov + (fov - this.fov) * e;
  }
}
