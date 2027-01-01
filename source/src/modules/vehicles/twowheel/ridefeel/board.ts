import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import { carryAboard } from '../../../characters/animseat/handoff.ts';
import { endSwing, stepOff, stepOn, swingOff, swingOn, swinging, swingSpot } from '../../../characters/animseat/swingover.ts';
import type { Anim, Character } from '../../../characters/api.ts';
import type {} from '../../../skate/api.ts';
import { fitMounts } from '../../entry-mount/mount.ts';
import type { Car } from '../../vehicle.ts';
import { clamp, smooth } from '../model.ts';

export const SWING = 0.35, STEP_OFF = 0.3;
const BESIDE = 0.4;

export class SwingOn {
  t = 0;
  readonly walk: number;
  readonly pace: number;
  readonly at = new Vector3();
  turn: number;
  seated = 0;
  private from: Vector3;
  private by: Vector3;
  private yaw0: number;
  private yaw1: number;

  constructor(from: Vector3, yaw: number, seatZ: number) {
    this.from = from.clone();
    this.by = new Vector3((from.x > 0 ? 1 : -1) * BESIDE, from.y, seatZ);
    if (Math.abs(from.x) < BESIDE && Math.abs(from.z - seatZ) < 0.4) this.by.copy(from);
    const d = this.by.distanceTo(from);
    this.walk = d < 0.3 ? 0 : clamp(d / 6.5, 0.1, 0.25);
    this.pace = this.walk ? d / this.walk : 0;
    if (!this.walk) this.by.copy(from);
    this.turn = this.yaw0 = wrapAngle(yaw);
    this.yaw1 = d > 0.8 ? wrapAngle(yaw + wrapAngle(yawFromDir(this.by.x - from.x, this.by.z - from.z) - yaw) * 0.4) : this.yaw0;
    this.at.copy(from);
  }

  get walking() { return this.t < this.walk; }
  get done() { return this.t >= this.walk + SWING; }

  step(dt: number, seat: Vector3) {
    this.t += dt;
    if (this.walking) {
      const u = this.t / this.walk;
      this.at.lerpVectors(this.from, this.by, u);
      this.turn = this.yaw0 + wrapAngle(this.yaw1 - this.yaw0) * smooth(0, 1, u);
      return;
    }
    const u = this.t - this.walk;
    this.seated = smooth(0, SWING, u);
    this.at.lerpVectors(this.by, seat, this.seated);
    this.turn = this.yaw1 * (1 - smooth(0, SWING * 0.8, u));
  }
}

interface Held { ch: Character; update: Character['update']; play: Character['play']; mine: [Character['update'], Character['play']]; live: boolean }

const eu = new Euler(0, 0, 0, 'YXZ'), q = new Quaternion(), inv = new Quaternion(), spot = new Vector3();
const CALM = new Set<Anim>(['idle', 'walk', 'run', 'sprint', 'catch_breath']);

let stepping: Board | null = null;
export const steppingOn = (v: object) => stepping?.spot(v) ?? null;

