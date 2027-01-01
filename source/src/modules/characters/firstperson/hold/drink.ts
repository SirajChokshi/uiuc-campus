import * as THREE from 'three/webgpu';
import type { Frame } from '../types.ts';
import type { Fit } from './fit.ts';
import { bump, clamp, ease, mix, type Carry } from './hand.ts';

export interface Sip {
  lift: number;
  flow: number;
  since: number;
}
export const sip = (): Sip => ({ lift: 0, flow: 0, since: -1 });

const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };

export const drinks = (F: Fit) => (F.meal === 'drink' || F.meal === 'straw') && !F.eat;

const IN = 0.4, OUT = 0.56;

function one(t: number, span: number, o: Sip) {
  const u = t / span;
  o.lift = smooth(u / IN) * (1 - smooth((u - OUT) / (1 - OUT)));
  const f = clamp((u - IN * 0.8) / (OUT + 0.08 - IN * 0.8));
  o.flow = f;
  o.since = Math.max(-1, t - span * (OUT + 0.1));
  return o;
}

export function sipAt(t: number, len: number, o: Sip) {
  const a = Math.min(0.62, len * 0.2);
  return one(t - a, clamp(len - 0.8 - a, 0.8, 1.65), o);
}

const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), b = new THREE.Vector3(), c = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);

export class Drinking {
  s = sip();
  private seed = 0;
  private age = 0;
  private own = -1;
  private armed = true;

  start(seed: number) { this.seed = seed; this.age = 0; this.own = -1; this.armed = true; this.s.lift = this.s.flow = 0; this.s.since = -1; }
  take(o: Sip) { this.s.lift = o.lift; this.s.flow = o.flow; this.s.since = o.since; }
  follow(u: number, dt: number) {
    if (u < 0.2) this.armed = true;
    else if (u > 0.5 && this.armed && this.age > 0.4 && (this.own < 0 || this.own > 2.6)) { this.armed = false; this.own = 0; }
    if (this.own >= 0) one((this.own += dt), 1.6, this.s);
  }

  place(f: Frame, F: Fit, C: Carry, V: Carry, pos: THREE.Vector3, rot: THREE.Quaternion) {
    this.age += f.dt;
    const s = this.s, u = s.lift, fl = s.flow, x = F.grasps[0].side ? 1 : -1, j = Math.sin(this.seed * 12.9898);
    const after = s.since < 0 ? 0 : smooth(s.since / 0.6) * (this.own < 0 ? 1 : 1 - smooth((s.since - 0.8) / 0.7));
    if (after > 0) {
      pos.addScaledVector(C.dir(0, 1, 0, c), -0.01 * after);
      rot.multiply(q.setFromEuler(E.set(0.03 * after, 0.1 * x * after, 0)));
    }
    if (u <= 0.001) return;
    const tan = Math.tan(THREE.MathUtils.degToRad(f.camera.fov) / 2), straw = F.meal === 'straw';
    let deep = 0.21, low = 0.8, sx = -0.01;
    if (straw) E.set(0.3, 0, 0.08 * x);
    else { deep = 0.24; low = 1.0; sx = 0.015; E.set(mix(0.35, 0.5 + 0.04 * j, ease(0.4, 1, u)), 0.45 * x, 0.4 * x); }
    q.setFromEuler(E);
    b.set(sx * x, -deep * tan * low, -deep).sub(c.copy(F.edge).applyQuaternion(q));
    const k = straw ? 0.4 : 1;
    q.premultiply(q2.setFromAxisAngle(X, 0.4 * k * fl));
    b.x -= 0.02 * x * k * fl; b.z += 0.035 * k * fl;

    const neck = !straw && Math.hypot(F.edge.x, F.edge.z) < 0.01;
    const rim = Math.min(F.half.x, F.half.z) * (neck ? 0.5 : 1), y = straw ? F.edge.y - 0.055 : F.half.y;
    const want = (straw ? mix(-0.76, -0.88, fl) : mix(-0.6, -0.84, fl)) * tan;
    let lift = Infinity;
    for (let i = 0; i < 8; i++) {
      c.set(Math.cos(i * 0.785) * rim, y, Math.sin(i * 0.785) * rim).applyQuaternion(q).add(b);
      lift = Math.min(lift, want * Math.max(0.05, -c.z) - c.y);
    }
    b.y += lift * ease(0.5, 1, u);
    q.premultiply(V.q); b.applyQuaternion(V.q).add(V.at);
    pos.lerp(b, u); rot.slerp(q, u);
  }

  fingers(f: Frame, F: Fit, out: Float32Array) {
    const g = F.grasps[0];
    if (g.curl) for (let i = 0; i < 5; i++) out[i] = g.curl[i];
    const s = this.s, free = 1 - s.lift, t = f.time + this.seed;
    for (let i = 0; i < 4; i++) {
      const a = 0.15 + i * 0.07;
      const again = s.since < 0 ? 0 : bump(a, a + 0.15, a + 0.2, a + 0.45, s.since);
      const idle = bump(0, 0.25, 0.35, 0.7, (t * 0.7 + i * 0.31) % 2.6) * 0.5;
      out[i] += 0.04 * s.lift - (i === 0 ? 0.12 : 0.07) * Math.max(again, idle) * free;
    }
    const th = s.since < 0 ? 0 : bump(0.2, 0.35, 0.42, 0.7, s.since);
    out[4] += 0.1 + 0.03 * s.lift + 0.08 * th * free;
  }
}
