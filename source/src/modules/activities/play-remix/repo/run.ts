import { pickupAllows } from '../../peaceful-missions/jobs/pickup.ts';
import type { XZ } from '../../../../core/data.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../../core/types.ts';
import type { ScoreMood } from '../../../audio/api.ts';
import type { FxEmitter, FxEmitterOpts, FxKind, FxOpts } from '../../../fx/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import { judged } from '../../nplay/goals.ts';
import type { Session } from '../../packs.ts';
import { stranded } from '../../packs/garage/extras.ts';
import type { Lot } from '../../packs/garage/lots.ts';
import { findSpot, where } from '../../packs/garage/parking.ts';
import { BAD, GOOD, Panel, WARN, type Bar } from '../../packs/jobs/panel.ts';
import { lineSeconds } from '../../packs/jobs/rules.ts';
import { markKind } from '../../play-fix/garage/marks.ts';
import { carCall, handedIn, isCar, needsCar } from '../../play-fix/garage/pickup.ts';
import { kit } from '../../plan.ts';
import { pick, type Sites } from '../../sites.ts';
import type { Atlas, Folk, FolkOpts, Gig, GigDef, Grade, Hint, Offer, Phase, Place, Rng, Run, Use } from './contract.ts';
import { Encore } from './encore.ts';
import { Body, fits } from './folk.ts';
import { bonusFor, conditionOf, felt, TOO_DENTED, total } from './rules.ts';
import type { Area, Clearing } from '../../play-world/api.ts';
import { due, rideOff, spotKey } from '../../play-world/garage/keep.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { kerbside, Scene } from '../../play-world/garage/pickup.ts';
import { castNameFor } from '../persona.ts';
import { recastOffer } from './people.ts';

export const DEZ = 'Dez (text)';

export const fetchText = (o: Offer) => o.goal ?? `Pick up ${o.client.whose} ${o.car.name} near ${o.place.name}`;
export const waitSpot = (o: Offer): XZ | null => (o.waits === undefined ? o.place.curb : o.waits);

export class LiveRun implements Run {
  readonly s: Session; readonly ctx: Ctx; readonly sites: Sites; readonly atlas: Atlas; readonly offer: Offer; readonly lot: Lot;
  readonly rng: Rng; readonly hard: number; readonly panel: Panel; readonly gig: Gig; readonly choices: string[] = [];
  phase: Phase = 'fetch';
  t = 0;
  car: Vehicle | null = null;
  client: Body | null = null;
  wheels: Vehicle | null = null;
  dents = 2;
  needWheels = true;
  keepsClient = false;
  hidden = false;
  tips = 0;
  private start = 100;
  private away = 0; private still = 0; private retry = 0; private stuckFor = 0;
  private target: XZ | null = null;
  private text = '';
  private note = '';
  private folk: Body[] = [];
  private timers: { t: number; fn: () => void }[] = [];
  private scene: Scene;
  private early: { at: XZ; yaw: number; o: FolkOpts; f: Body | null; tried: boolean }[] = [];
  private look = 0;
  private talkUntil = 0;
  private said = new Map<string, number>();
  private holds = new Map<string, { t: number; at: number }>();
  private marks = 0;
  private mood = '';
  private over = false;
  private greeted = false;
  private now = 0;
  private last: XZ;
  private def: GigDef;
  encore: Encore | null = null;

