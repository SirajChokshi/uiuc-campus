
import * as THREE from 'three/webgpu';
import type { Baked } from '../../anims.ts';
import { ArmGoal, type Frame } from '../types.ts';
import { Spring, clamp, damp, lerp, orient, ramp, side } from './kit.ts';
import { noise, type Gait, type Stride } from './motion.ts';
import { Swing } from './swing.ts';
import { Moment, takeOf, type Take } from './takes.ts';

type P3 = readonly [number, number, number];
const V = () => new THREE.Vector3();


const TUNE = {
  from: 0.1, full: 1.1, sag: 0.12,
  lag: 1.6, sway: 0.5,
};

class Limb { S = V(); W = V(); pole = V(); palm = V(); flex = 0.1; dev = 0; }

class Arm {
  z = 0; curl = 0;
  trail = new Spring();
  tuck = 0;
}

const a = V(), b = V(), c = V(), e = V(), fd = V(), pd = V(), bk = V(), t1 = V(), t2 = V(), t3 = V(), fin = V();
const m0 = new Moment(), m1 = new Moment(), m2 = new Moment();
const base = new Limb(), top = new Limb();
const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion();
const set3 = (o: THREE.Vector3, p: P3) => o.set(p[0], p[1], p[2]);
const spare = new ArmGoal();

function lay(L: Limb, U: number, F: number, ease: number, fold: number) {
  fd.normalize();
  pd.addScaledVector(fd, -pd.dot(fd)).normalize();
  e.copy(L.W).addScaledVector(fd, -F);
  bk.set(0.3, 0.2, -1).normalize();
  const along = lerp(bk.dot(fd), -0.15, fold);
  t1.copy(bk).addScaledVector(fd, -bk.dot(fd));
  const off = Math.max(t1.length(), lerp(0.6, 1, fold));
  t1.normalize().lerp(t2.crossVectors(pd, fd), ease).normalize();
  bk.copy(t1).multiplyScalar(off).addScaledVector(fd, along).normalize();
  L.S.copy(e).addScaledVector(bk, U);
  t3.subVectors(L.W, L.S).normalize();
  L.pole.subVectors(e, L.S); L.pole.addScaledVector(t3, -L.pole.dot(t3)).normalize();
  L.palm.copy(pd);
}

function toward(L: Limb, o: Limb, k: number, len: number) {
  if (k <= 0) return;
  c.copy(L.W);
  const an = lerp(below(L.W), below(o.W), k) + TUNE.sag * Math.sin(Math.PI * k);
  const r = lerp(Math.hypot(L.W.y, L.W.z), Math.hypot(o.W.y, o.W.z), k);
  L.W.set(lerp(L.W.x, o.W.x, k), -Math.sin(an) * r, Math.cos(an) * r);
  t1.subVectors(L.S, c); t2.subVectors(o.S, o.W);
  const d0 = t1.length() || 1e-3, d1 = t2.length() || 1e-3;
  t1.divideScalar(d0).lerp(t2.divideScalar(d1), k).normalize();
  L.S.copy(L.W).addScaledVector(t1, clamp(lerp(d0, d1, k), len * 0.5, len * lerp(0.96, 0.9, k)));
  L.pole.lerp(o.pole, k).normalize();
  L.palm.lerp(o.palm, k); if (L.palm.lengthSq() < 1e-3) L.palm.copy(o.palm); L.palm.normalize();
  L.flex = lerp(L.flex, o.flex, k); L.dev = lerp(L.dev, o.dev, k);
}
const below = (v: THREE.Vector3) => Math.atan2(-v.y, v.z);

export class Stage {
  readonly arms = [new Arm(), new Arm()];
  private swing = new Swing();
  level = 1;
  private cs = 1; private sn = 0;
  private clock = 0; private breath = 0; private free = 1; private gait = 0; private strides = 0; private last = 0;
  private sway = new Spring(); private surge = new Spring(); private lastX = 0; private lastZ = 0;
  private idle: [Take | null, Take | null] = [null, null];
  private known = false; private live = false;

