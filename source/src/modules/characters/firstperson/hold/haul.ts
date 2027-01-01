import * as THREE from 'three/webgpu';
import { glide } from '../reach/arm.ts';
import { bend, canStoop, unbend } from '../reach/stoop.ts';
import type { Frame } from '../types.ts';
import { clamp, ease, mix, type Carry } from './hand.ts';
import { stoopAt, type Lying } from './pickup.ts';

export const BESIDE = 0.42, UP = 1.15;
const HAS = 0.56;
const DRAW = 0.14;

const a = new THREE.Vector3(), to = new THREE.Vector3(), meet = new THREE.Vector3(), inv = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);

export class Haul {
  t = -1;
  held = true; shown = true;
  readonly free = new THREE.Matrix4();
  off = 0; open = 0;
  private from = new THREE.Vector3(); private fromQ = new THREE.Quaternion(); private scale = 1;
  private at = new THREE.Vector3(); private seen = false; private bends = false; private deep = 0;

  get on() { return this.t >= 0; }

  start(f: Frame, L: Lying | null) {
    this.stop();
    if (!L) return;
    this.t = 0; this.held = false;
    this.from.copy(L.at); this.fromQ.copy(L.q); this.scale = L.scale;
    if (Math.abs(q.setFromAxisAngle(Y, f.yaw).dot(this.fromQ)) < 0.7) this.fromQ.multiply(q.setFromAxisAngle(Y, Math.PI));
    const cam = f.camera, tan = Math.tan((cam.fov * Math.PI) / 360);
    a.copy(L.at).applyMatrix4(inv.copy(cam.matrixWorld).invert());
    const z = -a.z, sx = z > 0.1 ? a.x / z / tan : 0, sy = z > 0.1 ? a.y / z / tan : -2;
    this.seen = this.shown = z > 0.1 && Math.abs(sx) < cam.aspect * 0.9 && sy > -1 && sy < 0.5;
    const depth = 0.5;
    this.at.set(clamp(sx, -0.3, 0.3) * tan * depth * 0.6, (this.seen ? clamp(sy, -0.8, -0.6) : -1.4) * tan * depth, -depth);
    this.bends = f.view === 'foot' && canStoop((f.player as { cam?: object }).cam);
    this.deep = (this.seen ? 0.35 : 0.2) * (1 - 0.6 * ease(1.5, 5, Math.hypot(f.vel.x, f.vel.z)));
  }
  stop() { if (this.bends) unbend(this); this.bends = false; this.t = -1; this.held = this.shown = true; this.off = this.open = 0; }

  place(f: Frame, V: Carry, pos: THREE.Vector3, rot: THREE.Quaternion) {
    if (this.t < 0) return;
    const t = (this.t += f.dt);
    if (t >= UP + 0.1) { this.stop(); return; }
    if (this.bends) { const s = stoopAt(t - 0.02); bend(this, this.deep * s, this.deep * 0.5 * s, 0.05 * s); }
    to.copy(this.at).applyMatrix4(f.camera.matrixWorld); meet.copy(to);
    const go = 1 - (1 - clamp(t / (BESIDE - 0.06))) ** 2.5, lift = glide((t - HAS + 0.06) / (UP - HAS + 0.06));
    meet.addScaledVector(V.dir(0, -1, 0, a), 0.22 * (1 - go));
    pos.lerpVectors(meet, pos, lift);
    rot.premultiply(q.setFromAxisAngle(V.dir(1, 0, 0, a), -0.35 * (1 - lift)));
    const shut = ease(BESIDE - 0.04, HAS, t);
    this.off = 0.06 * (1 - shut) + 0.04 * (1 - go);
    this.open = 1 - ease(BESIDE, HAS + 0.04, t);
    if (t >= BESIDE) { this.held = this.shown = true; return; }
    if (!this.seen) return;
    const u = clamp((t - (BESIDE - DRAW)) / DRAW), w = u * u;
    a.lerpVectors(this.from, to, w);
    q.slerpQuaternions(this.fromQ, rot, ease(0, 0.9, u));
    this.free.compose(a, q, sc.setScalar(mix(this.scale, 1, w)));
  }
}
