import * as THREE from 'three/webgpu';
import { clamp, ease, mix } from '../hold/hand.ts';
import type { Frame, Kit } from '../types.ts';
import { Arm, Digits, UP, arch, curve, glide, scatter, settle, square } from './arm.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();

export interface Manner {
  seconds: number; land: number; leave: number;
  roll: number;
  bow: number; lift: number;
  curl: number; give: number;
  loose: number;
  dx: number; dy: number; slant: number;
  elbow: number;
}

export const manner = (): Manner => ({ seconds: 1.2, land: 0.4, leave: 0.6, roll: 0.8, bow: 0.05, lift: 0.04, curl: 0.1, give: 0.12, loose: 0.2, dx: 0, dy: 0, slant: 0, elbow: 0.6 });

export function vary(n: number, m: Manner) {
  const s = n % 2 ? 1 : -1, r = (i: number) => scatter(n + 1, i);
  m.seconds = 1.3 + 0.03 * s + 0.015 * r(1);
  m.land = 0.4 + 0.01 * r(2);
  m.leave = m.land + 0.17 + 0.01 * s + 0.008 * r(3);
  m.roll = 0.95 - 0.1 * s + 0.04 * r(4);
  m.bow = 0.08 - 0.018 * s + 0.008 * r(5);
  m.lift = 0.06 + 0.015 * s + 0.006 * r(6);
  m.curl = 0.02 + 0.01 * r(7);
  m.give = 0.03 + 0.005 * r(8);
  m.loose = 0.1 + 0.04 * s + 0.02 * r(9);
  m.dx = 0.002 * r(10); m.dy = 0.002 * r(11);
  m.slant = 0.05 * s + 0.03 * r(12);
  m.elbow = 0.8 - 0.1 * s + 0.05 * r(13);
  return m;
}

export const load = (c: number) => settle(c / 0.4) * (1 - ease(0.5, 1, c));

const arrive = (u: number) => { const t = clamp(u); return mix(ease(0, 1, t), t * t * (2 - t), 0.3); };
const depart = (u: number) => { const t = clamp(u); return mix(ease(0, 1, t), t, 0.3); };

const n = V(), across = V(), rise = V(), tip = V(), seat = V(), aim = V(), palm = V(), pole = V(), into = V();
const p3 = V(), end = V(), inv = new THREE.Matrix4(), p0 = V(), p1 = V(), p2 = V(), tmp = V(), tmp2 = V(), q1 = Q();
const digits = new Digits(), one = [0, 0, 0, 0, 0];

export class Press {
  arm = new Arm();
  m = manner();
  count = 0;
  out = 0;
  private touchW = V(); private touchQ = Q();

  begin(side: number) { this.arm.begin(side); vary(this.count++, this.m); this.out = 0; }

