import { shared } from './climb/sit/postures.ts';
import { Quaternion, Vector3 } from 'three/webgpu';
import { Handoff } from './animseat/handoff.ts';
import { HOME } from './climb/home/names.ts';
import { SEATS } from './anims.ts';
import { reappear, unseen } from './animplayer/unseen.ts';
import { SetOff } from './animcarin/setoff.ts';
import type { Anim } from './api.ts';
import { fitToSurface } from './animcrowd/ontable.ts';
import { shapeSwing } from './animseat/swingover.ts';
import { Bystand } from './climb/bystand/play.ts';
import { Bystanders } from './climb/bystand/table.ts';
import { keepFootDown } from './climb/carin/footing.ts';
import { AFTER_TURN, begunFall, carriesOn, heldYaw, showBlow, turnsAfter } from './climb/react/blows.ts';
import { dodging, joltShare, settle, unlooking } from './climb/react/settle.ts';
import { sampleIdle } from './climb/npcidle/clips.ts';
import { IdleFlow } from './climb/npcidle/flow.ts';
import { idleLayer } from './climb/npcidle/layer.ts';
import { IdleWeight } from './climb/npcidle/weight.ts';
import { cue } from './express/cues.ts';
import type { Animator } from './motion.ts';
import { Additive, layerUpper } from './motionfx/additive.ts';
import { Flight } from './motionfx/air.ts';
import { dancePose } from './animcrowd/dances.ts';
import { greetPose } from './animcrowd/greets.ts';
import { Incline } from './animplayer/incline.ts';
import { Attention } from './motionfx/attention.ts';
import { WORLD, type V3 } from './motionfx/controls.ts';
import { makeHooks, type PoseFrame } from './motionfx/registry.ts';
import { Dynamics, headingOf } from './motionfx/dynamics.ts';
import { Paddle } from './animseat/paddle.ts';
import { gestureOver } from './animcrowd/handover.ts';
import { Rider } from './motionfx/rider.ts';
import { Physical } from './climb/motion/body.ts';
import { Gaze } from './climb/look/gaze.ts';
import { Idler } from './climb/idle/idle.ts';
import { carrying } from './climb/idle/carried.ts';
import { Bridge } from './mocap/seat.ts';
import { keepEar, noteEar } from './animcrowd/ear.ts';
import { carriage } from './motionfx/variety.ts';
import { Footing, mixed, type Contacts } from './motionfx/footing.ts';
import { Rig, foot, thigh, toe } from './rig.ts';
import { gesturesOf } from './animcrowd/mask.ts';
import { LOOSE, PLANT, type JumpPoser } from './jumpb/poser.ts';
import type { Poser } from './traverse/poser.ts';

export interface Contact { y: number; nx: number; ny: number; nz: number }
export type Ground = (x: number, y: number, z: number, out: Contact) => boolean;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const UP = new Vector3(0, 1, 0), q = new Quaternion(), q2 = new Quaternion(), v = new Vector3(), nrm = new Vector3();
const ankle = [new Vector3(), new Vector3()], sole = [new Quaternion(), new Quaternion()], ball = [new Vector3(), new Vector3()], SIDES = [0, 1], probe: Contact = { y: 0, nx: 0, ny: 1, nz: 0 };

const PLANTED = new Set<Anim>(['idle', 'walk', 'run', 'sprint', 'punch', 'hit', 'wave', 'talk', 'phone', 'cheer', 'cower', 'interact', 'drink']);
const CAN_TURN = new Set<Anim>(['idle', 'walk', 'run', 'sprint', 'wave', 'talk', 'phone', 'interact', 'drink', 'phone_call', 'film', 'laugh', 'angry', 'calm_down', 'hands_on_hips']);

const UNLOOKING = new Set(['down', 'get_up', 'roll', 'vault', 'mantle', 'car_enter', 'car_exit', 'cower', 'land_hard', 'pick_up', 'catch_breath', 'kneel', 'duck', 'flinch', ...HOME]);
const planted = (a: Animator) => (PLANTED.has(a.shown) || !!a.cur.clip.planted) && a.crossing < 0 && !begunFall(a);

