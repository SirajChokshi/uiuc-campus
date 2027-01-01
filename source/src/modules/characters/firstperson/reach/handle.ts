
import * as THREE from 'three/webgpu';
import type { Shape } from '../api.ts';
import { clamp, damp, ease, mix, orient, toward } from '../hold/hand.ts';
import type { Frame, Kit } from '../types.ts';
import { Arm, UP, arch, curve, glide, onto, scatter, square } from './arm.ts';
import type { Opening } from './doors.ts';
import { fitKnob, type Fit } from './fit.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const at = V(), n = V(), into = V(), across = V(), F = V(), N = V(), seat = V(), pole = V(), tmp = V(), tmp2 = V(), line = V(), ax = V(), way = V();
const p0 = V(), p1 = V(), p2 = V(), p3 = V(), q1 = Q(), inv = new THREE.Matrix4(), root = V(), gauge = V();
const BACK = new THREE.Vector3(0, 0, 1);

export const EASY = 0.72, MOST = 0.85, LEAST = 0.6;
const LEAN = 0.16;
const GRIP = 0.08;
export const RISE = 0.34;
const ENTER = 0.04;
const OFF = 0.06;

export const inReach = (far: number, full: number, slack = 0) => far - GRIP <= full * MOST + LEAN + slack;

export class Handle {
  arm = new Arm();
  D: Opening | null = null;
  out = 0;
  target = V();
  private count = 0;
  private t = 0;
  private started = false;
  private since = 0;
  private go = 0;
  private shut = 0;
  private twist = 0;
  private held = 0;
  private leaving = false;
  private back = 0;
  private touched = false;
  private offW = V(); private offV = V(); private offQ = Q(); private offN = V(); private offPole = V(); private offS = V();
  private lastW = V(); private vel = V(); private lastQ = Q();
  private holdW = V(); private holdQ = Q();
  private grip: Shape = 'grip';
  private radius = 0.03;
  private fit: Fit | null = null;
  private vary = 0;
  private open0 = 0;
  private far0 = 0;
  private lean0 = 0;
  private fresh = true;
  private still = 0;

  begin(D: Opening, side: number) {
    this.D = D; this.arm.begin(side); this.count++;
    this.t = this.since = this.go = this.shut = this.twist = this.held = this.back = this.still = this.out = 0;
    this.leaving = this.touched = this.started = false; this.fresh = true; this.vel.set(0, 0, 0);
    this.vary = scatter(this.count, 3);
    this.fit = null;
    const k = D.knob;
    if (!k.real) { this.grip = 'flat'; this.radius = 0; }
    else if (k.kind === 'knob') { this.grip = 'grip'; this.radius = 0.03; }
    else { this.grip = 'grip'; this.radius = clamp(k.r, 0.012, 0.03); }
  }

  private rootOf(f: Frame) {
    const A = this.arm, cam = f.camera, tan = Math.tan((cam.fov * Math.PI) / 360);
    A.body(0.2, -0.34, 0.08, gauge).add(f.eye);
    A.body(0.25, -0.34, 0.08, root).add(f.eye);
    inv.copy(cam.matrixWorld).invert();
    root.applyMatrix4(inv);
    const edge = -Math.max(0, -root.z) * tan - 0.1;
    if (root.y > edge) root.y = edge;
    return root.applyMatrix4(cam.matrixWorld);
  }

  private shoulder(w: THREE.Vector3, dt: number) {
    const A = this.arm;
    tmp.subVectors(w, root);
    const r = tmp.length() || 1e-4;
    const want = clamp(r - A.full * EASY, 0, LEAN);
    tmp.multiplyScalar((this.held > 0 && this.D!.s.away ? clamp(r - A.full * EASY, 0, this.lean0 + 0.1) : want) / r);
    tmp.y = Math.min(tmp.y * 0.5, 0);
    if (this.held > 0 && this.D!.s.away) tmp.y -= Math.max(0, tmp.length() - this.lean0) * 0.6;
    if (this.fresh) { A.lean.copy(tmp); this.fresh = false; } else A.lean.lerp(tmp, damp(14, dt));
  }

  private bend() {
    const A = this.arm;
    A.S.addVectors(root, A.lean);
    A.pole.copy(pole); A.chain(MOST, LEAST);
  }

