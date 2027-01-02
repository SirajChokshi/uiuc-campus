import { Quaternion, Vector3 } from 'three/webgpu';
import { breathe, glance } from '../life/intent.ts';
import type { Intent, Overlaid } from '../../locoroot/intent.ts';
import { LedFeet } from '../../nbridge1/led.ts';
import { Locomotion } from '../../locoroot/locomotion.ts';
import type { Animator } from '../../motion.ts';
import { bearing, mixed, type Contacts } from '../../motionfx/footing.ts';
import { addBend, clamp, damp, ease, mix, wrap } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, clav, foot, fore, hand, sx, upper } from '../../rig.ts';
import { linkOf } from '../idle/link.ts';
import { isRecorded } from '../idle/recorded.ts';
import { WEIGHT } from './drive.ts';
import { Arms } from './arms.ts';
import { Balance } from './balance.ts';
import { recorded } from './clips.ts';
import { Follow } from './follow.ts';
import { Halt } from './halt.ts';
import { Idle } from './idle.ts';
import { Legs, type Floor } from './legs.ts';
import { Mass, about, soft, tip, yaw } from './spring.ts';
import { Steps } from './steps.ts';
import { TUNE as T } from './tune.ts';

const q = new Quaternion(), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), v = new Vector3();

function spare1(more: number, had: number, most: number) {
  if (more * had <= 0) return more;
  const m = Math.abs(more);
  return Math.sign(more) * mix(m, soft(m, Math.max(0.02, most - Math.abs(had))), ease(0, 0.1, Math.abs(had)));
}

export class Physical extends Locomotion {
  private rig: Rig;
  private legs: Legs;
  private led: LedFeet; private hushed = false;
  private balance = new Balance(); private sup = { x: 0, z: 0 };
  private steps = new Steps(); private turnedOff = 0; private wasOn = false; private end = { x: 0, z: 0 }; private weave = 0; private weaveOn = 0; private cutT = 9; private cutWas = 0; private aimWas = 0; private idleT = 9; private stepK = 0; private stopT = 9; private stopV = 0; private facing0 = 0; private face0 = 0;
  private idle = new Idle(0.37);
  private pendulum = new Arms();
  private follow = new Follow(); private loosen = 0;
  private halt = new Halt();
  private feetAt: Vector3[]; private feetQ: Quaternion[];
  private anim!: Animator;
  private dt = 0; private fresh = true;
  private px = 0; private pz = 0; private vx = 0; private vz = 0; private ax = 0; private az = 0;
  private fc = 1; private fs = 0; private whirl = 0; private spinAcc = 0;
  private tapedK = 0;
  private w = 0; private hold = 0; private calm = 0; private still = 0; private go = 0;
  private speed = 0; private peak = 0; private turnLeft = 0; private blocked = 0; private about = 0;
  private mx = 0; private mz = 0;
  private cx = new Mass(); private cz = new Mass(); private cy = new Mass();
  private leanX = new Mass(); private leanZ = new Mass();
  private twist = new Mass(); private rein = new Mass(); private haltK = new Mass(); private outK = new Mass(); private counter = new Mass(); private sway = new Mass();
  private spineF = new Mass(); private spineR = new Mass(); private chestF = new Mass(); private chestR = new Mass();
  private headF = new Mass(); private headR = new Mass(); private headY = new Mass(); private headT = new Mass(); private steady = new Mass();
  private armF = [new Mass(), new Mass()]; private armR = [new Mass(), new Mass()];
  private elbow = [new Mass(), new Mass()]; private bent = [new Mass(), new Mass()]; private lift = [new Mass(), new Mass()]; private swingIn = [new Mass(), new Mass()]; private wrist = [new Mass(), new Mass()]; private tuckA = [new Mass(), new Mass()]; private pushA = [new Mass(), new Mass()]; private cornerK = 0; private exitK = 0; private whirlA = [new Mass(), new Mass()]; private lagC = 0; private lagV = 0; private chestLag = 0; private gazeT = new Mass(); private nodB = new Mass(); private counterY = new Mass(); private rest2 = new Mass(); private baseX = new Mass(); private baseZ = new Mass(); private calmA = new Mass(); private growA = new Mass();
  private swingWas = [0, 0]; private swingV = [0, 0];
  private trunkY = 0; private trunkV = 0; private trunkA = 0;
  private contacts: Contacts = { start: [0, 0], len: [0, 0] };
  private down = [true, true];
  private masses: Mass[];
  private arms = 1; private gaze = 1;
  bankK = 1;
  private under = 0; private driveA = [new Mass(), new Mass()]; private elbowIn = [new Mass(), new Mass()]; private launch = 0; private resume = 0;
  private walkTurn = 0;
  private planR = 0; private planF = 0; private tuck = 0;
  private wasMoving = false; private earlyK = 0; private extraK = 1; private recK = 0;
  private since = 9; private asked = 0; private build = new Mass(); private onset = 0;

  constructor(R: Rig, ankle: Vector3[], sole: Quaternion[]) {
    super(R, ankle, sole);
    this.rig = R; this.legs = new Legs(R); this.led = new LedFeet(R);
    this.feetAt = ankle; this.feetQ = sole;
    Object.assign(this.shift.tune, { calmStop: 0.5, linger: 1.5, trail: 0.5, spread: 0.65, skid: 2.1, halt: WEIGHT.halt, corner: T.corner, stepOut: 1, crouch: T.crouch, cutWear: T.cutWear, plant: T.plant, plantAt: T.plantAt, roundOut: 0.24 });
    const P = this.carriage.poise;
    P.leanK = 0; P.leadK = T.leadK; P.dipK = 0; P.hinge = 1; P.flareK = 0;
    this.carriage.strollArms = 0.35; this.carriage.strollWear = 0.6; this.carriage.stance.keepSide = 0.8;
    this.masses = [this.cx, this.cz, this.cy, this.leanX, this.leanZ, this.twist, this.rein, this.haltK, this.outK, this.counter, this.sway, this.spineF, this.spineR, this.chestF, this.chestR, this.headF, this.headR, this.headY, this.headT, this.steady, this.build,
      ...this.armF, ...this.armR, ...this.elbow, ...this.bent, ...this.lift, ...this.swingIn, ...this.wrist, ...this.tuckA, ...this.pushA, this.rest2, this.baseX, this.baseZ, this.calmA, this.growA, this.gazeT, this.nodB, this.counterY, ...this.whirlA, ...this.driveA, ...this.elbowIn];
  }

