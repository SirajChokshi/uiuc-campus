
import * as THREE from 'three/webgpu';
import { POSE, mixFinger } from '../arms/hand.ts';
import type { ArmGoal, Arms, Frame } from '../types.ts';
import type { Carry as Opts, Fit } from './fit.ts';
import { bump, clamp, damp, ease, Follow, mix, shoulderOf, upright } from './hand.ts';
import { HOVER, PhoneGrip } from './phonegrip.ts';
import { GX, GY, PD, PH, PW, handset } from './phonescreen.ts';
import { PhoneUse, SH, SW } from './phoneuse.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const UP = V(0, 1, 0), XAX = V(1, 0, 0);

export const DRAW = 0.6, STOW = 0.5;

const K = {
  hi: [0.085, -0.122, -0.3], lo: [0.05, -0.37, -0.12], up: [0.085, -0.02, -0.33],
  tilt: 0.22, tiltLo: 0.35, roll: 0.16, yaw: -0.05,
  pole: [0.5, -1, 0.3], poleLo: [0.9, -0.8, 0.25],
  turn: [-0.7, 0.6, -0.75], stow: [-0.8, 0.4, 0.45],
};

const grips = new WeakMap<object, PhoneGrip>();
function gripFor(arms: Arms) {
  const S = arms.skeleton;
  if (!S) return null;
  let G = grips.get(S.asset);
  if (!G) grips.set(S.asset, (G = new PhoneGrip(S.asset, S.hands, PW / 2, PH / 2, PD / 2)));
  return G;
}

let warmed: object | null = null;
export function warmPhone(f: Frame) {
  const arms = f.arms;
  if (!arms.skeleton || warmed === arms.skeleton.asset || f.ctx.config?.capture || typeof requestIdleCallback !== 'function') return;
  warmed = arms.skeleton.asset;
  requestIdleCallback(() => { gripFor(arms); handset(); }, { timeout: 8000 });
}

export function fitPhone(item: THREE.Object3D, o: Opts, F: Fit, arms: Arms): Fit {
  if (o.kind !== 'phone' || o.film || !arms.skeleton || item !== handset().item) return F;
  const G = gripFor(arms)!;
  F.grasps = [{ side: 1, shape: 'phone', shape2: 'phone', mix: 0, radius: 0, turn: G.turn.clone(), seat: G.seat.clone(), on: V(), firm: true }];
  F.inner.identity(); F.half.set(PW / 2, PH / 2, PD / 2); F.scale = 1;
  F.inHand.makeRotationFromQuaternion(G.turn.clone().invert()).setPosition(G.seat);
  F.phone = G;
  return F;
}

const toPx = (x: number) => ((x + GX) / (2 * GX)) * SW, toPy = (y: number) => ((GY - y) / (2 * GY)) * SH;
const fromPx = (x: number) => (x / SW) * 2 * GX - GX, fromPy = (y: number) => GY - (y / SH) * 2 * GY;
const smooth = (t: number) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const lvl = Q(), inv = Q(), q = Q(), q2 = Q(), q3 = Q(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const p = V(), a = V(), b = V(), n = V(), u = V(), sh = V(), wr = V(), vu = V(), vf = V();
const land = new THREE.Vector2();
const SWAP = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, 0, 1), V(0, 1, 0)));

function facing(at: THREE.Vector3, back: number, out: THREE.Quaternion) {
  n.copy(at).negate().normalize();
  upright(n, u.set(0, 1, -0.6), out);
  return out.multiply(SWAP).multiply(q2.setFromAxisAngle(XAX, -back));
}

export class Phoning {
  use = new PhoneUse();
  digits = new Float32Array(POSE);
  elbow = V(); rooted = 0;
  private G: PhoneGrip | null = null;
  private count = 0;
  private heading = 0; private gaze = new Follow(); private sway = new Follow(); private lean = new Follow(); private settle = new Follow();
  private stride = 0; private amp = 0; private pull = 0;
  private stowing = false; private started = false; private fresh = true; private clock = '';
  private body = V();

  start(G: PhoneGrip, own: boolean) {
    this.G = G; this.started = false; this.stowing = false; this.fresh = true;
    this.settle.set(1); this.pull = 0;
    const mx = (G.x0 + G.x1) / 2, my = (G.y0 + G.y1) / 2;
    const x0 = G.landed(G.x0, my, land).x, x1 = G.landed(G.x1, my, land).x;
    const y0 = G.landed(mx, G.y0, land).y, y1 = G.landed(mx, G.y1, land).y;
    G.landed(G.home.x, G.home.y, land);
    this.use.fit({ x0: toPx(x0), x1: toPx(Math.max(x1, x0 + 0.008)), y0: toPy(Math.max(y1, y0 + 0.01)), y1: toPy(y0) }, toPx(land.x), toPy(land.y));
    this.use.start(own ? this.count++ : this.count, own);
    this.digits.set(G.shut);
  }

