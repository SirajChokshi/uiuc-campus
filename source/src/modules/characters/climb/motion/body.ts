import { Quaternion, Vector3 } from 'three/webgpu';
import { breathe } from '../life/intent.ts';
import type { Intent, Overlaid } from '../../locoroot/intent.ts';
import { LedFeet } from '../../nbridge1/led.ts';
import { Locomotion } from '../../locoroot/locomotion.ts';
import type { Animator } from '../../motion.ts';
import { bearing, mixed, type Contacts } from '../../motionfx/footing.ts';
import { addBend, clamp, damp, ease, mix, wrap } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, clav, foot, fore, hand, sx, upper } from '../../rig.ts';
import { WEIGHT } from './drive.ts';
import { Follow } from './follow.ts';
import { Idle } from './idle.ts';
import { Legs, type Floor } from './legs.ts';
import { Mass, about, soft, tip, yaw } from './spring.ts';

const G = 9.81;
const q = new Quaternion(), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), v = new Vector3();

function spare1(more: number, had: number, most: number) {
  if (more * had <= 0) return more;
  const m = Math.abs(more);
  return Math.sign(more) * mix(m, soft(m, Math.max(0.02, most - Math.abs(had))), ease(0, 0.1, Math.abs(had)));
}

export class Physical extends Locomotion {
  private rig: Rig;
  private legs: Legs;
  private led: LedFeet;
  private idle = new Idle(0.37);
  private follow = new Follow(); private loosen = 0;
  private feetAt: Vector3[]; private feetQ: Quaternion[];
  private anim!: Animator;
  private dt = 0; private fresh = true;
  private px = 0; private pz = 0; private vx = 0; private vz = 0; private ax = 0; private az = 0;
  private fc = 1; private fs = 0; private whirl = 0; private spinAcc = 0;
  private w = 0; private hold = 0; private calm = 0; private still = 0; private go = 0;
  private speed = 0; private peak = 0; private turnLeft = 0; private blocked = 0; private about = 0;
  private mx = 0; private mz = 0;
  private cx = new Mass(); private cz = new Mass(); private cy = new Mass();
  private lx = new Mass(); private lz = new Mass(); private leanX = new Mass(); private leanZ = new Mass();
  private twist = new Mass(); private counter = new Mass(); private sway = new Mass();
  private spineF = new Mass(); private spineR = new Mass(); private chestF = new Mass(); private chestR = new Mass();
  private headF = new Mass(); private headR = new Mass(); private headY = new Mass(); private headT = new Mass(); private steady = new Mass();
  private armF = [new Mass(), new Mass()]; private armR = [new Mass(), new Mass()];
  private elbow = [new Mass(), new Mass()]; private bent = [new Mass(), new Mass()]; private lift = [new Mass(), new Mass()]; private swingIn = [new Mass(), new Mass()]; private wrist = [new Mass(), new Mass()];
  private swingWas = [0, 0]; private swingV = [0, 0];
  private trunkY = 0; private trunkV = 0; private trunkA = 0;
  private contacts: Contacts = { start: [0, 0], len: [0, 0] };
  private down = [true, true];
  private masses: Mass[];
  private arms = 1; private gaze = 1;
  private planR = 0; private planF = 0; private tuck = 0;
  private wasMoving = false;
  private since = 9; private asked = 0; private build = new Mass(); private onset = 0;

  constructor(R: Rig, ankle: Vector3[], sole: Quaternion[]) {
    super(R, ankle, sole);
    this.rig = R; this.legs = new Legs(R); this.led = new LedFeet(R);
    this.feetAt = ankle; this.feetQ = sole;
    Object.assign(this.shift.tune, { calmStop: 0.5, linger: 1.5, trail: 0.5, spread: 0.65, skid: 2, halt: WEIGHT.halt, corner: 0.7, stepOut: 1, crouch: 0.6 });
    this.masses = [this.cx, this.cz, this.cy, this.lx, this.lz, this.leanX, this.leanZ, this.twist, this.counter, this.sway, this.spineF, this.spineR, this.chestF, this.chestR, this.headF, this.headR, this.headY, this.headT, this.steady, this.build,
      ...this.armF, ...this.armR, ...this.elbow, ...this.bent, ...this.lift, ...this.swingIn, ...this.wrist];
  }