  private clear() {
    for (const m of this.masses) m.clear();
    this.legs.reset(); this.steps.reset(); this.idle.reset(); this.balance.reset(); this.follow.reset(); this.halt.reset(); this.pendulum.reset(); this.loosen = 0; this.chestLag = 0; this.exitK = 0; this.under = 0; this.launch = 0; this.resume = 0; this.walkTurn = 0; this.bankK = 1;
    this.vx = this.vz = this.ax = this.az = this.mx = this.mz = this.whirl = this.spinAcc = this.speed = this.peak = this.trunkV = this.trunkA = 0;
    this.stepK = this.cornerK = this.turnedOff = this.stopV = 0; this.hushed = false; this.wasOn = false; this.stopT = 9; this.w = this.hold = this.still = this.go = this.calm = this.onset = this.asked = 0; this.since = 9; this.fresh = true; this.swingV[0] = this.swingV[1] = 0;
  }

  override before(a: Animator, ctl: Intent, spare: Rig, data: Float32Array, dt: number, jump: boolean, cut: boolean, x: number, z: number, facing: number, y0: number, turned: number, pace: number, flying: boolean, over?: Overlaid | null) {
    const wide = Math.abs((ctl.speed > 0 ? ctl.turn : 0) - y0);
    this.hearWeave(ctl, facing, dt, jump);
    const W = this.weave;
    if (wide > 2.2) this.about = 1;
    else if (this.about > 0) this.about = wide > 0.6 && ctl.speed > 0 ? Math.max(this.about, ease(0.6, 1.4, wide)) : Math.max(0, this.about - Math.max(dt, 0) * 3);
    const pace0 = ease(1.8, 3.2, Math.max(this.speed, ctl.speed));
    const C = this.carriage, loose = over && (over.aloft || over.landed >= 0) ? 1 : ease(0.1, 0.5, C.gate.chop);
    C.heft = mix(mix(mix(0.5, 0.58, pace0), 0.8, this.about), 1, loose);
    const quick = Math.max(this.about, W);
    C.hardAt = mix(T.turn, T.about, quick);
    C.most = mix(C.hardAt, 20, loose);
    const offTurn = ctl.speed >= 2.4 && this.about < 0.1 ? (this.asked <= 0.5 ? 1 : 1 - ease(0.15, 0.45, this.since)) : 0;
    const wk = ctl.speed > 0.5 && ctl.speed < 2.4 ? (1 - this.about) * (1 - loose) : 0;
    C.hardAt = mix(C.hardAt, 4.2, wk);
    C.most = mix(C.hardAt, 20, loose);
    C.push = mix(mix(mix(T.push, T.aboutPush, quick) * (1 - 0.5 * offTurn), 55, wk), 220, loose);
    this.exitK += ((this.about > 0.5 ? 1 : 0) - this.exitK) * damp(this.about > 0.5 ? 10 : 2.5, Math.max(dt, 0));
    this.bankK = (1 - 0.7 * this.exitK) * (1 - 0.8 * this.walkTurn);
    this.earlyK += (this.about * (1 - loose) - this.earlyK) * damp(12, Math.max(dt, 0));
    C.early = this.earlyK > 0.01 ? 1.2 * this.earlyK : 0;
    this.carriage.stance.grip = mix(1, 1.3, this.about); this.carriage.stance.clear = 0.06 * this.about * mix(0.5, 1, pace0);
    this.carriage.stride = mix(mix(0.35, T.stride, pace0), 0.5, this.about); this.carriage.strideMost = mix(mix(0.4, 0.7, pace0), 0.5, this.about);
    const offK = ctl.speed >= 2.4 ? Math.max(this.turnedOff, 0.8 * (1 - ease(0.3, 0.7, this.since))) : 0;
    this.carriage.stride *= 1 - 0.8 * offK; this.carriage.strideMost *= 1 - 0.7 * offK;
    this.carriage.stride *= 1 - 0.6 * W; this.carriage.strideMost *= 1 - 0.5 * W;
    this.carriage.stance.grip *= 1 - 0.2 * W;
    if (ctl.speed > 0.5 && ctl.speed < 2.4) { this.carriage.stride *= this.about; this.carriage.strideMost *= this.about; }
    this.shift.weave = W;
    this.shift.balanced = true; this.shift.supX = this.balance.supX; this.shift.supZ = this.balance.supZ;
    this.balance.at(0.12, this.end); this.balance.supportAt(0.1, 0.4, this.sup);
    this.shift.braceX = this.end.x + this.sup.x; this.shift.braceZ = this.end.z + this.sup.z;
    this.carriage.stance.reachMost = a.ownClips ? 0.66 : mix(0.5, 0.66, pace0);
    this.carriage.stance.ownGait = a.ownClips;
    const feet = a.gaits?.a.feet;
    if (this.on && !this.yielding && !jump && !flying && a.moving && !this.wasOn && feet && ctl.speed > 0.5 && ctl.speed < 2.4 && Math.abs(ctl.turn) > 0.6 && this.speed < 1) {
      const s = ctl.turn > 0 ? 1 : 0;
      a.phase = (feet.start[s] + feet.len[s] * 0.15) % 1;
    }
    this.wasOn = a.moving;
    const br = this.shift.bracing, g0 = a.gaits;
    if (br >= 0 && g0 && !jump && dt > 0 && this.on) {
      const c0 = mixed(this.contacts, g0.a, g0.b, g0.k), s = 1 - br, S = a.size, face = facing + y0, fc = Math.cos(face), fs = Math.sin(face);
      if (c0) {
        const per = clamp(g0.stride / Math.max(a.speed / a.scale, 1.5), 0.3, 2.5), into = (((a.phase - c0.start[s]) % 1) + 1) % 1, O = this.carriage.stance.at(br);
        this.steps.roll(x, z, this.vx, this.vz, facing, face, wrap(ctl.turn - (face - facing)), ctl.speed, this.carriage.most);
        this.steps.low = 0.06; this.steps.supX = this.balance.supX; this.steps.supZ = this.balance.supZ;
        const w0 = this.steps.wait(s, Math.max(0, (1 - into - this.shift.exitWait) * per), per, clamp(g0.stride * c0.len[s] * 0.5, 0.1, 0.4), c0.len[s] * per,
          x + (O.x * fc + O.z * fs) * S, z + (O.z * fc - O.x * fs) * S, S);
        this.shift.exitWait += (w0 - this.shift.exitWait) * damp(12, dt);
      }
    } else this.shift.exitWait = 0;
    this.led.carry(C, dt, ctl.left > 0);
    if (this.led.on) { C.hardAt = Infinity; C.early = 0; this.shift.balanced = false; }
    const out = super.before(a, ctl, spare, data, dt, jump, cut, x, z, facing, y0, turned, pace, flying, over);
    if (cut && this.joined && offTurn > 0.5 && a.moving && Math.abs(ctl.turn) > 0.8 && this.still > 0.8) this.broke = Math.max(this.broke, 0.28);
    else if (this.broke > 0 && offTurn > 0.5 && a.moving && this.asked > 0.5 && this.asked < 2.4 && this.since < 0.22 && Math.abs(ctl.turn) > 0.8) this.broke = Math.max(this.broke, 0.24);
    if (cut && this.joined && !a.moving && this.halt.k > 0.05) this.broke = Math.max(this.broke, 0.38 + 0.25 * this.halt.k);
    if (cut && this.joined && a.moving && (this.resume > 0 || (ctl.speed > 0.5 && this.asked <= 0.5 && this.speed >= 1))) this.broke = Math.max(this.broke, 0.3);
    ctl.keepRun = this.on && !this.yielding && (this.led.on || (ctl.speed >= 2.4 && (this.about > 0.2 || W > 0.3)));
    if (!jump && dt > 0) {
      const jolt = (cut || this.shift.cut) && this.on ? (a.moving ? 0.45 : 1) : 0;
      this.loosen = Math.max(this.loosen * Math.exp(-4 * dt), jolt);
    }
    this.anim = a;
    const face = facing + out;
    this.facing0 = facing; this.face0 = face;
    this.fc = Math.cos(face); this.fs = Math.sin(face);
    if (jump) { this.lagC = face; this.lagV = 0; }
    else if (dt > 0) {
      const d = wrap(face - this.lagC), goal = clamp(d * 14, -3.2, 3.2);
      this.lagV += clamp(goal - this.lagV, -T.push * dt, T.push * dt);
      this.lagC += this.lagV * dt;
      this.chestLag += (soft(wrap(this.lagC - face), 0.25) * wk - this.chestLag) * damp(20, dt);
    }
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
    this.hushed = this.led.on || (this.hushed && !this.on && this.w > 0);
    if (this.hushed) { this.mx = this.vx; this.mz = this.vz; }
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
    this.balance.solve(x, z, this.vx, this.vz, facing, aim, want, this.peak, this.whirl, T.lean * (1 + 0.3 * this.about + 0.1 * this.cornerK) * free * chop * mix(mix(0.45, 1.2, this.stepK), 1, ease(1.8, 3.2, Math.max(want, this.peak))), t);

    if (want > 0.5 && this.asked <= 0.5 && this.speed < 1) this.since = 0;
    if (want > 0.5 && this.asked <= 0.5 && this.speed >= 1) this.resume = 1;
    else this.resume = want > 0.5 ? Math.max(0, this.resume - t * 2) : 0;
    this.halt.update(want, this.speed, this.peak, t);
    this.asked = want; this.since += t;
    const ahead = want > 0.5 ? Math.max(0, want - this.speed) * (1 - ease(0.8, 1.6, Math.abs(this.turnLeft))) : 0;
    this.build.step(clamp(ahead / Math.max(want, 1.6)) * free * chop, 22, 0.8, t);
    if (this.hushed) { this.cx.clear(); this.cz.clear(); this.build.clear(); this.balance.reset(); this.chestLag = this.stepK = this.cornerK = 0; }
    this.onset = want > 0.5 ? 1 - ease(0.25, 0.75, this.since) : 0;
    this.launch += ((want >= 2.4 && this.about < 0.1 ? (1 - ease(0.2, 0.6, this.since)) * ease(0.2, 0.8, Math.abs(this.turnLeft)) : 0) - this.launch) * damp(20, t);
    if (this.since <= t && Math.abs(this.turnLeft) > 2.2) this.turnedOff = 1;
    else if (want <= 0.5 || this.since > 1) this.turnedOff = 0;
    else this.turnedOff = Math.min(this.turnedOff, 1 - ease(0.7, 1, this.since));
    if (on && this.onset > 0 && a.moving && a.gaits && !this.shift.busy && !a.reverse && want < 2.4) a.phase = (a.phase + t * 0.22 * this.onset) % 1;
    if (on && this.steps.cadence > 1.001 && a.moving && a.gaits && !this.shift.busy && !a.reverse) a.phase = (a.phase + t * (this.steps.cadence - 1) * (Math.min(a.speed, 12) / a.scale) / a.gaits.stride) % 1;
    if (on && W > 0.05 && a.moving && a.gaits && !this.shift.busy && !a.reverse) a.phase = (a.phase + t * 0.9 * W * (1 - ease(1, 3.5, this.speed))) % 1;
    this.still += ((want < 0.3 && this.speed < 0.4 && !a.moving ? 1 : 0) - this.still) * damp(want < 0.3 ? 5 : 12, t);
    this.go += (ease(0.4, 1.6, this.speed) - this.go) * damp(8, t);
    this.idle.update(t, this.speed);
    this.arms += ((a.held || a.layer ? 0 : 1) - this.arms) * damp(10, t);
    this.gaze += ((a.ctl?.target() ? 0 : 1) - this.gaze) * damp(8, t);
    this.calm += ((this.shift.busy ? 1 : 0) - this.calm) * damp(this.shift.busy ? 15 : 5, t);
    return out;
  }