interface Foot {
  yaw: number; from: number; to: number; t: number; lift: number;
  drop: number; nx: number; nz: number;
  cx: number; cy: number; cz: number; age: number; c: Contact; found: boolean;
  edge: number;
}

export class Live {
  yaw = 0;
  readonly rig: Rig;
  jumps: JumpPoser | null = null;
  crossings: Poser | null = null;
  private loose = false; private replant = false; private landing = 0;
  private add = new Additive(); private mind: Attention | null = null; private rider: Rider | null = null;
  private next: Rig; private shown: Rig; private snap: Rig;
  private fade = 1; private fadeDur = 0.2; private cuts = 0;
  private loco: Physical | null = null;
  private gaze: Gaze | null = null; private idler: Idler | null = null;
  private bridge: Bridge | null = null;
  private bystand: Bystand | null = null;
  private paddle: Paddle | null = null;
  private seen = false; private x = 0; private z = 0; private facing = 0;
  private turning = false; private off = false; private lead = 0;
  private air = 0; private sink = 0; private plant = 0; private y = 0; private fallV = 0; private rise = 0; private heading = 0; private style = 0; private sinceBlow = 9; private grade = 0;
  private incline: Incline | null = null;
  private walked = false; private cut = false; private direct = false; private leaned = false; private flt: Flight | null = null; private pace = 0; private whirl = 0;
  private weight = new IdleWeight(); private hooks = [...makeHooks(), idleLayer(this.weight)]; private flow = new IdleFlow(); private frame: PoseFrame = { animator: null!, dt: 0, x: 0, y: 0, z: 0, yaw: 0, scale: 1 };
  private dyn = new Dynamics(); private footing = new Footing(); private contact: Contacts = { start: [0, 0], len: [0, 0] };
  private feet: Foot[] = [0, 1].map(() => ({ yaw: 0, from: 0, to: 0, t: 1, lift: 0, drop: 0, nx: 0, nz: 0, cx: NaN, cy: 0, cz: NaN, age: 0, c: { y: 0, nx: 0, ny: 1, nz: 0 }, found: false, edge: 0 }));

  private handoff: Handoff | null = null; private easing = false; private joints: ArrayLike<number>;

  constructor(joints: ArrayLike<number>) { this.joints = joints; this.rig = new Rig(joints); this.next = new Rig(joints); this.shown = new Rig(joints); this.snap = new Rig(joints); }
  reset() { this.seen = false; this.yaw = 0; this.easing = false; }
  carry() { carrying(); }
  succeed(o: Live, aboard: boolean) {
    this.reset();
    (this.handoff ??= new Handoff(this.joints)).begin(o.rig, aboard ? 0.2 : 0.3); this.easing = true;
    if (aboard && o.rider) (this.rider ??= new Rider()).copy(o.rider); else this.rider?.reset();
  }