  private clear() {
    for (const m of this.masses) m.clear();
    this.legs.reset(); this.idle.reset(); this.follow.reset(); this.loosen = 0;
    this.vx = this.vz = this.ax = this.az = this.mx = this.mz = this.whirl = this.spinAcc = this.speed = this.peak = this.trunkV = this.trunkA = 0;
    this.w = this.hold = this.still = this.go = this.calm = this.onset = this.asked = 0; this.since = 9; this.fresh = true; this.swingV[0] = this.swingV[1] = 0;
  }

  override before(a: Animator, ctl: Intent, spare: Rig, data: Float32Array, dt: number, jump: boolean, cut: boolean, x: number, z: number, facing: number, y0: number, turned: number, pace: number, flying: boolean, over?: Overlaid | null) {
    const wide = Math.abs((ctl.speed > 0 ? ctl.turn : 0) - y0);
    this.about = Math.max(ease(1.8, 2.6, wide), this.about - Math.max(dt, 0) * 2.5);
    const pace0 = ease(1.8, 3.2, Math.max(this.speed, ctl.speed));
    const C = this.carriage, loose = over && (over.aloft || over.landed >= 0) ? 1 : ease(0.1, 0.5, C.gate.chop);
    C.heft = mix(mix(mix(0.5, 0.58, pace0), 0.8, this.about), 1, loose);
    C.most = mix(mix(mix(3.5, 3.6, pace0), 6.2, this.about), 20, loose);
    C.push = mix(mix(40, 70, this.about), 220, loose);
    this.carriage.stance.grip = mix(1, 1.3, this.about); this.carriage.stance.clear = 0.06 * this.about;
    this.carriage.stride = mix(0.6, 0.9, this.about); this.carriage.strideMost = mix(0.7, 1.1, this.about);
    this.led.carry(C, dt, ctl.left > 0);
    const out = super.before(a, ctl, spare, data, dt, jump, cut, x, z, facing, y0, turned, pace, flying, over);
    if (!jump && dt > 0) {
      const jolt = (cut || this.shift.cut) && this.on ? (a.moving ? 0.45 : 1) : 0;
      this.loosen = Math.max(this.loosen * Math.exp(-4 * dt), jolt);
    }
    this.anim = a;
    const face = facing + out;
    this.fc = Math.cos(face); this.fs = Math.sin(face);
    if (jump) { this.clear(); this.px = x; this.pz = z; this.dt = -1; return out; }
    this.dt = Math.max(dt, 0);
    if (this.dt <= 0) return out;
    const t = this.dt, on = this.on && !this.yielding && !flying;
    this.w = clamp(this.w + (on ? t / 0.25 : -t / 0.12));
    const dx = x - this.px, dz = z - this.pz;
    this.px = x; this.pz = z;
    const m = damp(30, t), ovx = this.vx, ovz = this.vz;
    this.vx += (clamp(dx / t, -15, 15) - this.vx) * m; this.vz += (clamp(dz / t, -15, 15) - this.vz) * m;
    const dvx = this.vx - ovx, dvz = this.vz - ovz;
    this.ax += (clamp(dvx / t, -40, 40) - this.ax) * damp(12, t);
    this.az += (clamp(dvz / t, -40, 40) - this.az) * damp(12, t);
    if (this.led.on) { this.mx = this.vx; this.mz = this.vz; }
    this.speed = Math.hypot(this.vx, this.vz);
    this.peak = Math.max(this.speed, this.peak - 5 * t);
    const was = this.whirl;
    this.whirl += (clamp(this.carriage.turned / t, -15, 15) - this.whirl) * damp(14, t);
    this.spinAcc += (clamp((this.whirl - was) / t, -150, 150) - this.spinAcc) * damp(10, t);

    const want = ctl.speed, aim = facing + (want > 0 ? ctl.turn : 0);
    this.turnLeft = want > 0 ? ctl.turn - out : 0;
    const wx = -Math.sin(aim) * want, wz = -Math.cos(aim) * want;
    const chop = 1 - 0.6 * this.carriage.gate.chop;
    this.blocked += ((want > 0.5 && !a.moving ? 1 : 0) - this.blocked) * damp(6, t);
    const ix = (wx - this.vx) * (1 - this.blocked), iz = (wz - this.vz) * (1 - this.blocked);

    const lagK = damp(4.5, t);
    this.mx += (this.vx - this.mx) * lagK; this.mz += (this.vz - this.mz) * lagK;
    const carryX = this.mx - this.vx, carryZ = this.mz - this.vz;
    const along = (this.ax * this.vx + this.az * this.vz) / Math.max(this.speed, 0.3);
    const gaining = ease(0, 8, along) * (want > this.speed - 0.5 ? 1 : 0);
    const keep = mix(1, 0.25, gaining) * chop;
    const throwK = want > 0.5 ? 0.016 * ease(0.5, 3, want) * chop : 0;
    this.cx.step(carryX * 0.04 * keep + ix * throwK, 9, 0.55, t);
    this.cz.step(carryZ * 0.04 * keep + iz * throwK, 9, 0.55, t);
    const off = Math.hypot(this.cx.x, this.cz.x), lim = 0.1;
    if (off > lim) { const s = lim / off; this.cx.x *= s; this.cz.x *= s; this.cx.v *= 0.7; this.cz.v *= 0.7; }

    const free = 1 - this.blocked;
    const ex = (wx - this.vx) * 4 * free, ez = (wz - this.vz) * 4 * free;
    const braking = ease(0, 8, -along);
    const lean = 0.65 * chop * mix(1, 0.45 * ease(0.5, 3, this.speed), braking);
    this.lx.step(soft((ex / G) * lean, 0.26), 20, 0.9, t);
    this.lz.step(soft((ez / G) * lean, 0.26), 20, 0.9, t);

    if (want > 0.5 && this.asked <= 0.5 && this.speed < 1) this.since = 0;
    this.asked = want; this.since += t;
    const ahead = want > 0.5 ? Math.max(0, want - this.speed) * (1 - ease(0.8, 1.6, Math.abs(this.turnLeft))) : 0;
    this.build.step(clamp(ahead / Math.max(want, 1.6)) * free * chop, 22, 0.8, t);
    if (this.led.on) { this.cx.clear(); this.cz.clear(); this.lx.clear(); this.lz.clear(); this.build.clear(); }
    this.onset = want > 0.5 ? 1 - ease(0.25, 0.75, this.since) : 0;
    if (on && this.onset > 0 && a.moving && a.gaits && !this.shift.busy && !a.reverse && want < 2.4) a.phase = (a.phase + t * 0.22 * this.onset) % 1;
    this.still += ((want < 0.3 && this.speed < 0.4 && !a.moving ? 1 : 0) - this.still) * damp(want < 0.3 ? 5 : 12, t);
    this.go += (ease(0.4, 1.6, this.speed) - this.go) * damp(8, t);
    this.idle.update(t, this.speed);
    this.arms += ((a.held || a.layer ? 0 : 1) - this.arms) * damp(10, t);
    this.gaze += ((a.ctl?.target() ? 0 : 1) - this.gaze) * damp(8, t);
    this.calm += ((this.shift.busy ? 1 : 0) - this.calm) * damp(this.shift.busy ? 15 : 5, t);
    return out;
  }

