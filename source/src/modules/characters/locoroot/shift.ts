import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { Baked } from '../anims.ts';
import type { Animator } from '../motion.ts';
import { CHEST, HEAD, HIPS, NB, NECK, SPINE, type Rig, clav, foot, fore, shin, sx, thigh, toe, upper } from '../rig.ts';
import { turnBy } from '../motionfx/additive.ts';
import { bearing, mixed, type Contacts } from '../motionfx/footing.ts';
import { SIDES, addBend, bump, clamp, damp, ease, mix, wrap } from '../motionfx/pose.ts';
import type { Gate } from './gate.ts';
import type { Intent } from './intent.ts';
import { Onset } from '../gameplay/onset.ts';
import { Library, type Choice } from './library.ts';
import { untwist, type Poise } from './poise.ts';
import { around, flipUpper, sample, wear, type Take } from './take.ts';

export type ShiftKind = 'start' | 'stop' | 'pivot';

const X = new Vector3(1, 0, 0), UP = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const q = new Quaternion(), q2 = new Quaternion(), e = new Euler();
const v = new Vector3(), at = new Vector3(), aim = new Vector3(), reach = new Vector3(), side = new Vector3(), pole = new Vector3();
const upperLeg = new Vector3(), lowerLeg = new Vector3(), front = new Vector3();

const CLEAR = 0.1;
const swell = (t: number, a: number, b: number, c: number) => (t < a ? 1 - (1 - clamp(t / a)) ** 1.6 : 1 - ease(b, c, t));
const gather = (t: number, a: number, b: number, c: number) => (t < a ? 0.3 * clamp(t / a) + 0.7 * ease(0, a, t) : 1 - ease(b, c, t));
const heft = (speed: number) => clamp((speed - 4.3) / 3.2);
const size = (speed: number) => 0.6 + 0.4 * clamp((speed - 2.4) / 1.9);

function toeAt(rig: Rig, data: Float32Array, c: Baked, u: number, s: number, out: Vector3) {
  const b = toe(s), o = ((c.start + Math.round((((u % 1) + 1) % 1) * c.frames)) * NB + b) * 8;
  out.copy(rig.rest[b]).applyQuaternion(q2.fromArray(data, o));
  return out.set(out.x + data[o + 4], out.y + data[o + 5], out.z + data[o + 6]);
}

type Hold = 'follow' | 'pin' | 'free';

class Shoe {
  hold: Hold = 'follow';
  wx = 0; wz = 0; wyaw = 0;
  settles = false; ex = 0; ez = 0;
  goal = new Vector3(); pitch = 0; gait = 0;
  off = new Vector3(); u = 1; span = 0.1; arc = 0; cut = false; lifted = false;
  kept = false;
  knee = new Vector3(0, 0, -1); skew = 0;
  own = 0; heel = 0; slew = 0; toeBend = 0;
  rot = new Quaternion(); rotOff = new Quaternion(); turn = 1; turnSpan = 0.1;
  at = new Vector3(); ax = 0; az = 0;
  get down() { return this.at.y < 0.06; }
  get pinned() { return this.hold === 'pin' && this.u >= 1; }
  get idle() { return this.hold === 'follow' && this.u >= 1 && this.own <= 0 && this.turn >= 1; }
  go(hold: Hold, span: number, arc: number) {
    this.lifted = this.down; this.hold = hold; this.cut = true; this.u = 0; this.span = span; this.turnSpan = Math.max(0.11, span); this.arc = arc; this.kept = this.settles = false;
  }
  rest() { this.hold = 'follow'; this.u = 1; this.own = 0; this.turn = 1; this.cut = this.kept = this.settles = false; }
}

const DROP = 0, LEAN = 1, LEAD = 2, BANK = 3, SURGE = 4, OPEN = 5, PUMP = 6, FLING = 7, BORROW = 8, NOD = 9, TWIST = 10, RESIST = 11, PUSH = 12, COUNT = 13;

export class Shift {
  kind: ShiftKind | null = null;
  readonly tune = { calmStop: 1, linger: 1, trail: 0.75, spread: 1, skid: 1, corner: 1, stepOut: 0, crouch: 1, halt: 0, cutWear: 1, plant: 0.35, plantAt: 0.3, roundOut: 0 };
  weave = 0;
  balanced = false; supX = 0; supZ = 0;
  braceX = 0; braceZ = 0;
  exitWait = 0;
  get bracing() { return this.kind === 'pivot' && this.moving0 ? this.leg : -1; }
  busy = false;
  cut = false;
  private f = [new Shoe(), new Shoe()];
  private now = new Float32Array(COUNT); private to = new Float32Array(COUNT);
  private contacts: Contacts = { start: [0, 0], len: [0, 0] };
  private steps: Contacts | null = null; private phase = 0;
  private home = [new Vector3(), new Vector3()];
  private form: ShiftKind | null = null;
  private t = 0; private after = 0; private weight = 0; private amp = 1; private dir = 1; private total = 3; private spun = 0;
  private meant = 0; private lag = 0; private owed = 0; private gate: Gate | null = null; private held = false;
  private leg = 0; private p = 0; private z0 = 0; private drawn = false; private lingered = 0; private pace = 0;
  private was = false; private armed = true; private power = 0; private peak = 0; private speed = 0;
  private vx = 0; private vz = 0; private cool = 0; private known = false;
  private brakeStep = false; private halting = 0; private dt = 0; private peak0 = 0; private haltDir = 1; private haltTurn = 0; private haltDone = 0; private whole = 0;
  private x = 0; private z = 0; private face = 0; private cs = 1; private sn = 0; private S = 1;
  private lend: Baked | null = null;
  private pick: Choice | null = null; private round = false; private cx = 0; private cz = 0; private heftC = 0; private starts = 0;
  private take: Take | null = null; private flip = false; private u = 0;
  private gone: Take | null = null; private goneU = 0; private goneK = 0; private goneFlip = false; private goneArms = 1;
  private moving0 = false; private wxp = 0; private wzp = 0; private ix = 0; private iz = 0; private ox = 0; private oz = 0;
  private corner = 0; private cornerT = 9; private cornerK = 0; private cornerDir = 1; private cornerU = 0; private cutTake: Take | null = null; private cutFlip = false;
  private floor = 0.035; private length = 0.84; private lower = 0; private ankleOff = [new Vector3(), new Vector3()];

  constructor(rig: Rig) {
    this.length = rig.len(thigh(0), shin(0)) + rig.len(shin(0), foot(0));
    this.floor = rig.rest[toe(0)].y - 0.004;
    for (const s of SIDES) this.ankleOff[s].subVectors(rig.rest[foot(s)], rig.rest[toe(s)]);
  }

  get brace() {
    if (this.kind === 'pivot' || (!this.kind && this.busy)) return this.pace;
    return this.gate && !this.kind ? Math.max(0, this.pace - this.after * 12) : 0;
  }
  get wearing() { return this.now[BORROW] > 0.2 && this.take ? this.take.clip.clip.name : this.cornerK > 0.2 && this.cutTake ? this.cutTake.clip.clip.name : null; }
  get haltingNow() { return this.halting > 0 || (this.kind === 'pivot' && this.peak0 > 0 && this.moving0 && this.speed > 0.6 && this.vx * this.ix + this.vz * this.iz > 0); }
  get carving() { return this.corner > 0 && this.cornerT < 0.3; }
  spot(s: number, out: Vector3) { return out.copy(this.f[s].at); }
  keeps(s: number) { return this.f[s].kept; }
  planted(s: number) { return this.f[s].pinned; }
  get trust() { return this.take ? mix(1, 0.75, this.now[BORROW]) : 1; }

