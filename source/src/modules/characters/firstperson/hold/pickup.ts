
import * as THREE from 'three/webgpu';
import { Arm, arch, curve, glide, settle } from '../reach/arm.ts';
import { bend, canStoop, unbend } from '../reach/stoop.ts';
import type { Frame, Kit } from '../types.ts';
import { mixEach, newPose } from './digits.ts';
import type { Fit } from './fit.ts';
import type { Found, Pair } from './found.ts';
import { bump, clamp, damp, ease, Follow, mix, orient } from './hand.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();

export const ARRIVE = 0.4, HOLD = 0.54, LIFTED = 1.15;
const DRAW = 0.12;
const FAR = 0.56;
const DEEP = 0.45, LEAN = 0.3, NOD = 0.06;

export const stoopAt = (t: number) => glide(t / (ARRIVE + 0.02)) * (1 - glide((t - HOLD + 0.06) / 0.62));
export const glanceAt = (t: number) => bump(HOLD, LIFTED - 0.15, LIFTED - 0.05, LIFTED + 0.75, t);

const a = V(), b = V(), c = V(), d = V(), e = V(), home = V(), p0 = V(), p1 = V(), p2 = V(), p3 = V(), meet = V(), pole = V(), right = V(), up = V(), fwd = V(), F = V(), N = V(), at = V();
const q0 = Q(), q1 = Q(), q2 = Q(), takeQ = Q(), restQ = Q(), inv = new THREE.Matrix4(), M = new THREE.Matrix4(), sc = V();
const each = new Float32Array(5), E = new THREE.Euler(0, 0, 0, 'YXZ');
const UP = V(0, 1, 0);

export function turned(pair: Pair, q: THREE.Quaternion, out: THREE.Quaternion) {
  F.set(pair[0].x, pair[0].y, -pair[0].z).applyQuaternion(q); N.set(pair[1].x, pair[1].y, -pair[1].z).applyQuaternion(q);
  return orient(F, N, out);
}

export function facing(eye: THREE.Vector3, to: THREE.Vector3, yaw: number, out: THREE.Quaternion) {
  const x = to.x - eye.x, z = to.z - eye.z;
  return out.setFromAxisAngle(UP, x * x + z * z > 0.04 ? Math.atan2(-x, -z) : yaw);
}

export function lying(fit: Fit, G: Found, frame: THREE.Quaternion, out: THREE.Quaternion) {
  const g = fit.grasps[0];
  turned(G.take, frame, q0).multiply(q1.copy(g.turn).invert());
  const h = fit.half, thin = h.z <= h.x && h.z <= h.y ? 2 : h.y <= h.x ? 1 : 0, long = h.y >= h.x && h.y >= h.z ? 1 : h.x >= h.z ? 0 : 2;
  a.set(0, 0, 0).setComponent(thin, 1);
  b.copy(a).applyQuaternion(q0);
  if (b.y < 0) a.negate();
  c.set(0, 0, 0).setComponent(long, 1);
  d.copy(c).applyQuaternion(q0).setY(0);
  if (d.lengthSq() < 1e-4) d.set(0, 0, -1).applyQuaternion(frame);
  d.normalize();
  e.crossVectors(c, a); F.crossVectors(d, UP);
  M.makeBasis(c, a, e).transpose();
  inv.makeBasis(d, UP, F).multiply(M);
  return out.setFromRotationMatrix(inv);
}

export function lift(fit: Fit, q: THREE.Quaternion) {
  M.makeRotationFromQuaternion(q);
  const m = M.elements;
  return Math.abs(m[1]) * fit.half.x + Math.abs(m[5]) * fit.half.y + Math.abs(m[9]) * fit.half.z;
}

export interface Lying { at: THREE.Vector3; q: THREE.Quaternion; scale: number }

export class Pickup {
  private arm = new Arm();
  t = 99;
  private live = false;
  private from = V(); private fromQ = Q(); private fromScale = 1;
  readonly free = new THREE.Matrix4();
  held = true;
  shown = true;
  private pose = newPose();
  private frameQ = Q(); private carryQ = Q();
  private sx = 0; private sy = 0; private seen = false; private bends = false; private deep = 0; private lean = 0;
  private lagX = new Follow(); private lagY = new Follow(); private bob = new Follow();
  private yaw = 0; private pitch = 0; private stride = 0; private amp = 0; private seed = 0; private count = 0;
  private fresh = true; private tuck = 0; private blendIn = false;

  get reaching() { return this.live && this.t < LIFTED; }