  reset(f: Frame, st: Stride) {
    this.live = true; this.clock = 0; this.free = 1; this.gait = st.run; this.strides = 0; this.last = f.anim.phase ?? 0;
    this.sway.reset(); this.surge.reset(); this.lastX = f.vel.x; this.lastZ = f.vel.z;
    for (const A of this.arms) { A.z = A.curl = A.tuck = 0; A.trail.reset(); }
    const T = f.roster?.poses, A = f.anim;
    this.known = !!T && !!A.clip;
    for (let s = 0; s < 2; s++) {
      const c = this.known ? A.clip(s ? 'idle2' : 'idle3') ?? A.clip('idle') : undefined;
      this.idle[s] = c && c.frames > 0 ? takeOf(T, c, f.rig.rest, s) : null;
    }
  }

  private gaitAt(f: Frame, c: Baked, s: number, u: number, o: Moment) {
    const T = takeOf(f.roster.poses, c, f.rig.rest, s);
    T.sample(u, o);
    o.at.set(T.norm(0, o.at.x, 0.02), T.norm(1, o.at.y, 0.03), T.norm(2, o.at.z, 0.08));
    o.curl = T.span[9] > 0.03 ? T.norm(9, o.curl) : 0;
    return o;
  }

  update(f: Frame, g: Gait, st: Stride, busy: boolean) {
    if (!this.live) this.reset(f, st);
    const dt = f.dt, A = f.anim;
    this.clock += dt; this.breath += dt * (1.8 + g.tired * 2);
    const u = clamp((-f.pitch - TUNE.from) / (TUNE.full - TUNE.from), 0, 1);
    this.level = 1 - lerp(u, u * u * (3 - 2 * u), 0.4);
    this.free += ((busy ? 0 : 1) - this.free) * damp(busy ? 10 : 2.5, dt);
    const want = ramp(0.1, 0.8, st.run);
    this.gait = want > this.gait ? want : this.gait + (want - this.gait) * damp(2.5, dt);
    const sp = Math.hypot(g.vx, g.vz);
    this.swing.update(dt, st, sp, sp > 0.4 ? Math.abs(g.vz) / sp : 1);
    const yaw = f.yaw + st.trail * lerp(TUNE.lag, TUNE.sway, this.swing.on) * this.level;
    this.cs = Math.cos(yaw); this.sn = Math.sin(yaw);

    if (dt > 0) {
      this.surge.v -= clamp((g.vz - this.lastZ) / dt, -25, 25) * dt * 0.04;
      this.sway.v -= clamp((g.vx - this.lastX) / dt, -25, 25) * dt * 0.05;
      this.surge.step(0, 8, 0.6, dt); this.sway.step(0, 8, 0.6, dt);
      this.lastX = g.vx; this.lastZ = g.vz;
    }

    const G = this.known && A.moving ? A.gaits : null;
    if (G?.a) {
      let d = A.phase - this.last; d -= Math.round(d);
      this.strides += Math.abs(d); this.last = A.phase;
    } else if (!this.known) this.strides += dt * st.walk;

    const straight = sp > 0.4 ? lerp(0.5, 1, Math.abs(g.vz) / sp) : 1;
    for (let s = 0; s < 2; s++) {
      const R = this.arms[s];
      let z = 0, cu = 0;
      if (G?.a) {
        this.gaitAt(f, G.a, s, A.phase, m1);
        if (G.b && G.b !== G.a && G.k > 0.01) m1.lerp(this.gaitAt(f, G.b, s, A.phase, m2), G.k);
        z = m1.at.z; cu = m1.curl;
      } else if (!this.known) z = Math.cos(st.phase + (s ? 0 : Math.PI));
      const k = damp(G?.a || !this.known ? 30 : 4, dt), amp = straight * (1 - st.air * 0.5);
      R.z += (z * amp - R.z) * k; R.curl += (cu - R.curl) * k;
      R.trail.step(R.z, 14, 0.6, dt);
      const t = Math.max(ramp(1.2, 0.6, g.clear), ramp(1.2, 0.6, g.room[s]));
      R.tuck += (t - R.tuck) * damp(t > R.tuck ? 6 : 3, dt);
    }
  }