  ask(P: Poise) {
    const t = this.t + 0.02, K = this.weight, A = this.amp;
    if (this.form === 'pivot') {
      const on = (this.kind ? 1 : 1 - ease(0.08, 0.42, this.after)) * A * (1 - this.weave);
      const live = (this.kind ? 1 : 1 - ease(0, 0.16, this.after)) * (1 - this.weave);
      const into = gather(t, 0.13, 9, 10) * (this.moving0 ? 1 : 0.8);
      const mid = Math.atan2(-this.ox, -this.oz) + this.dir * (Math.PI / 2 - this.total * 0.4);
      const hold = into * live * (1 - 0.5 * ease(0.6, 1.2, this.spun / Math.max(1, this.total)));
      P.lean(-Math.sin(mid), -Math.cos(mid), mix(0.2, 0.24, K) * hold * A);
      const drive = Math.max(ease(0.25, 0.9, this.p), this.kind ? 0 : 1) * on;
      P.lean(this.ox, this.oz, mix(0.24, 0.26, K) * drive * into);
      P.dip = 0.025 * Math.max(hold, drive);
      P.flare = mix(0.18, 0.22, K) * hold;
    } else if (this.form === 'start') {
      const drive = gather(t, 0.16, 0.24, 0.6 + 0.1 * K) * A;
      P.lean(this.ox, this.oz, 0.1 * drive);
    }
    const cT = this.cornerT + 0.02;
    if (this.corner && !this.kind && cT < 0.7) {
      const C2 = this.tune.corner, env = gather(cT, 0.1 * C2, 0.2 * C2, 0.55 * C2) * this.corner * (1 - 0.6 * (this.gate?.chop ?? 0)) * (1 - 0.7 * this.weave);
      P.lean(this.cx, this.cz, mix(0.27, 0.3, this.heftC) * env);
      P.cut = this.cornerDir * env; P.dip = Math.max(P.dip, 0.035 * env); P.flare = Math.max(P.flare, 0.17 * env);
    }
  }

  reset() {
    this.kind = this.form = null; this.busy = this.cut = this.was = this.known = false; this.armed = true; this.onset.reset();
    this.halting = this.peak0 = this.power = this.peak = this.speed = this.vx = this.vz = this.cool = this.lower = 0;
    this.lend = this.take = this.gone = this.cutTake = null; this.goneK = this.cornerK = this.corner = this.wxp = this.wzp = 0; this.cornerT = 9; this.now.fill(0); this.to.fill(0);
    this.f = [new Shoe(), new Shoe()]; this.held = false; this.weave = 0; this.gate = null; this.lag = 0; this.pick = null; this.round = false; this.starts = 0;
  }

  private frame(x: number, z: number, face: number, S: number) { this.x = x; this.z = z; this.face = face; this.cs = Math.cos(face); this.sn = Math.sin(face); this.S = S; }
  private wx(x: number, z: number) { return this.x + (x * this.cs + z * this.sn) * this.S; }
  private wz(x: number, z: number) { return this.z + (z * this.cs - x * this.sn) * this.S; }
  private local(out: Vector3, x: number, z: number) {
    const dx = (x - this.x) / this.S, dz = (z - this.z) / this.S;
    out.x = dx * this.cs - dz * this.sn; out.z = dx * this.sn + dz * this.cs;
    return out;
  }
  private rest(out: Vector3, left: number, ax = 0, az = 0) {
    const k = left / (Math.hypot(this.vx, this.vz) || 1);
    return this.local(out, this.x + this.vx * k + ax, this.z + this.vz * k + az);
  }

  rearm() { this.armed = true; this.power = 0; }

  sense(a: Animator, ctl: Intent, rig: Rig, data: Float32Array, dt: number, x: number, z: number, face: number, turned: number, ok: boolean, drawn: number, lag: number, gate: Gate | null) {
    this.cut = false;
    if (dt <= 0 || !this.known) return;
    const g = a.gaits, moving = !!(g && a.moving);
    const dx = x - this.x, dz = z - this.z, sp = Math.min(Math.hypot(dx, dz) / dt, 14);
    this.frame(x, z, face, a.size);
    this.speed += (sp - this.speed) * damp(sp > this.speed ? 45 : 30, dt);
    if (sp > 0.4) { const m = damp(35, dt); this.vx += (dx / dt - this.vx) * m; this.vz += (dz / dt - this.vz) * m; }
    const was = this.was, on = ok && !a.reverse && !(moving && !g!.a.feet);
    this.was = on && moving;
    this.peak = on ? Math.max(this.was ? a.speed : 0, this.peak - 12 * dt) : 0;
    this.dt = dt; this.cool -= dt; this.t += dt; this.after += dt;
    this.steps = moving ? mixed(this.contacts, g!.a, g!.b, g!.k) : null;
    for (const f of this.f) if (f.down) this.local(f.at, f.ax, f.az);
    this.lag = lag; this.gate = gate;
    if (!on) {
      this.held = false;
      this.end(0.1); this.form = null; this.corner = this.halting = 0; this.armed = false;
      if (ctl.left > 0) this.power = ctl.speed;
      return;
    }
    this.cornerT += dt;
    if (this.kind) { this.spun += drawn * this.dir; this.meant += turned * this.dir; }
    if (this.halting) { this.haltDone += turned * this.haltDir; if (ctl.speed < 2.4 || !moving) this.halting = 0; }
    this.heard(a, rig, data, moving, was, ctl.speed, ctl.turn, sp);
    if (this.kind === 'stop') this.settle(moving);
    else if (this.kind) { if (moving && this.steps) this.stride(a, rig, data, this.steps, sp); else this.end(0.1); }
    this.phase = a.phase;
  }