  start(f: Frame, L: Lying | null) {
    this.arm.begin(1); this.fresh = true; this.tuck = 0; this.blendIn = false; this.seed = ++this.count * 1.7;
    this.lagX.set(); this.lagY.set(); this.bob.set(); this.yaw = f.yaw; this.pitch = f.pitch;
    this.live = !!L; this.held = this.shown = !L; this.t = L ? 0 : 99; this.bends = false;
    if (!L) return;
    this.from.copy(L.at); this.fromQ.copy(L.q); this.fromScale = L.scale;
    const cam = f.camera, tan = Math.tan((cam.fov * Math.PI) / 360);
    a.copy(L.at).applyMatrix4(inv.copy(cam.matrixWorld).invert());
    const z = -a.z, sx = z > 0.1 ? a.x / z / tan : 0.4, sy = z > 0.1 ? a.y / z / tan : -2;
    this.seen = z > 0.1 && Math.abs(sx) < Math.min(cam.aspect, 1.8) * 0.95 && sy > -1 && sy < 0.6;
    this.shown = this.seen;
    this.sx = this.seen ? sx : 0.35; this.sy = this.seen ? sy : -1.5;
    facing(f.eye, L.at, f.yaw, this.frameQ);
    if (!this.seen) this.frameQ.setFromAxisAngle(UP, f.yaw);
    const far = Math.hypot(L.at.x - f.eye.x, L.at.z - f.eye.z), speed = Math.hypot(f.vel.x, f.vel.z);
    this.bends = f.view === 'foot' && L.at.y < f.eye.y - 0.9 && canStoop((f.player as { cam?: object }).cam);
    const k = (this.seen ? 1 : 0.5) * (1 - 0.6 * ease(1.5, 5, speed)) * (1 - 0.7 * ease(0.75, 1.15, -f.pitch));
    this.deep = DEEP * k; this.lean = clamp((far - 0.5) * 0.5, 0, LEAN) * k;
  }

  stop() { if (this.bends) unbend(this); this.bends = false; this.live = false; this.held = true; this.shown = true; this.t = 99; }