  private grasp(f: Frame, turnBy: number) {
    const A = this.arm, D = this.D!, k = D.knob, x = A.x;
    D.at(at, n);
    into.copy(n).negate();
    across.crossVectors(into, UP).normalize().multiplyScalar(x);
    line.subVectors(at, root).normalize();
    const give = ease(0, 0.25, D.turned());
    const m = f.camera.matrixWorld.elements, ex = (1.2 + 0.4 * turnBy) * x, ey = -0.7 + 0.15 * turnBy - 0.3 * give;
    pole.set(m[0] * ex + m[4] * ey, m[1] * ex + m[5] * ey, m[2] * ex + m[6] * ey).normalize();
    A.W.copy(at).addScaledVector(line, -GRIP);
    this.shoulder(A.W, f.dt);
    if (k.real && k.kind === 'knob') {
      if (!this.fit) { this.fit = fitKnob(f.arms, k.r); this.grip = this.fit.shape; this.radius = this.fit.radius; }
      const fit = this.fit;
      seat.copy(fit.seat); ax.copy(fit.axis);
      if (!A.side) { seat.x = -seat.x; ax.x = -ax.x; }
      way.copy(n).lerp(tmp.copy(line).negate(), 0.5 + 0.4 * give).normalize();
      const a = mix(0.1, -0.9, turnBy);
      F.set(0, -Math.cos(a), 0).addScaledVector(across, -Math.sin(a));
      square(F, way);
      onto(ax, BACK, way, F, A.q);
      A.seat(seat, at);
      A.q.multiply(q1.setFromAxisAngle(BACK, x * 0.3 * (turnBy - 0.5)));
      A.seat(seat, at);
      for (let i = 0; i < 2; i++) {
        A.S.addVectors(root, A.lean);
        A.pole.copy(pole); A.swing(0.4 * (1 - 0.4 * give)); A.chain(MOST, LEAST);
        A.spare(0.95); A.seat(seat, at);
      }
      pole.copy(A.pole);
    } else {
      seat.copy(f.arms.hold(A.side, this.grip, this.radius).at);
      if (k.real && k.kind === 'lever') {
        at.y -= 0.035 * turnBy;
        F.copy(into).addScaledVector(UP, -0.2 - 0.6 * turnBy).addScaledVector(across, -0.3).normalize();
        N.set(0, -1, 0).addScaledVector(into, 0.4);
      } else if (k.real) {
        F.set(0, 0.15, 0).addScaledVector(across, -0.8).addScaledVector(into, 0.7).normalize();
        N.set(0, 0, 0).addScaledVector(across, -0.6).addScaledVector(into, 0.8);
      } else {
        F.set(0, 1, 0).addScaledVector(across, -0.35).addScaledVector(into, 0.25).normalize();
        N.copy(into).addScaledVector(UP, -0.25);
      }
      for (let i = 0; i < 3; i++) {
        this.bend();
        orient(tmp.lerpVectors(F, A.fore, k.real ? 0.45 : 0.25), N, A.q);
        A.spare(0.95); A.seat(seat, at);
      }
    }
    this.holdW.copy(A.W); this.holdQ.copy(A.q);
    this.target.copy(at);
  }

  private letGo(f: Frame) {
    const A = this.arm;
    this.leaving = true; this.back = 0; this.D!.met = true;
    this.offW.subVectors(this.lastW, f.eye); this.offQ.copy(this.lastQ); this.offN.copy(n);
    this.offV.copy(this.vel).clampLength(0, 1);
    this.open0 = this.shut; this.offPole.copy(A.pole); this.offS.subVectors(A.S, f.eye);
  }

  private span(slack: number) {
    const A = this.arm;
    tmp.subVectors(A.W, gauge);
    const r = tmp.length(), most = A.full * MOST + LEAN + slack;
    if (r > most) A.W.copy(gauge).addScaledVector(tmp, most / r);
  }

  private trail(by: number, own: number) {
    const A = this.arm;
    A.along(tmp.set(0, -1, 0).applyQuaternion(A.q), 0.15 * by, 0.05, q1);
    A.q.slerp(q1, 0.7 * by);
    if (own > 0.3) A.spare(1.05);
  }