  private onset = new Onset();
  private heard(a: Animator, rig: Rig, data: Float32Array, moving: boolean, was: boolean, want: number, turn: number, sp: number) {
    if (this.gate) { this.onset.hear(was, this.power, want, turn, this.dt); if (this.onset.fresh) { was = false; turn = this.onset.turn; } }
    const wide = Math.abs(turn), pushing = this.kind === 'start' || this.kind === 'pivot';
    if (want >= 1.2) this.held = false;
    if (want >= 2.4) {
      if (!moving) return;
      const again = this.kind === 'pivot' ? this.t > 0.2 && this.meant > 1.5 : this.cool <= 0 || wide > 2.4;
      const H = this.tune.halt;

      if (this.weave > 0.5) {
        this.halting = 0;
        if (this.kind === 'pivot' && this.moving0) this.end(0.16);
        if (!this.kind) { this.power = want; this.armed = false; return; }
      }
      if (H && !this.kind && was && (this.halting ? this.halting < 0.25 && this.brakeLeft(sp) > this.tune.plantAt : wide > 2.07 && sp > 3.2)) {
        if (!this.halting) { this.peak0 = Math.max(this.peak, sp); this.haltDir = turn > 0 ? 1 : -1; this.haltTurn = wide; this.haltDone = 0; }
        this.halting += this.dt; this.power = want; this.armed = false;
        a.phase = (a.phase + this.dt * 0.5 * ease(0, 0.1, this.halting)) % 1;
        return;
      }
      const halted = this.halting > 0;
      this.halting = 0;
      if (!halted && !this.kind) this.peak0 = 0;
      if (halted && (!this.gate || this.gate.allow('pivot'))) {
        const had = Math.max(this.peak, this.peak0), rest = Math.max(0.5, this.haltTurn - this.haltDone);
        this.whole = this.haltTurn;
        this.begin(a, rig, data, 'pivot', want, heft(Math.max(had, want - 1)), had > 2 ? size(had) : 0.8, this.haltDir, rest);
        this.whole = 0;
      } else if (wide > 2.07 && again && (!this.gate || this.gate.allow('pivot'))) {
        const had = was ? this.peak : 0;
        this.begin(a, rig, data, 'pivot', want, heft(Math.max(had, want - 1)), had > 2 ? size(had) : 0.8, turn > 0 ? 1 : -1, wide);
      } else if (this.armed && !pushing && sp < 3.6 && this.power < 2.4) {
        if (this.gate && !this.gate.allow('start')) { if (this.kind === 'stop') this.quit(0.16); }
        else if (wide < (this.gate && !was ? 1.1 : 1.3)) this.begin(a, rig, data, 'start', want, heft(want), size(want), 1, 0);
        else if (this.gate && wide <= 2.07 && !was && sp < 3) this.begin(a, rig, data, 'pivot', want, heft(want - 1), 0.75, turn > 0 ? 1 : -1, wide);
        else { if (this.balanced && this.kind === 'stop') this.quit(0.16); else this.end(0.1); if (wide < 2.07 && this.cornerT > 0.4) this.carve(a, turn, want); }
      } else if (this.kind === 'start' && wide > 1.2) this.end(0.1);
      else if (!this.kind && wide > 0.65 && wide <= 2.07 && was && this.peak > 2.8 && this.cool <= 0 && (this.cornerT > 0.35 || (this.cornerT > 0.12 && turn * this.cornerDir < 0))) this.carve(a, turn, want);
      this.armed = false;
    } else {
      if (want < 1.2 || !moving || this.speed < 2.3) this.armed = true;
      const stops = want < 1.2 && this.power >= 1.2 && was && (this.peak > 2.7 || (this.kind === 'pivot' && this.peak > 1));
      if (stops && this.gate && !this.gate.allow('stop')) { this.held = true; if (pushing) this.end(0.16); }
      else if (this.gate && this.held && want < 1.2 && this.gate.settled) { this.held = false; if (this.speed > 1.2) this.begin(a, rig, data, 'stop', 0, heft(this.peak), size(this.peak), 1, 0); }
      else if (stops) this.begin(a, rig, data, 'stop', 0, heft(this.peak), size(this.peak), 1, 0);
      else if ((pushing && (want < 1.2 || this.t > 0.1)) || (this.kind === 'stop' && want >= 1.2)) this.quit(0.12);
    }
    this.power = want;
    if (this.kind === 'pivot' && this.t < 0.16 && this.meant < -0.06) {
      this.dir = -this.dir; this.spun = -this.spun; this.meant = -this.meant;
      if (this.take) { this.drop(); this.flip = !this.flip; this.now[BORROW] = 0; }
    }
  }

  private brakeLeft(sp: number) { return (sp * sp) / (2 * (this.tune.halt + 2.2 * Math.max(this.peak0, this.peak, 2))); }

  private choose(a: Animator, kind: ShiftKind, fast: boolean, foot = -1) {
    const L = Library.now, pace = fast ? 'sprint' : 'run', turn = this.dir * (this.whole || this.total), phase = a.phase;
    if (kind !== 'pivot') return L.pick({ kind, pace, foot, phase });
    const from = this.moving0 ? (Math.max(this.peak, this.tune.halt ? this.peak0 : 0) > 5.6 ? 'sprint' : 'run') : 'run';
    return (this.moving0 ? null : L.pick({ kind: 'start', pace: 'run', turn: this.dir * Math.max(this.total, 1.3), foot }))
      ?? L.pick({ kind: 'pivot', pace: from, turn, foot, phase });
  }

  private pin(s: number, lx: number, lz: number, span: number) {
    const f = this.f[s], d = Math.hypot(lx - f.at.x, lz - f.at.z);
    f.wyaw = this.face - sx(s) * 0.1;
    if (f.down && d < 0.04) { f.wx = f.ax; f.wz = f.az; f.go('pin', 0.08, 0); f.u = 1; }
    else { f.wx = this.wx(lx, lz); f.wz = this.wz(lx, lz); f.go('pin', span, Math.min(0.12, 0.04 + d * 0.15)); }
  }
  private far(s: number, lx: number, lz: number) { const f = this.f[s]; return Math.hypot(lx - f.at.x, lz - f.at.z); }