  constructor(s: Session, def: GigDef, offer: Offer, atlas: Atlas, lot: Lot, rng: Rng, hard: number) {
    recastOffer(offer);
    this.s = s; this.ctx = s.ctx; this.sites = s.sites; this.offer = offer; this.atlas = atlas; this.lot = lot; this.rng = rng; this.hard = hard;
    this.last = s.here; this.def = def;
    this.scene = new Scene(s, offer, lot, def.ground?.(offer));
    this.panel = new Panel(s.ctx, offer.title, s.color);
    s.cleanup(() => this.panel.remove());
    s.data.pickup = this;
    if (!pickupAllows(offer)) s.fail('Nothing to do here right now');
    this.gig = def.make(this, offer);
    this.goal(fetchText(offer), offer.place.curb);
    s.on('vehicle:crash', (e) => {
      const v = this.car;
      if (!v || (e.vehicle !== v && e.other !== v) || this.over) return;
      const force = this.phase === 'haul' && e.weighed ? felt(e.weighed.severity) : e.force;
      if (force > 0) this.gig.crashed?.(force, e.vehicle === v ? e.other : e.vehicle);
    });
    s.on('player:teleport', (e) => { if (this.phase === 'haul' && dist(this.last, [e.x, e.z]) > 60) s.fail('No shortcuts on this job'); });
    s.cleanup(() => { for (const f of this.folk) f.release(); });
    const w = waitSpot(offer);
    if (w) this.client = this.person(w, kit.yawTo(w, offer.place.lane), { name: offer.client.name, look: offer.client.look, anim: 'wave', role: 'client' }, 'client') as Body | null;
    if (def.wheels) this.lend();
    this.gig.begin?.();
    if (!this.car && this.gig.spawns !== false && this.scene.due()) this.spawnCar();
  }

  get me(): XZ { return this.s.here; }
  get carAt(): XZ { return this.car ? where(this.car) : this.offer.place.lane; }
  get driving() { return !!this.car && this.s.car === this.car; }
  get condition() { return this.car && this.phase === 'haul' ? conditionOf(this.start - this.car.health, this.dents) : 100; }

  private lend() {
    const mine = this.s.car;
    if (isCar(mine)) { this.wheels = mine; return; }
    const v = this.scene.lend(() => findSpot(this.s, this.me, null, 160));
    if (!v) return;
    v.tune?.({ accel: 1.25, grip: 1.15 });
    this.ctx.services.vehicles.setDamageRules?.(v, { floor: 40, scale: 0.4 });
    this.wheels = v; this.lent = true;
  }
  private lent = false;
  get afoot() { return this.phase === 'fetch' && !!this.wheels && needsCar(this.s.car) && this.needWheels; }

  parkAt(p: Place) { return kerbside(this.s, p); }

  spawnCar(spot?: { at: XZ; yaw: number }, o: SpawnOpts = {}) {
    if (this.car) return this.car;
    const v = this.scene.spawnCar(spot, o);
    if (!v) { this.s.fail('The car isn’t here'); return null; }
    this.car = this.s.data.car = v;
    if (this.target && dist(this.target, this.offer.place.curb) < 1) this.aim(where(v));
    this.gig.spawned?.(v);
    return v;
  }
  lock(why: string | null) { if (this.car) this.ctx.services.vehicles.setLocked?.(this.car, why !== null, why ? { reason: why } : undefined); }
  vehicle(kind: VehicleKind, at: XZ, yaw: number, o: SpawnOpts = {}, id?: string) { return this.scene.vehicle(kind, at, yaw, o, id); }
  drop(v: Vehicle | null) { this.scene.drop(v); }
  fate(v: Vehicle | null, f: 'stay' | 'go' | 'away' | 'park' | 'auto') { this.scene.fate(v, f); }
  left(id: string, at: XZ) { return id === 'car' ? this.scene.left(at) : this.scene.other(id, at); }
  clear(c: Clearing, area: Area) { this.scene.clear(c, area); }
  due(p: XZ) { return this.scene.due(p); }
  rideOff(f: Folk, v: Vehicle) { if (f.gone) return; if (rideOff(f.actor, v)) (f as Body).release(); else f.remove(); }
  free(v: Vehicle) {
    const S = this.ctx.services;
    S.traffic?.release(v);
    if (v.kinematic) v.setKinematic(false);
    v.control(0, 0, 0);
    v.driver = 'none'; v.unoccupied = false; v.indicator = null;
    S.vehicles.setDamageRules?.(v, null);
    S.vehicles.setLocked?.(v, false);
    if (stranded(this.ctx, v)) { S.vehicles.repair?.(v, Math.max(60, v.health)); v.recover?.(); }
    else if (v.health < 50) v.health = 50;
  }

