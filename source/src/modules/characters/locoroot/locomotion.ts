import { Quaternion, Vector3 } from 'three/webgpu';
import { StepOff } from '../animseat/stepoff.ts';
import { haltsCold } from '../animcarin/halt.ts';
import type { Animator } from '../motion.ts';
import { WORLD } from '../motionfx/controls.ts';
import { Footing, type Contacts } from '../motionfx/footing.ts';
import { SIDES } from '../motionfx/pose.ts';
import { toe, type Rig } from '../rig.ts';
import { Carriage } from './carriage.ts';
import type { Intent, Overlaid } from './intent.ts';
import { Shift } from './shift.ts';
import { SetOff } from '../animplayer/setoff.ts';

const AFOOT = /^(idle|gait)/;
const spots = [new Vector3(), new Vector3()], was = [new Vector3(), new Vector3()], soles = [new Quaternion(), new Quaternion()];

export class Locomotion extends Footing {
  readonly shift: Shift;
  readonly carriage: Carriage;
  private R: Rig;
  private ankle: Vector3[]; private sole: Quaternion[];
  private a!: Animator;
  private table!: Float32Array;
  private setOff = new SetOff();
  private t = 0; protected broke = 0; private afoot = false; private placed = false;
  yielding = false; private loose = false;
  private astray = 0;
  joined = false;
  private stepOff = new StepOff();

  constructor(R: Rig, ankle: Vector3[], sole: Quaternion[]) {
    super();
    this.R = R; this.ankle = ankle; this.sole = sole;
    this.shift = new Shift(R); this.carriage = new Carriage(R);
  }

  get on() { return this.carriage.on; }
  override get engaged() { return !this.loose && super.engaged; }

  before(a: Animator, ctl: Intent, spare: Rig, data: Float32Array, dt: number, jump: boolean, cut: boolean, x: number, z: number, facing: number, yaw: number, turned: number, pace: number, flying: boolean, over?: Overlaid | null) {
    const C = this.carriage, sh = this.shift, afoot = AFOOT.test(a.cur.clip.name), calm = (this.yielding = !!over && (over.aloft || over.landed >= 0));
    this.a = a; this.table = data; this.t = jump ? -1 : dt; this.broke = 0; this.joined = false;
    this.loose = !!over?.aloft && (over.airborne || !a.moving);
    if (jump) { sh.reset(); C.reset(); this.astray = 0; this.setOff.forget(); }
    else {
      const on = !flying && !WORLD.scripted && ctl.left > 0 && afoot;
      const cold = haltsCold(C.on, a.moving);
      C.follow(ctl, sh, facing, yaw, turned, dt, pace, on, calm);
      if (on) yaw = C.lag;
      const brokeIn = calm && sh.busy && !this.astray;
      this.astray = brokeIn ? 0.3 : Math.max(0, this.astray - Math.max(dt, 0));
      if (on && !calm && this.setOff.ready(pace)) sh.rearm();
      sh.sense(a, ctl, spare, data, dt, x, z, facing + yaw, turned, on && !calm, C.turned, on ? C.lag : 0, on ? C.gate : null);
      C.heard(a, ctl, dt, pace);
      if (on && cut && this.afoot && !this.loose && !cold) { this.broke = Math.max(a.cutDur, 0.14); this.joined = true; }
      else if (on && (!cut || this.afoot) && (sh.cut || brokeIn)) this.broke = 0.14;
      else if (on && cut && dt > 0 && a.gaits && a.moving) this.start(true);
    }
    this.afoot = afoot; this.stepOff.see(a.cur.clip.name, dt);
    ctl.brace = calm ? 0 : sh.brace;
    return yaw;
  }

  shape(R: Rig, spare: Rig) {
    const a = this.a, dt = Math.max(this.t, 0), arms = a.held || a.layer ? 0 : 1;
    const shaped = this.shift.shape(R, spare, this.table, dt, arms);
    const over = this.carriage.over(a, R, spare, dt, arms);
    this.carriage.join(R, this.broke > 0, this.broke, dt);
    return shaped || over;
  }