export class Board {
  private ctx: Ctx;
  private v: Car | null = null;
  private on: SwingOn | null = null;
  private held: Held | null = null;
  private asked: [Anim, number | undefined] = ['idle', undefined];
  private fitted = false;
  private sat = false;
  private t = 0;
  private fresh = false;
  private going = false;
  private unseen = 0;
  private shown = true;
  private last = new Vector3();
  private lastTurn = new Quaternion();
  private lastYaw = 0;
  private rider: Character | null = null;
  private aboard: Character | null = null;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    fitMounts();
    ctx.events?.on('skate:mount', () => { if (!this.on) this.end(); });
  }
  get holding() { return !!this.on; }
  spot(v: object) {
    const S = this.on, c = this.v;
    if (!S || !c || c !== v) return null;
    const s = swingSpot(c);
    if (s) return s;
    const p = S.at.clone().applyQuaternion(c.object.quaternion).add(c.object.position);
    return { x: p.x, y: p.y, z: p.z, yaw: c.yaw + S.turn, u: S.seated };
  }

  private begin(v: Car) {
    const ch = this.ctx.services.player.character;
    const h: Held = (this.held = { ch, update: ch.update, play: ch.play, mine: [ch.update, ch.play], live: true });
    h.mine = [
      (dt) => { if (!h.live) h.update.call(ch, dt); else if (!this.on) this.off(h, dt); },
      (a, s) => { if (h.live) this.hear(h, a, s); else h.play.call(ch, a, s); },
    ];
    [ch.update, ch.play] = h.mine;
    this.v = v; this.asked = ['idle', undefined];
    this.t = this.unseen = 0; this.sat = this.fresh = this.going = false; this.shown = true;
    const fit = v.model.fit;
    this.fitted = !!fit;
    if (fit) ch.fitRide?.(fit);
  }

  private reset(h: Held, a: Anim) { h.play.call(h.ch, a, 0); h.update.call(h.ch, 1.2); this.fresh = true; }

  mount(v: Car, stood: Vector3, face: number, anew = false) {
    this.end();
    const P = this.ctx.services.player, ch = P.character;
    if (!ch || P.mode !== 'drive') return;
    inv.copy(v.object.quaternion).invert();
    spot.subVectors(stood, v.object.position).applyQuaternion(inv);
    if (Math.hypot(spot.x, spot.z) > 3 || Math.abs(spot.y) > 1.2) return;
    spot.y = clamp(spot.y, -0.4, 0.4);
    this.begin(v); this.rider = null;
    this.on = new SwingOn(spot, face - v.yaw, v.seat.z);
    swingOn(ch, v, stood, face, anew);
    if (!anew) stepping = this;
    if (anew || ch.object.position.distanceTo(stood) > 2) this.reset(this.held!, 'idle');
  }

  alight(v: Car) {
    this.end();
    const P = this.ctx.services.player;
    if (!P.character || P.mode !== 'foot' || P.dead || this.last.distanceTo(P.position) > 2.6) return;
    this.begin(v); swingOff(P.character, v, this.rider);
    this.reset(this.held!, v.model.anim);
    if (this.rider) this.held!.ch.followRide?.(this.rider, 'off');
    this.rider = null;
    this.sat = true;
  }

  private hear(h: Held, a: Anim, s: number | undefined) {
    if (this.on) return;
    this.asked = [a, s];
    if (!CALM.has(a)) this.end();
    else if (!this.sat && (this.going || !swinging())) h.play.call(h.ch, a, s);
  }

  seat(v: Car, r: Character, dt: number) {
    const O = v.object;
    this.last.copy(r.object.position).applyQuaternion(O.quaternion).add(O.position);
    this.lastTurn.multiplyQuaternions(O.quaternion, r.object.quaternion);
    this.lastYaw = v.yaw;
    const S = this.on, h = this.held;
    if (!S || !h || this.v !== v) { this.rider = r; return true; }
    this.shown = r.object.visible;
    r.object.visible = false;
    const o = h.ch.object;
    o.visible = this.shown;
    if (swinging()) {
      if (!this.sat) { this.sat = true; h.play.call(h.ch, v.model.anim, 0); }
      if (stepOn(v, this.last, this.lastTurn, dt)) S.t = S.walk + SWING;
      this.fresh = false;
    } else if (this.fresh) this.fresh = false;
    else if (dt > 0) {
      S.step(dt * (Math.abs(v.ctl.throttle) > 0.1 || Math.abs(v.speed) > 1 ? 1.6 : 1), r.object.position);
      if (S.walking) h.play.call(h.ch, 'walk', clamp(S.pace, 1.5, 3.5));
      else if (!this.sat) { this.sat = true; h.play.call(h.ch, v.model.anim, 0); }
    }
    if (!swinging()) {
      o.position.copy(S.at).applyQuaternion(O.quaternion).add(O.position);
      o.quaternion.slerpQuaternions(q.setFromEuler(eu.set(0, v.yaw + S.turn, 0)), this.lastTurn, S.seated);
    }
    h.update.call(h.ch, dt);
    carryAboard((this.aboard = h.ch), v);
    if (!S.done) { if (this.sat) h.ch.followRide?.(r); return false; }
    r.followRide?.(h.ch, 'on');
    this.rider = r;
    this.end();
    return true;
  }

  private off(h: Held, dt: number) {
    const P = this.ctx.services.player, o = h.ch.object;
    this.unseen = 0;
    if (P.vehicle || P.mode !== 'foot') { this.end(); h.update.call(h.ch, dt); return; }
    this.going ||= Math.hypot(P.velocity.x, P.velocity.z) > 0.5;
    if (swinging()) {
      if (this.sat) { this.sat = false; this.fresh = false; h.play.call(h.ch, 'idle'); }
      else if (this.going) h.play.call(h.ch, ...this.asked);
      const done = stepOff(P.position, P.yaw, dt, this.going);
      h.update.call(h.ch, dt);
      if (done) { h.play.call(h.ch, ...this.asked); this.end(); }
      return;
    }
    if (this.fresh) this.fresh = false;
    else {
      if (this.sat) { this.sat = false; h.play.call(h.ch, ...this.asked); }
      this.t += dt * (this.going ? 1.3 : 1);
    }
    const k = 1 - smooth(0, STEP_OFF, this.t);
    const yaw = this.going ? o.rotation.y : P.yaw;
    o.position.lerpVectors(spot.copy(this.going ? o.position : P.position), this.last, k);
    o.quaternion.slerpQuaternions(q.setFromEuler(eu.set(0, this.lastYaw + wrapAngle(yaw - this.lastYaw), 0)), this.lastTurn, k);
    h.update.call(h.ch, dt);
    if (this.t >= STEP_OFF) this.end();
  }

  update(dt: number) {
    if (this.held && !this.on && (this.unseen += dt) > 0.25) this.end();
  }

  end() {
    const h = this.held, v = this.v;
    if (stepping === this) stepping = null;
    if (this.aboard && !this.on) { carryAboard(this.aboard, null); this.aboard = null; }
    if (!h || !v) return;
    const ch = h.ch, on = !!this.on;
    h.live = false;
    this.held = null; this.on = null; this.v = null;
    endSwing(on && this.ctx.services.player.vehicle !== v);
    if (ch.update === h.mine[0]) ch.update = h.update;
    if (ch.play === h.mine[1]) ch.play = h.play;
    if (on) h.play.call(ch, 'idle'); else if (this.sat) h.play.call(ch, ...this.asked);
    if (this.fitted) ch.fitRide?.(null);
    this.fitted = false;
    if (!on) return;
    ch.object.rotation.set(0, v.yaw, 0);
    if (this.ctx.services.player.vehicle !== v) return;
    ch.object.visible = false;
    if (v.rider) v.rider.object.visible = this.shown;
  }
}