  goal(text: string, at?: XZ | null) { this.text = text; if (at !== undefined) this.aim(at); this.show(); }
  aim(at: XZ | null) { this.target = at; this.show(); }
  progress(text: string) { this.note = text; }
  private show() {
    const st = this.s.step;
    if (this.afoot && this.wheels) { st.text = carCall(this.lent); st.at = where(this.wheels); this.hidden = false; return; }
    st.text = this.text; this.hidden = !this.target;
    if (this.target) st.at = this.target;
  }
  mark(at: XZ | (() => XZ), label: string, o: { color?: string; icon?: string; rival?: boolean } = {}) {
    return this.s.marker({ id: `pickup-${++this.marks}`, at, kind: o.rival ? 'rival' : markKind(at), icon: o.icon ?? (o.rival ? 'car' : 'target'), label, color: o.color ?? this.s.color });
  }
  use(u: Use) {
    const at = u.at, when = u.when ?? (at ? 'foot' : 'car');
    return this.s.prompt({
      label: u.label, radius: u.radius ?? 3.5,
      at: !at ? null : typeof at === 'function' ? () => this.s.ground(at()) : this.s.ground(at),
      ...(at ? {} : { priority: 1 }),
      enabled: () => !this.over && (when === 'any' || (when === 'car') === !!this.s.car) && (u.ready?.() ?? true),
      run: u.run,
    });
  }
  near(p: XZ, r: number) { return dist(this.me, p) < r; }
  parked(p: XZ, r = 10) {
    const key = `${Math.round(p[0])},${Math.round(p[1])}`, v = this.s.car;
    let h = this.holds.get(key);
    if (!h) this.holds.set(key, (h = { t: 0, at: this.now }));
    const dt = Math.min(0.1, this.now - h.at); h.at = this.now;
    h.t = v && dist(where(v), p) < r && Math.abs(v.speed) < 4 ? h.t + dt : 0;
    return h.t > 0.5;
  }
  seen(p: XZ) {
    const c = this.ctx.camera, dx = p[0] - c.position.x, dz = p[1] - c.position.z, d = Math.hypot(dx, dz);
    if (d < 25) return true;
    if (d > 260) return false;
    const q = c.quaternion, fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)), l = Math.hypot(fx, fz) || 1;
    return (dx * fx + dz * fz) / (d * l) > 0.45 && this.sites.clearLine([c.position.x, c.position.z], p);
  }
  route(a: XZ, b: XZ): Path | null {
    const pts = this.ctx.services.world?.route(a, b, 'drive') ?? [];
    return pts.length > 1 ? new Path(pts.map((at) => ({ at, width: 10 }))) : this.sites.graph('legal').route(a, b);
  }

  clock(seconds: number | null, why?: string) {
    this.s.time = seconds ?? undefined;
    if (why && this.s.plan.script) this.s.plan.script.timeout = why;
    if (seconds !== null && this.s.plan.script) this.s.plan.script.fastTravel = false;
  }
  later(t: number, fn: () => void) { this.timers.push({ t, fn }); }
  on<K extends keyof GameEvents>(name: K, fn: (e: GameEvents[K]) => void) { this.s.on(name, (e) => { if (!this.over) fn(e); }); }
  cleanup(fn: () => void) { this.s.cleanup(fn); }

  say(who: string, text: string) { this.s.hush(); this.talkUntil = 0; this.also(who, text); }
  also(who: string, text: string) { this.talkUntil = Math.max(this.now, this.talkUntil) + lineSeconds(text); this.s.say(who, text); }
  heard(text: string) { this.talkUntil = this.now + lineSeconds(text); }
  chat(who: string, text: string | readonly string[], key = '', every = 12) {
    if (this.now < this.talkUntil + 0.6) return false;
    if (key && this.now - (this.said.get(key) ?? -1e9) < every) return false;
    const line = typeof text === 'string' ? text : pick(text, this.rng);
    if (!line) return false;
    if (key) this.said.set(key, this.now);
    this.also(who, line);
    return true;
  }
  good(title: string, note = '') { this.panel.callout(title, GOOD, note); this.sound('checkpoint', 0.7); this.ctx.input.rumble?.(0.4, 120); }
  bad(title: string, note = '') { this.panel.callout(title, BAD, note); this.panel.flash(BAD); this.sound('error', 0.6); this.ctx.input.rumble?.(0.7, 200); }
  call(title: string, note = '') { this.panel.callout(title, WARN, note); this.sound('notify', 0.7); }
  tip(share: number, title: string) {
    this.tips += share;
    this.panel.callout(title, GOOD, `+$${Math.max(1, Math.round(share * this.s.plan.reward))} tip`);
    this.sound('coins', 0.7);
  }
  choose(what: string) { this.choices.push(what); }
  sound(name: string, volume = 1, at?: V3) { this.ctx.services.audio?.play(name, { volume, at }); }
  burst(kind: FxKind, at: V3, o?: FxOpts) { this.ctx.services.fx?.burst(kind, at, o); }
  emit(kind: FxKind, at: V3 | (() => V3 | null), o?: FxEmitterOpts): FxEmitter | null {
    const e = this.ctx.services.fx?.emit(kind, at, o) ?? null;
    if (e) this.s.cleanup(() => e.stop());
    return e;
  }
  music(level: number, mood?: ScoreMood) {
    const key = `${level.toFixed(1)}${mood}`;
    if (key === this.mood) return;
    if (!this.mood) this.s.cleanup(() => this.ctx.services.audio?.setIntensity?.(null));
    this.mood = key;
    this.ctx.services.audio?.setIntensity?.(level, mood);
  }
  fail(why: string) { this.s.fail(why); }

  person(at: XZ, yaw: number, o: FolkOpts = {}, id?: string): Folk | null {
    const i = id ? -1 : this.early.findIndex((q) => dist(q.at, at) < 0.5);
    if (i >= 0) {
      const [q] = this.early.splice(i, 1);
      if (q.f && !q.f.gone) {
        if (!o.name || q.f.name === o.name) { if (o.anim && q.f.actor.state === 'idle') q.f.play(o.anim); return q.f; }
        q.f.leave({ delay: 0 });
      }
    }
    return this.body(at, yaw, o, id);
  }
  private body(at: XZ, yaw: number, o: FolkOpts, id?: string) {
    const f = Body.make(this.ctx, at, yaw, o, kit.student(this.rng), (make, look) => {
      const name = o.name && castNameFor(look.gender, look.seed ?? 0, o.name) || o.who?.name, key = id ?? (name ? `p:${name}` : `p@${spotKey(at)}`);
      const was = this.scene.set?.get?.<{ a: Actor | null }>(key)?.a;
      if (was && !fits(was, look, this.ctx.services.characters)) this.scene.set.release(key, 'now');
      return this.scene.person(at, yaw, make, { id, name, anim: o.anim });
    });
    if (f) { f.playerAt = () => this.me; this.folk.push(f); }
    return f;
  }
  expect(at: XZ, yaw: number, o: FolkOpts = {}) { this.early.push({ at, yaw, o, f: null, tried: false }); this.look = 0; }
  forget(at: XZ) {
    const i = this.early.findIndex((q) => dist(q.at, at) < 0.5);
    if (i >= 0) this.early.splice(i, 1)[0].f?.leave({ delay: 2 });
  }
  prop(ids: readonly string[], at: XZ, yaw = 0, what = 'crate') { return this.scene.prop(ids, at, yaw, what); }
  beacon(fx: Markers, p: XZ, r = 3, color = this.s.color, icon: Icon = this.s.icon) { fx.beacon(p[0], p[1], r, color, icon, !this.sites.inVista(p)); }
  cue(fx: Markers, p: XZ, color = this.s.color, icon: Icon = this.s.icon) { fx.cue(p[0], p[1], color, icon); }

  private common(dt: number) {
    this.t += dt; this.now += dt;
    if (this.timers.length) {
      const due = this.timers.filter((q) => (q.t -= dt) <= 0);
      if (due.length) { this.timers = this.timers.filter((q) => q.t > 0); for (const q of due) { q.fn(); if (!this.s.live) return; } }
    }
    for (const f of this.folk) f.tick(dt);
    if (this.early.length && (this.look -= dt) <= 0) {
      this.look = 0.4;
      for (const q of this.early) if (!q.tried && due(this.ctx, q.at, 60, 1)) { q.tried = true; q.f = this.body(q.at, q.yaw, { anim: 'idle', ...q.o }); }
    }
    this.last = this.me;
  }
  private paint(dt: number, extra: Bar[] = []) {
    this.panel.bars([...(this.gig.bars?.() ?? []), ...extra]);
    this.panel.say(this.gig.hint?.() || this.encore?.hint || (this.t < 9 && this.phase === 'fetch' ? `For gold: ${this.offer.gold}` : ''));
    this.panel.tick(dt);
  }

  fetch(dt: number): boolean {
    if (!pickupAllows(this.offer)) return false;
    this.common(dt);
    if (!this.s.live) return false;
    if (!this.car && this.gig.spawns !== false && (this.retry -= dt) <= 0) { this.retry = 0.3; if (this.scene.due()) this.spawnCar(); }
    const c = this.client;
    if (c && !this.greeted && !c.gone && c.actor.state === 'idle' && this.near(c.at, 22)) { this.greeted = true; c.face(this.me); c.play('wave'); }
    this.gig.fetch?.(dt);
    if (!this.s.live) return false;
    const v = this.car;
    if (v) {
      if (!this.ctx.services.vehicles.all.includes(v)) { this.fail('The car is gone'); return false; }
      if (v.driver === 'none' && v.health < 30) { this.fail(`You wrecked ${this.offer.client.whose} ${this.offer.car.name}`); return false; }
    }
    if (this.wheels && !this.ctx.services.vehicles.all.includes(this.wheels)) this.wheels = null;
    this.show();
    this.s.step.progress = this.note || undefined;
    this.paint(dt);
    return this.driving && (this.gig.ready?.() ?? true);
  }

  haul() {
    const v = this.car!;
    this.phase = 'haul'; this.t = 0; this.note = ''; this.start = v.health;
    if (this.s.plan.script) this.s.plan.script.fastTravel = false;
    this.goal(`Drive it to ${this.lot.name}`, this.lot.at);
    if (this.wheels && this.wheels.owner === 'activities') this.drop(this.wheels);
    this.wheels = null;
    this.heard(this.offer.handover);
    this.gig.haul?.();
    if (this.def.focus === 'fetch' && this.def.encore !== false) this.later(6, () => { this.encore = Encore.offer(this); });
    this.later(0.1, () => { const c = this.client; if (c && !c.gone && !c.actor.vehicle && !this.keepsClient) c.leave({ bye: 'wave' }); });
  }

  drive(dt: number): boolean {
    this.common(dt);
    if (!this.s.live) return false;
    const v = this.car, who = `${this.offer.client.whose} ${this.offer.car.name}`;
    if (!v || !this.ctx.services.vehicles.all.includes(v)) { this.fail('The car is gone'); return false; }
    this.gig.drive?.(dt);
    if (!this.s.live) return false;
    this.encore?.tick();
    this.scene.near();
    const left = this.condition;
    if (left < TOO_DENTED) { this.fail(`Too many dents in ${who}`); return false; }
    this.stuckFor = stranded(this.ctx, v) ? this.stuckFor + dt : 0;
    if (this.stuckFor > 6) { this.fail(`${who} is stuck for good`); return false; }
    const st = this.s.step, grace = this.gig.grace?.() ?? 25;
    if (!this.driving) {
      if (handedIn(dist(where(v), this.lot.at), v.speed) && (this.gig.arrived?.() ?? true)) { this.settle(left); return true; }
      this.still = 0;
      this.away = Number.isFinite(grace) ? this.away + dt : 0;
      if (this.away > grace) { this.fail('You left the car behind'); return false; }
      if (Number.isFinite(grace)) { st.text = this.text; st.at = where(v); this.hidden = false; st.progress = `Get back in · ${Math.ceil(grace - this.away)}s`; }
      else { this.show(); st.progress = this.note || undefined; }
      this.paint(dt);
      return false;
    }
    this.away = 0;
    this.show();
    st.progress = this.note || (left >= 95 ? 'Showroom condition' : `Condition ${left}%`);
    this.paint(dt);
    this.still = this.near(this.lot.at, 11) && Math.abs(v.speed) < 4 && (this.gig.arrived?.() ?? true) ? this.still + dt : 0;
    if (this.still <= 0.5) return false;
    this.settle(left);
    return true;
  }

  private settle(left: number) {
    const s = this.s, g: Grade | undefined = this.gig.grade?.(), own = g?.score;
    s.score = total(own, left);
    s.bonus = bonusFor(s.plan.reward, own, left) + Math.round(this.tips * s.plan.reward);
    s.note = g?.note ?? (left >= 95 ? 'Not a scratch' : `Condition ${left}%`);
    if (g?.finale) s.plan.finale = ['Dez', g.finale];
    const rows = g?.rows ?? [];
    judged(s, [
      ...rows.map(([label, val]) => ({ label, v: 1, best: 1, step: 1, show: () => val })),
      { label: 'Condition', v: left, best: 100, step: 5, show: (n: number) => `${Math.round(n)}%`, aim: (n: number) => `${Math.round(n)}%+` },
    ], (vs) => total(own, vs[vs.length - 1]), s.score);
    this.result = { kind: this.offer.kind, variant: this.offer.variant, score: s.score, pay: s.plan.reward + s.bonus, condition: left, choices: [...this.choices], seconds: s.elapsed };
  }
  result: { kind: string; variant: string; score: number; pay: number; condition: number; choices: string[]; seconds: number } | null = null;

  draw(fx: Markers) {
    if (this.afoot && this.wheels) { this.cue(fx, where(this.wheels)); return; }
    if (this.phase === 'haul' && !this.driving && Number.isFinite(this.gig.grace?.() ?? 25)) { this.cue(fx, this.carAt); return; }
    this.encore?.draw(fx);
    if (this.gig.draw?.(fx) || !this.target) return;
    if (this.phase === 'fetch' && this.car && this.near(this.target, 60)) this.cue(fx, this.target);
    else this.beacon(fx, this.target, this.phase === 'haul' ? 4 : 3);
  }

  pilot(bold: boolean): Hint {
    const h = this.gig.pilot?.(bold) ?? {};
    if (this.afoot && this.wheels && !h.foot && !h.enter) return { ...h, enter: this.wheels };
    if (h.to || h.chase || h.enter || h.wait || h.path) return h;
    if (this.phase === 'fetch') return this.car ? { ...h, enter: this.car } : { ...h, to: this.target ?? this.offer.place.curb };
    if (!this.driving && this.car) return { ...h, enter: this.car };
    if (this.encore && !this.encore.done && !bold) return { ...h, to: this.encore.at, stop: false, press: this.near(this.encore.at, 40) ? 'KeyH' : undefined, moment: this.near(this.encore.at, 45) ? 'encore' : undefined };
    return { ...h, to: this.target ?? this.lot.at };
  }

  end(won: boolean) {
    if (this.over) return;
    this.over = true;
    try { this.gig.end?.(won); } catch (e) { console.warn('[activities] pickup end', e); }
    const v = this.car, S = this.ctx.services;
    if (won && v && S.player.vehicle === v) S.vehicles.exit();
    for (const f of this.folk) f.release();
    this.scene.end(won);
  }
}
