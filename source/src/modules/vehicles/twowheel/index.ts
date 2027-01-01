import { heroOf, isVocal, voiceFor } from '../occupant.ts';
import { ridersMayBeRunOver } from '../peaceful-riders/rules.ts';
import { ridersUnlock } from '../peaceful-riders/borrow.ts';
import { underfoot } from '../../../core/paved-floors.ts';
import { refuseRide, sparedKind } from '../peaceful-impact/block.ts';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Road } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import { harmAllowed } from '../../player/peaceful-harm/block.ts';
import { GROUP, type Physics, type RAPIER } from '../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { SoundHandle } from '../../audio/api.ts';
import { resume } from '../../characters/animseat/resume.ts';
import { swingPhase } from '../../characters/animseat/swingover.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { RideState, Vehicle } from '../api.ts';
import { Plunge } from '../nride/plunge.ts';
import { Chassis } from '../chassis.ts';
import { markOff } from '../nbike/stepoff.ts';
import { passable } from '../drive-speed/waiting.ts';
import type { Spec } from '../specs.ts';
import { clearWayOut } from '../nbike/wayout.ts';
import { inTransit } from '../../../core/seamless/lock.ts';
import type { Car } from '../vehicle.ts';
import { dismount } from '../nbike/dismount.ts';
import { RideChassis, type Knock } from './chassis.ts';
import { Fall } from './fall.ts';
import { approach, clamp, daze, fallHurt, FLAT, lieLift, maxYaw, ownStamina, slipstream, smooth, throws, Wind } from './model.ts';
import { profileOf, roughness, type Profile } from './profile.ts';
import { Spills } from './spill.ts';
import { felt } from '../nride/yielded.ts';
import { Board } from './ridefeel/board.ts';
import { CurbSense } from './ridefeel/curb.ts';
import { isShare, restTurn } from './ridefeel/share.ts';
import { impactOf, rammedBy } from './ridefeel/impact.ts';
import { spillFor } from '../../player/agility/spill.ts';
import { FallView } from './ridefeel/tumble.ts';
import { alongArc, guide, Weaver, type Walker } from './weave.ts';
import { charging } from '../../pedestrians/real-traffic/charge.ts';
import { firstRide, schemed, winded, wipedOut } from '../keys-drive/hints.ts';

interface RideHost {
  readonly current: Car | null; readonly all: readonly Car[];
  readonly share?: { is(v: Vehicle): boolean };
}
const SHIFTS = [0.35, 0.55, 0.75];

const knocks = new WeakMap<Physics, Knock>();
export const makeChassis = (p: Physics, s: Spec, b: RAPIER.RigidBody): Chassis => {
  if (!s.two) return new Chassis(p, s, b);
  const c = new RideChassis(p, s, b);
  c.onKnock = knocks.get(p) ?? null;
  return c;
};

const body = new Matrix4(), seat = new Matrix4(), tilt = new Euler(0, 0, 0, 'YXZ'), tmp = new Vector3();
const from = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 }, arc = { ahead: 0, left: 0 };
const isPath = (r: Road) => (r.kind === 'cycleway' || r.kind === 'footway' || r.kind === 'path') && r.width >= 1.2 && r.width <= 7;
const OBSTACLE = GROUP.static | GROUP.prop | GROUP.vehicle;