  private begin(a: Animator, rig: Rig, data: Float32Array, kind: ShiftKind, want: number, weight: number, amp: number, dir: number, total: number) {
    this.kind = this.form = kind; this.weight = weight; this.amp = amp; this.dir = dir; this.total = total; this.pace = kind === 'pivot' ? clamp(want - 0.6, 0, 4.3) : 0;
    this.t = this.after = this.spun = this.meant = this.p = 0; this.owed = -this.lag * dir; this.drawn = false; this.busy = true; this.lingered = 0;
    const A = this.f[0], B = this.f[1], sp = this.speed, vl = Math.hypot(this.vx, this.vz);
        this.drop();
    this.moving0 = kind !== 'start' && Math.max(this.peak, this.tune.halt ? this.peak0 : 0) > 2 && vl > 1;
    this.round = !!this.gate && kind === 'pivot' && !this.moving0;
    if (this.round) this.pace = total <= 2.07 ? 0 : Math.min(this.pace, 3);
    const fast = weight > 0.5 || want > 5.8;
    const fresh = !!this.gate && kind === 'start' && this.starts++ % 2 === 1;
    let pick = (this.pick = this.gate ? this.choose(a, kind, fast, this.round ? (dir > 0 ? 1 : 0) : -1) : null);
    if (fresh && pick) pick = this.pick = this.choose(a, kind, fast, 1 - pick.foot);
    let take = (this.take = pick?.take ?? null);
    this.lend = take ? take.clip : kind === 'stop' ? null : a.gaitNear(want + (kind === 'pivot' ? 0.7 : mix(1.6, 1, weight)));
    this.now[BORROW] = 0; this.u = -1;
    this.ix = this.moving0 ? this.vx / vl : -Math.sin(this.face); this.iz = this.moving0 ? this.vz / vl : -Math.cos(this.face);
    this.ox = -Math.sin(this.face - this.lag + dir * total); this.oz = -Math.cos(this.face - this.lag + dir * total);
    switch (kind) {
      case 'start': {
        this.leg = A.down !== B.down ? (A.down ? 0 : 1) : pick && Math.abs(A.at.z - B.at.z) > 0.06 ? (A.at.z > B.at.z ? 0 : 1) : take ? take.foot : A.at.z >= B.at.z - 0.01 ? 0 : 1;
        const f = this.f[this.leg];
        if (f.down && f.at.z < 0.25 && Math.abs(f.at.x) < 0.3) this.pin(this.leg, f.at.x, f.at.z, 0);
        else this.pin(this.leg, sx(this.leg) * clamp(f.at.x * sx(this.leg), 0.05, 0.16), clamp(f.at.z - 0.08, -0.25, -0.05), 0.05);
        this.z0 = this.local(v, f.wx, f.wz).z;
        break;
      }
      case 'pivot': {
        const whole = dir * total - this.lag, goal = this.face + whole, half = whole / 2, outer = dir > 0 ? 1 : 0;
        const reachOut = this.moving0 ? (this.tune.halt ? (this.balanced ? clamp(Math.hypot(this.supX, this.supZ), 0.16, 0.3) : this.tune.plant) : mix(0.13, 0.12, weight) * this.tune.spread) : 0;
        const back2 = this.tune.halt && this.moving0 ? 0 : 0.12;
        this.rest(at, this.tune.halt ? Math.min(0.5, this.brakeLeft(sp)) : Math.min(0.25, (0.9 * sp * sp) / (110 + 12 * sp)), -Math.sin(goal) * back2 + this.ix * reachOut, -Math.cos(goal) * back2 + this.iz * reachOut);
        if (this.balanced && this.moving0) { this.local(v, this.braceX, this.braceZ); at.x = mix(at.x, v.x, 0.6); at.z = mix(at.z, v.z, 0.6); }
        const mx = at.x, mz = at.z - 0.03;
        let best = Infinity, px = 0, pz = 0;
        for (const s of SIDES) {
          const f = this.f[s], o = sx(s) * (this.gate ? (this.moving0 ? (this.tune.halt ? (this.balanced ? 0.1 : 0.16) : 0.17 * this.tune.spread) : 0.14) : 0.06);
          let tx = mx + o * Math.cos(half), tz = mz - o * Math.sin(half);
          const d = this.far(s, tx, tz), near = f.down && d < (this.round ? 0.4 : 0.15);
          if (near) { tx = f.at.x; tz = f.at.z; }
          const cost = (near ? -0.2 : d) + f.at.y * 0.4 + (s === outer ? 0 : take ? 5 : 0.7);
          if (cost < best) { best = cost; this.leg = s; px = tx; pz = tz; }
        }
        if (this.tune.halt && this.moving0) { const far2 = Math.hypot(px, pz), most2 = this.balanced ? 0.24 : 0.32; if (far2 > most2) { px *= most2 / far2; pz *= most2 / far2; } }
        this.pin(this.leg, px, pz, (clamp(0.045 + this.far(this.leg, px, pz) * 0.08, 0.05, 0.1) + (this.f[this.leg].down ? 0.02 : 0)) * (this.gate ? 1.3 : 1) * (this.tune.halt && this.moving0 ? mix(0.9, 1.2, ease(0.3, 0.6, this.far(this.leg, px, pz))) : 1));
        const o2 = 1 - this.leg, lead2 = this.f[o2];
        this.brakeStep = !!this.tune.halt && this.moving0 && this.f[this.leg].at.z > 0 && lead2.at.z < this.f[this.leg].at.z - 0.1;
        break;
      }
      case 'stop': {
        const lead = (f: Shoe) => -f.at.z - 0.4 * f.at.y;
        this.leg = lead(A) >= lead(B) ? 0 : 1;
        this.rest(at, Math.min(0.75 * this.tune.skid, (sp * sp * this.tune.skid) / (50 + 7.2 * sp)));
        const ex = at.x, ez = at.z, idle = a.standing();
        for (const s of SIDES) toeAt(rig, data, idle, (a.whim * 6) / idle.clip.dur, s, this.home[s]);
        const h = this.home[this.leg], fx = ex + h.x * 1.25, fz = ez + h.z - mix(0.32, 0.36, weight) * amp;
        this.pin(this.leg, fx, fz, this.tune.linger * clamp((this.gate ? 1.2 : 1) * clamp(0.05 + 0.1 * this.far(this.leg, fx, fz) + 0.03 * weight, 0.06, 0.16), 0, 0.16));
        const o = 1 - this.leg, tail = this.f[o], ho = this.home[o];
        this.pin(o, ex + ho.x, ez + ho.z, this.tune.linger * clamp((this.gate ? 1.2 : 1) * (0.11 + 0.1 * this.far(o, ex + ho.x, ez + ho.z) + 0.05 * weight), 0.14, 0.24));
        tail.settles = true; tail.ex = tail.wx; tail.ez = tail.wz;
        break;
      }
      default: { const never: never = kind; return never; }
    }
    if (kind !== 'stop') {
      const o = this.f[1 - this.leg];
      o.goal.copy(o.at); o.gait = 0; o.go('free', this.gate ? (kind === 'start' ? 0.16 : this.tune.halt && this.moving0 ? 0.24 : 0.19) : kind === 'start' ? 0.13 : 0.15, 0);
      if (kind === 'pivot' && this.brakeStep) {
        const s2 = 1 - this.leg;
        if (this.balanced) {
          const r2 = dir * 0.45, lx = sx(s2) * 0.12, lz = clamp(o.at.z - 0.05, -0.3, -0.15);
          this.pin(s2, lx * Math.cos(r2) + lz * Math.sin(r2), lz * Math.cos(r2) - lx * Math.sin(r2), 0.07);
        } else this.pin(s2, sx(s2) * 0.12, clamp(o.at.z - 0.1, -0.4, -0.2), 0.07);
      } else this.brakeStep = false;
      this.cut = true;
    }
    if (pick) {
      if (pick.foot !== this.leg && pick.kind !== 'pivot') { pick = this.pick = this.choose(a, kind, fast, this.leg)!; take = this.take = pick.take; this.lend = take.clip; }
      this.flip = pick.flip;
    } else this.flip = false;
  }

  private drop() {
    if (this.take && this.now[BORROW] > 0.02 && this.u >= 0) { this.gone = this.take; this.goneU = this.u; this.goneK = this.now[BORROW]; this.goneFlip = this.flip; this.goneArms = this.round ? 0.6 : 1; }
  }

  private carve(a: Animator, turn: number, want: number) {
    this.cornerDir = turn > 0 ? 1 : -1; this.cornerT = 0; this.corner = clamp((Math.abs(turn) - 0.4) / 1.1, 0.3, 1.1) * size(want) * (0.85 + 0.15 * heft(want));
    if (this.cutTake && this.cornerK > 0.05) { this.gone = this.cutTake; this.goneU = this.cornerU; this.goneK = this.cornerK; this.goneFlip = this.cutFlip; this.goneArms = 1; this.cornerK = 0; }
    if (this.gate) {
      const to = this.face - this.lag + turn * 0.6 + this.cornerDir * Math.PI / 2;
      this.cx = -Math.sin(to); this.cz = -Math.cos(to); this.heftC = heft(Math.max(this.peak, want));
      const c = Library.now.pick({ kind: 'cut', pace: this.peak > 5.8 ? 'sprint' : 'run', turn, phase: a.phase });
      this.cutTake = c?.take ?? null; this.cutFlip = !!c?.flip;
    } else { this.cutTake = null; this.cutFlip = false; }
  }