  private below(f: Frame, w: THREE.Vector3, o: THREE.Vector3) {
    const cam = f.camera, tan = Math.tan((cam.fov * Math.PI) / 360);
    inv.copy(cam.matrixWorld).invert();
    o.copy(w).applyMatrix4(inv);
    const z = Math.max(0.3, -o.z * 0.75);
    o.set(o.x * 0.85 + this.arm.x * 0.05, Math.min(o.y - 0.15, -z * tan - 0.07), -z);
    o.applyMatrix4(cam.matrixWorld);
    const d = this.D!.off(o.x, o.z);
    if (d < 0.15) o.addScaledVector(n, 0.15 - d);
    return o;
  }

  pose(f: Frame, k: Kit, cut: boolean) {
    const D = this.D!, A = this.arm.read(f, k), g = A.g, dt = f.dt, kn = D.knob;
    this.t += dt;
    this.rootOf(f);
    D.at(at, n);
    const far = gauge.distanceTo(at);
    const vel = f.player.velocity, closing = Math.max(0, -(vel.x * n.x + vel.z * n.z));

    if (!this.started) {
      this.target.copy(at);
      if (cut || D.met || D.done) { D.met = true; this.D = null; return false; }
      if (D.gap(f.player.position.x, f.player.position.z) - closing * 0.15 < 0.3) { D.met = true; this.D = null; return false; }
      const lead = Math.min(closing, 2.2) * 0.16;
      if (inReach(far, A.full, lead)) {
        this.started = true; D.coming = false; D.reaching = true;
        this.lastW.copy(A.restW); this.lastQ.copy(A.restQ); A.S.copy(A.home); A.pole.copy(A.restPole);
      } else {
        this.still = closing > 0.4 ? 0 : this.still + dt;
        D.coming = this.still < 0.1;
        if (!D.coming) { D.met = true; this.D = null; return false; }
        return true;
      }
    }

    if (!this.leaving) {
      const gap = D.gap(f.player.position.x, f.player.position.z);
      const left = (1 - this.go) * RISE + (1 - this.shut) * 0.12 + 0.1;
      const hurry = D.s.away && !D.met && closing > 0.5 && gap < 0.55 ? clamp(left / Math.max((gap - 0.36) / closing, 0.05), 1, 1.6) : 1;
      this.since += dt;
      this.go = Math.min(1, this.go + (dt * hurry) / RISE);
      const near = inReach(far, A.full, 0.08);
      if (this.go > 0.8 && near) this.shut = toward(this.shut, 1, (dt * hurry) / 0.15);
      const turns = kn.real && kn.kind !== 'bar';
      if (this.shut >= 1) {
        this.touched = true;
        this.twist = toward(this.twist, 1, (dt * hurry) / (turns ? 0.22 : 0.08));
        if (this.twist > 0.75) D.met = true;
      }
      if (D.met && this.touched) { if (this.held === 0) { this.far0 = far; this.lean0 = A.lean.length(); } this.held += dt; }
      inv.copy(f.camera.matrixWorld).invert();
      tmp.copy(at).applyMatrix4(inv);
      const tan = Math.tan(THREE.MathUtils.degToRad(f.camera.fov) / 2);
      const lost = tmp.z > -0.15 || Math.abs(tmp.x / -tmp.z) > tan * 1.4;
      let done = cut || this.t > 3.5;
      if (this.touched && this.held > 0) {
        const turned = D.turned();
        if (D.s.away) done ||= far > this.far0 + 0.1 || far - GRIP > A.full * MOST + this.lean0 + 0.12 || turned > 0.32;
        else done ||= turned > 0.75 || !inReach(far, A.full, 0.1);
        done ||= (lost && this.held > 0.1) || this.held > 1.2 || D.done;
      } else if (!this.touched && (D.met || (lost && this.go > 0.5))) done = true;
      if (done) this.letGo(f);
    }

    const turnBy = glide(this.twist);
    let own: number;
    if (!this.leaving) {
      this.grasp(f, turnBy);
      A.W.copy(this.holdW); this.span(0.1); this.holdW.copy(A.W);
      p3.copy(this.holdW).addScaledVector(n, OFF).addScaledVector(tmp.set(0, 1, 0).applyQuaternion(this.holdQ), OFF * 0.5).addScaledVector(tmp.copy(BACK).applyQuaternion(this.holdQ), OFF * 0.3);
      this.below(f, p3, p0);
      const enter = ease(0, ENTER, this.since);
      p0.lerpVectors(A.restW, p0, enter);
      const s = clamp(p0.distanceTo(p3) / 0.4, 0.6, 1.3);
      p1.lerpVectors(p0, p3, 0.33).addScaledVector(n, 0.05 * s).addScaledVector(across, (0.03 + 0.015 * this.vary) * s);
      p2.lerpVectors(p0, p3, 0.7).addScaledVector(n, 0.06 * s);
      const u = mix(glide(this.go), this.go, 0.5);
      curve(p0, p1, p2, p3, u, A.W);
      A.W.lerp(this.holdW, ease(0.1, 0.8, this.shut));
      A.q.slerpQuaternions(A.restQ, this.holdQ, ease(0, 0.3, this.go));
      own = ease(0, 0.15, this.go);
      A.S.copy(A.home).lerp(tmp.addVectors(root, A.lean), ease(0, 0.4, this.go));
      A.pole.lerpVectors(A.restPole, pole, own).normalize();
      A.chain(mix(0.97, MOST, own), mix(0.42, LEAST, own));
      A.tuck(f, MOST, LEAST, ease(0.3, 0.8, this.go));
      if (this.go < 1) this.trail(0.6 * arch(this.go, 0.4), own);
      this.out = glide(this.go);
      this.fingers(ease(0.2, 0.9, this.go), ease(0.2, 1, this.shut));
    } else {
      this.back = Math.min(1, this.back + dt / 0.3);
      const b = this.back;
      p0.copy(f.eye).add(this.offW);
      this.below(f, p0, p3).lerp(A.restW, 0.6 + 0.4 * ease(0.3, 1, b));
      tmp2.copy(this.offV).setLength(this.touched ? 0.015 : 0.005);
      p1.copy(p0).add(tmp2).addScaledVector(A.ahead, -0.05).addScaledVector(UP, -0.1);
      p2.lerpVectors(p0, p3, 0.7).addScaledVector(A.ahead, -0.05);
      const u = mix(glide(b), b * (1.8 - 0.8 * b), 0.75);
      curve(p0, p1, p2, p3, u, A.W);
      A.q.slerpQuaternions(this.offQ, A.restQ, ease(0.1, 1, b));
      own = (1 - ease(0.55, 1, b)) * ease(0, 0.15, this.go);
      A.S.copy(f.eye).add(this.offS).addScaledVector(tmp.subVectors(A.W, p0), 0.8).lerp(A.home, ease(0.5, 1, b));
      A.pole.lerpVectors(this.offPole, A.restPole, ease(0.4, 1, b)).normalize();
      A.chain(mix(0.97, MOST, own), mix(0.42, LEAST, own));
      A.tuck(f, MOST, LEAST, own);
      this.trail(0.6 * arch(b, 0.4), own);
      this.out = (1 - u) * glide(this.go);
      this.target.copy(A.W);
      g.curl.fill(0);
      const loose = ease(0, 0.25, b);
      A.shape(this.grip, 'relaxed', mix(1 - this.open0, 1, loose), this.radius);
      if (this.fit) for (let i = 0; i < 5; i++) g.curl[i] = this.fit.curl[i] * this.open0 * (1 - loose);
      if (b >= 1) { this.D = null; this.out = 0; return false; }
    }
    if (dt > 0) this.vel.lerp(tmp2.subVectors(A.W, this.lastW).divideScalar(dt), damp(15, dt));
    this.lastW.copy(A.W); this.lastQ.copy(A.q);
    A.write(f, k, own);
    return true;
  }

  private fingers(part: number, close: number) {
    const A = this.arm, g = A.g, kn = this.D!.knob;
    g.curl.fill(0);
    if (!kn.real) { A.shape('relaxed', 'flat', 0.4 * part + 0.4 * close); g.curl[4] = 0.15; return; }
    const fit = this.fit;
    if (fit && close > 0.6) A.shape(this.grip, fit.shape2, (fit.mix * (close - 0.6)) / 0.4, this.radius);
    else A.shape('relaxed', this.grip, mix(0.4 * part, 1, fit ? close / 0.6 : close), this.radius);
    const parted = 0.3 * part * (1 - ease(0.2, 0.8, close));
    for (let i = 0; i < 5; i++) g.curl[i] = (fit ? fit.curl[i] : 0) * close - parted * (i === 4 ? 0.5 : 1);
  }
}