  update(f: Frame, k: number, rising: boolean) {
    const G = this.G!, U = this.use, dt = f.dt, t = f.time;
    if (k >= 1) this.stowing = true; else if (k <= 0) this.stowing = false;
    if (k > 0.3 && rising) this.started = true;
    if (this.started) U.update(dt, rising || k > 0.6);

    const away = 1 - ease(0.45, 0.9, k);
    G.aim(fromPx(U.x), fromPy(U.y), land);
    const idle = Math.sin(t * 1.3) * 0.0015;
    const tx = mix(land.x + idle, G.home.x, away), ty = mix(land.y, G.home.y, away), tl = mix(U.lift * HOVER, 0.01, away);
    this.digits.set(G.shut);
    const shift = (t * 0.5) % 1;
    for (let d = 0; d < 4; d++) {
      const w = bump(0.1 + d * 0.07, 0.22 + d * 0.07, 0.3 + d * 0.07, 0.46 + d * 0.07, shift) + away * 0.8 + (d === 1 || d === 2 ? Math.abs(U.leanY) * 0.5 : 0);
      if (w > 0.01) mixFinger(this.digits, G.loose, d, clamp(w));
    }
    G.reach(tx, ty, tl, this.digits);

    const env = f.ctx.services.env, H = handset();
    if (this.fresh) {
      const m = Math.floor((((env?.time ?? 14.67) % 24) + 24) % 24 * 60);
      this.clock = `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')}`;
    }
    H.face.color.setScalar(mix(0.55, 0.3, clamp(env?.night ?? 0)));
    if (H.screen) {
      const s = H.screen.shade;
      G.padOf(this.digits, a); G.jointOf(this.digits, 4, 1, b);
      s.x = toPx(a.x); s.y = toPy(a.y); s.x2 = toPx(b.x); s.y2 = toPy(b.y); s.lift = clamp(tl / HOVER);
      H.screen.draw(U, this.clock, this.fresh ? 1 : dt);
    }
  }