  private stride(a: Animator, rig: Rig, data: Float32Array, c: Contacts, sp: number) {
    const g = a.gaits!, s = this.leg, f = this.f[s], start = this.kind === 'start';
    const gap = (c.start[1 - s] - c.start[s] + 1) % 1, clip = g.k < 0.5 ? g.a : g.b;
    const rear = clamp(toeAt(rig, data, clip, c.start[s] + c.len[s], s, v).z, 0.25, 0.42);
    this.local(v, f.wx, f.wz);
    const far = Math.hypot(v.x, Math.max(0, v.z + 0.1, -v.z - 0.2));
    this.p = Math.max(this.p, start ? clamp((v.z - this.z0) / Math.max(0.2, 0.36 - this.z0)) : clamp(this.spun / Math.max(this.round ? 0.8 : 1.4, this.total + this.owed - 0.3)));
    const out = this.tune.stepOut && this.moving0;
    const through = out ? ease(0.05, 0.85, this.p) : ease(0, 1.1, this.p * 0.85 + (this.p > 0.9 ? clamp((v.z - 0.1) / 1.2) : 0));
    a.phase = (c.start[s] + (start ? mix(c.len[s] * 0.55, gap - 0.12, this.p) : mix(c.len[s] * 0.5, gap - (out ? 0.02 + this.exitWait : 0.06), through)) + 1) % 1;
    if (this.brakeStep && (this.t > 0.2 || (f.pinned && this.t > 0.14))) {
      this.brakeStep = false;
      const o = this.f[1 - s]; o.goal.copy(o.at); o.gait = 0; o.go('free', 0.16, 0);
    }
    const bracing = !!this.gate && this.moving0 && this.t < 0.25;
    const done = start
      ? v.z >= rear || far > 0.5 || Math.abs(this.spun) > 0.7 || v.x * sx(s) < -0.1 || this.t > 0.3 || (this.t > 0.16 && sp < 0.4)
      : far > (bracing ? this.tune.trail : this.gate ? 0.48 : this.p > 0.5 ? 0.6 : 0.55) || v.x * sx(s) < (bracing ? -0.3 : -0.16) || this.t > 0.6 || (this.p >= 1 && (v.z > mix(0.4, 0.42, this.weight) || this.t > 0.42));
    const off2 = !!this.tune.roundOut && this.round && (this.total > 2.07 ? ((far > this.tune.roundOut && this.t > 0.04) || this.t > 0.16) : this.balanced && ((far > 0.26 && this.t > 0.04) || this.t > 0.18));
    const wide2 = this.balanced && this.moving0 && this.kind === 'pivot' && v.x * sx(s) > 0.34;
    if (!done && !off2 && !wide2) return;
    this.cool = start ? 0 : 0.15;
    this.kind = null; this.after = 0;
    f.go('follow', start ? 0.16 : 0.2, 0.05); this.f[1 - s].go('follow', 0.1, 0);
  }

  private settle(moving: boolean) {
    const f = this.f[this.leg];
    if (this.t > 0.7 * this.tune.linger || (moving && this.t > 0.45 * this.tune.linger)) return this.quit(0.15);
    if (!this.drawn && this.t > mix(0.24, 0.3, this.weight) * this.tune.linger && !moving && f.pinned) { this.drawn = true; this.after = 0; f.go('follow', 0.18 * this.tune.linger, 0.06); }
    else if (this.drawn && this.after > 0.14 * this.tune.linger) { this.kind = null; this.f[1 - this.leg].go('follow', 0.14 * this.tune.linger, 0.05); }
  }

  private end(span: number) {
    if (!this.kind) return;
    this.cool = 0.1; this.kind = null; this.after = 0;
    for (const f of this.f) if (f.hold !== 'follow') f.go('follow', span, f.down ? 0.07 : 0.02);
  }
  private quit(span: number) { this.end(span); this.form = null; }