  private right(x: number, z: number) { return x * this.fc - z * this.fs; }
  private ahead(x: number, z: number) { return -(x * this.fs + z * this.fc); }

  override shape(R: Rig, spare: Rig) {
    const shaped = super.shape(R, spare);
    const k = ease(0, 1, this.w);
    if (k <= 0.001) {
      if (!this.fresh) { for (const m of this.masses) m.clear(); this.mx = this.vx; this.mz = this.vz; }
      this.fresh = true; this.follow.reset(); return shaped;
    }
    const t = Math.max(this.dt, 0), a = this.anim, S = a.size;
    this.follow.apply(R, t, 0.45 * this.loosen * k * this.arms, 18);
    R.fk();
    const g = a.gaits && a.moving ? a.gaits : null;
    const c = g ? mixed(this.contacts, g.a, g.b, g.k) : null;
    const run = ease(2.2, 4.3, this.speed), fast = ease(4.5, 7.5, this.speed), walk = this.go * (1 - run);

    const mR = this.right(this.mx - this.vx, this.mz - this.vz), mF = this.ahead(this.mx - this.vx, this.mz - this.vz);
    const offR = this.right(this.cx.x, this.cz.x) / S, offF = this.ahead(this.cx.x, this.cz.x) / S;

    if (c && t > 0) for (let s = 0; s < 2; s++) {
      const d = bearing(c, s, a.phase);
      if (d && !this.down[s] && !this.shift.busy) this.cy.v -= mix(0.15, 0.25, run) * this.go;
      this.down[s] = d;
    }
    const moving = !!g;
    if (this.wasMoving && !moving && t > 0) {
      this.cy.v -= 0.2 + 0.03 * this.peak;
      this.idle.settle();
      for (let s = 0; s < 2; s++) this.armF[s].v += clamp(this.swingV[s] * 0.25, -1.5, 1.5);
    }
    this.wasMoving = moving;
    const brake = clamp(mF / 4) * ease(1.2, 5, this.peak);
    const sink = this.cy.step(-0.02 * brake * (1 - 0.6 * this.calm) - 0.008 * fast, 14, 0.6, t);

    let lr = this.right(this.lx.x, this.lz.x), lf = this.ahead(this.lx.x, this.lz.x);
    const hip = R.at[HIPS], top = R.at[HEAD];
    const hadR = (top.x - hip.x) / 0.66, hadF = (hip.z - top.z - 0.08) / 0.66;
    lr = spare1(lr, hadR, 0.32); lf = spare1(lf, hadF, lf > 0 ? 0.45 : 0.2);
    const turning = ease(0.1, 0.7, Math.abs(this.turnLeft)) * run * (1 - this.about);
    lf = mix(lf, clamp((0.14 - hadF) * 1.3, -0.15, 0.25), Math.max(turning, this.carriage.hot * run * (1 - this.about)));
    lr = mix(lr, clamp(-this.turnLeft * 0.16, -0.22, 0.22), turning);
    const B = this.build.x;
    lf += B * mix(0.14, 0.08, ease(1.6, 4.3, this.asked)) * (1 - this.about);
    lf += 0.08 * run + 0.05 * fast;
    const share = k * (1 - 0.35 * this.calm);
    lr = this.leanX.step(lr * share, 20, 0.9, t); lf = this.leanZ.step(lf * share, 20, 0.9, t);


    const turnAhead = clamp(this.turnLeft, -1.2, 1.2) * this.go;
    this.planR = soft(offR * 1.2 + mR * 0.015 - lr * 0.15 - turnAhead * 0.04, 0.07);
    this.planF = clamp(soft(offF * 0.8 + mF * 0.01 - lf * 0.1, 0.05), -0.02, 0.04);
    this.tuck = Math.max(0.15 * fast, 0.25 * this.onset * (1 - run) * (1 - ease(0.3, 1, Math.abs(this.turnLeft)))) * (1 - this.calm);

    const I = this.idle, st = this.still * k;
    const wt = I.weight * st;
    const bear = c ? (this.down[0] ? -1 : 0) + (this.down[1] ? 1 : 0) : 0;
    const over = this.sway.step(bear * mix(0.028, 0.008, run) * this.go * (1 - this.calm), 12, 0.8, t) * k;
    const own = (R.at[HIPS].x - (R.at[foot(0)].x + R.at[foot(1)].x) / 2) * st;
    R.root.x += offR * k + lr * 0.4 + over + wt * 0.065 - own * 0.6 + I.sway(1) * 0.008 * st;
    R.root.z -= offF * k + lf * 0.2 + I.sway(0.7) * 0.008 * st;
    R.root.y += clamp(sink, -0.05, 0.02) * k - Math.abs(wt) * 0.01 - 0.005 * st;

    const stride = c ? clamp((R.at[foot(1)].z - R.at[foot(0)].z) / 0.6, -1, 1) : 0;
    const tw = this.counter.step(-stride * mix(0.09, 0.08, run) * this.go * (1 - this.calm), 18, 0.8, t) * k;
    const spinLag = this.twist.step(soft(-this.spinAcc * 0.0014, 0.12), 10, 0.7, t) * k;

    tip(R, HIPS, lr * 0.55 - wt * 0.06 - over * 1.5, lf * 0.45);
    yaw(R, HIPS, tw);
    yaw(R, SPINE, -tw * 1.3 + spinLag * 0.4 + wt * 0.02);
    yaw(R, CHEST, -tw * 1.3 + spinLag * 0.6 + wt * 0.03);

    const inertiaF = soft(mF * 0.06, 0.2) * k * (mF > 0 ? 1 - 0.7 * this.carriage.hot : 0.3), inertiaR = soft(mR * 0.05, 0.14) * k * (1 - 0.7 * this.carriage.hot);
    const sF = this.spineF.step(lf + inertiaF, 16, 0.6, t), sR = this.spineR.step(lr + inertiaR, 16, 0.6, t);
    const cF = this.chestF.step(sF, 13, 0.6, t), cR = this.chestR.step(sR, 13, 0.6, t);
    tip(R, SPINE, sR * 0.3 + wt * 0.035 + over * 0.8, sF * 0.32);
    tip(R, CHEST, cR * 0.28 + wt * 0.03 + over * 0.7, cF * 0.32);

    const hy = R.at[CHEST].y;
    if (this.fresh) { this.trunkY = hy; this.trunkV = this.trunkA = 0; }
    else if (t > 0) {
      const nv = clamp((hy - this.trunkY) / t, -3, 3);
      this.trunkA += (clamp((nv - this.trunkV) / t, -30, 30) - this.trunkA) * damp(12, t);
      this.trunkV = nv; this.trunkY = hy;
    }

    const br = I.breath * (0.034 + 0.05 * I.effort) * k * (1 - 0.7 * run);
    addBend(R, CHEST, -br);
    breathe(a, I.breath, I.effort, k);
    for (let s = 0; s < 2; s++) {
      R.local[clav(s)].multiply(q.setFromAxisAngle(Z, sx(s) * (br * 1.1 + I.shrug * 0.05 * st * this.arms)));
      R.local[clav(s)].multiply(q.setFromAxisAngle(Y, sx(s) * I.roll * 0.05 * st * this.arms));
      R.local[clav(s)].multiply(q.setFromAxisAngle(Z, sx(s) * over * sx(s) * 1.2 * walk * this.arms));
    }
    R.fk(CHEST);

    const hF = this.headF.step(cF, 9, 0.75, t), hR = this.headR.step(cR, 9, 0.75, t);
    const bob = this.headY.step(soft(this.trunkA * 0.004, 0.04), 12, 0.7, t) * k;
    const nod = -cF * 0.45 + (hF - cF) * 0.6 + bob + I.nod * 0.07 * st * this.gaze + br * 0.7;
    const roll = -cR * 0.45 + (hR - cR) * 0.6 - wt * 0.025;
    const sway = this.steady.step(clamp((R.at[HEAD].x - R.at[HIPS].x) / 0.66, -0.2, 0.2), 6, 1, t);
    const steady = clamp(sway - (R.at[HEAD].x - R.at[HIPS].x) / 0.66, -0.08, 0.08) * this.go * k * (1 - this.calm);
    tip(R, NECK, steady, 0);
    const look = this.headT.step(I.glance * 0.5 * st * this.gaze + tw * 0.9 - spinLag * 0.6, 12, 0.7, t);
    tip(R, NECK, roll * 0.4, nod * 0.4); yaw(R, NECK, look * 0.4);
    tip(R, HEAD, roll * 0.6, nod * 0.6); yaw(R, HEAD, look * 0.6);

    const ar = this.arms * k;
    for (let s = 0; s < 2; s++) {
      const U = upper(s), F = fore(s), H = hand(s);
      v.subVectors(R.at[F], R.at[U]).normalize();
      const sw = Math.atan2(-v.z, -v.y);
      if (this.fresh) this.swingWas[s] = sw;
      else if (t > 0) { this.swingV[s] += (clamp(wrap(sw - this.swingWas[s]) / t, -20, 20) - this.swingV[s]) * damp(20, t); this.swingWas[s] = sw; }
      if (ar <= 0.01) continue;
      const fF = this.armF[s].step(soft(mF * 0.07 - lf * 0.4, 0.22), 9 + s * 0.8, 0.4, t);
      const fR = this.armR[s].step(soft(mR * 0.08 - lr * 0.3, 0.22), 7.5, 0.45, t);
      const idleSway = I.sway(1.3 + s * 0.4) * 0.035 * st;
      const pump = (sw * 0.12 * fast + (sw - 0.15) * 0.45 * walk) * (1 - this.calm);
      const lead = c ? clamp((R.at[foot(s)].z - R.at[foot(1 - s)].z) / 0.5, -1, 1) : 0;
      const drive = this.swingIn[s].step(lead * 0.45 * Math.max(this.onset, B * 0.8) * (1 - this.calm), 20, 0.8, t);
      const effort = Math.max(run, ease(2.4, 4.3, this.asked) * Math.max(this.about, this.calm, B));
      const hold = this.lift[s].step((0.18 + Math.max(0, -sw) * 0.3) * effort, 16, 1, t);
      about(R, U, 1, 0, 0, (fF + idleSway + pump + hold + drive) * ar);
      about(R, U, 0, 0, 1, sx(s) * (clamp(fR * sx(s), -0.04, 0.22) * ar + br * 0.3 - 0.06 * st * ar));
      const bendNow = R.at[U].distanceTo(R.at[H]);
      const reachA = R.len(U, F) + R.len(F, H);
      const open = ease(0.62, 0.8, bendNow / reachA);
      const keepBent = this.bent[s].step(open * 0.5 * Math.max(effort, ease(2.2, 4.3, this.peak) * this.calm), 20, 1, t);
      R.local[F].multiply(q.setFromAxisAngle(X, keepBent * ar));
      const el = this.elbow[s].step(soft(-this.swingV[s] * 0.02 + Math.max(0, fF) * 0.4 + 0.08 * fast + (0.05 + 0.04 * I.sway(0.9 + s)) * st, 0.22), 13, 0.45, t);
      R.local[F].multiply(q.setFromAxisAngle(X, el * ar));
      R.fk1(F);
      const wr = this.wrist[s].step(soft(-this.swingV[s] * 0.02 + el * 0.6 + walk * 0.02, 0.25), 11, 0.4, t);
      R.local[H].multiply(q.setFromAxisAngle(X, wr * ar));
      R.fk1(H); R.fk1(H + 1);
    }
    R.fk();
    this.fresh = false;
    return true;
  }