  private lend(keep0: boolean, keep1: boolean) {
    for (const s of SIDES) {
      const l = this.L[s], p = spots[s];
      l.ox = l.oz = l.oy = l.oyaw = l.lift = 0; l.spent = false; l.step = 1;
      l.sx = l.wx = this.wx(p); l.sz = l.wz = this.wz(p); l.sy = p.y; l.syaw = l.yaw = this.face; l.on = s ? keep1 : keep0;
    }
    this.grip = this.pace = 1; this.settle = 1.5;
    this.active = this.placed = true;
  }

  override carry(ball: Vector3[]) {
    if (this.on && !this.loose) this.joined = true;
    else super.carry(ball);
  }

  override off(ball: Vector3[]) {
    this.setOff.forget(); this.carriage.stance.reset(); this.shift.lose(); this.placed = false;
    super.off(ball);
  }

  override update(dt: number, ball: Vector3[], c: Contacts | null, phase: number, stride: number, speed: number, moved: number, braking: boolean, stand: boolean, up0: boolean, up1: boolean) {
    const C = this.carriage, S = C.stance, sh = this.shift, R = this.R, t = this.t, { x, z, face, ankle, sole, placed } = this;
    this.placed = false;
    if (this.loose || (this.yielding && !c && !stand && this.a.moving)) {
      if (placed && this.astray > 0) super.carry(ball);
      S.letGo(); sh.lose(); this.setOff.forget();
      super.update(dt, ball, c, phase, stride, speed, moved, braking, stand, up0, up1);
    } else if (!C.on) {
      const eased = S.release(ankle, t);
      super.update(dt, ball, c, phase, stride, speed, moved, braking, stand, up0, up1);
      if (eased) this.active = true;
      for (const s of SIDES) {
        const l = this.L[s], b = ball[s];
        spots[s].set(b.x + (l.ox * this.cs - l.oz * this.sn) / this.S, b.y + l.oy + l.lift, b.z + (l.ox * this.sn + l.oz * this.cs) / this.S);
      }
      sh.see(R, spots, sole, x, z, face, this.S, t); this.setOff.note(sole, spots, face, !this.afoot && !this.yielding && !this.a.clock);
    } else if (this.takeOver()) {
      const off = this.stepOff.take();
      if (S.lost && (this.joined || off) && this.engaged) {
        for (const s of SIDES) {
          const l = this.L[s], dx = (l.sx - x) / this.S, dz = (l.sz - z) / this.S;
          was[s].set(dx * this.cs - dz * this.sn, Math.max(l.sy, R.rest[toe(s)].y * 0.75), dx * this.sn + dz * this.cs);
          this.setOff.carry(s, sole[s], face, soles[s]);
        }
        S.see(was, soles, this.L[0].on, this.L[1].on, x, z, face, this.S, -1);
      }
      this.setOff.forget();
      S.update(R, ankle, ball, sole, c, phase, this.a.reverse, c ? stride / Math.max(speed / this.a.scale, 0.6) : 1, dt, x, z, face, this.S, this.joined, C.lead, Math.max(C.hot, sh.carving ? 1 : 0));
      for (const s of SIDES) spots[s].copy(S.at(s));
      sh.see(R, spots, sole, x, z, face, this.S, t);
      this.lend(S.held(0), S.held(1));
    } else {
      this.setOff.forget();
      if (this.joined) sh.rebase();
      sh.plant(R, ankle, ball, sole, t, x, z, face, this.S);
      for (const s of SIDES) sh.spot(s, spots[s]);
      this.lend(!sh.busy && sh.keeps(0), !sh.busy && sh.keeps(1));
      S.see(spots, sole, sh.keeps(0) || sh.planted(0), sh.keeps(1) || sh.planted(1), x, z, face, this.S, t);
    }
  }
  private takeOver() {
    if (this.shift.busy) this.carriage.stance.sunk(this.shift.yield());
    return !this.shift.busy;
  }

  override apply(s: number, ankle: Vector3, ball: Vector3) { return this.placed ? 0 : super.apply(s, ankle, ball); }
}