  shape(R: Rig, spare: Rig, data: Float32Array, dt: number, arms: number) {
    dt = Math.max(dt, 0);
    const T = this.to.fill(0), C = this.now, t = this.t + 0.012, A = this.amp, K = this.weight, out = sx(this.leg);
    const rec = this.take, G = rec ? mix(1, 0.4, arms) : 1;
    if (rec && this.form) this.u = this.through(rec, dt);
    switch (this.form) {
      case 'start': {
        const rise = this.gate ? gather : swell, lead = this.gate ? 0.05 : 0;
        const drive = rise(t, 0.12 + lead, 0.17 + lead + 0.08 * K, 0.48 + 0.14 * K) * A;
        T[LEAN] = mix(0.28, 0.26, K) * drive * (rec ? mix(1, 0.5 - 0.2 * K, arms) : 1);
        T[DROP] = mix(0.07, 0.08, K) * this.tune.crouch * rise(t, 0.11 + lead, 0.14 + lead, 0.36 + lead * 0.4) * A * (rec ? mix(1, 0.65, arms) : 1);
        T[SURGE] = -0.03 * drive;
        T[OPEN] = 0.12 * drive * G; T[PUMP] = 0.2 * drive * (rec ? 0.7 : 1);
        T[TWIST] = -out * 0.14 * rise(t, 0.08 + lead, 0.14 + lead, 0.3) * G;
        T[BORROW] = rec ? rise(t, 0.1 + lead + 0.04 * K, 9, 10) * (this.kind ? 1 : 1 - ease(0.08 + 0.04 * K, 0.36 + 0.06 * K, this.after)) : 0.8 * swell(t, 0.08, 0.2, 0.45);
        if (t > 0.7) this.form = null;
        break;
      }
      case 'pivot': {
        const turn = swell(t, 0.11, 9, 10) * (this.kind ? 1 : 1 - ease(0, 0.18, this.after)) * A;
        const go = (this.kind ? ease(0.5, 1, this.p) : ease(0.5, 1, this.p + this.after * 6) * (1 - ease(0.1, 0.38, this.after))) * A;
        T[LEAD] = this.dir * 1.2 * turn * (1 - 0.75 * ease(0.45, 1, this.p)) * (rec ? mix(1, 0.6, arms) : 1);
        T[DROP] = mix(0.1, 0.11, K) * this.tune.crouch * Math.max(turn, 0.5 * go) * (rec ? mix(1, 0.1, arms) : 1);
        const brake = this.moving0 ? swell(t, 0.09, 0.14, 0.32) * A : 0;
        T[RESIST] = mix(0.2, 0.24, K) * brake * (rec ? mix(1, 0.75, arms) : 1);
        T[PUSH] = mix(0.2, 0.24, K) * Math.max(go, 0.8 * bump(0.08, 0.18, 0.26, 0.45, t) * A * (this.moving0 ? 0.6 : 1)) * (rec ? mix(1, 0.25 + 0.3 * K, arms) : 1);
        T[OPEN] = 0.32 * turn * (1 - ease(0.5, 1, this.p)) * (rec ? 0.85 : 1);
        T[NOD] = -0.16 * Math.max(turn, go);
        T[BORROW] = rec ? (this.round ? ease(0, 0.22, t) : swell(t, 0.1, 9, 10)) * (this.kind ? 1 : 1 - ease(0.04, 0.3, this.after)) : 0.6 * Math.max(turn, go) * ease(0, 0.12, t);
        if (this.tune.halt && this.moving0 && rec) T[BORROW] *= 1 - 0.6 * ease(0.5, 1, this.p);
        if (!this.kind && this.after > 0.42) this.form = null;
        break;
      }
      case 'stop': {
        const L = 0.06 * K, Z2 = this.tune.linger, brake = swell(t, 0.12 * Z2, 0.14 + L, 0.32 * Z2 + L) * A * this.tune.calmStop, carry = bump(0.16 + L, 0.31 + L, 0.35 + L, 0.62 * Z2 + L, t) * A;
        const wide = swell(t, 0.1, 0.22 + L, 0.54 + L) * A;
        T[DROP] = mix(0.1, 0.12, K) * swell(t, 0.11 * Z2, 0.22 * Z2 + L, 0.52 * Z2 + L) * A * this.tune.calmStop * (rec ? mix(1, 0.35, arms) : 1);
        T[LEAN] = (-mix(0.3, 0.42, K) * brake + mix(0.14, 0.18, K) * carry) * (rec ? mix(1, 0.5, arms) : 1);
        T[SURGE] = 0.06 * brake;
        T[OPEN] = mix(0.32, 0.42, K) * wide * G; T[FLING] = mix(0.35, 0.5, K) * wide * (rec ? 0.6 : 1) * this.tune.calmStop;
        T[TWIST] = out * 0.16 * wide * G;
        T[NOD] = 0.1 * carry;
        T[BORROW] = rec ? swell(t, 0.11 * Z2, 0.4 + L, 0.66 * Z2 + L) * this.tune.calmStop : 0;
        if (this.gate) T[BORROW] *= mix(0.5, 1, clamp((A - 0.6) / 0.4));
        if (t > 0.75 * Z2) this.form = null;
        break;
      }
      case null: break;
      default: { const never: never = this.form; return never; }
    }
    if (this.gate && this.form === 'pivot') {
      T[LEAD] *= 0.5; T[OPEN] *= 0.5; T[RESIST] *= 0.5; T[PUSH] *= 0.5; T[DROP] *= 0.6;
    }
    if (this.balanced && this.form === 'pivot' && this.moving0) {
      T[BORROW] = 0; T[RESIST] = 0; T[PUSH] = 0; T[OPEN] = 0; T[DROP] = 0;
    }
    if (this.balanced && this.form === 'stop') {
      T[BORROW] *= 0.5; T[DROP] *= 0.2; T[LEAN] *= 0.4; T[SURGE] *= 0.5;
    }
    if (this.weave > 0) { T[BORROW] *= 1 - this.weave; T[DROP] *= 1 - this.weave; T[OPEN] *= 1 - this.weave; }
    const m = damp((this.form ? mix(30, 22, ease(0.1, 0.3, t)) : 16) * (this.gate ? 1 - 0.5 * this.gate.chop : 1), dt);
    const cT = this.cornerT + 0.012, C2 = this.tune.corner, cn = this.corner && !this.kind && cT < 0.55 * C2 ? swell(cT, 0.09 * C2, (this.gate ? 0.2 : 0.15) * C2, (this.gate ? 0.52 : 0.42) * C2) * this.corner : 0;
    if (cn > 0 && !this.gate) {
      T[BANK] -= this.cornerDir * 0.17 * cn; T[DROP] += (this.cutTake ? 0.02 : 0.04) * cn; T[LEAD] += this.cornerDir * (this.cutTake ? 0.25 : 0.6) * cn * (1 - ease(0.1, 0.3, cT));
      T[OPEN] += 0.12 * cn;
    }
    this.cornerK += ((this.cutTake ? Math.min(1, cn) * (this.gate ? 0.75 : 0.6) * this.tune.cutWear * (1 - this.weave) : 0) - this.cornerK) * damp(this.gate ? 15 : 18, dt);
    const soft = damp(18, dt);
    let sum = this.goneK + this.cornerK + Math.abs(this.wxp) + Math.abs(this.wzp);
    for (let i = 0; i < COUNT; i++) { C[i] += (T[i] - C[i]) * m; sum += Math.abs(C[i]); }
    if (sum < 0.004 && !this.form) { C.fill(0); return false; }

    if (this.gone && this.goneK > 0.01) {
      this.put(R, spare, this.gone, this.goneU, this.goneFlip, this.goneK * arms, this.goneK * arms * this.goneArms);
      this.goneK *= Math.exp(-16 * dt);
    } else this.goneK = 0;
    if (this.cutTake && this.cornerK * arms > 0.01) {
      this.cornerU = this.gate ? clamp(around(this.cutTake, 0.05) + (cT / 0.5) * (around(this.cutTake, 0.95) - around(this.cutTake, 0.05)) * 1.1) : clamp(0.12 + (cT / this.cutTake.clip.clip.dur) * 1.1);
      this.put(R, spare, this.cutTake, this.cornerU, this.cutFlip, this.cornerK * arms, this.cornerK * arms * (this.gate ? 0.6 : 0.5));
    }
    const B = this.lend, k = C[BORROW] * arms;
    if (B && k > 0.01) {
      if (rec) { if (this.u >= 0) this.put(R, spare, rec, this.u, this.flip, k, this.round ? k * 0.6 : k); }
      else {
        spare.read(data, B.start + this.phase * B.frames);
        for (let i = CHEST; i < thigh(0); i++) R.local[i].slerp(spare.local[i], i < clav(0) ? k * 0.6 : k);
      }
    }
    const wx = (this.wxp += (this.ox * T[PUSH] - this.ix * T[RESIST] - this.wxp) * soft), wz = (this.wzp += (this.oz * T[PUSH] - this.iz * T[RESIST] - this.wzp) * soft);
    const right = wx * this.cs - wz * this.sn, ahead = -(wx * this.sn + wz * this.cs);
    const lean = C[LEAN] + ahead, lead = C[LEAD], twist = C[TWIST], share = 0.5 + 0.5 * arms, bank = (C[BANK] + clamp(right, -0.22, 0.22)) * share, turn = (lead + twist) * 0.4 * share;
    R.root.y -= Math.min(C[DROP], Math.max(C[DROP] * 0.5, 0.16 + Math.min(0, R.root.y)));
    R.root.z += C[SURGE]; R.root.x += clamp(right, -0.22, 0.22) * 0.15;
    addBend(R, HIPS, lean * 0.4, 0, bank * 0.35);
    addBend(R, SPINE, lean * 0.35, turn * 0.4, bank * 0.4);
    addBend(R, CHEST, lean * 0.3, turn * 0.6, bank * 0.3);
    addBend(R, NECK, C[NOD] * 0.5 - lean * 0.3, lead * 0.25 - twist * 0.15 * share, -bank * 0.25);
    addBend(R, HEAD, C[NOD] * 0.5 - lean * 0.3, lead * 0.35 - twist * 0.2 * share, -bank * 0.3);
    R.fk();
    const open = C[OPEN] * arms, pump = C[PUMP] * arms, fling = C[FLING] * arms;
    if (open + pump + fling > 0.01) for (const s of SIDES) {
      const fwd = fling + (s === this.leg ? pump : -0.5 * pump);
      turnBy(R, upper(s), q.setFromAxisAngle(X, fwd).multiply(q2.setFromAxisAngle(Z, sx(s) * open * (s === this.leg ? 1.15 : 0.9))));
      addBend(R, fore(s), -0.5 * Math.max(0, fwd));
      for (let i = fore(s); i < fore(s) + 3; i++) R.fk1(i);
    }
    return true;
  }