  pose(f: Frame, k: Kit, at: THREE.Vector3, normal: THREE.Vector3, u: number, fade: number) {
    const A = this.arm.read(f, k), m = this.m, g = A.g;
    n.copy(normal);
    if (n.lengthSq() < 0.5) n.subVectors(A.home, at).setY(0);
    n.normalize();
    const flat = Math.abs(n.y) > 0.8;
    square(across.copy(A.right), n);
    rise.crossVectors(n, across).normalize();
    if (flat && rise.dot(A.ahead) < 0) rise.negate();
    across.multiplyScalar(A.x);

    const go = clamp(u / m.land), c = clamp((u - m.land) / (m.leave - m.land)), back = clamp((u - m.leave) / (1 - m.leave));
    const push = load(c);
    this.out = glide(go) * (1 - glide(back)) * fade;

    const point = ease(0.1, 0.7, go) * (1 - ease(0.2, 0.85, back));
    const curl = m.curl + m.give * push;
    A.shape('relaxed', 'point', point * 1);
    g.curl[0] = (curl + 0.03 * arch(back, 0.3)) * point;
    const stir = Math.sin(u * 9 + this.count * 2) * 0.04;
    for (let i = 1; i < 4; i++) g.curl[i] = -Math.max(0, m.loose * (0.6 + i * 0.2) - 0.06 * push + stir * i * 0.3) * point;
    g.curl[4] = 0;

    one[0] = curl;
    digits.of(f.arms, A.side, 'relaxed', 'point', 1, 0, one);
    if (digits.known) { seat.copy(digits.j[3]); end.lerpVectors(digits.j[3], digits.j[2], 0.6).sub(seat); } else { seat.copy(f.arms.hold(A.side, 'point').at); end.set(0, 0, 0); }
    tip.copy(at).addScaledVector(across, m.dx).addScaledVector(rise, m.dy + 0.003).addScaledVector(n, 0.006 - 0.003 * push);

    into.subVectors(tip, A.home).normalize();
    aim.copy(n).negate().lerp(into, 0.6).addScaledVector(rise, 0.15 + 0.6 * m.slant).addScaledVector(across, -0.2 - m.slant * 0.6).normalize();
    A.body(m.elbow, -1, -0.15, pole).normalize();
    A.W.copy(tip).addScaledVector(aim, -0.16);
    A.follow(A.W, 0.8, 0.32, f.dt, true);
    for (let i = 0; i < 3; i++) {
      A.S.addVectors(A.home, A.lean);
      A.pole.copy(pole); A.chain(0.88);
      tmp.lerpVectors(aim, A.fore, 0.35).normalize();
      const sq = -tmp.dot(n);
      if (sq < 0.6) { square(tmp2.copy(tmp), n); tmp.copy(tmp2).multiplyScalar(Math.sqrt(1 - 0.6 * 0.6)).addScaledVector(n, -0.6); }
      square(palm.copy(A.right).multiplyScalar(-A.x), tmp).applyAxisAngle(tmp, -(m.roll + 0.05 * push) * A.x);
      tmp2.copy(A.fore); A.fore.copy(tmp);
      const bent = digits.known ? Math.atan2(digits.j[0].y - digits.j[3].y, digits.j[0].z - digits.j[3].z) : 0;
      A.along(palm, 0.05 - bent * 0.5 - 0.12 * push, 0.05 + 0.03 * push, A.q);
      A.fore.copy(tmp2);
      A.seat(seat, tip);
    }
    A.S.addVectors(A.home, A.lean);
    A.pole.copy(pole); A.chain(0.88);
    A.spare(0.95);
    end.applyQuaternion(A.q);
    tmp2.subVectors(tip, f.eye).normalize();
    const along = tmp2.dot(n);
    if (along < -0.2) tip.sub(end.addScaledVector(tmp2, -end.dot(n) / along).clampLength(0, 0.025));
    A.seat(seat, tip);
    this.touchW.copy(A.W); this.touchQ.copy(A.q);

    const cam = f.camera, tan = Math.tan((cam.fov * Math.PI) / 360);
    p3.copy(this.touchW).applyMatrix4(inv.copy(cam.matrixWorld).invert());
    const z = Math.max(0.3, -p3.z * 0.85);
    p3.set(p3.x * 0.9 + A.x * 0.06, Math.min(p3.y - 0.2, -z * tan - 0.12), -z).applyMatrix4(cam.matrixWorld);
    const s = clamp(p3.distanceTo(this.touchW) / 0.4, 0.6, 1.3);
    if (back <= 0) {
      p0.lerpVectors(A.restW, p3, ease(0, 0.2, go));
      p1.lerpVectors(p0, this.touchW, 0.4).addScaledVector(across, m.bow * 0.8 * s).addScaledVector(n, 0.06 * s);
      p2.copy(this.touchW).addScaledVector(n, 0.12 * s).addScaledVector(rise, m.lift * s).addScaledVector(across, m.bow * 0.5 * s);
      curve(p0, p1, p2, this.touchW, arrive(go), A.W);
      A.q.slerpQuaternions(A.restQ, this.touchQ, ease(0, 0.5, go));
    } else {
      p0.lerpVectors(p3, A.restW, ease(0.8, 1, back));
      p1.copy(this.touchW).addScaledVector(n, 0.1 * s).addScaledVector(rise, -0.04 * s).addScaledVector(across, 0.02 + m.bow * 0.3);
      p2.lerpVectors(this.touchW, p0, 0.7).addScaledVector(n, 0.05 * s);
      curve(this.touchW, p1, p2, p0, depart(back), A.W);
      A.q.slerpQuaternions(this.touchQ, A.restQ, ease(0.2, 1, back));
    }
    const own = back <= 0 ? ease(0, 0.25, go) : 1 - ease(0.75, 1, back);
    A.S.copy(A.home).addScaledVector(A.lean, ease(0.2, 1, go) * (1 - ease(0, 0.7, back)));
    A.pole.lerpVectors(A.restPole, pole, own).normalize();
    A.chain(mix(0.97, 0.9, own));
    if (go < 1 || back > 0) {
      const trail = 0.6 * (back <= 0 ? arch(go, 0.45) : arch(back, 0.5));
      A.along(tmp.set(0, -1, 0).applyQuaternion(A.q), 0.15 * trail, 0.05, q1);
      A.q.slerp(q1, 0.8 * trail);
      if (own > 0.3) A.spare(1.05);
    }
    if (fade < 1) { A.W.lerp(A.restW, 1 - fade); A.q.slerp(A.restQ, 1 - fade); }
    A.write(f, k, own * fade);
    return this.out;
  }
}