  private setOff: SetOff | null = null; private under: Rig | null = null;
  update(a: Animator, data: Float32Array, dt: number, x: number, y: number, z: number, facing: number, ground: Ground | null) {
    if (unseen(a, dt)) { this.reset(); reappear(a, data, this.next, x, z, facing, (t) => (this.update(a, data, t, x, y, z, facing, ground), this.loco?.shift)); return; }
    this.setOff?.keep(this.rig);
    const N = this.next, g = a.gaits, dx = x - this.x, dz = z - this.z, gap = Math.hypot(dx, dz), jump = !this.seen || gap > 2.5;
    const moved = jump && !a.hero ? 0 : gap;
    this.dyn.crisp = this.footing.crisp = a.hero;
    const stance = this.jumps ? this.jumps.before(a, data, this.rig, dt, jump) : 0;
    this.landing = this.jumps ? this.jumps.landed : -1;
    this.loose = stance === LOOSE;
    if (stance === PLANT) { this.footing.reset(); this.footing.start(true); this.replant = true; for (const f of this.feet) { f.cx = NaN; f.drop = 0; } this.sink = 0; }
    const shownAs = a.cur.clip.name, aloft = shownAs === 'jump' || shownAs.startsWith('leap_');
    if (a.hero && aloft && (!this.flt?.on || (a.cut !== this.cuts && !jump))) this.takeOff(a, shownAs, jump ? y : this.y, dt > 0 && !jump ? Math.max(this.pace, moved / dt) : 0);
    else if (!aloft && this.flt) this.flt.on = false;
    const flt = this.flt?.on ? this.flt : null;
    if (dt > 0 && !jump) {
      this.pace += (Math.min(moved / dt, 15) - this.pace) * damp(20, dt);
      this.whirl += (Math.abs(wrap(facing - this.facing)) / dt - this.whirl) * damp(20, dt);
    }
    this.footing.spin = this.whirl;
    const ctl = a.hero ? a.ctl?.intent : null;
    const crossing = a.crossing, B = (this.bridge ??= new Bridge());
    if (B) { a.close = true; if (jump) B.clear(); }
    if (ctl) {
      this.loco ??= this.footing = new Physical(this.rig, ankle, sole);
      this.yaw = this.loco.before(a, ctl, N, data, dt, jump, a.cut !== this.cuts, x, z, facing, this.yaw, wrap(facing - this.facing), this.pace, !!flt || crossing >= 0, this.jumps);
    } else if (this.loco) { this.loco = null; this.footing = new Footing(); }
    const L = this.loco;
    if (a.hero) (this.incline ??= new Incline()).sense(a, L, dt, jump, x, y, z, dx, dz, facing + this.yaw, ground, !flt && crossing < 0 && !this.loose && this.plant > 0.5);
    if (flt) {
      flt.update(dt, y, jump ? 0 : y - this.y);
      N.read(data, flt.clip!.start + flt.u * flt.clip!.frames);
    } else if (g && a.moving) {
      N.read(data, g.a.start + a.phase * g.a.frames);
      if (g.k > 0.01) N.blend(this.rig.read(data, g.b.start + a.phase * g.b.frames), g.k);
    } else if (!this.crossings?.sample(a, N)) { N.read(data, a.rowB); showBlow(a, N, data, dt, x, z, facing, this.facing + this.yaw, dx, dz, jump); }
    if (!a.hero && !this.bystand && Bystanders.now.by.size) this.bystand = new Bystand(Bystanders.now);
    const by = a.hero ? null : this.bystand;
    by?.sample(a, N, this.facing + this.yaw, x, z, jump, dt);
    const moving = !!(g && a.moving);
    this.cut = false;
    if (a.shifting && !flt && !moving && !a.clock) N.blend((this.under ??= new Rig(this.joints)).read(data, a.rowA), 1 - a.mix);
    if (ctl) (this.setOff ??= new SetOff(this.joints)).see(ctl.left > 0, !jump && a.cut !== this.cuts, moving && !jump, this.walked);
    dancePose(a, N);
    greetPose(a, N, x, z);
    if (!moving) sampleIdle(a.cur, a.rowB, N);
    if (this.flow.apply(N, a, dt, jump, this.shown)) { this.fade = 1; this.cuts = a.cut; }
    if (jump) {
      this.yaw = this.lead = this.grade = this.heading = this.air = this.sink = this.fallV = 0; this.fade = 1; this.turning = this.off = this.direct = false;
      this.plant = planted(a) ? 1 : 0; this.add.reset(); this.gaze?.reset(); this.idler?.reset(); this.dyn.reset(a.moving ? a.vel : 0); this.footing.reset(); if (!this.easing) this.rider?.reset();
      if (WORLD.alive && a.hero) WORLD.hurt = null;
      if (WORLD.alive && (a.hero || WORLD.rich)) { a.enliven(); (this.mind ??= new Attention(a.whim)).reset(); }
      this.pace = a.moving ? a.speed : 0; this.whirl = 0;
      for (const f of this.feet) { f.yaw = facing; f.t = 1; f.lift = 0; f.cx = NaN; }
    } else if (L?.joined) {
      this.fade = 1; this.cut = true; this.direct = false;
    } else if (a.cut !== this.cuts && !by?.keeps) {
      this.snap.copy(this.shown); this.fade = 0; this.fadeDur = carriesOn(a) ? 0.05 : a.cutDur; this.direct = false;
      if (B && (crossing >= 0 || B.busy)) { B.strip(this.snap, N); this.yaw = 0; }
      if (moving && !this.walked) this.footing.start(dt > 0 && moved / dt > 0.3 * Math.max(a.speed, 0.5));
      this.cut = this.direct = !dodging(a) && !by?.eases && (moving || (this.walked && CAN_TURN.has(a.shown))) && this.footing.engaged && !this.crossings?.leaving;
      if (a.clock && this.plant > 0.05) { this.snap.root.y = this.rig.root.y; for (let i = thigh(0); i < this.snap.local.length; i++) this.snap.local[i].copy(this.rig.local[i]); }
    }
    this.walked = moving;
    WORLD.refresh();
    this.cuts = a.cut;
    this.add.share = by?.on ? 0.25 : joltShare(a);
    this.add.looks = unlooking(a) ? 0 : by ? by.looks : 1;
    const direct = this.direct && this.fade < 1;
    if (direct) this.aim(N.fk());
    if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / this.fadeDur); if (by?.leaving) by.settle(this.snap, this.rig, this.fade); else settle(a, this.snap, this.rig, data, this.fade); N.blend(this.snap, a.hero && this.fadeDur <= 0.22 ? 1 - ease(0, 1, this.fade ** 0.75) : 1 - ease(0, 1, this.fade)); }
    else this.direct = false;
    if (B && (crossing >= 0 || B.busy)) {
      const goal = crossing >= 0 ? a.clip(a.anim) ?? a.clip('idle') : undefined;
      B.update(N, crossing, shownAs !== 'stand_up', dt, x, z, facing, a.size, goal ? this.rig.read(data, goal.start).root : null);
      this.yaw = 0;
    }
    this.shown.copy(N);

    const turned = jump ? 0 : wrap(facing - this.facing);
    if (dt > 0 && !jump) this.fallV = Math.max(this.fallV * Math.exp(-dt * 3), (this.y - y) / dt);
    this.rise = jump ? 0 : clamp((y - this.y) / a.size, -0.2, 0.2);
    this.x = x; this.y = y; this.z = z; this.facing = facing; this.seen = true;
    const R = this.rig.copy(N);
    gesturesOf(R, a, data, dt);
    if (this.mind && !a.hero) {
      this.style += ((moving && a.speed < 3 ? 1 : 0) - this.style) * (jump ? 1 : damp(5, dt));
      if (this.style > 0.01) carriage(R, a.whim, this.style);
    }
    if (!a.hero) gestureOver(this, a, R, N, data, dt, jump, by);
    else if (a.layer) layerUpper(R, N.read(data, a.layer.row), a.layer.w);
    if (by && !jump) by.trail(a, R, x, z, facing + this.yaw, dt);
    if (moved > 1e-3) this.heading = headingOf(dx, dz, this.loco?.on ? facing : facing + this.yaw); else if (!moving) this.heading = 0;
    if (dt > 0) this.move(a, dt, turned, facing, moving ? this.heading : 0);
    if (moving) a.reverse = this.dyn.backward;
    R.fk();
    this.weight.apply(R, a, dt, jump);
    if (!direct) this.aim(R);
    if (Math.abs(this.dyn.drift) > 0.005) {
      q.setFromAxisAngle(UP, this.dyn.drift);
      q2.setFromAxisAngle(UP, this.dyn.drift * 0.6);
      for (const s of SIDES) { ankle[s].applyQuaternion(q); ball[s].applyQuaternion(q); sole[s].premultiply(q2); }
    }
    if ((this.leaned = this.dyn.apply(R)) || this.dyn.moved) R.fk();
    if (L?.shape(R, N)) this.leaned = true;
    if (a.hero && (this.idler || WORLD.alive) && (this.idler ??= new Idler(R, a.whim)).apply(a, R, dt, facing + this.yaw, L, !!flt || !!this.jumps?.aloft || !!B?.busy, !!this.gaze?.eyes)) this.leaned = true;
    const ride = WORLD.riding;
    if (ride && a.hero && a.cur.clip.name.startsWith('ride') && Math.hypot(ride.x - x, ride.z - z) < 1.5) (this.rider ??= new Rider()).apply(R, ride, dt, a.cur.clip.name === 'ride_stand', clamp(y - ride.y, -0.4, 0.4));
    if (ride && a.hero && a.cur.clip.name.startsWith('ride') && Math.hypot(ride.x - x, ride.z - z) < 1.5) (this.paddle ??= new Paddle()).apply(R, ride, dt, turned, a.cur.clip.name === 'ride_stand', clamp(y - ride.y, -0.4, 0.4));
    noteEar(R, a, dt);
    let watched: V3 | null = null, jolt: { k: number } | null | undefined, dealt = false;
    if (a.ctl || this.mind) {
      const c = a.ctl, face = facing + this.yaw, name = a.cur.clip.name, at = c?.target() ?? c?.partner ?? null;
      const glance = this.mind?.target(dt, x, y, z, face, a.hero, name, moving ? a.speed : 0) ?? null;
      const own = c?.blow, held = a.pivot > 0 || name in SEATS || !!a.held || !!a.layer;
      this.sinceBlow = own ? 0 : Math.min(9, this.sinceBlow + dt);
      let blow = own ?? this.mind?.jolt;
      if (a.hero && WORLD.hurt) { if (!blow && this.sinceBlow > 0.25) blow = WORLD.hurt; WORLD.hurt = null; }
      watched = at ?? glance; jolt = blow; dealt = !!own || a.hero;
      if (blow) { this.add.knock(blow.x, blow.z, blow.k, x, z, face); if (c) c.blow = null; }
      const G = a.hero && !name.startsWith('tumble_') && (this.gaze ??= new Gaze(a.whim)).takes(a) ? this.gaze : null;
      if (G) {
        this.add.apply(R, null, dt, x, y, z, face, a.size, 0, held ? 0 : 1);
        G.apply(a, R, at, UNLOOKING.has(name) ? 0 : 1 - (a.layer?.w ?? 0) * 0.7, dt, x, y, z, face, this.yaw, L, !!flt || !!this.jumps?.aloft);
        watched = at ?? G.eyes;
      } else if (name !== 'down' && name !== 'roll' && !name.startsWith('tumble_')) this.add.apply(R, at ?? glance, dt, x, y, z, face, a.size, UNLOOKING.has(name) ? 0 : (at ? 1 : 0.85) * (1 - (a.layer?.w ?? 0) * 0.7), held ? 0 : 1);
    }
    if (a.hero) this.idler?.arms(R);
    cue(a, dt, jump, a.hero, watched, jolt, dealt, x, y + a.pivot * (1 - a.size), z, facing + this.yaw, a.size);
    keepEar(R);
    if (a.cur.clip.door) keepFootDown(a, R, y, a.size);
    if (this.hooks.length) {
      const f = this.frame; f.animator = a; f.dt = dt; f.x = x; f.y = y; f.z = z; f.yaw = facing + this.yaw; f.scale = a.size;
      for (const h of this.hooks) h(R, f);
    }
    if (this.loose || (this.landing >= 0 && this.landing < 0.1)) this.rise = 0;
    fitToSurface(R, a, x, y, z);
    this.stand(a, R, jump ? -1 : dt, x, y, z, facing + this.yaw, ground, moved);
    L?.finish(R, this.feet, this.plant); this.idler?.ground(this.feet);
    if (this.crossings) { if (jump) this.crossings.drop(); else this.crossings.after(R, a, dt, x, y, z, facing + this.yaw); }
    if (by && !jump) by.plant(a, R, x, z, facing + this.yaw, dt);
    this.jumps?.after(a, data, R, dt, x, y, z, facing + this.yaw);
    if (this.easing) this.easing = this.handoff!.apply(R, dt);
    this.setOff?.apply(R, dt);
    if (a.hero) shapeSwing(R, a, data, x, z, this.yaw);
    B?.seen(R, x, z, facing + this.yaw, a.size);
  }

  private takeOff(a: Animator, name: string, y: number, speed: number) {
    const R = this.shown, side = name === 'leap_left' ? 0 : name === 'leap_right' ? 1 : R.at[foot(0)].z - R.at[foot(1)].z < -0.05 || (R.at[foot(0)].y > R.at[foot(1)].y + 0.1 && R.at[foot(0)].z < 0.2) ? 0 : 1;
    const clip = a.clip(name !== 'jump' ? name : speed > 2.6 ? (side ? 'leap_right' : 'leap_left') : 'hop') ?? null;
    (this.flt = a.flight ??= new Flight()).begin(clip, side, speed, y);
  }

  private aim(R: Rig) { for (const s of SIDES) { ankle[s].copy(R.at[foot(s)]); ball[s].copy(R.at[toe(s)]); sole[s].copy(R.world[foot(s)]); } }

  private move(a: Animator, dt: number, turned: number, facing: number, heading: number) {
    const held = heldYaw(a, this.yaw, turned, dt), by = a.hero ? null : this.bystand;
    const free = !a.moving && (CAN_TURN.has(a.shown) || turnsAfter(a) || !!by?.steps) && !this.jumps?.aloft && !this.bridge?.busy;
    if (held !== null) {
      this.yaw = held; this.turning = false;
      for (const f of this.feet) { f.yaw = facing + this.yaw; f.lift = 0; f.t = 1; }
    } else if (by?.holds) {
      this.yaw = by.face(facing); this.turning = this.off = false;
      for (const f of this.feet) { f.yaw = facing + this.yaw; f.t = 1; f.lift = 0; }
    } else if (free && by?.rounds) {
      this.yaw = by.round(wrap(this.yaw - turned), dt); this.turning = this.yaw !== 0; this.lead = by.lead;
      this.steps(dt, wrap(facing + this.yaw), wrap(facing + this.yaw * 0.45));
    } else if (free) {
      const most = turnsAfter(a) ? Math.PI : 2.7;
      this.yaw = clamp(wrap(this.yaw - turned), -most, most);
      const gap = -this.yaw;
      if (Math.abs(gap) > 0.55) this.turning = true;
      if (this.turning) {
        const rate = a.hero ? clamp(Math.abs(gap) * 9, 3, 12) : clamp(Math.abs(gap) * 4.5, 1.6, turnsAfter(a) ? AFTER_TURN : 5.5);
        this.yaw += Math.sign(gap) * Math.min(Math.abs(gap), rate * dt);
        if (Math.abs(this.yaw) < 0.03) this.turning = false;
      } else if (Math.abs(gap) > 0.001 && this.feet.every((f) => f.t >= 1)) this.yaw -= this.yaw * damp(1.5, dt);
      this.lead = clamp(-this.yaw * 0.9, -1.1, 1.1);
      this.steps(dt, wrap(facing + this.yaw), wrap(facing + this.yaw * 0.45));
    } else {
      this.yaw = by?.leaves && a.moving ? by.round(wrap(this.yaw - turned), dt) : this.yaw - this.yaw * damp(a.shown === 'punch' || a.hero ? 30 : 14, dt);
      if (Math.abs(this.yaw) < 0.01) this.yaw = 0;
      this.turning = false;
      for (const f of this.feet) {
        f.yaw = this.off ? facing + this.yaw - wrap(facing + this.yaw - f.yaw) * Math.exp(-16 * dt) : facing + this.yaw;
        f.lift *= Math.exp(-20 * dt); f.t = 1;
      }
      if (this.off && this.feet.every((f) => Math.abs(wrap(facing + this.yaw - f.yaw)) < 0.02)) this.off = false;
    }

    if (this.loco?.on) {
      this.yaw = this.loco.carriage.lag; this.turning = this.off = false; this.lead = 0;
      for (const f of this.feet) { f.yaw = facing + this.yaw; f.t = 1; f.lift = 0; }
    }
    const c = a.ctl && a.ctl.steered > 0 ? a.ctl : null, on = planted(a);
    const vel = a.moving ? a.speed : 0;
    if (!on && !c) this.dyn.calm();
    this.dyn.bankK = this.loco?.on ? this.loco.bankK : 1;
    this.dyn.update(dt, this.grade, turned, vel, a.moving, free ? this.lead : null, c ? c.turn : 0, c ? c.accel : 0, !!c, heading);
    if (a.shown === 'jump' || a.shown === 'fall' || this.flt?.on) this.air += dt;
    else if (this.air > 0) {
      if (a.hero && a.cur.clip.name === 'jump_land') this.dyn.land(0.02);
      else if (a.hero && on && !a.moving && this.air > 0.15) this.dyn.land(clamp(0.1 + this.air * 0.05 + Math.max(0, this.fallV - 7) * 0.012, 0, 0.14));
      else if (a.hero && on && this.air > 0.15) this.dyn.land(clamp(0.05 + this.air * 0.04 + Math.max(0, this.fallV - 7) * 0.012, 0, 0.14));
      else if (on && this.air > 0.15) this.dyn.land(clamp(0.04 + this.air * 0.1 + Math.max(0, this.fallV - 7) * 0.015, 0, 0.18));
      this.air = 0;
    }
    this.plant += ((on ? 1 : 0) - this.plant) * damp(12, dt);
    if (a.clock || (a.crossing >= 0 && shared(a.cur)) || a.cur.clip.name.startsWith('sit_floor')) { this.plant = this.sink = 0; for (const f of this.feet) f.drop = f.nx = f.nz = 0; }
  }

  private steps(dt: number, now: number, aim: number) {
    let busy = false;
    for (const f of this.feet) {
      f.yaw = now + clamp(wrap(f.yaw - now), -0.9, 0.9);
      if (f.t < 1) { f.t = Math.min(1, f.t + dt / 0.24); f.yaw = f.from + wrap(f.to - f.from) * ease(0, 1, f.t); f.lift = f.t < 1 ? Math.sin(Math.PI * f.t) * 0.06 : 0; busy = true; }
    }
    if (busy) return;
    const d = this.feet.map((f) => wrap(aim - f.yaw)), lim = this.turning ? 0.3 : 0.18;
    const s = Math.abs(d[0] - d[1]) < 0.05 ? (d[0] > 0 ? 0 : 1) : Math.abs(d[0]) > Math.abs(d[1]) ? 0 : 1, f = this.feet[s];
    if (Math.abs(d[s]) < lim) {
      if (!this.turning) { for (const g of this.feet) g.yaw += wrap(now - g.yaw) * damp(1.2, dt); }
      return;
    }
    this.off = true;
    f.from = f.yaw; f.to = f.yaw + clamp(d[s] * (this.turning ? 1.2 : 1), -1.3, 1.3); f.t = 0;
  }

  private stand(a: Animator, R: Rig, dt: number, x: number, y: number, z: number, face: number, ground: Ground | null, moved: number) {
    const S = a.size, cs = Math.cos(face), sn = Math.sin(face), F = this.footing, g = a.gaits;
    if (this.plant < 0.01) { F.frame(x, z, face, S); F.off(ball); return; }
    if (this.loose) { F.frame(x, z, face, S); F.update(Math.max(dt, 0), ball, null, 0, 1, 0, 0, false, false, true, true); }
    const k = dt < 0 ? 1 : damp(a.moving ? 18 : 12, dt), rest = R.rest[foot(0)].y;
    let any = this.leaned || this.direct;
    for (const s of SIDES) {
      const f = this.feet[s], off = wrap(f.yaw - face), lift = f.lift;
      if (Math.abs(off) > 0.005 || lift > 0.001) { any = true; q.setFromAxisAngle(UP, off); ankle[s].applyQuaternion(q); ball[s].applyQuaternion(q); sole[s].premultiply(q); ankle[s].y += lift; }
    }
    if (this.incline?.stride(a, R, ankle, ball, x, y, z, face, this.loose)) any = true;
    F.frame(x, z, face, S);
    const calm = !g && CAN_TURN.has(a.shown);
    if (this.cut && !this.loose) F.carry(ball);
    if (!this.loose) F.update(Math.max(dt, 0), ball, g && a.moving ? mixed(this.contact, g.a, g.b, g.k) : null, a.phase, (g?.stride ?? 1) * (this.incline?.share ?? 1), a.speed, moved, a.speed < 2.2 && a.speed < a.vel - 0.4, calm,
      this.feet[0].t < 1 || ankle[0].y > rest + 0.07, this.feet[1].t < 1 || ankle[1].y > rest + 0.07);
    if (F.active) {
      any = true;
      for (const s of SIDES) { const t = F.apply(s, ankle[s], ball[s]); if (t) sole[s].premultiply(q.setFromAxisAngle(UP, t)); }
    }
    for (const s of SIDES) {
      const f = this.feet[s], p = ankle[s];
      let drop = 0, nx = 0, nz = 0;
      if (this.landing >= 0 && this.landing < 0.1 && ground) drop = 0;
      else if (this.loose && ground) drop = f.drop * (this.jumps!.airborne ? Math.exp(-12 * Math.max(dt, 0)) : 1);
      else if (ground) {
        const wx = x + (p.x * cs + p.z * sn) * S, wz = z + (p.z * cs - p.x * sn) * S;
        if (!(Math.abs(wx - f.cx) + Math.abs(wz - f.cz) + Math.abs(y - f.cy) < 0.04 && (f.age += Math.max(dt, 0)) < 1)) {
          f.cx = wx; f.cy = y; f.cz = wz; f.age = 0; f.found = ground(wx, y, wz, f.c); f.edge = 0;
          if (a.hero && f.found && f.c.ny > 0.98 && ground(wx - sn * 0.14 * S, y, wz - cs * 0.14 * S, probe)) {
            const e = (probe.y - f.c.y) / S;
            if (e > 0.04 && e < 0.3 && probe.ny > 0.98) f.edge = e;
          }
        }
        drop = f.found ? (f.c.y - y) / S : 0;
        if (drop > 0.4 || drop < -0.4) drop = 0;
        else if (f.found) { nx = f.c.nx * cs - f.c.nz * sn; nz = f.c.nx * sn + f.c.nz * cs; drop = Math.min(0.4, drop + f.edge); }
        if (dt > 0 && this.rise && f.c.ny > 0.98 && Math.abs(f.drop) + Math.abs(drop) > 0.008) f.drop -= this.rise;
      }
      if (this.replant) { f.drop = drop; f.nx = nx; f.nz = nz; }
      if (this.incline) drop = this.incline.follow(s, f, drop, p, dt, !!ground && !this.loose && !this.replant && !(this.landing >= 0 && this.landing < 0.1));
      f.drop += (drop - f.drop) * (drop > f.drop && dt > 0 && a.moving ? damp(30, dt) : k); f.nx += (nx - f.nx) * k; f.nz += (nz - f.nz) * k;
      if (Math.abs(f.drop) > 0.008 || Math.abs(f.nx) + Math.abs(f.nz) > 0.06) any = true;
    }
    const A = this.feet[0], B = this.feet[1], lo = Math.min(A.drop, B.drop), hi = Math.max(A.drop, B.drop);
    const span = ankle[0].z - ankle[1].z, grade = !a.moving ? 0 : Math.abs(span) > 0.3 ? (B.drop - A.drop) / span : (A.nz + B.nz) / 2;
    this.grade += (clamp(grade, -0.6, 0.6) - this.grade) * (dt < 0 ? 1 : damp(4, dt));
    this.sink += ((a.moving ? clamp((lo + hi) / 2 - Math.min(0.08, (hi - lo) * 0.35), -0.28, 0.1) : Math.min(0, lo)) - this.sink) * (this.replant ? 1 : k);
    this.replant = false;
    const sink = this.incline ? this.incline.hips(R, this.feet, ankle, Math.max(this.sink, -0.3), dt) : Math.max(this.sink, -0.3);
    if (!any && Math.abs(this.sink) < 0.008 && sink === Math.max(this.sink, -0.3)) return;
    const w = this.plant, heel = R.rest[toe(0)].y;
    R.root.y += sink * w; R.fk();
    for (const s of SIDES) {
      const f = this.feet[s], p = ankle[s], up = Math.max(0, p.y - rest);
      const hold = (1 - ease(0.03, 0.16, up)) * w;
      const lift = f.drop * w * (1 - ease(0.1, 0.45, up) * (f.drop > 0 ? 0.4 : 0.6));
      p.y += this.incline ? this.incline.height(s, R, f, p, sole[s], up, w, lift) : lift;
      q2.setFromUnitVectors(UP, nrm.set(clamp(f.nx, -0.5, 0.5) * hold, 1, clamp(f.nz, -0.5, 0.5) * hold).normalize());
      sole[s].premultiply(q2);
      R.reach(thigh(s), p, 0.03);
      R.turnTo(foot(s), sole[s]);
      const t = R.at[toe(s)], ahead = (p.x - t.x) * f.nx + (p.z - t.z) * f.nz;
      const low = heel - 0.04 - (t.y - (f.drop + ahead) * w);
      if (low > 0) { R.reach(thigh(s), v.copy(p).setY(p.y + low), 0.03); R.turnTo(foot(s), sole[s]); }
    }
  }
}