  private put(R: Rig, spare: Rig, take: Take, u: number, flip: boolean, k: number, arms = k) {
    const B = take.clip;
    sample(spare, take, u);
    const O = flip ? flipUpper(spare) : spare;
    if (!this.gate) { wear(R, O, k, arms); return; }
    untwist(O, take);
    if (B.clip.turn) {
      O.root.y = Math.max(O.root.y, mix(R.root.y, O.root.y, 0.55 * this.tune.crouch));
      O.local[NECK].slerp(R.local[NECK], 0.3); O.local[HEAD].slerp(R.local[HEAD], 0.3);
    }
    if (this.tune.calmStop < 1 && take === this.take && this.form === 'stop') O.root.y = Math.max(O.root.y, mix(R.root.y, O.root.y, 0.35));
    wear(R, O, k, arms);
  }

  private through(rec: Take, dt: number) {
    const t = this.t, pace = dt / rec.clip.clip.dur;
    let u: number, first = 0;
    switch (this.form) {
      case 'start':
        first = rec.off * 0.15;
        u = this.kind ? Math.max(mix(first, rec.off, this.p), this.u + pace * 0.8) : this.u + pace * 1.1;
        break;
      case 'pivot':
        first = around(rec, 0.1);
        if (this.gate && this.pick && this.round) { u = this.u < 0 ? first : this.u + pace; break; }
        if (this.gate && this.pick && (rec.on > 0.6 || rec.off < 0.6)) {
          u = this.kind ? Math.max(mix(first, around(rec, 0.85), this.p), this.u + pace * 1.5) : this.u + pace * 1.3;
          break;
        }
        u = this.kind ? Math.max(mix(first, rec.off, this.p), this.u + pace * 1.5) : this.u + pace * 1.3;
        break;
      default: {
        const land = (0.1 + 0.03 * this.weight) * this.tune.linger;
        first = rec.on * 0.4;
        u = t < land ? mix(first, rec.on, t / land) : rec.on + (t - land) * 1.25 / this.tune.linger / rec.clip.clip.dur;
      }
    }
    if (this.u < 0) return clamp(u);
    return clamp(this.u + clamp(u - this.u, 0, 3.2 * pace));
  }

  see(R: Rig, spots: Vector3[], sole: Quaternion[], x: number, z: number, face: number, S: number, dt: number) {
    if (dt <= 0 && this.known) return;
    this.frame(x, z, face, S); this.known = true;
    for (const s of SIDES) { const f = this.f[s]; f.at.copy(spots[s]); f.rot.copy(sole[s]); f.kept = false; Shift.bendOf(R, s, f.knee); f.slew = f.heel = f.toeBend = 0; f.ax = this.wx(f.at.x, f.at.z); f.az = this.wz(f.at.x, f.at.z); }
  }

  rebase() {
    for (const f of this.f) if (f.hold === 'follow' && !(f.cut && f.u === 0)) f.go('follow', 0.14, 0.05);
  }

  lose() {
    this.kind = this.form = null; this.busy = false; this.lower = 0;
    for (const f of this.f) f.rest();
  }

  yield(): number {
    if (!this.busy || this.kind) return 0;
    const low = this.lower;
    this.busy = false; this.lower = 0;
    for (const f of this.f) { f.rest(); f.kept = f.at.y < this.floor + 0.01; }
    return low;
  }

  plant(R: Rig, ankle: Vector3[], ball: Vector3[], sole: Quaternion[], dt: number, x: number, z: number, face: number, S: number) {
    this.frame(x, z, face, S);
    dt = Math.max(dt, 0);
    let need = 0;
    for (const s of SIDES) {
      const f = this.f[s], b = ball[s], off = this.ankleOff[s];
      let pitch = f.pitch, slew = 0;
      switch (f.hold) {
        case 'pin':
          if (f.settles && f.u < 1) {
            const k = ease(0.3, 0.85, f.u + dt / f.span), h = this.home[s];
            f.wx = mix(f.ex, this.wx(h.x, h.z), k); f.wz = mix(f.ez, this.wz(h.x, h.z), k);
          }
          this.local(at, f.wx, f.wz).y = this.floor;
          slew = clamp(wrap(f.wyaw - this.face), -0.3, 0.3); f.wyaw = this.face + slew;
          pitch = this.form === 'stop' ? -clamp((at.z - 0.02) * 1.2, 0, 0.4) : -clamp((at.z - 0.02) * 1.7, 0, 0.75);
          if (this.form === 'pivot') pitch = Math.min(pitch, -0.3);
          break;
        case 'free':
          this.path(f, s); pitch = f.pitch;
          at.copy(f.goal).lerp(b, f.gait); at.y = Math.max(at.y, CLEAR - 0.02 * f.gait);
          break;
        case 'follow': at.copy(b); break;
        default: { const never: never = f.hold; return never; }
      }
      const cut = f.cut;
      if (cut) { f.cut = false; f.off.subVectors(f.at, at); }
      const touching = f.hold === 'follow' && !!this.steps && bearing(this.steps, s, this.phase);
      if (f.u < 1) {
        f.u = Math.min(1, f.u + dt / f.span);
        const u = f.u;
        if (!f.arc) {
          if (f.hold === 'follow') {
            at.addScaledVector(f.off, (1 - u) ** 2);
            if (this.steps) at.y += 0.035 * Math.sin(Math.PI * u);
          } else at.addScaledVector(f.off, 1 - 0.35 * u - 0.65 * ease(0, 1, u));
          if (f.hold === 'free' && f.lifted) at.y = Math.max(at.y, mix(this.floor, 0.09, this.kind === 'pivot' ? ease(0, 0.2, u + 0.06) : ease(0, 0.45, u)));
        } else {

          const from = f.lifted ? 0.1 : 0;
          const k = this.gate && this.kind === 'pivot' ? 1 - mix(clamp(u / 0.92), ease(0, 0.92, u), 0.6)
            : this.gate && this.kind === 'stop' && f.hold === 'pin' ? 1 - mix(clamp((u - from) / (0.85 - from)), ease(from, 0.85, u), 0.8)
            : 1 - ease(f.lifted ? 0.2 : 0, f.hold === 'pin' ? 0.85 : 0.92, u);
          at.x += f.off.x * k; at.z += f.off.z * k;
          at.y += f.off.y * (1 - ease(0, 1, u)) + f.arc * Math.sin(Math.PI * u);
          at.y = mix(at.y, Math.max(at.y, CLEAR), (f.lifted ? ease(0, Math.min(0.4, 0.06 / f.span), u) : 1) * (1 - ease(0.78, 1, u)));
        }
      }
      if (f.hold === 'follow' && f.u >= 1) {
        if (touching && !f.kept) { f.kept = true; f.wx = this.wx(at.x, at.z); f.wz = this.wz(at.x, at.z); }
        if (f.kept) {
          this.local(v, f.wx, f.wz); at.x = v.x; at.z = v.z;
          if (!touching || Math.hypot(v.x - b.x, v.z - b.z) > 0.2) { f.go('follow', 0.1, 0); f.cut = f.lifted = false; f.off.set(v.x - b.x, 0, v.z - b.z); }
        }
      }
      if (f.hold !== 'follow') {
        const k = cut ? 1 : damp(28, dt);
        f.heel += (pitch - f.heel) * k; f.slew += (slew - f.slew) * k;
      }
      f.own += clamp((f.hold === 'follow' ? 0 : 1) - f.own, -dt / 0.15, dt / 0.12);
      const w = ease(0, 1, f.own);
      if (f.hold !== 'follow') {
        let heel = f.heel;
        q.setFromEuler(e.set(heel, f.slew, 0, 'YXZ'));
        const over = v.copy(off).applyQuaternion(q).add(at).distanceTo(R.at[thigh(s)]) - this.length * 0.96;
        if (over > 0 && f.hold === 'pin') q.setFromEuler(e.set((heel = Math.max(-0.85, heel - over * 6)), f.slew, 0, 'YXZ'));
        if (f.hold === 'free') q.slerp(sole[s], f.gait);
        sole[s].copy(q);
        f.toeBend = Math.max(0, -heel) * (1 - ease(0.04, 0.12, at.y)) * (f.hold === 'free' ? 1 - f.gait : 1);
      }
      if (cut) f.rotOff.copy(sole[s]).invert().premultiply(f.rot);
      f.turn = cut ? Math.min(1, dt / f.turnSpan) : Math.min(1, f.turn + dt / f.turnSpan);
      if (f.turn < 1) sole[s].premultiply(q2.identity().slerp(f.rotOff, 1 - ease(0, 1, f.turn)));
      f.rot.copy(sole[s]);
      if (w > 0) R.local[toe(s)].slerp(q2.setFromAxisAngle(X, f.toeBend), w);
      if (!f.idle || f.kept) ankle[s].copy(off).applyQuaternion(sole[s]).add(at);
      f.at.copy(at); f.ax = this.wx(at.x, at.z); f.az = this.wz(at.x, at.z);
      if (f.hold === 'pin') {
        const o = R.at[thigh(s)], P = ankle[s], L = this.length * 0.985;
        need = Math.max(need, o.y - P.y - Math.sqrt(Math.max(0.1, L * L - (P.x - o.x) ** 2 - (P.z - o.z) ** 2)));
      }
      this.align(R, s, ankle[s], w, dt);
    }
    this.lower = need > this.lower ? Math.min(need, 0.15, this.gate ? this.lower + dt * 1.5 : 1) : this.lower * Math.exp(-18 * dt);
    if (this.lower > 1e-3) { R.root.y -= this.lower; R.fk(); }
    if (!this.kind) this.lingered += this.f[0].idle && this.f[1].idle ? dt : 0;
    if (!this.kind && this.f[0].idle && this.f[1].idle && this.lower < 0.004 && (this.lingered > 0.12 || (this.f[0].skew < 0.12 && this.f[1].skew < 0.12))) {
      this.busy = false; this.lower = 0;
    }
  }