  override update(dt: number, ball: Vector3[], c: Contacts | null, phase: number, stride: number, speed: number, moved: number, braking: boolean, stand: boolean, up0: boolean, up1: boolean) {
    const k = ease(0, 1, this.w), live = k > 0.001 && this.on && !this.yielding;
    if (live) this.legs.plan(this.feetAt, ball, c, phase, this.anim.reverse, this.planR, -this.planF, this.tuck, 0.1 * this.about + 0.06 * ease(0.2, 1, Math.abs(this.turnLeft)), dt, k);
    else this.legs.unplan(this.feetAt, ball, dt);
    if (!c && stand) this.led.see(this.feetAt, ball, this.feetQ);
    super.update(dt, ball, c, phase, stride, speed, moved, braking, stand, up0, up1);
    this.led.step(this.rig, this.carriage.stance, this.feetAt, ball, this.feetQ, this.x, this.z, this.face, this.S, dt, this.on && !c);
    if (live && !this.shift.busy) {
      const S = this.carriage.stance, wt = this.idle.weight * this.still * k;
      for (let s = 0; s < 2; s++) this.legs.heel(this.rig, s, this.feetAt[s], this.feetQ[s], S.held(s) && !!c, c ? 0 : Math.max(0, -sx(s) * wt) * 0.12, dt);
    }
  }

  finish(R: Rig, floor: readonly Floor[], plant: number) {
    const free = this.on && !this.yielding;
    this.hold = this.dt < 0 ? 0 : clamp(this.hold + (free ? this.dt / 0.2 : -this.dt / 0.1));
    const k = ease(0, 1, this.w) * ease(0, 1, this.hold) * ease(0.5, 1, plant);
    if (k <= 0.001) { this.legs.rest(); return; }
    const S = this.carriage.stance, sh = this.shift;
    const h0 = sh.busy ? sh.planted(0) || sh.keeps(0) : S.held(0), h1 = sh.busy ? sh.planted(1) || sh.keeps(1) : S.held(1);
    this.legs.solve(R, this.dt, floor, h0, h1, k);
  }
}
