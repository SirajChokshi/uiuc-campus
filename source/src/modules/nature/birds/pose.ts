
import { Euler, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { BONE, BONES, J, SHIN, type V3 } from './model.ts';
import type { Breed } from './species.ts';

export interface Drive {
  yaw: number;
  air: number;
  pitch: number; roll: number;
  beat: number; flap: number;
  flare: number;
  step: number; move: number;
  peck: number;
  look: number; tilt: number; flick: number;
  scale: number;
  feet: [Foot, Foot];
}
export interface Foot { x: number; y: number; z: number }

export const POSE = BONES * 12;

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), DOWN = new Vector3(0, -1, 0);
const vec = (v: V3, s = 1) => new Vector3(v[0] * s, v[1], v[2]);
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a: number, b: number, t: number) => a + (b - a) * t;

class Part {
  q = new Quaternion(); p = new Vector3(); s = new Vector3(1, 1, 1); j: Vector3;
  constructor(j: V3, side = 1) { this.j = vec(j, side); }
  at(v: Vector3, out: Vector3) { return out.copy(v).sub(this.j).multiply(this.s).applyQuaternion(this.q).add(this.p); }
}

const e = new Euler(0, 0, 0, 'YXZ'), m4 = new Matrix4(), M = new Matrix4(), t1 = new Vector3(), t2 = new Vector3(), t3 = new Vector3(), q1 = new Quaternion();
const turn = (q: Quaternion, pitch: number, yaw = 0, roll = 0) => q.setFromEuler(e.set(pitch, yaw, roll, 'YXZ'));
const NECKED = [BONE.beak, BONE.crest], HIDE = 0.03, BEAK_TIP = new Vector3(0, J.beak[1] - 0.05, J.beak[2] - 0.36);

export class Rig {
  private parts: Part[] = [];
  private b: Breed;
  private stand: number;
  private shin: number;
  private reach = 0;

  constructor(b: Breed) {
    this.b = b;
    const P = this.parts, [tw, th, tl] = b.torso, H = b.head;
    P[BONE.body] = new Part([0, 0, 0]); P[BONE.body].s.set(tw, th, tl);
    P[BONE.fold] = new Part([0, 0, 0]);
    P[BONE.head] = new Part(J.neck); P[BONE.head].s.setScalar(H);
    P[BONE.beak] = new Part(J.beak); P[BONE.beak].s.set(b.beak[0] * H, b.beak[1] * H, b.beak[2] * H);
    P[BONE.crest] = new Part(J.crest); P[BONE.crest].s.setScalar(Math.max(HIDE, b.crest) * H);
    P[BONE.tail] = new Part(J.tail);
    P[BONE.armR] = new Part(J.shoulder); P[BONE.handR] = new Part(J.wrist); P[BONE.armL] = new Part(J.shoulder, -1); P[BONE.handL] = new Part(J.wrist, -1);
    P[BONE.legR] = new Part(J.hip); P[BONE.footR] = new Part([J.hip[0], J.hip[1] - SHIN, J.hip[2]]);
    P[BONE.legL] = new Part(J.hip, -1); P[BONE.footL] = new Part([-J.hip[0], J.hip[1] - SHIN, J.hip[2]]);
    this.shin = SHIN * b.leg[0];
    const body = P[BONE.body];
    turn(body.q, b.stance);
    this.stand = this.shin * 0.95 - body.at(vec(J.hip), new Vector3()).y;
    let lo = -1.4, hi = b.stance;
    for (let i = 0; i < 16; i++) {
      this.reach = (lo + hi) / 2;
      this.trunk(this.reach, 0, 0, 1, 0, 0, 0, 0, 0);
      if (P[BONE.beak].at(BEAK_TIP, t1).y > 0.05) hi = this.reach; else lo = this.reach;
    }
  }

  private trunk(pitch: number, yaw: number, roll: number, peck: number, air: number, lift: number, nod: number, look: number, tilt: number, thrust = 0) {
    const b = this.b, P = this.parts, body = P[BONE.body], head = P[BONE.head];
    turn(body.q, pitch, yaw, roll);
    body.p.set(yaw * 0.6, this.stand + lift, -peck * 0.1);
    body.at(head.j, head.p);
    const carry = mix(1, 0, Math.max(air, peck));
    head.p.y += carry * 0.2; head.p.z -= b.neck + thrust + peck * 0.12;
    head.p.y -= peck * 0.3;
    turn(head.q, mix(-0.05, nod, air) * (1 - peck) - peck * 1.2 + tilt * 0.3, look, tilt * 0.5);
    for (const i of NECKED) { const c = P[i]; head.at(c.j, c.p); c.q.copy(head.q); }
  }