  private path(f: Shoe, s: number) {
    const p = this.p, K = this.weight;
    if (this.kind === 'start') {
      f.goal.set(sx(s) * 0.11, mix(mix(0.27, 0.34, K), 0.2, ease(0.4, 1, p)), mix(-0.14, -0.4, p));
      f.pitch = mix(-0.6, -0.2, p); f.gait = ease(0.35, 1.1, p);
    } else if (this.gate) {
      const left = clamp(this.total + this.owed - this.spun, 0, 1.5) * this.dir;
      const reachOut = this.round ? mix(0.2, 0.36, p) : mix(0.27, 0.42, ease(0, 0.8, p)) * (this.tune.halt ? 0.85 : this.tune.spread);
      const gz = -Math.cos(left) * reachOut;
      const gx = sx(s) * Math.max((-Math.sin(left) * reachOut + sx(s) * 0.1) * sx(s), 0.12);
      f.goal.set(gx, mix(this.round ? 0.12 : mix(0.13, 0.16, K), 0.11, ease(0.3, 0.9, p)), gz);
      if (this.tune.roundOut && this.round && this.total > 2.07) f.goal.set(sx(s) * 0.16, 0.16, -0.18);
      else if (this.balanced && this.round) { f.goal.x = sx(s) * clamp(f.goal.x * sx(s), 0.1, 0.2); f.goal.y += 0.06; }
      f.pitch = mix(-0.35, -0.1, p); f.gait = ease(0.55, 1, p) * 0.8;
      if (this.tune.stepOut && this.moving0) {
        const u = clamp(this.p / 0.85);
        const wide = this.tune.halt ? 1 - ease(0.3, 0.7, u) : 0;
        if (wide > 0) {
          const ox = this.ox * this.cs - this.oz * this.sn, oz = this.ox * this.sn + this.oz * this.cs;
          f.goal.x = mix(f.goal.x, ox * 0.18 + sx(s) * 0.12, wide); f.goal.z = mix(f.goal.z, oz * 0.18, wide);
        }
        if (this.tune.halt) f.goal.x = sx(s) * clamp(f.goal.x * sx(s), 0.08, 0.22);
        f.goal.y = 0.1 + 0.1 * Math.sin(Math.PI * u);
        f.gait = ease(0.45, 1, u);
      }
    } else {
      f.goal.set(sx(s) * mix(0.22, 0.12, p), mix(mix(0.22, 0.26, K), 0.2, ease(0.6, 1, p)), mix(0.04, -0.38, ease(0, 1.1, p)));
      f.pitch = mix(-0.7, -0.2, p); f.gait = ease(0.6, 1, p);
    }
  }

  private static bendOf(R: Rig, s: number, out: Vector3) {
    const t = thigh(s), o = R.at[t];
    aim.subVectors(R.at[t + 2], o).normalize();
    out.subVectors(R.at[t + 1], o); out.addScaledVector(aim, -out.dot(aim)); out.z -= 0.03;
    return out.normalize();
  }

  private align(R: Rig, s: number, target: Vector3, k: number, dt: number) {
    const f = this.f[s], t = thigh(s), o = R.at[t], l1 = R.len(t, t + 1), l2 = R.len(t + 1, t + 2);
    const d = clamp(reach.subVectors(target, o).length(), 0.2, (l1 + l2) * 0.998);
    reach.normalize();
    pole.set(1, 0, sx(s) * 0.12).applyAxisAngle(UP, f.slew);
    pole.cross(reach).normalize();
    Shift.bendOf(R, s, side);
    side.addScaledVector(reach, -side.dot(reach)).addScaledVector(pole, 0.25).normalize();
    f.skew = f.knee.angleTo(side);
    side.lerp(pole, k).normalize();
    f.knee.lerp(side, damp(f.idle ? 45 : 22, dt)).addScaledVector(pole, 0.02).normalize();
    side.copy(f.knee); side.addScaledVector(reach, -side.dot(reach)).normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    upperLeg.copy(reach).multiplyScalar(along).addScaledVector(side, h).normalize();
    lowerLeg.copy(reach).multiplyScalar(d - along).addScaledVector(side, -h).normalize();
    aimLeg(R, t, upperLeg); R.fk1(t + 2); aimLeg(R, t + 1, lowerLeg); R.fk1(t + 3);
  }
}

function aimLeg(R: Rig, b: number, d: Vector3) {
  front.subVectors(R.at[b + 1], R.at[b]).normalize();
  R.turnTo(b, q.setFromUnitVectors(front, d).multiply(R.world[b]));
}
