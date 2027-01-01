import * as THREE from 'three/webgpu';
import { POSE, mixPose, shapeIndex, type Hands } from '../arms/hand.ts';
import { orient } from '../arms/solve.ts';
import type { ArmGoal, Frame } from '../types.ts';
import { ACTS, type Act } from './idle-acts.ts';
import { formOf, type Form, type Posed } from './idle-form.ts';
import { Pair, go } from './idle-rig.ts';
import { clamp, damp, lerp, ramp, wrap } from './kit.ts';
import { noise, type Gait, type Stride } from './motion.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

export const IDLE = {
  first: 3.1, firstMore: 0.3, gap: 10, gapMore: 10,
  drop: 0.55,
  from: 0.3, full: 0.65,
};

export const idleDebug = { act: -1, at: -1, mirror: -1, now: '', t: 0 };

const unit = (n: number) => { const x = Math.sin(n * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };

const fq = Q(), iq = Q(), bq = Q(), hq = Q(), oq = Q();
const gate = V(), bW = V(), bS = V(), bP = V(), W = V(), S = V(), dir = V(), pole = V(), ideal = V(), a = V(), b = V();
const pA = new Float32Array(POSE), pB = new Float32Array(POSE);
const out = [new Float32Array(POSE), new Float32Array(POSE)];

function basePose(H: Hands, g: ArmGoal, o: Float32Array) {
  const i1 = shapeIndex(g.shape), i2 = shapeIndex(g.shape2), k = clamp(g.mix || 0, 0, 1);
  H.pose(i1, g.radius, o);
  if (k > 0 && i2 !== i1) mixPose(o, o, H.pose(i2, g.radius, pB), k);
  return H.bend(o, g.curl);
}

export class Idle {
  private R = new Pair();
  private F: Form | null = null;
  private act: Act | null = null;
  private i = -1; private n = 0; private t = 0; private wait = 0; private held = 0; private cut = false; private taken = false; private mirror = false;
  private yaw = 0; private clock = 0; private keep = 1; private down = 0;
  private seed = 0;

  reset() {
    this.act = null; this.i = -1; this.n = 0; this.t = 0; this.held = 0; this.cut = false; this.keep = 1; this.clock = 0;
    this.wait = IDLE.first + IDLE.firstMore * unit(1);
  }

  private start(f: Frame) {
    const F = formOf(f.arms);
    if (!F) { this.wait = 5; return; }
    if (F !== this.F) { this.F = F; this.R.init(F); }
    this.i = idleDebug.act >= 0 ? idleDebug.act % ACTS.length : (this.i + 1) % ACTS.length;
    this.act = ACTS[this.i]; this.t = 0; this.held = 1; this.cut = this.taken = false;
    this.mirror = idleDebug.mirror >= 0 ? !!idleDebug.mirror : (Math.floor(this.n / ACTS.length) % 2 === 1) !== !!this.act.left;
    this.seed = 1 + this.n * 3.7; this.n++;
    this.yaw = f.yaw; this.down = 0;
    this.R.reset();
  }

  update(f: Frame, g: Gait, st: Stride, busy: boolean) {
    const dt = f.dt;
    this.clock += dt;
    if (idleDebug.at >= 0 && idleDebug.act >= 0) {
      if (!this.act || this.i !== idleDebug.act || idleDebug.at < this.t - 0.01 || (idleDebug.mirror >= 0 && !!idleDebug.mirror !== this.mirror)) this.start(f);
      this.t = idleDebug.at; this.yaw = f.yaw; this.down = 0;
      return;
    }
    const sp = Math.hypot(g.vx, g.vz), roomy = g.clear > 1.0 && g.room[0] > 0.8 && g.room[1] > 0.8;
    const calm = sp < 0.3 && st.air < 0.3 && !busy && f.view === 'foot' && this.keep > 0.95;
    if (this.act) {
      this.t += dt;
      if (!calm || !roomy) this.cut = true;
      if (busy) this.taken = true;
      if (this.cut) this.held = Math.max(0, this.held - dt / (busy ? IDLE.drop * 0.6 : IDLE.drop));
      const off = wrap(f.yaw - this.yaw);
      this.yaw = wrap(this.yaw + off * damp(1.6, dt));
      const left = wrap(f.yaw - this.yaw);
      if (Math.abs(left) > 0.35) this.yaw = wrap(f.yaw - Math.sign(left) * 0.35);
      this.down = ramp(IDLE.from, IDLE.full, -f.pitch);
      if (this.t >= this.act.secs || this.held <= 0) {
        this.act = null;
        this.wait = this.cut ? IDLE.first + IDLE.firstMore * unit(this.n + 5) : IDLE.gap + IDLE.gapMore * unit(this.n + 9);
      }
    } else if (!calm) this.wait = Math.max(this.wait, IDLE.first + IDLE.firstMore * unit(this.n + 3));
    else if (roomy && -f.pitch < IDLE.from && (this.wait -= dt) <= 0) this.start(f);
    idleDebug.now = this.act ? this.act.name : ''; idleDebug.t = this.t;
  }

  pose(f: Frame, left: ArmGoal, right: ArmGoal, keep: number) {
    this.keep = keep;
    const act = this.act, F = this.F;
    if (!act || !F) return;
    const R = this.R, t = this.clock;
    R.dt = f.dt > 0 ? f.dt : idleDebug.at >= 0 ? 1 / 30 : 0;
    R.drift.set(noise(t * 0.4, 71) * 0.008, Math.sin(t * 1.7) * 0.004 + noise(t * 0.5, 72) * 0.004, noise(t * 0.35, 73) * 0.006);
    const fit = clamp(Math.tan((f.camera.fov * Math.PI) / 360) / 0.7002, 0.8, 1.25);
    R.drift.y -= (fit - 1) * 0.3;
    act.play(R, this.t, this.seed);
    R.done();
    fq.setFromAxisAngle(UP, this.yaw); iq.copy(fq).invert();
    const all = go(0, 1, this.held) * keep * (1 - this.down);
    for (let i = 0; i < 2; i++) {
      const s = this.mirror ? 1 - i : i, w = R.ask[i].up * all;
      if (w > 0.001) this.write(f, i, s, s ? right : left, w);
    }
  }

  private write(f: Frame, i: number, s: number, g: ArmGoal, w: number) {
    const R = this.R, P: Posed = R.A[i], K = R.ask[i], F = this.F!, mx = this.mirror ? -1 : 1;
    const into = (v: THREE.Vector3, o: THREE.Vector3) => { o.subVectors(v, f.eye).applyQuaternion(iq); o.x *= mx; return o; };
    into(g.at, bW); into(f.shoulders[s], bS);
    bP.copy(g.elbow).applyQuaternion(iq); bP.x *= mx;
    bq.multiplyQuaternions(iq, orient(g.fingers, g.palm, oq));
    if (mx < 0) bq.set(bq.x, -bq.y, -bq.z, bq.w);


    const x = P.x, early = ramp(0, 0.6, w), late = clamp((w - 0.2) / 0.8, 0, 1), u = early * (0.6 + 0.4 * late);
    gate.set(P.W.x + x * 0.08, Math.min(P.W.y - 0.1, (P.W.z + 0.04) * 0.8 - 0.07), P.W.z + 0.04);
    W.lerpVectors(bW, gate, early).lerp(P.W, late);
    W.addScaledVector(K.off, 0.08 * (1 - late) * early);
    hq.slerpQuaternions(bq, P.q, u);

    a.subVectors(bS, bW); b.subVectors(P.S, P.W);
    const full = F.upper + F.fore, r = clamp(lerp(a.length(), b.length(), u), full * 0.45, full * lerp(0.97, 0.88, ramp(0, 0.3, w)));
    a.normalize().lerp(b.normalize(), u).normalize();
    S.copy(W).addScaledVector(a, r);
    dir.copy(a).negate();
    pole.subVectors(P.E, P.S); pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    bP.addScaledVector(dir, -bP.dot(dir));
    if (bP.lengthSq() > 1e-6) pole.lerp(bP.normalize(), 1 - u);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();

    ideal.set(0, 0, F.fore).applyQuaternion(hq).add(W).sub(S);
    ideal.addScaledVector(dir, -ideal.dot(dir));
    const say = ramp(0.02, 0.12, ideal.length());
    ideal.normalize();
    const pull = 0.25 * say * ramp(-0.9, -0.3, ideal.dot(pole));
    if (pull > 0) {
      const m = pull / (1 - pull), cs = ideal.dot(pole), sn2 = Math.max(0, 1 - cs * cs);
      const l = m * cs + Math.sqrt(Math.max(0, 1 - m * m * sn2));
      pole.multiplyScalar(l).addScaledVector(ideal, -m).normalize();
    }

    const put = (v: THREE.Vector3, o: THREE.Vector3) => { o.copy(v); o.x *= mx; return o.applyQuaternion(fq); };
    put(S, f.shoulders[s]).add(f.eye);
    put(W, g.at).add(f.eye);
    put(pole, g.elbow);
    oq.copy(hq); if (mx < 0) oq.set(oq.x, -oq.y, -oq.z, oq.w);
    oq.premultiply(fq);
    g.fingers.set(0, 0, -1).applyQuaternion(oq); g.palm.set(0, -1, 0).applyQuaternion(oq);
    g.rooted = 1; g.anchor = 'wrist';
    g.ease = lerp(g.ease, 0.008, ramp(0, 0.3, w));

    if (this.taken) return;
    const k = ramp(0.1, 0.9, w) * lerp(0.35, 1, K.grip);
    g.digits = mixPose(out[s], basePose(F.hands, g, pA), P.pose, k);
  }
}