  pose(d: Drive) {
    const b = this.b, P = this.parts, k = 1 / b.size, body = P[BONE.body], air = d.air, hop = b.gait === 'hop', walker = b.gait === 'walk';
    const cyc = d.step * Math.PI * 2, ph = d.step - Math.floor(d.step), beat = d.beat * Math.PI * 2;

    const lift = (hop ? Math.sin(ph * Math.PI) * 0.4 * d.move : -0.04 * this.shin * d.move + Math.cos(cyc * 2) * 0.04 * d.move) + Math.sin(beat) * 0.06 * d.flap * air;
    let pitch = mix(b.stance - (b.gait === 'run' ? 0.32 : 0.1) * d.move, d.pitch, air) + d.flare * 0.5;
    if (hop) pitch += Math.cos(cyc) * 0.08 * d.move;
    pitch = mix(pitch, this.reach, d.peck);
    const sway = walker ? Math.sin(cyc) * d.move : 0;
    const bob = (d.step * 2) % 1, thrust = walker ? ((bob < 0.3 ? bob / 0.3 : 1 - (bob - 0.3) / 0.7) * 0.35 - 0.12) * d.move : 0;
    this.trunk(pitch, sway * 0.08, sway * 0.07 - d.roll * air, d.peck, air, lift, d.pitch * 0.6, d.look, d.tilt, thrust);

    const tail = P[BONE.tail];
    body.at(tail.j, tail.p);
    const rest = Math.min(0.22, Math.asin(clamp((tail.p.y - 0.15) / (1.15 * b.tail[1]))));
    tail.q.copy(body.q).multiply(turn(q1, mix(Math.min(b.stance, rest) - d.flick * 0.35 - d.peck * 0.5, d.flare * 0.35 + pitch, air) - pitch, sway * 0.1));
    tail.s.set(b.tail[0] * mix(0.9, 1.5 + d.flare * 0.8, air * (0.5 + 0.5 * Math.max(d.flap, d.flare))), 1, b.tail[1]);

    const shown = ss(0.2, 0.7, clamp(air * 1.6) * clamp(0.25 + d.flap * 1.6 + d.flare));
    P[BONE.fold].q.copy(body.q); P[BONE.fold].p.copy(body.p); P[BONE.fold].s.copy(body.s).multiplyScalar(shown > 0.3 ? HIDE : 1);
    const up = Math.sin(beat) * 0.85 * d.flap + 0.12, rise = Math.max(0, Math.cos(beat)) * d.flap;
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, arm = P[i ? BONE.armL : BONE.armR], hand = P[i ? BONE.handL : BONE.handR];
      const g = shown > 0.3 ? mix(0.35, 1, shown) : HIDE;
      body.at(arm.j, arm.p);
      arm.s.set(b.wing[0] * g * (1 - rise * 0.15), g, b.wing[1] * g);
      arm.q.copy(body.q).multiply(q1.setFromAxisAngle(Y, s * (d.flare * 0.35 - (1 - shown) * 1.2 - rise * 0.15))).multiply(q1.setFromAxisAngle(Z, s * up)).multiply(q1.setFromAxisAngle(X, d.flare * 0.6));
      arm.at(hand.j, hand.p);
      hand.s.set(b.wing[0] * g, g, b.wing[1] * g);
      hand.q.copy(arm.q).multiply(q1.setFromAxisAngle(Y, -s * (0.08 + rise * 0.5 + (1 - shown) * 0.8))).multiply(q1.setFromAxisAngle(Z, s * (Math.sin(beat - 0.9) * 0.45 * d.flap - 0.05)));
    }

    for (let i = 0; i < 2; i++) {
      const leg = P[i ? BONE.legL : BONE.legR], foot = P[i ? BONE.footL : BONE.footR], f = d.feet[i];
      body.at(leg.j, leg.p);
      t2.set(f.x * k, f.y * k, f.z * k).divideScalar(d.scale);
      if (air > 0) {
        const tuck = t3.set(leg.j.x * 0.8, J.hip[1] - 0.25 - d.flare * 0.4, mix(J.hip[2] + 0.55, J.hip[2] - 0.3, d.flare));
        body.at(tuck, t3);
        t2.lerp(t3, clamp(air * 2));
      }
      const dir = t1.copy(t2).sub(leg.p), len = Math.max(0.1, dir.length());
      dir.divideScalar(len);
      const reach = Math.min(len, this.shin * 1.6), thick = b.leg[1] * (air > 0.6 && d.flare < 0.2 ? 0.7 : 1);
      leg.q.setFromUnitVectors(DOWN, dir);
      leg.s.set(thick, reach / SHIN, thick);
      foot.p.copy(leg.p).addScaledVector(dir, reach);
      turn(foot.q, -air * 1.2 * (1 - d.flare) - clamp(f.y * k * 3) * 0.4 * (1 - air));
      foot.s.setScalar(mix(1, 0.6, air * (1 - d.flare)) * Math.sqrt(b.leg[1]));
    }
  }

  tip(out: Vector3) { return this.parts[BONE.beak].at(BEAK_TIP, out).multiplyScalar(this.b.size); }

  joint(i: number, out: Vector3) { return out.copy(this.parts[i].p).multiplyScalar(this.b.size); }

  write(out: Float32Array, o: number, d: Drive) {
    const k = this.b.size * d.scale;
    q1.setFromAxisAngle(Y, d.yaw);
    for (let i = 0; i < BONES; i++) {
      const c = this.parts[i];
      m4.makeRotationFromQuaternion(c.q).scale(c.s).premultiply(M.makeRotationFromQuaternion(q1));
      const E = m4.elements;
      t1.copy(c.p).applyQuaternion(q1);
      for (let r = 0; r < 3; r++) {
        const a = E[r] * k, b = E[4 + r] * k, g = E[8 + r] * k, w = o + i * 12 + r * 4;
        out[w] = a; out[w + 1] = b; out[w + 2] = g; out[w + 3] = t1.getComponent(r) * k - (a * c.j.x + b * c.j.y + g * c.j.z);
      }
    }
  }
}
const ss = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