  private local(s: number, v: THREE.Vector3, eye: THREE.Vector3, o: THREE.Vector3) {
    const x = v.x - eye.x, z = v.z - eye.z;
    return o.set((x * this.cs - z * this.sn) * side(s), v.y - eye.y, -x * this.sn - z * this.cs);
  }
  private dirIn(s: number, v: THREE.Vector3, o: THREE.Vector3) { return o.set((v.x * this.cs - v.z * this.sn) * side(s), v.y, -v.x * this.sn - v.z * this.cs); }
  private dirOut(s: number, v: THREE.Vector3, o: THREE.Vector3) { const x = v.x * side(s); return o.set(x * this.cs - v.z * this.sn, v.y, -x * this.sn - v.z * this.cs); }

  private idleCurl(s: number) {
    const T = this.idle[s];
    if (!T) return 0.5 + 0.5 * Math.sin(this.clock * 1.7 + s * 2);
    const m = T.sample(this.clock / T.dur + s * 0.37, m0);
    return clamp(0.5 + 0.5 * T.norm(9, m.curl, 0.04), 0, 1);
  }

  pose(f: Frame, s: number, st: Stride, o: ArmGoal, keep: number) {
    return this.carry(f, s, st, o, keep);
  }

  private carry(f: Frame, s: number, st: Stride, o: ArmGoal, keep: number) {
    const R = this.arms[s], U = f.arms.upper, F = f.arms.fore, len = U + F, x = side(s);
    const run = this.gait;
    const lagging = clamp((R.z - R.trail.x) * 0.3, -0.15, 0.15);

    const play = this.idleCurl(s), loose = (1 - st.fist) * keep * (1 - st.air);
    const down = 1 - this.level, soft = ramp(0.1, 0.7, down);
    const give = 0.16 - R.trail.x * 0.18 + lagging * 1.2 + R.curl * 0.08 + noise(this.strides, s + 80) * 0.12;
    let curl = lerp(-0.1 + 0.3 * play + give * st.walk, -0.3 + 0.2 * play - R.trail.x * 0.1 * st.walk, soft);

    const cam = f.camera, fit = clamp(Math.tan((cam.fov * Math.PI) / 360) / 0.7002, 0.8, 1.25), wide = fit * clamp(cam.aspect / 1.7778, 0.6, 1.3);
    const size = len / 0.527;
    const br = Math.sin(this.breath + s * 0.5);
    const hush = 1 - 0.7 * R.tuck;
    const go = lerp(ramp(0, 1, this.swing.on), Math.max(ramp(0, 0.8, st.walk), run), ramp(0.1, 0.4, down)) * (1 - st.air * (1 - run));

    const W = this.swing.pose(s, st, U, F, hush * lerp(0.4, 1, this.level), wide, fit, ramp(0, 0.3, down));
    top.W.copy(W.wrist); fd.copy(W.fore); pd.copy(W.palm);
    top.flex = W.flex; top.dev = W.dev;
    const mine = ramp(0.05, 0.5, this.swing.on) * (1 - ramp(0.15, 0.55, down)) * (1 - st.air * (1 - run));

    let w = go;
    const fold = run * 0.7;

    if (loose > 0.001) {
      const was = o.shape2 === 'loose' ? o.mix : 0;
      if (loose > 0.5) {
        o.shape = s ? 'hang2' : 'hang'; o.shape2 = 'loose'; o.mix = Math.max(was, st.fist);
        if (soft > 0.01 && o.mix < 0.05) { o.shape2 = 'relaxed'; o.mix = 0.6 * soft; }
      }
      const cc = clamp(curl, -0.45, 0.5);
      for (let i = 0; i < 4; i++) o.curl[i] = lerp(o.curl[i], cc + (i - 1.5) * 0.012 - (3 - i) * 0.03 * R.trail.x * st.walk, loose);
      o.curl[4] = lerp(o.curl[4], cc * 0.6 + 0.1 * Math.sin(this.clock * 1.3 + s) + 0.12 * R.trail.x * st.walk, loose);
    }

    const shut = ramp(0.5, 0.9, st.fist) * keep;
    if (shut > 0.5) {
      const easy = st.midway;
      o.shape = 'loose'; o.shape2 = 'fist'; o.mix = (0.3 + 0.25 * R.z) * (1 - 0.7 * easy);
      for (let i = 0; i < 5; i++) o.curl[i] = 0.1 + 0.1 * R.z - easy * (i < 4 ? 0.2 + i * 0.02 : 0.15);
    }

    const own = mine * keep * this.free * (1 - st.slide);
    if (own > 0.001) {
      if (own > 0.5) { o.shape = W.shape; o.shape2 = W.shape2; o.mix = W.mix; }
      for (let i = 0; i < 5; i++) o.curl[i] = lerp(o.curl[i], W.curl[i], own);
    }

    w *= lerp(this.level, 1 - ramp(0.05, 0.45, down), run) * this.free * keep * (1 - st.slide);
    if (w <= 0.001) return o;

    const fk = 0;
    top.W.x = top.W.x * lerp(1, wide, fk) + x * clamp(this.sway.x, -0.04, 0.04) * lerp(0.5, 1, fk) - R.tuck * 0.05;
    const inward = Math.max(0, x * st.trail * TUNE.sway * this.level) * 0.85 * st.walk * (1 - run) * (1 - fk);
    if (inward > 0) { const ci = Math.cos(inward), si = Math.sin(inward), wx = top.W.x; top.W.x = wx * ci + top.W.z * si; top.W.z = top.W.z * ci - wx * si; }
    top.W.y = top.W.y * lerp(1, fit, fk) + br * 0.004 - R.tuck * 0.08;
    top.W.z = top.W.z * lerp(1, size, fk) + clamp(this.surge.x, -0.04, 0.04) - R.tuck * 0.05;
    if (down > 0) fd.normalize().lerp(b.set(-0.1, -0.85, 0.5).normalize(), ramp(0, 0.6, down) * 0.8);
    if (down > 0) top.dev *= 1 - ramp(0, 0.4, down);
    lay(top, U, F, 0.75 * (1 - down), fold * (1 - down));

    this.local(s, f.shoulders[s], f.eye, base.S); this.local(s, o.at, f.eye, base.W);
    this.dirIn(s, o.elbow, base.pole); this.dirIn(s, o.palm, base.palm); base.flex = 0.1; base.dev = 0;
    toward(base, top, w, len);

    a.subVectors(base.W, base.S); const r = a.length(); a.divideScalar(r);
    base.pole.addScaledVector(a, -base.pole.dot(a));
    if (base.pole.lengthSq() < 1e-4) base.pole.set(0.3, -0.3, -1).addScaledVector(a, -(0.3 * a.x - 0.3 * a.y - a.z));
    base.pole.normalize();
    const al = (U * U - F * F + r * r) / (2 * r);
    e.copy(base.S).addScaledVector(a, al).addScaledVector(base.pole, Math.sqrt(Math.max(0, U * U - al * al)));
    fd.subVectors(base.W, e).normalize();
    pd.copy(base.palm).addScaledVector(fd, -base.palm.dot(fd)).normalize();
    const calm = ramp(0.05, 0.3, down) * (1 - ramp(0.75, 1, down)) * (1 - fk);
    if (calm > 0) {
      t1.subVectors(base.S, e); t1.addScaledVector(fd, -t1.dot(fd));
      if (t1.lengthSq() > 1e-4) {
        t1.normalize().applyAxisAngle(fd, 1.37);
        const turn = Math.atan2(t2.crossVectors(t1, pd).dot(fd), t1.dot(pd));
        const held = clamp(turn, -0.9, 0.9);
        pd.copy(t1).applyAxisAngle(fd, lerp(turn, held, calm));
      }
    }
    fin.copy(fd).addScaledVector(pd, Math.tan(clamp(base.flex, -0.3, 0.45)));
    if (base.dev) fin.addScaledVector(t1.crossVectors(pd, fd), Math.tan(clamp(base.dev, -0.4, 0.25)));
    fin.normalize();

    this.dirOut(s, base.S, f.shoulders[s]).add(f.eye);
    this.dirOut(s, base.W, o.at).add(f.eye);
    this.dirOut(s, base.pole, o.elbow);
    this.dirOut(s, fin, spare.fingers); this.dirOut(s, pd, spare.palm);
    orient(o.fingers, o.palm, q0).slerp(orient(spare.fingers, spare.palm, q1), ramp(0, 0.4, w));
    o.fingers.set(0, 0, -1).applyQuaternion(q0); o.palm.set(0, -1, 0).applyQuaternion(q0);
    o.rooted = 1; o.ease = lerp(o.ease, 0.03, w);
    return o;
  }
}