class Spring {
  x = 0; v = 0;
  to(goal: number, w: number, damp: number, dt: number) {
    const n = Math.ceil(Math.min(dt, 0.1) * 120), h = Math.min(dt, 0.1) / n;
    for (let i = 0; i < n; i++) { this.v += ((goal - this.x) * w * w - 2 * damp * w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
  set(x = 0) { this.x = x; this.v = 0; }
}

const riders = new WeakMap<RideHost, Riding>();
export function rideInput(h: RideHost, ctx: Ctx) {
  let r = riders.get(h);
  if (!r) riders.set(h, (r = new Riding(h, ctx)));
  clearWayOut(h, ctx);
  r.input();
}
export const rideBefore = (h: RideHost, dt: number) => riders.get(h)?.before(dt);
export const rideAfter = (h: RideHost) => riders.get(h)?.after();
export const rideOff = (h: RideHost, v: Car, go: () => void) => { const r = riders.get(h); if (r) r.off(v, go); else go(); };

class Riding {
  private host: RideHost;
  private ctx: Ctx;
  private v: Car | null = null;
  private c: RideChassis | null = null;
  private p!: Profile;
  private state = { lean: 0, effort: 0, winded: false, cadence: 0, hopping: false, skid: 0, fallen: false, draft: 0 } as RideState;
  private wind = new Wind();
  private stamina = 100;
  private lastPush = -9;
  private breath = 0;
  private weaver = new Weaver();
  private pool: Walker[] = Array.from({ length: 24 }, () => ({ id: 0, ahead: 0, left: 0, vAhead: 0, vLeft: 0 }));
  private crowd: Walker[] = [];
  private closing = new Set<number>();
  private passedAt = new Map<number, number>();
  private chain = 0;
  private rung = -9;
  private lastPass = -9;
  private fall: Fall | null = null;
  private view = new FallView();
  private impact = 0;
  private rammed = false;
  private force = 0;
  private crashForce = 0;
  private cruise = new Vector3();
  private crashWith: Car | undefined;
  private crashAt = { x: 0, y: 0, z: 0 };
  private taken = 0;
  private hurtNow = 0;
  private hurtAt = -9;
  private graceUntil = 0;
  private clenching = false;
  private spills: Spills;
  private draftT = 0;
  private draftWant = 0;
  private draftHeld = 0;
  private beside: Car | null = null;
  private glanceUntil = 0;
  private glancedAt = new WeakMap<Car, number>();
  private drafted = false;
  private gaze = new Vector3();
  private eyes = () => this.gaze;
  private gazing: Character | null = null;
  private calmUntil = 0;
  private roll = new Spring();
  private pitch = new Spring();
  private dip = new Spring();
  private age = 0;
  private side = -1;
  private hops = 0;
  private plunge = new Plunge();
  private lands = 0;
  private told = new Set<string>();
  private line = 0; private lineT = 0; private hands = 0;
  private dodge = 0; private dodgeT = 0; private passing = 0;
  private surfT = 0; private lastCurb = -9; private rubbed = -9;
  private curbSeen = [new CurbSense(), new CurbSense()];
  private curbY = 0;
  private lift = (x: number, z: number) => this.ctx.services.world.groundY(x, z, this.curbY) - this.ctx.geo.height(x, z);
  private stoop = 0;
  private claimed = false;
  private loop: SoundHandle | null = null;
  private loopName = '';
  private gait = 0;
  private counter = 0;
  private proxy = new WeakSet<Character>();
  private frame = 0;
  private foot = new Vector3();
  private face = 0;
  private board: Board;
  private parked: { v: Car; t: number; from: number } | null = null;

  constructor(h: RideHost, ctx: Ctx) {
    this.host = h; this.ctx = ctx;
    Object.defineProperty(h, 'ride', { get: () => (this.v ? this.state : null), configurable: true });
    this.spills = new Spills(ctx);
    this.board = new Board(ctx);
    knocks.set(ctx.physics, this.spills.knock);
    for (const v of h.all) if (v.chassis instanceof RideChassis) v.chassis.onKnock = this.spills.knock;
    const ev = this.ctx.events;
    ev.on('player:damaged', (q) => { if (q.source === 'crash') { this.hurtNow = q.amount; this.hurtAt = this.ctx.time; } });
    ev.on('vehicle:exit', (q) => { if (q.vehicle === this.v) this.leave(); });
    ev.on('player:teleport', () => { this.getUp(); this.forget(); this.board.end(); });
    ev.on('vehicle:horn', (q) => { if (q.vehicle === this.v) this.rung = this.ctx.time; });
    ev.on('vehicle:crash', (q) => {
      if (q.vehicle !== this.v || !this.c || this.fall) return;
      if (this.hurtAt === this.ctx.time) { this.taken += this.hurtNow; this.hurtAt = -9; }
      if (q.force <= this.crashForce) return;
      this.crashForce = q.force; this.crashWith = q.other as Car | undefined;
      this.crashForce = felt(q.force, this.crashWith, this.c.preVel, this.c.body.linvel());
      this.crashAt = { x: q.x, y: q.y, z: q.z };
      this.weigh(this.c, this.crashWith, q.force);
    });
    const bumped = (q: GameEvents['ped:hit']) => {
      if (!this.c || !this.v || q.vehicle !== this.v || this.fall) return;
      this.c.ask.shove += Math.min(3.5, (q.speed ?? this.v.speed) * 0.3);
      this.roll.v += 1.2 * (this.c.lean.x < 0 ? 1 : -1);
      this.pitch.v -= 0.5;
      this.chain = 0;
      this.closing.delete(q.ped.id); this.passedAt.set(q.ped.id, this.ctx.time);
      this.ctx.services.player.shake(0.25);
      this.play('body_fall', 0.5, 1.25);
      this.v.rider?.impact?.(q, 0.8);
    };
    ev.on('ped:hit', bumped); ev.on('ped:struck', bumped);
  }

  private play(name: string, volume = 1, pitch = 1) {
    const S = this.ctx.services, o = { volume, pitch, ...(isVocal(name) ? voiceFor(heroOf(S.characters, this.ctx.config?.seed ?? 0, S.player?.character)) : {}) };
    S.audio?.play(name, o);
  }
  private tell(key: string, text: string, seconds = 5) {
    if (this.told.has(key) || !this.ctx.services.hud) return;
    this.told.add(key);
    this.ctx.services.hud.toast(text, seconds);
  }
  private point(v: Car, ahead: number, up = 0.1) {
    const [fx, fz] = yawForward(v.yaw);
    return { x: v.position.x + fx * ahead, y: v.position.y + up, z: v.position.z + fz * ahead };
  }

  input() {
    const cur = this.host.current, P = this.ctx.services.player;
    if (!cur) { this.foot.copy(P.position); this.face = P.yaw; return; }
    if (!(cur.chassis instanceof RideChassis)) { if (this.v) this.leave(); return; }
    if (this.v !== cur) { if (this.v) this.leave(); this.mount(cur, cur.chassis); }
    else if (this.c !== cur.chassis) this.bind(cur, cur.chassis);
    const c = this.c!, A = c.ask, I = this.ctx.input, live = P.mode === 'drive' && !this.fall;
    const prompt = this.ctx.interactions.active.some((q) => q.action === 'interact');
    if (I.pressed('interact')) this.claimed = prompt;
    const e = I.held('interact') && !this.claimed;
    if (this.p.hop) {
      if (live && I.pressed('jump')) A.hop = 0.25;
      A.holdHop = live && I.held('jump');
      A.skid = live && e;
    } else A.skid = live && (e || I.held('jump'));
    A.analog = I.usingPad;
    if (this.fall) { cur.ctl.throttle = cur.ctl.steer = 0; cur.ctl.boost = false; }
    this.stamina = this.ctx.state.stamina;
  }

  private bind(v: Car, c: RideChassis) {
    const M = v.model;
    this.v = v; this.c = c;
    this.p = c.profile = profileOf({
      kind: v.kind, key: M.key, electric: M.electric, standing: M.anim === 'ride_stand',
      tags: this.ctx.assets.entries.get(M.key)?.tags, cranks: M.fit ? !!M.fit.crank : undefined,
      share: isShare(v, this.host.share),
    }, v.spec);
    this.hops = c.hops; this.lands = c.landings;
    c.ask.down = !!this.fall;
    this.state.vehicle = v; this.state.kind = this.p.cls; this.state.cruise = this.p.top; this.state.sprint = this.p.sprintTop;
    c.moved = false;
    this.forget();
  }

  private forget() {
    this.weaver.reset(); this.closing.clear(); this.crashForce = this.taken = 0; this.crashWith = undefined;
    this.draftT = this.draftWant = this.draftHeld = 0; this.drafted = false; this.beside = null;
    if (this.c) this.c.ask.draft = 0;
    this.line = this.lineT = this.dodge = this.dodgeT = this.surfT = this.passing = 0;
    this.curbSeen[0].reset(); this.curbSeen[1].reset();
    this.calmUntil = this.ctx.time + 0.5;
  }

  private mount(v: Car, c: RideChassis) {
    const lying = Math.abs(v.roll) > 0.9;
    this.bind(v, c);
    c.ask.lying = false;
    this.graceUntil = 0;
    this.parked = null;
    this.age = 0; this.chain = 0; this.gait = this.counter = this.stoop = 0;
    this.roll.set(lying ? Math.sign(v.roll) * 0.85 : v.roll); this.pitch.set(); this.dip.set();
    const [fx, fz] = yawForward(v.yaw), dx = this.foot.x - v.position.x, dz = this.foot.z - v.position.z;
    const walked = Math.hypot(dx, dz) < 5;
    this.side = !walked ? 0 : dx * -fz + dz * fx > 0 ? 1 : -1;
    if (this.keyed()) { this.board.mount(v, this.foot, this.face); this.play('cloth', 0.5); } else this.board.end();
    this.wind.effort = 0; this.wind.rest = 1; this.wind.winded = this.ctx.state.stamina < 1;
    this.claimed = true;
    const P = this.p, hint = `Space: hop · Shift: ${P.motor ? 'boost' : 'sprint'} · E: skid · H: ${v.kind === 'bike' ? 'bell' : 'beep'}`;
    if (schemed(this.ctx.input)) this.tell(P.hop ? hint : 'hint-moped', firstRide(this.ctx.input, v.kind, P), 6);
    else if (P.hop) this.tell(hint, hint, 6);
    else this.tell('hint-moped', 'Space: skid · Shift: boost · H: horn · L: lights', 6);
  }

  private keyed() { return this.ctx.input.pressed('vehicle'); }

  off(v: Car, go: () => void) {
    if (v !== this.v || this.fall) { go(); return; }
    const clear = markOff(this.ctx, v, this.side, this.foot);
    try { go(); } finally { clear(); }
  }

  private leave() {
    const v = this.v!, step = !this.fall && v.alive && this.keyed();
    this.board.end();
    const thrown = step ? dismount(this.ctx, v) : 0;
    if (step && !thrown) { this.board.alight(v); this.play('cloth', 0.4, 0.95); }
    const left = this.fall && this.fall.over > 0.5 && v.alive ? this.fall.side : thrown;
    this.view.end();
    if (this.fall) { this.fall.dispose(); this.fall = null; }
    if (this.c) { this.c.ask.down = this.c.ask.skid = false; this.c.ask.guide = this.c.ask.slow = this.c.ask.draft = 0; }
    this.hum('');
    this.stare(null);
    if (left) this.spills.abandon(v, left, !!thrown);
    this.parked = v.alive && v.chassis && !left ? { v, t: 0, from: clamp(v.roll, -0.8, 0.8) } : null;
    this.v = this.c = null;
  }

  before(dt: number) {
    ridersUnlock(this.ctx, this.host.all);
    this.spills.update(dt);
    this.board.update(dt); this.frame = dt;
    if (this.parked && dt > 0) this.settle(dt);
    const v = this.v, c = this.c;
    if (!v || !c || v.chassis !== c || this.host.current !== v) return;
    if (c.moved) { c.moved = false; this.getUp(); this.forget(); this.board.end(); }
    if (dt > 0) this.update(v, c, dt);
    this.pose(v, c, dt);
  }

  private settle(dt: number) {
    const q = this.parked!, v = q.v;
    q.t += dt;
    if (!v.alive || !v.chassis || v.driver !== 'none' || q.t > 1) { this.parked = null; return; }
    v.roll = q.from * (1 - smooth(0, 0.4, q.t)) + 0.1 * Math.sin(Math.PI * q.t) + Math.sin(q.t * 16) * 0.025 * (1 - q.t);
    v.pitch *= Math.exp(-dt * 10);
  }

  private update(v: Car, c: RideChassis, dt: number) {
    const { ctx } = this, S = ctx.services, st = ctx.state, P = this.p, A = c.ask, sp = c.speed;
    this.age += dt;

    const hit = this.crashWith ? Math.max(c.shock, this.crashForce) : c.shock, o = this.crashWith ?? (c.struck?.kind === 'vehicle' ? (c.struck.ref as Car | undefined) : undefined);
    const taken = this.taken, struck = this.crashForce > 0;
    if ((!struck || !o) && c.shock > 5 && !this.fall) this.weigh(c, o, hit);
    this.crashForce = this.taken = 0; this.crashWith = undefined;
    const open = !inTransit(ctx) && ctx.time > this.graceUntil && (ctx.time > this.calmUntil || (struck && !!o && !o.spec?.two));
    if (!this.fall && hit > 5 && open && (ridersMayBeRunOver() || !o) && S.player.mode === 'drive' && throws(hit, !!o && !o.spec?.two, c.skid > 0.5, P.top, !o && c.square)) {
      if (c.shock < 1) c.hitVel.copy(this.cruise);
      this.throwOff(v, c, o, hit, taken);
    } else if (struck && !this.fall && (ridersMayBeRunOver() || !o)) v.rider?.impact?.(this.crashAt, clamp(hit / 8, 0.3, 1));
    if (hit < 1) this.cruise.copy(c.preVel);
    if (this.v !== v) return;

    if ((this.surfT -= dt) <= 0) {
      this.surfT = 0.2;
      A.surface = underfoot(S, S.world?.surfaceAt(v.position.x, v.position.z, v.position.y) ?? '', v.position.x, v.position.y, v.position.z);
    }

    if (P.drain > 0) {
      let now = ownStamina(this.stamina, st.stamina, dt);
      const was = this.wind.winded;
      now = clamp(now + this.wind.step(P, c.sprinting, now, dt, A.draft), 0, 100);
      st.stamina = now;
      if (now < 30 && c.sprinting && !this.wind.winded && (this.breath -= dt) <= 0) { this.breath = 1.3; this.play('gasp', 0.3, 0.75); }
      if (this.wind.winded && !was) { this.play('gasp', 0.8, 0.9); this.tell('winded', schemed(ctx.input) ? winded() : 'Out of breath. Ease off Shift to recover.', 3); }
    } else {
      const now = ownStamina(this.stamina, st.stamina, dt), back = this.wind.step(P, c.sprinting, now, dt);
      if (v.kind === 'bike') st.stamina = now + back;
    }
    A.effort = this.wind.effort;
    if (c.sprinting && P.pedals && this.wind.effort > 0.1 && this.wind.effort < 0.5 && ctx.time - this.lastPush > 4) { this.lastPush = ctx.time; this.pitch.v += 0.35; this.play('grunt', 0.35, 1.1); }

    if (this.fall) {
      const I = ctx.input;
      const hurry = I.held('forward') || I.held('jump');
      if (!hurry) this.clenching = false;
      this.fall.update(dt, hurry && !this.clenching);
      A.held = this.fall.lag > 0.8;
      if (this.fall.returning) this.view.end();
      const slide = Math.hypot(c.preVel.x, c.preVel.z);
      const hard = !roughness(A.surface);
      this.hum(slide > 2.5 ? (hard ? 'scrape_loop' : 'skid_dirt') : '', clamp(slide / 12, 0, 0.5), 1.1);
      if (this.fall.done) this.getUp();
      return;
    }

    if (c.hops !== this.hops) {
      this.hops = c.hops;
      const big = clamp(P.hop / 4, 0.4, 1.2);
      this.pitch.v += 2.8 * big; this.dip.v -= 0.8 * big;
      ctx.input.rumble(0.15 * big, 60);
      this.play('swing', 0.5 * big, 0.7); this.play('cloth', 0.7);
      ctx.events.emit('vehicle:hop', { vehicle: v });
    }
    const plunge = this.plunge.step(c);
    if (plunge && open && harmAllowed() && S.player.mode === 'drive') {
      c.hitVel.copy(c.preVel); this.impact = plunge; this.rammed = false;
      this.throwOff(v, c, undefined, plunge, 0, true);
      return;
    }
    if (c.landings !== this.lands) {
      this.lands = c.landings;
      const f = clamp(c.touchdown / 5, 0.3, 1.2);
      this.pitch.v -= 1.4 * f; this.dip.v -= 1.6 * f;
      ctx.input.rumble(0.3 * f, 100);
      S.fx?.burst('dust', this.point(v, -v.spec.axles[1]), { count: 3, scale: 0.5 + 0.3 * f });
    }

    this.wake(v, c, dt);
    this.steerCrowd(v, c, dt);
    this.curbs(v, c, sp, dt);
    this.brushed(v, c);

    const skid = c.skid > 0.2 && sp > 2, rough = roughness(A.surface) > 0;
    if (skid) this.hum(rough ? 'skid_dirt' : 'skid', clamp(sp / 14, 0.15, 0.55) * (rough ? 1.4 : P.motor && !P.pedals ? 0.9 : 0.55), rough ? 1.2 : 1.5);
    else this.hum('');
  }

  private hum(name: string, volume = 0, pitch = 1) {
    if (name !== this.loopName) {
      this.loop?.stop(); this.loop = null; this.loopName = name;
      if (name) { this.loop = this.ctx.services.audio?.loop(name, { volume }) ?? null; this.loop?.setPitch(pitch); }
    }
    this.loop?.setVolume(volume);
  }

  private weigh(c: RideChassis, o: Car | undefined, force: number) {
    const v = this.v!, me = c.shock >= 1 ? c.hitVel : this.cruise;
    if (!o?.spec) { this.impact = impactOf(force, me.x, me.z); this.rammed = false; return; }
    const [ox, oz] = yawForward(o.yaw), u = o.chassis?.preVel;
    const them = { x: u?.x ?? ox * o.speed, z: u?.z ?? oz * o.speed, dx: o.position.x - v.position.x, dz: o.position.z - v.position.z };
    this.impact = impactOf(force, me.x, me.z, them);
    this.rammed = !o.spec.two && o.driver !== 'none' && rammedBy(me.x, me.z, them);
  }

  private throwOff(v: Car, c: RideChassis, o: Car | undefined, force: number, taken: number, plunged = false) {
    if (!harmAllowed()) { c.shock = 0; return; }
    if (refuseRide(v, o, 'eject') || sparedKind(c.struck?.kind)) { c.shock = 0; return; }
    const S = this.ctx.services, [fx, fz] = yawForward(v.yaw);
    const moving = c.hitVel.clone();
    let side = this.roll.x > 0 ? -1 : 1;
    if (o) {
      side = ((o.position.x - v.position.x) * -fz + (o.position.z - v.position.z) * fx) > 0 ? -1 : 1;
      const l = v.body!.linvel();
      if (Math.hypot(l.x, l.z) > Math.hypot(moving.x, moving.z)) moving.set(l.x, 0, l.z);
    }
    const hurt = fallHurt(this.impact, taken, this.ctx.state.health, this.rammed);
    if (hurt > 0) S.player.damage(hurt, 'crash');
    this.hurtAt = -9;
    if (this.v !== v) return;
    this.force = force;
    this.board.end();
    this.fall = new Fall(this.ctx, v, moving, side, () => { this.play('body_fall', 0.9); S.player.shake(0.3); }, { view: S.player.cameraYaw, shoved: this.rammed, daze: this.rammed ? Math.min(0.5, daze(this.impact)) : daze(this.impact), spill: plunged ? undefined : spillFor({ impact: this.impact, skid: c.skid > 0.5 || Math.abs(c.angle) > 0.3, rammed: this.rammed }, o) });
    c.ask.held = false;
    this.view.begin(S.player, this.ctx.camera.position, v.position, this.fall.pos);
    c.ask.down = true; c.ask.guide = c.ask.slow = c.ask.draft = 0; c.shock = 0;
    const I = this.ctx.input;
    this.clenching = I.held('forward');
    this.draftWant = this.draftHeld = 0; this.beside = null;
    this.chain = 0; this.weaver.reset(); this.closing.clear(); this.crashForce = 0; this.crashWith = undefined;
    S.player.shake(0.6);
    this.play('hurt', 0.6);
    this.tell('fell', schemed(I) ? wipedOut() : 'Wiped out! Press Space to get back on faster.', 3);
    this.ctx.events.emit('vehicle:fall', { vehicle: v, force, up: false });
  }

  private getUp() {
    if (!this.fall) return;
    this.view.end();
    if (this.fall.done && this.fall.gap < 1.6) { this.board.mount(this.v!, this.fall.pos, this.fall.yaw, true); const ch = this.ctx.services.player.character; if (ch && this.fall.who && this.board.holding) resume(ch.object, this.fall.who.object); }
    this.fall.dispose(); this.fall = null;
    const v = this.v!, c = this.c!;
    c.ask.down = false; c.shock = 0; c.stop(); c.moved = false;
    this.roll.set(clamp(v.roll, -0.3, 0.3));
    this.hops = c.hops; this.lands = c.landings;
    this.age = 1; this.calmUntil = this.graceUntil = this.ctx.time + 2;
    this.hum('');
    this.play('bike_mount', 0.8);
    this.ctx.events.emit('vehicle:fall', { vehicle: v, force: this.force, up: true });
  }


  private wake(v: Car, c: RideChassis, dt: number) {
    const sp = c.speed, A = c.ask, now = this.ctx.time;
    if ((this.draftT -= dt) <= 0) {
      this.draftT = 0.1;
      this.draftWant = 0;
      if (this.beside && (now > this.glanceUntil || !this.beside.alive)) this.beside = null;
      if (sp > 4 && c.skid < 0.3) {
        const [fx, fz] = yawForward(v.yaw), { x, y, z } = v.position, all = this.host.all;
        for (let i = 0; i < all.length; i++) {
          const o = all[i];
          if (o === v || o.driver !== 'ai' || o.speed < 3) continue;
          const dx = o.position.x - x, dz = o.position.z - z;
          if (Math.abs(dx) > 20 || Math.abs(dz) > 20 || Math.abs(o.position.y - y) > 2) continue;
          const f = dx * fx + dz * fz, l = dx * fz - dz * fx, align = Math.cos(o.yaw - v.yaw), two = !!o.spec.two;
          const gap = f - o.spec.l / 2 - v.spec.l / 2;
          this.draftWant = Math.max(this.draftWant, slipstream(gap, l, o.spec.w / 2, two ? 9 : 14, align, Math.min(sp, o.speed + 2)));
          if (two && !this.beside && align > 0.8 && f > -0.5 && f < 3.5 && Math.abs(l) < 4 && now - (this.glancedAt.get(o) ?? -99) > 12) {
            this.beside = o; this.glanceUntil = now + 1.1; this.glancedAt.set(o, now);
          }
        }
      }
    }
    A.draft = approach(A.draft, this.draftWant, dt * (this.draftWant > A.draft ? 1.5 : 1));
    this.draftHeld = A.draft > 0.5 || (this.drafted && A.draft > 0.1) ? this.draftHeld + dt : 0;
    if (this.draftHeld > 1 && !this.drafted) {
      this.drafted = true;
      this.play('whoosh_post', 0.6, 0.7);
      this.tell('draft', this.p.drain > 0 ? 'Drafting behind them: sprinting costs less stamina.' : 'Drafting behind them: you pick up speed more easily.', 3.5);
    } else if (!this.draftHeld) this.drafted = false;
  }


  private cast(v: Car, fx: number, fz: number, side: number, dist: number, mask: number = OBSTACLE) {
    from.x = v.position.x - fz * side; from.y = v.position.y + 0.75; from.z = v.position.z + fx * side;
    dir.x = fx; dir.z = fz;
    return this.ctx.physics.raycast(from, dir, dist, mask, v.body ?? undefined);
  }

  private steerCrowd(v: Car, c: RideChassis, dt: number) {
    const { ctx } = this, sp = c.speed, steer = v.ctl.steer, A = c.ask, [fx, fz] = yawForward(v.yaw), now = ctx.time;
    const lx = fz, lz = -fx;
    let help = 0, slow = 0;
    if (sp > 1.5 && c.skid < 0.3 && ctx.services.player.mode === 'drive') {
      const warned = (this.weaver.warned = now - this.rung < 4), R = warned ? clamp(sp * 2, 6, 20) : clamp(sp * 1.5, 5, 17), { x, y, z } = v.position;
      const bend = clamp((c.lean.x * maxYaw(this.p, sp, 1)) / sp, -0.15, 0.15);
      this.crowd.length = 0;
      for (const q of ctx.services.pedestrians?.near(x + fx * R * 0.5, z + fz * R * 0.5, R * 0.5 + 4) ?? []) {
        if (q.state === 'down' || q.state === 'hit' || Math.abs(q.position.y - y) > 2) continue;
        const dx = q.position.x - x, dz = q.position.z - z;
        const { ahead, left } = alongArc(dx * fx + dz * fz, dx * lx + dz * lz, bend, arc);
        if (ahead > 0 && ahead < R && Math.abs(left) < 1.6) { if (now - (this.passedAt.get(q.id) ?? -99) > 15) this.closing.add(q.id); }
        else if (ahead <= 0 && this.closing.delete(q.id) && Math.abs(left) < 1.8 && sp > 5.5) this.pass(v, q.id, sp);
        if (ahead < 0 || Math.abs(left) > 5 || this.crowd.length >= this.pool.length || charging(q, ahead, left, steer, this.weaver.out.yaw, sp, now)) continue;
        const w = this.pool[this.crowd.length], u = q.velocity;
        w.id = q.id; w.ahead = ahead; w.left = left;
        w.vAhead = u ? u.x * fx + u.z * fz : 0; w.vLeft = u ? clamp(u.x * lx + u.z * lz, -3, 3) : 0;
        w.scripted = q.state === 'npc' && Math.abs(w.vAhead) + Math.abs(w.vLeft) > 1;
        this.crowd.push(w);
      }
      if (this.crowd.length) {
        const o = this.weaver.step(this.crowd, sp, steer, (ahead, left) => {
          const a = (ahead * bend) / 2, f = ahead * Math.cos(a) - left * Math.sin(2 * a), l = ahead * Math.sin(a) + left * Math.cos(2 * a), d = Math.hypot(f, l) || 1;
          return !this.cast(v, (fx * f + lx * l) / d, (fz * f + lz * l) / d, 0, d + 0.5);
        }, dt);
        help = o.yaw; slow = o.slow;
      } else this.weaver.reset();
      if (this.closing.size > 40) this.closing.clear();

      this.hands = Math.abs(steer) > 0.1 ? 0 : this.hands + dt;
      if ((this.lineT -= dt) <= 0) { this.lineT = 0.1; this.line = this.follow(v, lx, lz); }
      if ((this.dodgeT -= dt) <= 0) { this.dodgeT = 0.05; this.dodge = this.glance(v, fx, fz, sp); }
      const evading = help !== 0 || (this.dodge !== 0 && steer * this.dodge > -0.3);
      if (!help) help = evading ? this.dodge : this.line * smooth(0.3, 1, this.hands) * smooth(2.5, 5, sp);
      if (evading && steer * help > 0) help = Math.sign(help) * Math.max(0, Math.abs(help) - Math.abs(c.lean.x) * maxYaw(this.p, sp, 1));
      A.guide += (help - A.guide) * (1 - Math.exp(-dt * (evading ? 16 : help ? 6 : 10)));
    } else { this.weaver.reset(); this.dodge = this.line = this.passing = 0; A.guide *= Math.exp(-dt * 8); }
    A.slow = slow;
  }

  private pass(v: Car, id: number, sp: number) {
    const now = this.ctx.time;
    if (this.passedAt.size > 200) this.passedAt.clear();
    this.passedAt.set(id, now);
    this.chain = now - this.lastPass < 6 ? this.chain + 1 : 1;
    this.lastPass = now;
    if (this.p.drain > 0) this.ctx.state.stamina = Math.min(100, this.ctx.state.stamina + 6);
    this.play('swing', 0.35, 0.8 + Math.min(0.5, this.chain * 0.06));
    if (this.chain === 4 || this.chain % 8 === 0) this.ctx.services.hud?.toast(`Smooth riding ×${this.chain}`, 1.5);
    this.ctx.events.emit('vehicle:weave', { vehicle: v, speed: sp, chain: this.chain });
  }

  private follow(v: Car, lx: number, lz: number) {
    const { x, z } = v.position, h = this.ctx.geo.nearestRoad(x, z, 4, isPath);
    if (!h || h.dist > h.road.width / 2 + 0.4) return 0;
    let err = wrapAngle(yawFromDir(h.dx, h.dz) - v.yaw);
    if (Math.abs(err) > Math.PI / 2) err = wrapAngle(err + Math.PI);
    return guide(err, (x - h.x) * lx + (z - h.z) * lz, h.road.width / 2);
  }

  private glance(v: Car, fx: number, fz: number, sp: number) {
    if (sp < 3) { this.passing = 0; return 0; }
    const nose = v.spec.l / 2, d = nose + clamp(sp * 0.5, 1.8, 5);
    const C = this.cast(v, fx, fz, 0, d);
    let L = this.cast(v, fx, fz, -0.36, d), R = this.cast(v, fx, fz, 0.36, d);
    if (!C && !L && !R) { L = this.cast(v, fx, fz, -0.18, d); R = this.cast(v, fx, fz, 0.18, d); }
    let hit = C;
    if (L && (!hit || L.dist < hit.dist)) hit = L;
    if (R && (!hit || R.dist < hit.dist)) hit = R;
    if (!hit || (C && L && R)) { this.passing = 0; return 0; }
    if (hit.tag?.kind === 'vehicle' && !passable(hit.tag.ref as Car, this.ctx.services.traffic)) return 0;
    if (Math.abs(hit.normal.x * fx + hit.normal.z * fz) < 0.35) { this.passing = 0; return 0; }
    const reach = Math.min(d + 1, hit.dist + 1.5), gap = Math.max(0.8, hit.dist - nose);
    const prefer = this.passing || (L && !R ? 1 : R && !L ? -1 : ((hit.normal.x * -fz + hit.normal.z * fx) >= 0 ? 1 : -1));
    for (const off of SHIFTS) for (let i = 0; i < 2; i++) {
      const side = i ? -prefer : prefer, o = side * off;
      if (this.passing && i) continue;
      if (this.cast(v, fx, fz, o - 0.36, reach) || this.cast(v, fx, fz, o + 0.36, reach) || this.cast(v, fx, fz, o, reach)) continue;
      this.passing = side;
      return -side * clamp((2.6 * off * sp) / (gap * gap), 0.35, 1.6);
    }
    this.passing = 0;
    return 0;
  }

  private brushed(v: Car, c: RideChassis) {
    const R = c.brush, knock = R.knock;
    R.knock = 0;
    if (knock < 0.3 && !(R.rub > 0.3 && R.since < 0.05 && this.ctx.time - this.rubbed > 1.5)) return;
    if (this.ctx.time - this.rubbed < 0.4) return;
    this.rubbed = this.ctx.time;
    const f = clamp(0.3 + knock / 3, 0.3, 1), [fx, fz] = yawForward(v.yaw), rightOfUs = R.outX * -fz + R.outZ * fx < 0;
    this.roll.v += (rightOfUs ? 0.8 : -0.8) * f;
    this.ctx.input.rumble(0.35 * f, 120);
    this.play('scrape', 0.5 * f, 1.4);
    this.ctx.services.fx?.burst('dust', { x: v.position.x + fx * 0.6 - R.outX * 0.3, y: v.position.y + 0.8, z: v.position.z + fz * 0.6 - R.outZ * 0.3 }, { count: 2, scale: 0.4 });
  }

  private curbs(v: Car, c: RideChassis, sp: number, dt: number) {
    const S = this.curbSeen;
    if (!this.ctx.services.world || sp < 1.5 || !(c.grounded || c.brush.climbing > 0)) {
      S[0].reset(); S[1].reset(); this.stoop *= Math.exp(-dt * 9);
      return;
    }
    const [fx, fz] = yawForward(v.yaw), { x, y, z } = v.position;
    this.curbY = y;
    const nose = -v.spec.axles[0], tail = -v.spec.axles[1], soon = nose + clamp(sp * 0.18, 0.6, 2);
    const up = this.lift(x + fx * soon, z + fz * soon) - this.lift(x + fx * nose, z + fz * nose);
    this.stoop += ((up > 0.07 && up < 0.45 ? smooth(2, 4, sp) : 0) - this.stoop) * (1 - Math.exp(-dt * 9));
    for (let i = 0; i < 2; i++) {
      const d = i ? tail : nose, step = S[i].step(x + fx * d, z + fz * d, this.lift);
      if (!step) continue;
      const k = clamp(sp / 10, 0.25, 1.2) * (this.p.cls === 'mountain' ? 0.7 : 1);
      this.pitch.v += (i ? -1 : 1) * Math.sign(step) * 0.9 * k;
      this.dip.v -= 0.9 * k;
      if (!i && step > 0 && sp > 3) c.ask.shove += sp * (1 - this.p.curb);
      if (this.ctx.time - this.lastCurb > 0.06) { this.lastCurb = this.ctx.time; this.ctx.input.rumble(0.22 * k, 70); }
    }
  }


  private pose(v: Car, c: RideChassis, dt: number) {
    const P = this.p, sp = Math.max(0, c.speed), st = this.state;
    st.effort = this.wind.effort; st.winded = this.wind.winded; st.cadence = c.revs; st.hopping = c.hopping; st.skid = c.skid; st.fallen = !!this.fall; st.draft = c.ask.draft;
    if (this.fall) {
      v.roll = st.lean = -this.fall.side * FLAT * this.fall.over + this.roll.x * (1 - this.fall.over);
      v.pitch = 0; v.slip = 0;
      v.position.y += lieLift(v.roll);
      return;
    }
    if (dt > 0) {
      const s = c.lean.x, k = smooth(1, 5, sp);
      const lead = (s + (c.asked - s) * 0.2) * maxYaw(P, sp, 1);
      const lat = (0.5 * c.yawRate + 0.5 * lead) * Math.min(sp, 11);
      let goal = clamp(Math.atan(lat / 9.81) * 0.85, -P.maxLean, P.maxLean) * smooth(0.5, 3.5, sp);
      if (c.hopping) goal *= 0.6;
      goal = goal * (1 - c.skid) + clamp(c.lean.x * 0.32, -0.35, 0.35) * smooth(1, 5, sp) * c.skid;
      const rock = P.pedals && c.revs > 0.3 ? (0.012 + 0.09 * this.wind.effort * (P.motor ? 0.5 : 1) + 0.05 * (1 - smooth(2, 6, sp))) * Math.sin(c.crank * Math.PI * 2) : 0;
      const prop = (1 - smooth(0.3, 2, Math.abs(c.speed))) * -(this.side || -1) * 0.07;
      const climb = this.side ? -this.side * 0.16 * Math.sin(Math.PI * (swingPhase() ?? clamp(this.age / 0.45, 0, 1))) : 0;
      this.roll.to(goal + prop + climb + rock, 14 - 3 * k, 0.95, dt);

      let pitch = clamp(c.load * 0.004, -0.04, 0.022);
      if (c.hopping) pitch = clamp((0.1 + c.preVel.y * 0.06) * Math.min(1, P.hop / 4), -0.14, 0.28);
      else pitch += 0.07 * this.stoop;
      this.pitch.to(pitch, c.hopping ? 18 : 14, 0.6, dt);
      this.dip.to(c.hopping ? -0.04 : P.pedals ? -0.01 * this.wind.effort : 0, 16, 0.55, dt);
      this.counter += ((-rock * 0.7 - goal * (P.cls === 'kick' ? 0.2 : 0.1)) - this.counter) * (1 - Math.exp(-dt * 20));
      this.gait = c.revs * 3.6;
    }
    v.roll = st.lean = clamp(this.roll.x, -0.85, 0.85);
    v.pitch = clamp(this.pitch.x, -0.2, 0.3);
    if (c.skid > 0.2 && !c.hopping) v.slip = c.grounded ? c.skid * clamp(sp / 8, 0.35, 0.8) : 0;
    else v.slip = P.cls === 'moped' ? v.slip : Math.min(v.slip, 0.15);
  }

  private look(v: Car, r: Character) {
    const c = this.c!, { x, y, z } = v.position, sp = c.speed;
    const turn = sp > 2 ? clamp(c.yawRate * 0.9 - c.angle, -1.1, 1.1) : 0;
    if (this.beside && Math.abs(turn) < 0.6) this.gaze.set(this.beside.position.x, this.beside.position.y + 1.5, this.beside.position.z);
    else if (Math.abs(turn) > (this.gazing ? 0.12 : 0.25)) {
      const [fx, fz] = yawForward(v.yaw + turn), d = clamp(sp * 1.2, 6, 14);
      this.gaze.set(x + fx * d, y + 1.2, z + fz * d);
    } else { this.stare(null); return; }
    this.stare(r);
  }
  private stare(r: Character | null) {
    if (r === this.gazing) return;
    this.gazing?.lookAt?.(null);
    this.gazing = r;
    r?.lookAt?.(this.eyes);
  }

  after() {
    const v = this.v, r = v?.rider;
    if (!v || !r || !v.riderMine) return;
    if (this.fall) { r.object.visible = false; this.stare(null); return; }
    this.look(v, r);
    const M = v.model;
    if (!this.proxy.has(r)) {
      this.proxy.add(r);
      const play = r.play.bind(r);
      const update = r.update.bind(r);
      r.play = (a: Anim, speed?: number) => play(a, a === 'ride' && this.v === v && (this.p.pedals || this.p.cls === 'veo') ? this.gait : speed);
      r.update = (t: number) => {
        update(t);
        if (this.v === v && this.c) { const now = r.crankTurn?.() ?? -1; this.c.crank = now >= 0 ? now : (this.c.crank + (this.gait / 3.6) * t) % 1; }
      };
      if (this.c) this.c.crank = 0;
      if (this.p.cls === 'veo') { play('ride', 4); update(0.9 * restTurn(M.fit)); play('ride', 0); }
    }
    const off = this.ctx.services.characters.seatOffset?.(M.anim);
    if (!off) return;
    body.makeRotationFromEuler(tilt.set(v.pitch, 0, v.roll));
    const [sx, sy, sz] = M.surface;
    const tuck = this.p.pedals ? -0.06 * this.wind.effort : 0;
    seat.makeRotationFromEuler(tilt.set(tuck, 0, this.counter));
    seat.setPosition(sx, sy + clamp(this.dip.x, -0.1, 0.04), sz);
    tmp.set(-off.x, -off.y, -off.z).applyMatrix4(seat);
    seat.setPosition(tmp);
    body.multiply(seat).decompose(r.object.position, r.object.quaternion, tmp);
    this.board.seat(v, r, this.frame);
  }
}