  place(f: Frame, k: number, room: number, pass: number, other: THREE.Vector3, pos: THREE.Vector3, rot: THREE.Quaternion) {
    const G = this.G!, U = this.use, dt = f.dt, t = f.time;
    const speed = Math.hypot(f.vel.x, f.vel.z);
    const cut = this.fresh || f.fresh || Math.abs(wrap(f.yaw - this.heading)) > 1.5;
    if (cut) { this.heading = f.yaw; this.gaze.set(f.pitch); this.sway.set(); this.lean.set(); this.fresh = false; }
    if (dt > 0) this.gaze.to(f.pitch, 10, dt);
    const gaze = f.pitch + clamp(this.gaze.x - f.pitch, -0.12, 0.12), down = ease(0.08, 0.9, -gaze), upw = ease(0, 0.6, gaze);
    b.subVectors(f.shoulders[1], f.shoulders[0]);
    const chest = clamp(wrap(Math.atan2(-b.z, b.x) - f.yaw), -0.5, 0.5) * 0.6 * down;
    if (cut) this.heading = f.yaw + chest;
    this.heading += wrap(f.yaw + chest - this.heading) * damp(11, dt);
    const lag = clamp(wrap(this.heading - f.yaw) - chest, -0.07, 0.07);
    this.heading = f.yaw + chest + lag;
    if (dt > 0) {
      this.sway.to(lag, 10, dt);
      this.lean.to(clamp(f.vel.z * 0.01, -0.03, 0.03), 5, dt, 0.7);
      this.settle.to(k > 0.6 ? 0 : 1, 12, dt, 0.4);
    }
    this.stride += dt * (speed > 0.2 ? 4.4 + speed * 1.6 : 0);
    this.amp += (clamp(speed / 1.4) - this.amp) * damp(5, dt);
    lvl.setFromAxisAngle(UP, this.heading); inv.copy(lvl).invert();

    p.set(mix(K.hi[0], K.lo[0], down), mix(K.hi[1], K.lo[1], down), mix(K.hi[2], K.lo[2], down));
    if (upw > 0) p.lerp(a.fromArray(K.up), upw);
    a.addVectors(f.shoulders[0], f.shoulders[1]).multiplyScalar(0.5).sub(f.eye).applyQuaternion(inv);
    if (cut) this.body.copy(a); else this.body.lerp(a, damp(8, dt));
    p.z += clamp(this.body.z - 0.23, -0.08, 0.08) * 0.5 * down;
    p.y += clamp(this.body.y + 0.235, -0.05, 0.05) * 0.5 * down;

    const A = this.amp, s = this.stride;
    p.x += Math.sin(t * 0.8) * 0.005 + Math.sin(s) * 0.012 * A;
    p.y += Math.sin(t * 1.5) * 0.004 + Math.cos(s * 2) * 0.008 * A;
    p.z += this.lean.x;
    if (!this.stowing || k >= 1) p.y -= Math.min(0, this.settle.x) * 0.03;
    this.pull += (clamp(0.45 - room, 0, 0.1) - this.pull) * damp(6, dt);
    p.z += this.pull; p.y -= this.pull * 0.6;
    if (pass > 0.001) {
      b.subVectors(other, f.eye).applyQuaternion(inv);
      p.x += clamp(b.x, -0.3, 0.3) * 0.25 * pass; p.z -= 0.1 * pass; p.y += 0.04 * pass;
    }
    facing(p, mix(K.tilt, K.tiltLo, down), q);
    E.set(-U.press * 0.03 + U.leanY * 0.06 + Math.cos(s * 2) * 0.03 * A + pass * 0.25,
      K.yaw + U.leanX * 0.06 + this.sway.x * 0.3 + Math.sin(t * 0.6) * 0.02,
      K.roll - U.leanX * 0.05 + Math.sin(s) * 0.05 * A + this.sway.x * 0.4 + Math.sin(t * 1.1) * 0.015);
    q.multiply(q2.setFromEuler(E));
    p.addScaledVector(a.set(0, 0, -1).applyQuaternion(q), U.press * 0.004);

    this.rooted = ease(0.3, 0.9, -f.pitch);
    shoulderOf(f, 1, sh, this.rooted).sub(f.eye).applyQuaternion(inv);
    q2.multiplyQuaternions(q, G.turn);
    wr.copy(G.seat).applyQuaternion(q2).negate().add(p);
    const most = (f.arms.upper + f.arms.fore) * mix(0.86, 0.72, down);
    b.subVectors(wr, sh);
    const dist = b.length();
    if (dist > most) p.addScaledVector(b, -(dist - most) / dist);

    this.elbow.set(mix(K.pole[0], K.poleLo[0], down), mix(K.pole[1], K.poleLo[1], down), mix(K.pole[2], K.poleLo[2], down)).normalize();
    if (k < 1) this.arc(f, k, 1 - 0.6 * down);

    pos.copy(p).applyQuaternion(lvl).add(f.eye);
    rot.multiplyQuaternions(lvl, q);
    this.elbow.applyQuaternion(lvl);
  }

  private arc(f: Frame, k: number, wide: number) {
    const stow = this.stowing, R = stow ? K.stow : K.turn;
    const cs = Math.cos(f.pitch), sn = Math.sin(f.pitch), tan = Math.tan(THREE.MathUtils.degToRad(f.camera.fov) / 2);
    vu.set(0, cs, sn); vf.set(0, sn, -cs);
    const deep = Math.max(0.25, p.dot(vf)), high = p.dot(vu);
    const drop = Math.max(0.15, high + deep * tan + 0.1);
    let dx: number, dy: number, dz: number, r: number;
    if (stow) {
      const t = 1 - k, fall = t ** 1.7, side = t ** 1.5;
      dy = -drop * fall + 0.012 * bump(0, 0.15, 0.2, 0.45, t); dx = 0.2 * side; dz = 0.03 * Math.sin(Math.PI * t) - 0.04 * t;
      r = smooth(t * 1.15);
    } else {
      const rise = 1 - (1 - k) ** 2.4, side = smooth(k);
      dy = -drop * (1 - rise); dx = 0.22 * (1 - side) + 0.03 * Math.sin(Math.PI * k); dz = 0.05 * Math.sin(Math.PI * k);
      r = 1 - smooth((k - 0.05) / 0.8);
    }
    p.addScaledVector(vu, dy).addScaledVector(vf, dz * wide); p.x += dx * wide;
    q2.setFromEuler(E.set(R[0], R[1], R[2]));
    q.multiply(q3.identity().slerp(q2, r * wide));
  }

  apply(g: ArmGoal) { g.digits = this.digits; g.elbow.copy(this.elbow); g.rooted = this.rooted; }
}