  run(f: Frame, k: Kit, fit: Fit, G: Found, k01: number, give: number) {
    const A = this.arm.read(f, k), cam = f.camera, tan = Math.tan((cam.fov * Math.PI) / 360), g = fit.grasps[0], dt = f.dt;
    if (this.live) this.t += dt;
    const t = this.t;
    if (this.bends) {
      const s = stoopAt(t);
      if (t > LIFTED + 0.1) { unbend(this); this.bends = false; } else bend(this, this.deep * s, this.lean * s, NOD * s * (this.deep / DEEP), 0.03 * s * (this.deep / DEEP));
    }
    inv.copy(cam.matrixWorld).invert();
    right.setFromMatrixColumn(cam.matrixWorld, 0); up.setFromMatrixColumn(cam.matrixWorld, 1); fwd.setFromMatrixColumn(cam.matrixWorld, 2).negate();

    let dy = f.yaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    let dp = f.pitch - this.pitch; this.yaw = f.yaw; this.pitch = f.pitch;
    if (f.fresh || Math.abs(dy) > 1) dy = dp = 0;
    const speed = Math.hypot(f.vel.x, f.vel.z);
    if (speed > 0.2) this.stride += dt * (4.4 + speed * 1.5);
    this.amp += (clamp(speed / 1.6) * (0.8 + 0.5 * clamp((speed - 1.6) / 3)) - this.amp) * damp(5, dt);
    if (dt > 0) {
      this.lagX.x = clamp(this.lagX.x + dy * 0.3, -0.08, 0.08); this.lagY.x = clamp(this.lagY.x - dp * 0.25, -0.06, 0.06);
      this.lagX.to(0, 5.5, dt, 0.55); this.lagY.to(0, 5.5, dt, 0.55);
      this.bob.to(clamp(-f.vel.y * 0.01, -0.04, 0.04), 7, dt, 0.5);
    }
    this.carryQ.setFromEuler(E.set(clamp(f.pitch * 0.62, -0.75, 0.3), f.yaw, 0));
    const look = this.live ? glanceAt(t) : 0, T = f.time + this.seed, ph = this.stride, am = this.amp;
    const shift = Math.sin(T * 0.7) * 0.6 + Math.sin(T * 1.31 + 1) * 0.4, sway = Math.sin(T * 0.53 + 2);
    at.lerpVectors(G.at, G.look, look);
    at.x += this.lagX.x + Math.sin(ph) * 0.02 * am + sway * 0.008;
    at.y += this.lagY.x + this.bob.x + Math.cos(ph * 2) * 0.014 * am + Math.sin(T * 1.6) * 0.004 + shift * 0.006 - 0.02 * clamp(am - 0.8);
    at.z += Math.sin(ph) * 0.025 * am;
    at.y += 0.06 * give; at.z += 0.1 * give; at.x -= 0.05 * give;
    const room = f.feed?.clearance ?? 3;
    this.tuck += (clamp(at.z + 0.2 - room, 0, 0.12) - this.tuck) * damp(6, dt);
    at.z -= this.tuck; at.y -= this.tuck * 0.8;
    at.z = -at.z; at.applyQuaternion(this.carryQ).add(f.eye).applyMatrix4(inv);
    const depth = Math.max(0.25, -at.z), lowY = -depth * tan * 0.8;
    if (at.y < lowY) at.y = lowY + (at.y - lowY) * 0.25;
    at.applyMatrix4(cam.matrixWorld);
    turned(G.carry, this.carryQ, restQ);
    if (look > 0) restQ.slerp(turned(G.glance, this.carryQ, q1), look);
    if (give > 0) restQ.slerp(turned(G.glance, this.carryQ, q1), give * 0.7);
    q2.setFromEuler(E.set(shift * 0.07 + Math.cos(ph * 2) * 0.06 * am + this.lagY.x * 3, sway * 0.08 + this.lagX.x * 3, Math.sin(ph) * 0.12 * am + Math.sin(T * 0.9) * 0.05));
    restQ.premultiply(q1.copy(this.carryQ).multiply(q2).multiply(q0.copy(this.carryQ).invert()));
    p3.copy(g.seat).applyQuaternion(restQ).negate().add(at);

    const out = this.live ? 1 - glide(clamp((t - HOLD) / (LIFTED - HOLD))) : 0;
    home.copy(A.home);
    A.home.set(mix(0.2, 0.16, out), -0.3 * tan - 0.15, -mix(0.02, 0.14, out)).applyMatrix4(cam.matrixWorld);
    pole.set(0, 0, 0).addScaledVector(right, mix(0.6, 0.45, out)).addScaledVector(up, -1).addScaledVector(fwd, -0.25).normalize();

    if (this.fresh && this.live) {
      a.copy(A.restW).applyMatrix4(inv);
      this.blendIn = a.z < -0.1 && a.y / -a.z > -tan * 1.1 && Math.abs(a.x / -a.z) < tan * cam.aspect;
    }
    const go = clamp(t / ARRIVE), shut = clamp((t - ARRIVE + 0.04) / (HOLD - ARRIVE + 0.04)), up01 = clamp((t - HOLD + 0.05) / (LIFTED - HOLD + 0.05));
    if (this.live && up01 < 1) {
      if (this.seen && !this.held) {
        a.copy(this.from).applyMatrix4(inv);
        if (a.z < -0.1) { const r = this.fresh ? 1 : damp(20, dt); this.sx += (a.x / -a.z / tan - this.sx) * r; this.sy += (a.y / -a.z / tan - this.sy) * r; }
      }
      const sx = clamp(this.sx + 0.02, -0.45, 0.8), sy = this.seen ? clamp(this.sy - 0.08 * ease(-0.8, -0.4, this.sy), -0.88, -0.2) : -1.45;
      meet.set(sx * tan, sy * tan, -1).setLength(Math.min(FAR, Math.max(0.4, this.from.distanceTo(f.eye)))).applyMatrix4(cam.matrixWorld);
      turned(G.take, this.frameQ, takeQ);
      A.W.copy(g.seat).applyQuaternion(takeQ).negate().add(meet);
      A.S.copy(A.home); A.pole.copy(pole); A.chain(0.86, 0.6);
      A.q.copy(takeQ); A.spare(0.8); takeQ.copy(A.q);
      c.copy(g.seat).applyQuaternion(takeQ).negate().add(meet);
      d.copy(G.enter).applyQuaternion(takeQ).negate().add(c);
      if (up01 <= 0) {
        p0.set(0.3, -0.3 * tan - 0.16, -0.3).applyMatrix4(cam.matrixWorld);
        if (this.blendIn) p0.copy(A.restW);
        if (this.seen || this.blendIn) {
          p1.lerpVectors(p0, d, 0.5).addScaledVector(right, 0.08).addScaledVector(up, 0.12);
          p2.copy(d).addScaledVector(up, 0.06).addScaledVector(right, 0.05).addScaledVector(fwd, -0.06);
        } else {
          p0.set(0.36, -0.3 * tan - 0.1, -0.3).applyMatrix4(cam.matrixWorld);
          p1.set(0.26, -0.42 * tan * 0.35, -0.42).applyMatrix4(cam.matrixWorld);
          p2.set(0.16, -0.5 * tan * 0.7, -0.5).applyMatrix4(cam.matrixWorld);
        }
        curve(p0, p1, p2, d, mix(glide(go), settle(go), 0.4), A.W);
        if (this.blendIn) A.home.lerp(home, 1 - ease(0, 0.5, go));
        A.W.lerp(c, ease(0, 0.6, shut));
        A.q.copy(takeQ);
      } else {
        p1.copy(c).addScaledVector(UP, 0.12).addScaledVector(fwd, -0.04);
        p2.copy(p3).addScaledVector(up, -0.06).addScaledVector(right, 0.04);
        curve(c, p1, p2, p3, glide(up01), A.W);
        A.q.slerpQuaternions(takeQ, restQ, glide(clamp((up01 - 0.05) / 0.95)));
      }
      if (!this.held) {
        if (t >= ARRIVE) this.held = this.shown = true;
        else if (this.seen) {
          const u = clamp((t - (ARRIVE - DRAW)) / DRAW), w = u * u;
          M.makeRotationFromQuaternion(takeQ).setPosition(c).multiply(fit.inHand).decompose(b, q0, sc);
          b.add(a.copy(G.enter).applyQuaternion(takeQ));
          a.lerpVectors(this.from, b, w);
          q1.slerpQuaternions(this.fromQ, q0, ease(0, 0.85, u));
          this.free.compose(a, q1, sc.setScalar(mix(this.fromScale, 1, w)));
        }
      }
    } else {
      A.W.copy(p3); A.q.copy(restQ);
      if (k01 < 1) {
        const drop = 1 - ease(0, 1, k01);
        A.W.addScaledVector(up, -0.3 * drop).addScaledVector(right, 0.05 * drop);
        A.q.premultiply(q1.setFromAxisAngle(right, -0.5 * drop));
      }
    }
    this.fresh = false;

    A.follow(A.W, 0.72, 0.12, dt);
    A.pole.copy(pole); A.swing(0.4); A.chain(0.84, 0.62);
    if (this.live && go < 1) {
      A.along(a.set(0, -1, 0).applyQuaternion(A.q), 0.25, 0.05, q1);
      A.q.slerp(q1, 0.85 * (1 - ease(0.35, 1, go)));
      if (this.blendIn) A.q.slerp(A.restQ, 1 - ease(0, 0.5, go));
    } else if (this.live && up01 > 0 && up01 < 1) {
      A.along(a.set(0, -1, 0).applyQuaternion(A.q), 0.1, 0.1, q1);
      A.q.slerp(q1, 0.4 * arch(up01));
    }

    if (this.live && shut <= 0) {
      for (let i = 0; i < 5; i++) each[i] = ease(0.1 + (i % 4) * 0.05, 0.62 + (i % 4) * 0.06, go);
      mixEach(this.pose, G.rest, G.open, each);
    } else if (this.live && shut < 1) {
      for (let i = 0; i < 5; i++) { const o = i === 4 ? 0.2 : (3 - i) * 0.07; each[i] = ease(0.1 + o, 0.75 + o, shut); }
      mixEach(this.pose, G.open, G.shut, each);
    } else {
      for (let i = 0; i < 5; i++) {
        const cyc = (T * (i === 4 ? 0.45 : 0.6) + (i === 4 ? 0.5 : i * 0.06)) % 1.5;
        each[i] = bump(0.1, 0.35, 0.5, 0.85, cyc) * (this.live ? ease(LIFTED - 0.2, LIFTED + 0.4, t) : 1);
      }
      mixEach(this.pose, G.shut, G.slack, each);
    }

    if (this.bends) {
      const s = stoopAt(t), o = k.goal(0), dn = this.deep * s;
      f.shoulders[0].y -= dn; o.at.y -= dn;
      f.shoulders[0].addScaledVector(A.ahead, this.lean * s); o.at.addScaledVector(A.ahead, this.lean * s - 0.12 * s).addScaledVector(A.right, -0.08 * s);
    }
    A.shape(g.shape, g.shape2, g.mix, g.radius);
    A.g.curl.fill(0); A.g.digits = this.pose;
    A.write(f, k, 1);
    k.goal(1).ease = this.blendIn && go < 0.5 ? 0.04 * (1 - go * 2) : 0;
  }
}