  private hearWeave(ctl: Intent, facing: number, dt: number, jump: boolean) {
    const t = Math.max(dt, 0), aim = facing + ctl.turn;
    if (jump || !this.on || this.yielding) { this.weave = this.weaveOn = 0; this.cutT = 9; this.aimWas = aim; return; }
    if (t <= 0) return;
    this.cutT += t;
    if (ctl.speed >= 2.4) {
      const d = wrap(aim - this.aimWas);
      if (this.idleT < 0.1 && Math.abs(d) > 0.6) {
        if (this.cutT < 0.6 && (d * this.cutWas < 0 || Math.abs(d) > 2.6) && this.peak > 2) this.weaveOn = 1;
        this.cutWas = d; this.cutT = 0;
      }
      this.aimWas = aim; this.idleT = 0;
    } else this.idleT += t;
    if (this.idleT > 0.1 || this.cutT > 0.7) this.weaveOn = 0;
    this.weave += (this.weaveOn - this.weave) * damp(this.weaveOn ? 14 : 4, t);
    if (this.weave < 0.005 && !this.weaveOn) this.weave = 0;
  }

  private right(x: number, z: number) { return x * this.fc - z * this.fs; }
  private ahead(x: number, z: number) { return -(x * this.fs + z * this.fc); }

  override shape(R: Rig, spare: Rig) {
    const shaped = super.shape(R, spare);
    const k = ease(0, 1, this.w);
    if (k <= 0.001) {
      if (!this.fresh) { for (const m of this.masses) m.clear(); this.mx = this.vx; this.mz = this.vz; }
      this.fresh = true; this.follow.reset(); this.pendulum.reset(); return shaped;
    }
    const t = Math.max(this.dt, 0), a = this.anim, S = a.size;
    this.follow.apply(R, t, 0.45 * this.loosen * k * this.arms, 18);
    R.fk();
    const g = a.gaits && a.moving ? a.gaits : null;
    const c = g ? mixed(this.contacts, g.a, g.b, g.k) : null;
    const run = ease(2.2, 4.3, this.speed), fast = ease(4.5, 7.5, this.speed), walk = this.go * (1 - run);
    this.extraK += ((a.ownClips ? 0.4 : 1) - this.extraK) * (this.fresh ? 1 : damp(10, t));
    const extra = this.extraK;
    this.recK += ((g && recorded(g.k < 0.5 ? g.a : g.b) ? 1 : 0) - this.recK) * (this.fresh ? 1 : damp(10, t));
    const rec = this.recK, add = 1 - rec, keep = 1 - rec * (1 - 0.5 * walk);

    const mR = this.right(this.mx - this.vx, this.mz - this.vz), mF = this.ahead(this.mx - this.vx, this.mz - this.vz);
    const Bal = this.balance;
    const offR = this.right(Bal.offX + this.cx.x * 0.5, Bal.offZ + this.cz.x * 0.5) / S, offF = this.ahead(Bal.offX + this.cx.x * 0.5, Bal.offZ + this.cz.x * 0.5) / S;

    if (c && t > 0) for (let s = 0; s < 2; s++) {
      const d = bearing(c, s, a.phase);
      if (d && !this.down[s] && !this.shift.busy) this.cy.v -= 0.15 * this.go;
      this.down[s] = d;
    }
    const moving = !!g;
    if (this.wasMoving && !moving && t > 0) {
      this.cy.v -= 0.1 + 0.02 * this.peak;
      this.idle.settle();
      for (let s = 0; s < 2; s++) this.armF[s].v += clamp(this.swingV[s] * 0.25, -1.5, 1.5);
    }
    this.wasMoving = moving;
    const brake = clamp(mF / 4) * ease(1.2, 5, this.peak);
    const sink = this.cy.step(-Bal.sink * mix(0.4, 1.3, ease(1.8, 3.5, this.peak)) * (this.asked > 0.5 ? (1 - 0.6 * this.resume) * (1 - 0.5 * this.cornerK) : 0.3) - 0.008 * fast, 20, 0.9, t);
    const hip = R.at[HIPS], top = R.at[HEAD];
    const Sf = this.carriage.stance;
    Bal.feel(c ? Sf.at(1).z - Sf.at(0).z : 0, hip.y, this.asked < 0.5 ? mF : 0, t, this.fresh || this.hushed);
    const hadR = (top.x - hip.x) / 0.66, hadF = (hip.z - top.z - 0.08) / 0.66;
    let lr = this.right(Bal.leanX, Bal.leanZ), lf = this.ahead(Bal.leanX, Bal.leanZ);
    const fold = this.haltK.step(0.3 * ease(5, 22, Bal.brake) * ease(1.8, 3.5, this.peak) * (this.asked > 0.5 ? 1 : 0.9), 20, 1, t);
    lf += fold + Math.max(0, -lf) * Math.max(ease(5, 15, Bal.brake), this.asked < 0.5 ? 0.8 : 0) * ease(1.8, 3.5, this.peak);
    const driveOut = this.outK.step(ease(3, 10, Math.hypot(Bal.pushX, Bal.pushZ)) * ease(2.4, 4.3, this.asked), 12, 1, t);
    lf += 0.12 * driveOut * (1 - run * 0.5) + 0.08 * this.launch;
    lf += ((0.08 * run + 0.05 * fast) * extra + 0.07 * walk) * add + 0.04 * this.build.x * walk;
    lr *= 1 - 0.35 * this.exitK;
    lr = spare1(lr, hadR, 0.3 + 0.04 * this.about + 0.08 * this.cornerK); lf = spare1(lf, hadF, lf > 0 ? 0.45 - 0.08 * this.exitK : 0.22);
    lr = this.leanX.step(lr * k, T.leanRate, 0.9, t); lf = this.leanZ.step(lf * k, T.leanRate, 0.9, t);
    lf += this.halt.carry(hadF + lf, t) * k;
    const B = this.build.x;

    const sup = Bal.supportAt(0.15, T.lean * (1 - this.blocked) * mix(0.45, 1, ease(1.8, 3.2, Math.max(this.asked, this.peak))), this.sup);
    const free2 = this.hushed ? 0 : (1 - this.calm) * (1 - this.about);
    this.planR = soft(this.right(sup.x, sup.z) / S * 0.6, 0.08) * free2;
    this.planF = clamp(soft(this.ahead(sup.x, sup.z) / S * 0.3, 0.05), -0.02, 0.04) * free2;
    this.tuck = Math.max( 0.15 * fast, 0.25 * this.onset * (1 - run) * (1 - ease(0.3, 1, Math.abs(this.turnLeft)))) * (1 - this.calm);

    const I = this.idle, st = this.still * k, left = 1 - (linkOf(a)?.own ?? 0);
    this.tapedK += ((isRecorded(a.cur) ? 1 - left : 0) - this.tapedK) * (this.fresh ? 1 : damp(8, t));
    const sa = st * (1 - this.tapedK);
    const wt = I.weight * st * left;
    const bear = c ? (this.down[0] ? -1 : 0) + (this.down[1] ? 1 : 0) : 0;
    const over = this.sway.step(bear * mix(0.036, 0.008, run) * this.go * (1 - this.calm) * keep, 12, 0.8, t) * k;
    const own = (R.at[HIPS].x - (R.at[foot(0)].x + R.at[foot(1)].x) / 2) * st * left;
    const Sb = this.carriage.stance, h0 = Sb.held(0), h1 = Sb.held(1);
    let bx = 0, bz = 0;
    if ((h0 || h1) && c) {
      const n2 = (h0 ? 1 : 0) + (h1 ? 1 : 0);
      const mx2 = ((h0 ? Sb.at(0).x + 0.09 : 0) + (h1 ? Sb.at(1).x - 0.09 : 0)) / n2, mz2 = ((h0 ? Sb.at(0).z : 0) + (h1 ? Sb.at(1).z : 0)) / n2;
      const sx2 = this.right(Bal.supX, Bal.supZ) / S, sz2 = -this.ahead(Bal.supX, Bal.supZ) / S;
      const w2 = this.go * (1 - this.calm) * k * Math.max(this.stepK, this.carriage.hot);
      bx = clamp((mx2 - sx2) * 0.25, -0.05, 0.05) * w2; bz = clamp((mz2 - sz2) * 0.08, -0.03, 0.03) * w2;
    }
    this.walkTurn += ((this.asked > 0.5 && this.asked < 2.4 && c ? this.stepK * (1 - this.about) : 0) - this.walkTurn) * damp(10, t);
    bx *= 1 - 0.6 * this.walkTurn;
    R.root.x += this.baseX.step(bx, 10, 1, t); R.root.z += this.baseZ.step(bz, 10, 1, t);
    R.root.x += (offR * k + lr * 0.15) * (1 - 0.5 * this.cornerK) * (1 - 0.7 * this.walkTurn) + over * (1 - 0.5 * this.walkTurn) + wt * 0.07 - own * (a.ownClips ? 0.2 : 0.6) + I.sway(1) * 0.008 * st * left;
    R.root.z -= offF * k + lf * 0.2 + Bal.over / S * k + I.sway(0.7) * 0.008 * st;
    R.root.y += clamp(sink, -0.1, 0.02) * k - Math.abs(wt) * 0.005;

    const stride = c ? clamp((R.at[foot(1)].z - R.at[foot(0)].z) / 0.6, -1, 1) : 0;
    const tw = this.counter.step(-stride * mix(0.1, 0.08, run) * this.go * (1 - this.calm) * (1 - mix(0.4, 0.7, run) * this.carriage.hot) * mix(extra, 0.4, walk) * keep, 18, 0.8, t) * k;
    const cy2 = this.counterY.step(soft(Bal.legY * 0.008, 0.04) * this.go * (1 - this.calm) * (1 - this.carriage.hot) * keep, 14, 0.7, t) * k;
    const spinLag = this.twist.step(soft(-this.spinAcc * 0.0014, 0.12), 10, 0.7, t) * k;

    tip(R, HIPS, lr * (0.2 + 0.1 * this.about) - wt * 0.09 - over * 1.5, lf * 0.5);
    const calmT = walk * (1 - this.calm) * k * add;
    if (calmT > 0.01) {
      R.fk(CHEST);
      const l0 = R.at[upper(0)], r0 = R.at[upper(1)], cy0 = Math.atan2(-(r0.z - l0.z), r0.x - l0.x);
      yaw(R, SPINE, -cy0 * 0.15 * calmT); yaw(R, CHEST, -cy0 * 0.15 * calmT);
    }
    yaw(R, HIPS, tw);
    yaw(R, SPINE, -tw * 1.3 + spinLag * 0.4 + wt * 0.02);
    yaw(R, CHEST, -tw * 1.3 + cy2 + spinLag * 0.6 + wt * 0.03);

    const inertiaF = soft(mF * 0.04, 0.12) * k * (mF > 0 ? 1 - 0.7 * this.carriage.hot : 0.3), inertiaR = soft(mR * 0.03, 0.1) * k * (1 - 0.7 * this.carriage.hot);
    const sF = this.spineF.step(lf + inertiaF, 16, 0.6, t), sR = this.spineR.step(lr + inertiaR, 16 + 14 * Math.max(this.about, this.cornerK), 0.6 + 0.3 * Math.max(this.about, this.cornerK), t);
    const cF = this.chestF.step(sF, 13, 0.6, t), cR = this.chestR.step(sR, 13 + 12 * Math.max(this.about, 0.6 * this.cornerK), 0.6 + 0.3 * Math.max(this.about, this.cornerK), t);

    const hy = R.at[CHEST].y;
    if (this.fresh) { this.trunkY = hy; this.trunkV = this.trunkA = 0; }
    else if (t > 0) {
      const nv = clamp((hy - this.trunkY) / t, -3, 3);
      this.trunkA += (clamp((nv - this.trunkV) / t, -30, 30) - this.trunkA) * damp(12, t);
      this.trunkV = nv; this.trunkY = hy;
    }

    R.fk(CHEST);
    const sl = R.at[upper(0)], sr = R.at[upper(1)];
    const lead = clamp(Math.atan2(-(sr.z - sl.z), sr.x - sl.x), -1.2, 1.2);
    const reinK = this.rein.step(Math.max(ease(0.02, 0.4, Math.abs(this.turnLeft)), this.carriage.hot) * k, 25, 1, t);
    const rein = (lead - T.lead * Math.tanh(lead / T.lead)) * reinK - this.chestLag * k;
    yaw(R, SPINE, -rein * 0.5); yaw(R, CHEST, -rein * 0.5);

    const load = this.nodB.step(soft(-Bal.rise * 0.06, 0.05) * this.go * (1 - this.calm) * (1 + 0.5 * walk) * keep, 14, 0.6, t) * k;
    tip(R, SPINE, sR * (0.55 + 0.15 * this.cornerK) + wt * 0.06 + over * 0.8, sF * 0.3 + Bal.over * 1.5 * k + load * 0.5);
    tip(R, CHEST, cR * (0.5 + 0.15 * this.cornerK) + wt * 0.05 + over * 0.7, cF * 0.25 + Bal.over * k + load * 0.5);

    const br = I.breath * (0.034 + 0.05 * I.effort) * k * (1 - 0.7 * run);
    addBend(R, CHEST, -br);
    breathe(a, I.breath, I.effort, k);
    for (let s = 0; s < 2; s++) {
      R.local[clav(s)].multiply(q.setFromAxisAngle(Z, sx(s) * (br * 1.1 + I.shrug * 0.05 * st * this.arms * left)));
      R.local[clav(s)].multiply(q.setFromAxisAngle(Y, sx(s) * I.roll * 0.05 * st * this.arms * left));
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
    const into = this.gazeT.step(soft(this.turnLeft * 0.25, 0.3) * (1 - 0.6 * this.about) * this.gaze, 14, 1, t) * k;
    const look = this.headT.step(I.glance * 0.5 * st * this.gaze + tw * 0.9 - cy2 - spinLag * 0.6 + into, 12, 0.7, t);
    glance(a, I.aim * 0.5 * st * this.gaze, I.glance * 0.5 * st * this.gaze, st * this.gaze);
    tip(R, NECK, roll * 0.4, nod * 0.4); yaw(R, NECK, look * 0.4);
    tip(R, HEAD, roll * 0.6, nod * 0.6); yaw(R, HEAD, look * 0.6);

    const ar = this.arms * k;
    const settleArms = this.rest2.step(this.asked < 0.5 && this.shift.kind === 'stop' ? 1 - ease(1.5, 4, this.speed) : 0, 7, 1, t);
    if (this.asked >= 0.5) { this.stopT = 0; this.stopV = this.peak; } else this.stopT += t;
    const easeWalk = this.calmA.step(this.asked < 0.5 ? 0.8 * (1 - ease(2, 3, this.stopV)) * (1 - ease(0.5, 1.1, this.stopT)) : 0, 10, 1, t);
    const grow = this.growA.step(this.asked > 0.5 ? mix(0.5, 1, ease(0.1, 0.8, this.since)) : 1, this.asked > 0.5 && this.since < 0.1 ? 30 : 8, 1, t);
    for (let s = 0; s < 2; s++) {
      const U = upper(s), F = fore(s), H = hand(s);
      v.subVectors(R.at[F], R.at[U]).normalize();
      if (this.chestLag) v.applyAxisAngle(Y, -this.chestLag * k);
      const sw = Math.atan2(-v.z, -v.y);
      if (this.fresh) this.swingWas[s] = sw;
      else if (t > 0) { this.swingV[s] += (clamp(wrap(sw - this.swingWas[s]) / t, -20, 20) - this.swingV[s]) * damp(20, t); this.swingWas[s] = sw; }
      if (ar <= 0.01) continue;

      const wF = this.ahead(Bal.momX, Bal.momZ), wR = this.right(Bal.momX, Bal.momZ);
      const fF = this.armF[s].step(soft(mF * 0.03 - lf * 0.4 - wF * 0.05, 0.12) * (this.asked > 0.5 ? 1 : 0.5), 12 + s * 0.8, 0.6, t);
      const fR = this.armR[s].step(soft(mR * 0.04 - lr * 0.3 - wR * 0.04, 0.12) * mix(0.5, 1, run), 7.5, 0.5, t);
      const idleSway = I.sway(1.3 + s * 0.4) * 0.035 * sa;
      const pump = ((Math.min(sw, 0.15) * 0.12 - Math.max(0, sw - 0.15) * 0.35) * fast + (sw - 0.15) * mix(0.45, 0.2, this.onset) * walk * grow) * (1 - this.calm) * extra * add - (sw - 0.1) * 0.5 * (1 - grow) * walk - Math.max(0, sw - 0.05) * 1.0 * easeWalk;
      const St4 = this.carriage.stance;
      const lead = c ? clamp((St4.at(s).z - St4.at(1 - s).z) / 0.5, -1, 1) : 0;
      const goal = 0.1 + lead * 0.3;
      const drive = this.swingIn[s].step(clamp((goal - sw) * 0.6, -0.25, 0.3) * Math.max(this.onset, B * 0.8 * (1 - run)) * (1 - this.calm) * mix(0.5, 1, ease(1.8, 3.2, this.asked)), 20, 0.8, t);
      const effort = Math.max(run, ease(2.4, 4.3, this.asked) * Math.max(this.about, this.calm, B));
      const hold = this.lift[s].step((0.18 * mix(0.4, 0.7, run) + Math.max(0, -sw) * mix(0.3, 0.15, run)) * effort * add, 16, 1, t);
      const pushA = this.pushA[s].step(ease(4, 14, Math.hypot(Bal.pushX, Bal.pushZ)) * ease(2.4, 4.3, this.asked) * (1 - ease(5, 15, Bal.brake) * (1 - 0.6 * this.about)) * (0.05 + 0.08 * this.about + lead * (0.2 + 0.25 * this.about)), 14, 0.8, t);
      const spinA = this.whirlA[s].step(soft(Bal.momY * 0.03, 0.12) * sx(s) * this.go * (1 - 0.5 * this.about) * mix(0.4, 1, run), 10, 0.6, t);
      const driveA = this.driveA[s].step(lead * 0.1 * run * (1 - this.calm) * (1 - 0.5 * this.carriage.hot) * add, 16, 0.8, t);
      const onA = this.halt.swing * (s ? 0.8 : 1) + Math.max(0, cF) * 0.6 * this.halt.k * ease(0.1, 0.4, this.stopT);
      about(R, U, 1, 0, 0, (fF + idleSway + pump + hold + drive + pushA + spinA + driveA + onA) * ar);
      const cl = this.chestLag * k;
      const outA = ((R.at[H].x - R.at[U].x) * Math.cos(cl) - (R.at[H].z - R.at[U].z) * Math.sin(cl)) * sx(s);
      const close = this.tuckA[s].step(clamp((outA - mix(mix(0.07, 0.03, this.asked > 0.5 ? (1 - ease(0.5, 1.1, this.since)) * (1 - run) : 0), 0.05, easeWalk)) * 2.2, 0, 0.22) * Math.max(walk * add, this.onset * (1 - run), this.stepK, easeWalk), 14, 1, t);
      const flare = this.elbowIn[s].step(clamp(((R.at[F].x - R.at[U].x) * sx(s) - 0.08) * 2, 0, 0.15) * Math.max(this.about, this.cornerK, this.launch) * ease(1.5, 3, this.peak), 14, 1, t);
      about(R, U, 0, 0, 1, sx(s) * (clamp(fR * sx(s), -0.04, 0.22) * ar + br * 0.3 - 0.06 * sa * ar - close * ar - flare * ar));
      const bendNow = R.at[U].distanceTo(R.at[H]);
      const reachA = R.len(U, F) + R.len(F, H);
      const open = ease(0.62, 0.8, bendNow / reachA);
      const keepBent = this.bent[s].step(open * 0.5 * Math.max(effort, this.asked > 0.5 ? ease(2.2, 4.3, this.peak) * this.calm : 0) * mix(0.5, 1, Math.max(run, this.about)), 20, 1, t);
      R.local[F].multiply(q.setFromAxisAngle(X, keepBent * (1 - rec * (1 - this.calm)) * ar));
      const el = this.elbow[s].step(soft(-this.swingV[s] * 0.02 + Math.max(0, fF) * 0.4 + Math.max(0, sw) * 0.25 * walk + 0.08 * fast + (0.05 + 0.04 * I.sway(0.9 + s)) * sa, 0.22), 13, 0.45, t);
      const sprintEl = -0.16 * fast * ease(0.1, 0.55, sw) * (1 - this.calm);
      R.local[F].multiply(q.setFromAxisAngle(X, (el * mix(1, 0.2, rec) + sprintEl + Math.max(0, this.halt.swing) * 0.8) * ar));
      R.fk1(F);
      const lower = Math.max(settleArms, easeWalk);
      if (lower > 0.01) {
        R.fk1(H);
        const ahead2 = clamp((R.at[F].z - R.at[H].z) / R.len(F, H) - 0.3, 0, 1);
        about(R, F, 1, 0, 0, -0.9 * ahead2 * lower * ar);
      }
      const wr = this.wrist[s].step(soft((-this.swingV[s] * 0.02 + el * 0.6 + walk * 0.02) * mix(1, 0.4, rec), 0.25), 11, 0.4, t);
      R.local[H].multiply(q.setFromAxisAngle(X, wr * ar));
      R.fk1(H); R.fk1(H + 1);
    }
    const walking = this.asked > 0.5 ? (this.asked < 2.4 ? 1 - ease(2.2, 3.2, this.speed) : (1 - ease(1.8, 3.0, this.speed)) * ease(0.5, 1.2, this.speed) * ease(0.2, 0.5, this.since)) : (1 - ease(2, 3, this.stopV)) * (1 - ease(0.3, 0.9, this.stopT));
    const armK = walking * (1 - this.calm) * (a.reverse ? 0 : 1) * ar * add;
    const reachA2 = ease(0.1, 1.4, Math.max(this.speed, this.asked * 0.7)) * mix(0.75, 1, ease(0, 0.5, this.since)) * (1 - 0.1 * this.stepK);
    this.pendulum.apply(R, t, a.phase, c ? c.start[0] : 0, !!c, armK, reachA2, soft(mF * 0.03, 0.1), soft(mR * 0.02, 0.06), this.chestLag * k * 0.5);
    R.fk();
    this.fresh = false;
    return true;
  }

  override update(dt: number, ball: Vector3[], c: Contacts | null, phase: number, stride: number, speed: number, moved: number, braking: boolean, stand: boolean, up0: boolean, up1: boolean) {
    const k = ease(0, 1, this.w), live = k > 0.001 && this.on && !this.yielding;
    const side2 = this.right(this.vx, this.vz);
    const exit2 = this.asked >= 2.4 ? this.exitK * ease(0.1, 0.6, Math.abs(this.turnLeft)) : 0;
    const under = live && c && !this.shift.busy ? (clamp(this.rig.at[HIPS].x, -0.12, 0.12) * 0.7 * Math.max(this.cornerK, this.launch) * (1 - this.about) + clamp(side2 * 0.05, -0.1, 0.1) * exit2) * k : 0;
    this.under += (under - this.under) * damp(12, Math.max(dt, 0));
    if (Math.abs(this.under) > 1e-4) for (let s = 0; s < 2; s++) { ball[s].x += this.under; this.feetAt[s].x += this.under; }
    this.planSteps(live && !this.led.on ? c : null, phase, stride, speed, dt);
    const lvl = this.anim.gaits ? clamp(stride / this.anim.gaits.stride * 4 - 3) : 1;
    if (live) this.legs.plan(this.feetAt, ball, c, phase, this.anim.reverse, this.planR * lvl, -this.planF * lvl, this.tuck * lvl, (0.04 * this.about + T.wide * ease(0.2, 1, Math.abs(this.turnLeft))) * (this.asked >= 2.4 ? (1 - this.turnedOff) * ease(0.3, 0.7, this.since) : 0) * (1 - this.weave), dt, k);
    else this.legs.unplan(this.feetAt, ball, dt);
    const foldK = live && c && !this.shift.busy && !this.anim.reverse ? ease(4.5, 7, this.speed) * (1 - this.calm) * (1 - this.about) * k : 0;
    this.legs.soften += (foldK - this.legs.soften) * damp(8, Math.max(dt, 0));
    this.legs.extend = this.recK;
    this.carriage.stance.liftEarly = 0.25 * this.legs.soften;
    for (let s = 0; s < 2; s++) {
      let swing = 0;
      if (c && !this.shift.busy && !this.carriage.stance.held(s)) {
        const into = (((phase - c.start[s]) % 1) + 1) % 1;
        const off = c.len[s] * (1 - 0.25 * this.legs.soften);
        swing = (into - off) / Math.max(1e-3, 1 - off);
      }
      this.legs.fold(s, this.feetAt[s], ball[s], swing, foldK, dt);
    }
    if (!c && stand) this.led.see(this.feetAt, ball, this.feetQ);
    super.update(dt, ball, c, phase, stride, speed, moved, braking, stand, up0, up1);
    this.led.idle(linkOf(this.anim)?.feet, this.rig, this.feetAt, this.feetQ, this);
    this.led.step(this.rig, this.carriage.stance, this.feetAt, ball, this.feetQ, this.x, this.z, this.face, this.S, dt, this.on && !c);
    if (live && !this.shift.busy) {
      const S = this.carriage.stance, wt = this.idle.weight * this.still * k * (1 - (linkOf(this.anim)?.own ?? 0));
      for (let s = 0; s < 2; s++) this.legs.heel(this.rig, s, this.feetAt[s], this.feetQ[s], S.held(s) && !!c, c ? 0 : Math.max(0, -sx(s) * wt) * 0.06, dt);
    }
  }

  private planSteps(c: Contacts | null, phase: number, stride: number, speed: number, dt: number) {
    const St = this.carriage.stance;
    const walking = !!c && !this.shift.busy && !this.anim.reverse && this.asked > 0.5 && this.asked < 2.4 && this.speed < 2.6;
    const corner = this.asked >= 2.4 && this.about < 0.1 ? ease(0.2, 0.7, Math.abs(this.turnLeft)) * ease(2.5, 3.5, this.speed) : 0;
    const exiting = this.asked >= 2.4 ? Math.max(this.exitK * ease(0.1, 0.5, Math.abs(this.turnLeft)), this.resume * ease(0.1, 0.5, Math.abs(this.turnLeft))) : 0;
    const setting = !!c && !this.shift.busy && !this.anim.reverse && this.asked >= 2.4 && (this.turnedOff > 0 || this.weave > 0.05 || corner > 0 || exiting > 0.05);
    const want = walking ? ease(0.15, 0.6, Math.abs(this.turnLeft)) : setting ? Math.max(this.turnedOff, this.weave, corner, exiting) : 0;
    this.cornerK += (corner - this.cornerK) * damp(corner > this.cornerK ? 20 : 5, Math.max(dt, 0));
    this.stepK += (want - this.stepK) * damp(want > this.stepK ? 20 : 3, Math.max(dt, 0));
    St.steer = c && this.stepK > 0.01 ? this.stepK : 0;
    St.steerMost = 0.12; St.steerIn = 0.1;
    this.steps.low = this.asked >= 2.4 ? 0.06 : 0.07;
    const defer = walking && this.about < 0.1 ? ease(0.5, 0.8, Math.abs(this.turnLeft)) : 0;
    St.defer[0] = St.defer[1] = 0;
    St.quick = this.steps.cadence;
    if (!c || !St.steer) { this.steps.relax(Math.max(dt, 0)); St.along[0] = St.along[1] = 0; return; }
    const S = this.anim.size, per = clamp(stride / Math.max(speed / this.anim.scale, 0.6), 0.3, 2.5);
    this.steps.roll(this.px, this.pz, this.vx, this.vz, this.facing0, this.face0, wrap(this.turnLeft), this.asked, this.carriage.most);
    this.steps.supX = this.balance.supX; this.steps.supZ = this.balance.supZ;
    const i0 = (((phase - c.start[0]) % 1) + 1) % 1, i1 = (((phase - c.start[1]) % 1) + 1) % 1, nx = i0 > i1 ? 0 : 1;
    const O0 = St.at(1 - nx);
    if (!walking) this.steps.rhythm(nx, (1 - (nx ? i1 : i0)) * per, per * 0.5, clamp(stride * c.len[nx] * 0.5, 0.1, 0.4), c.len[nx] * per,
      this.px + (O0.x * this.fc + O0.z * this.fs) * S, this.pz + (O0.z * this.fc - O0.x * this.fs) * S, S, want, Math.max(dt, 0)); else this.steps.relax(Math.max(dt, 0));
    const p2 = per / this.steps.cadence;
    for (let s = 0; s < 2; s++) {
      const into = (((phase - c.start[s]) % 1) + 1) % 1, fix = St.fixing(s);
      if (into < c.len[s] && fix < 0) continue;
      const t = fix >= 0 ? fix : (1 - into) * p2, o = St.at(1 - s);
      const ahead = fix >= 0 ? 0.1 : clamp(stride * c.len[s] * 0.5, 0.1, 0.4);
      const ox = this.px + (o.x * this.fc + o.z * this.fs) * S, oz = this.pz + (o.z * this.fc - o.x * this.fs) * S;
      St.across[s] = this.steps.plan(s, t, p2 * 0.5, ahead, c.len[s] * p2, ox, oz, S);
      St.along[s] = fix >= 0 || walking ? 0 : this.steps.along;
      if (walking && this.about < 0.1) {
        const a0 = this.steps.drift(t, S, this.end).x, a1 = this.steps.drift(t + 0.12, S, this.end).x;
        St.across[s] = sx(s) * clamp(mix(St.across[s] * sx(s), 0.09 + (a1 - a0) * 0.7 * sx(s), 0.5), 0.05, 0.16);
        St.defer[s] = (a1 - a0) * sx(s) > 0.02 ? defer : 0;
      }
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
