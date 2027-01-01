import { shielded } from '../peaceful-riders/rules.ts';
import { smallBackOut } from '../entry-hands/small.ts';
import { theftWords } from '../../../core/peaceful-theft/words.ts';
import { mayHarm, refuse, refuseRide } from '../peaceful-impact/block.ts';
import { waitingAt } from '../entry-yieldpush/climb.ts';
import { takeMine } from '../entry-hands/mine.ts';
import { truckBackOut } from '../entry-choose/truck.ts';
import { noteTaken } from '../../../core/peaceful-saves/carry.ts';
import { backOutSide } from '../entry-seats/backout.ts';
import { chooseWay } from '../carin/choose.ts';
import { direct } from '../carin/director.ts';
import { mayDrive, theftAllowed, watchOwn } from '../peaceful-entry/keys.ts';
import { JackFeel } from '../carin/feel.ts';
import { jackHolds, keepWay, keptWay } from '../carin/state.ts';
import { Object3D, Vector3 } from 'three';
import { Comers } from '../ncrowd/comers.ts';
import { borrowFreeFirst, borrowKept, borrowKnow, borrowLock, borrowMayNow, borrowOffered, borrowPrompt, borrowQuiet, borrowTick, borrowUnlock } from '../peaceful-entry/borrow.ts';
import { restsNow } from '../entry-riders/crash.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import { BreakIns } from '../njack/breakin.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import { Approach } from '../njack/approach.ts';
import { Alarm } from '../entry-alarm/alarm.ts';
import { catchesEarly, takeEarly } from '../bugenter/earlytake.ts';
import type { PlayerService } from '../../player/api.ts';
import type { DamageOpts, LockOpts, SpawnSpotOpts, Vehicle, VehicleCondition, VehicleKind, VehicleStatus } from '../api.ts';
import { openSide } from '../nbridge1/beside.ts';
import { keepSeated } from '../bugseat/shaken.ts';
import type { Controls } from '../chassis.ts';
import { roomierSide } from '../bugenter/swingroom.ts';
import { unshaken } from '../impact/anchor.ts';
import { Righting } from '../ncarin2/righting.ts';
import { inset, TURN_BACK } from '../limits.ts';
import { inTransit } from '../../../core/seamless/lock.ts';
import { askedSide } from '../ncarin2/side.ts';
import { feelToppled } from '../impact/topple.ts';
import { engineHealth } from '../bugdrive/engine.ts';
import type { Car } from '../vehicle.ts';
import { downed } from '../ncarin1/downed.ts';
import { wayIn } from '../ncarin1/wayin.ts';
import { Doors } from './doors.ts';
import { harmAllowed } from '../../player/peaceful-harm/block.ts';
import { Ground, type Lot } from './ground.ts';
import { Halting } from './halting.ts';
import { Lineup } from './models.ts';
import { Still } from '../ncarin2/still.ts';
import { hillBrake } from '../ncarin2/hill.ts';
import { clipOr, People } from './people.ts';
import { stepTruck } from '../entry-strain/takeover.ts';
import { awaitsDriver, boardBus, leaveBus, openForDriver } from '../entry-seats/busdriver.ts';
import { dropCarry } from '../keys-drive/carry.ts';
import { schemed } from '../keys-drive/hints.ts';
import { rescueOf } from '../keys-drive/rescue.ts';
import { BAIL, bailDamage, CAB_REACH, clamp, conditionOf, CRITICAL, DAMAGED, ease, gapTo, grabbable, hurt, offerScore, type Seeker } from './rules.ts';
import { frame, Lives, spot, upness, type FleetHost, type Life } from './state.ts';
import { coverTheftOff, coverTumbleOff } from '../peaceful-cover/off.ts';
import { coverMayWalk } from '../peaceful-cover/wheel.ts';

const AMBIENT = new Set(['vehicles', 'traffic']);
const RANK: Record<VehicleCondition, number> = { ok: 101, damaged: DAMAGED, critical: CRITICAL, wrecked: 0, flooded: -1 };
const ROLLOVER = 6;
const STUCK = 4;
const EARLY = 0.3;

interface Feedback { cue?(name: string, o?: { strength?: number; sound?: string; skip?: string[] }): boolean }

type Actor = PlayerService & { perform?(anim: Anim, seconds?: number, opts?: { face?: number; hold?: boolean }): Promise<boolean> };

export class RoadLife {
  readonly ground: Ground;
  readonly people: People;
  readonly lineup: Lineup;
  readonly comers: Comers;
  private doors: Doors;
  private ctx: Ctx; private host: FleetHost;
  private lives = new Lives();
  private rng: () => number;
  private later: { at: number; fn: () => void }[] = [];
  private scanT = 0;
  private breakIns: BreakIns;
  private coasting: Life | null = null;
  private approach: Approach;
  private jackFeel: JackFeel;
  private alarm: Alarm;

  private offered: Car | null = null;
  private last: Car | null = null;
  private seen = new Map<Car, { t: number; ok: boolean }>();
  private from = new Vector3();
  private keyed = false;
  private ousted = false;
  private settling = false;
  private refusedAt = -9;
  private righting: Righting;
  private halting = new Halting();

  private gas = 0; private stuck = 0; private fall = 0;
  private misfire = 0; private cut = -1;
  private still: Still | null = null;

  constructor(ctx: Ctx, host: FleetHost, lot: Omit<Lot, 'all'>) {
    this.ctx = ctx; this.host = host;
    watchOwn(() => host, () => ctx.services.vehicles);
    this.rng = ctx.rng('roadlife');
    this.breakIns = new BreakIns(ctx, (v) => this.kept(v), (v) => this.board(v));
    this.lineup = new Lineup(() => ctx.assets.entries.values());
    this.approach = new Approach(ctx, (v) => this.kept(v), (v) => this.board(v));
    this.jackFeel = new JackFeel(ctx);
    this.alarm = new Alarm(ctx, this.approach);
    this.ground = new Ground(ctx, { ...lot, all: host.all });
    this.righting = new Righting(ctx, host);
    this.doors = new Doors(ctx);
    feelToppled(ctx, (v, loss) => this.hurt(v, loss));
    this.people = new People(ctx, this.ground, this.rng, this.doors, (v) => this.kept(v));
    this.comers = new Comers(ctx, { all: host.all, unpark: (v) => host.unpark?.(v), target: () => this.target, kept: (v) => this.kept(v), parking: lot.parking }, this.people, ctx.rng('comers'));
    this.people.blink = (v) => this.comers.blink(v);
    borrowKnow(this);
  }

  start() {
    const S = this.ctx.services;
    this.ctx.interactions.add({ action: 'unstick', at: null, label: () => this.help(), enabled: () => !!this.help() && S.player.mode === 'drive', run: () => {} });
    this.ctx.interactions.add({ action: 'vehicle', at: null, label: '', priority: -10, theft: () => { const v = this.early(); return !!v && theftWords(this.label(v)); }, enabled: () => this.ctx.input.pressed('vehicle') && !!this.early(), run: () => { const v = this.early(); if (v) takeEarly(v, this.approach, (q) => this.board(q)); } });
    if (schemed(this.ctx.input)) { const R = rescueOf(this.host); this.ctx.events.on('vehicle:exit', () => { R.clear(); dropCarry(this.ctx.input); }); this.ctx.events.on('player:teleport', () => R.clear()); }
    this.ctx.events.on('player:teleport', () => { this.settling = false; this.stuck = 0; this.seen.clear(); this.halting.drop(); if (this.host.current) this.doors.end(this.host.current); });
    this.ctx.events.on('traffic:handover', ({ vehicle, reason }) => {
      const v = vehicle as Car;
      if (reason !== 'hit' || !v?.alive || v.spec.two || v.owner !== 'traffic' || v.driver !== 'ai' || v.unoccupied) return;
      const l = this.lives.of(v);
      l.struck = this.ctx.time; l.blamed = this.dist(v) < 20; keepSeated(l);
    });
    this.still = new Still(this.ctx);
  }

  private toast(t: string, sec = 3) { this.ctx.services.hud?.toast(t, sec); }
  private sound(name: string, volume = 1, at?: V3, pitch = 1) { this.ctx.services.audio?.play(name, { volume, at, pitch }); }
  private get shared() { return (this.ctx.services as { feedback?: Feedback }).feedback; }
  private buzz(k: number, ms = 120) { if (!this.shared) this.ctx.input.rumble?.(k, ms); }
  private cue(name: string, sound: string, k: number, ms: number) {
    if (this.shared?.cue) { this.shared.cue(name, { sound, strength: Math.min(1, k * 2), skip: ['fx', 'shake'] }); return; }
    this.sound(sound, 0.8); this.buzz(k, ms);
  }
  private refuse(t: string) {
    if (this.ctx.time - this.refusedAt < 1) return;
    this.refusedAt = this.ctx.time;
    this.toast(t, 2); this.cue('refuse', 'error', 0.2, 80);
  }
  private after(sec: number, fn: () => void) { this.later.push({ at: this.ctx.time + sec, fn }); }
  private dist(v: Car) { const p = this.ctx.services.player?.position ?? this.ctx.chunks.focus; return Math.hypot(p.x - v.position.x, p.z - v.position.z); }


  get target() { return !this.host.current && this.offered?.alive && mayDrive(this.offered) ? this.offered : null; }

  status(veh: Vehicle): VehicleStatus {
    const v = veh as Car, l = this.lives.get(v), condition = conditionOf(v.health, v.flooded);
    return { condition, drivable: condition !== 'wrecked' && condition !== 'flooded', flipped: upness(v) < 0.5, water: v.depth, locked: !!borrowLock(v, l?.lock) };
  }

  setLocked(veh: Vehicle, locked: boolean, o: LockOpts = {}) {
    const v = veh as Car;
    if (!v?.alive) return;
    const l = this.lives.of(v), had = !!l.lock;
    l.lock = locked ? { ...o } : null;
    if (had && !locked && this.dist(v) < 25) this.ctx.services.audio?.play('car_lock', { at: v.position });
  }

  holdDriver(veh: Vehicle, reason: string | null) { const v = veh as Car; if (v?.alive) this.lives.of(v).hold = reason; }
  setDamageRules(veh: Vehicle, r: DamageOpts | null) { const v = veh as Car; if (v?.alive) this.lives.of(v).rules = r && { ...r }; }
  findSpawnSpot(kind: VehicleKind, x: number, z: number, o?: SpawnSpotOpts) { return this.ground.find(kind, x, z, o); }
  kept(v: Car) { const l = this.lives.get(v); return borrowKept(v) || !!l && !!(l.lock || l.hold || l.rules); }
  forget(v: Car) {
    const l = this.lives.get(v);
    if (l) { l.alarm?.loop?.stop(); this.lives.map.delete(v); }
    this.doors.end(v);
    if (this.last === v) this.last = null;
  }

  repair(veh: Vehicle, health = 100) {
    const v = veh as Car;
    if (!v?.alive) return;
    v.health = clamp(Number.isFinite(health) ? health : 100, 0, 100);
    const l = this.lives.of(v);
    if (v.health > 0 && v.wrecked) v.wrecked = false;
    if (v.flooded && v.health > 0) this.host.recover(v);
    if (v === this.host.current) { this.fall = 0; this.cut = -1; }
    this.silence(l);
    this.judge(l, false);
    this.ctx.events.emit('vehicle:repaired', { vehicle: v, health: v.health });
  }


  pick(prev: Car | null): Car | null { return (this.offered = this.approach?.car ?? this.choose(prev, 0)); }

  private get free() { const S = this.ctx.services; return !this.host.current && S.player?.mode === 'foot' && !S.interiors?.inside; }
  private early() {
    if (this.target || !this.free) return null;
    const { x, z } = this.ctx.services.player.velocity, sp = Math.hypot(x, z);
    const v = sp > 2 ? this.choose(null, Math.min(1.8, sp * EARLY)) : null;
    return v && !v.spec.two && !borrowLock(v, this.lives.get(v)?.lock) && catchesEarly(v) ? v : null;
  }
  private whyNot() {
    const p = this.ctx.services.player.position, [fx, fz] = yawForward(this.ctx.services.player.cameraYaw ?? this.ctx.services.player.yaw);
    let near: Car | null = null, d = 3;
    for (const v of this.host.all) {
      const dx = v.position.x - p.x, dz = v.position.z - p.z;
      if (Math.abs(dx) > 12 || Math.abs(dz) > 12 || v.spec.two || !borrowOffered(v) || Math.abs(v.position.y - p.y) > 2.5 || !mayDrive(v)) continue;
      const g = gapTo({ x: v.position.x, z: v.position.z, yaw: v.yaw, w: v.spec.w, l: v.spec.l, seat: 0 }, p.x, p.z);
      if (g < d && (v.disabled ? g < 2.4 : grabbable(v.speed) ? g < 2.2 && this.aftOfCab(v, p) : dx * fx + dz * fz > 0)) { d = g; near = v; }
    }
    if (near && !borrowQuiet(near)) this.refuse(near.flooded ? 'The engine is flooded' : near.disabled ? 'This car is wrecked' : grabbable(near.speed) ? 'Get in by the door at the front' : 'That car is moving too fast');
  }

  private cabOnly(v: Car) {
    if (v.spec.l < 7 || !AMBIENT.has(v.owner) || (this.kept(v) && !borrowKept(v))) return false;
    const hw = v.spec.w / 2;
    const open = (s: number, dz: number) => {
      const a = spot(v, s * hw, 0.8, v.seat.z + dz), b = spot(v, s * (hw + 1), 0.8, v.seat.z + dz);
      return !this.ctx.physics.raycast(a, { x: b.x - a.x, y: 0, z: b.z - a.z }, 1.1, GROUP.static | GROUP.prop | GROUP.vehicle, v.body ?? undefined);
    };
    return (open(-1, -0.3) && open(-1, 0.3)) || (open(1, -0.3) && open(1, 0.3));
  }
  private aftOfCab(v: Car, p: V3) { return v.spec.l >= 7 && Math.abs(frame(v, p.x, p.z)[1] - v.seat.z) > CAB_REACH && !borrowLock(v, this.lives.get(v)?.lock) && this.cabOnly(v);
  }

  private choose(prev: Car | null, early: number): Car | null {
    const p = this.ctx.services.player, { x, y, z } = p.position, sp = Math.hypot(p.velocity.x, p.velocity.z);
    const [fx, fz] = sp > 1.5 && !p.firstPerson ? [p.velocity.x / sp, p.velocity.z / sp] : yawForward(p.cameraYaw ?? p.yaw);
    const s: Seeker = { x, z, fx, fz, speed: sp };
    if (downed(p)) return null;
    let best: Car | null = null, score = Infinity;
    for (const v of this.host.all) {
      const dx = x - v.position.x, dz = z - v.position.z;
      if (Math.abs(dx) > 13 || Math.abs(dz) > 13 || !borrowOffered(v) || !grabbable(v.speed, v === prev, v.spec.two)) continue;
      const l = this.lives.get(v);
      if (v.disabled || borrowLock(v, l?.lock)?.hidden || shielded(v)) continue;
      const rise = v.position.y - y;
      if (!mayDrive(v)) continue;
      if (rise < -2.2 || (rise > 2.2 && (rise > v.spec.h + 1 || upness(v) > 0.5))) continue;
      const bias = (borrowLock(v, l?.lock) ? 1.2 : v.owner === 'activities' ? -1 : v === this.last ? -0.35 : 0) + (v.health < CRITICAL ? 0.6 : 0);
      const c = { x: v.position.x, z: v.position.z, yaw: v.yaw, w: v.spec.w, l: v.spec.l, seat: v.seat.z, two: v.spec.two, bias };
      let k = offerScore(s, c, v === prev, early);
      if (k < score && v.spec.l >= 7 && offerScore(s, { ...c, cab: true }, v === prev, early) === Infinity && this.cabOnly(v)) k = Infinity;
      if (k < score && !coverMayWalk(v)) continue;
      if (k < score && this.reachable(p.position, v)) { score = k; best = v; }
    }
    return borrowFreeFirst(this.host.all, best, prev, (q) => this.choose(q, early));
  }

  private reachable(p: V3, v: Car) {
    const known = this.seen.get(v);
    if (known && this.ctx.time - known.t < 0.25) return known.ok;
    const ok = wayIn(this.ctx.physics, p, v);
    if (this.seen.size > 20) this.seen.clear();
    this.seen.set(v, { t: this.ctx.time, ok });
    return ok;
  }

  label(v: Car) {
    if (!mayDrive(v)) return '';
    const says = borrowPrompt(v); if (says) return says;
    const lock = this.lives.get(v)?.lock;
    if (lock) return lock.reason ? `Locked: ${lock.reason}` : `${v.name} is locked`;
    if (v.spec.two) return `${v.driver === 'ai' && !coverTheftOff() ? 'Steal' : 'Ride'} ${v.name}`;
    if (this.approach?.car) return 'Leave it';
    if (v.driver === 'ai' && !v.unoccupied && !coverTheftOff()) return `Steal ${v.name}`;
    const forced = this.breakIns.label(v); if (forced) return forced;
    return upness(v) < 0.5 ? `Flip over and drive ${v.name}` : `Drive ${v.name}`;
  }

  exitLabel(v: Car) { return this.lives.get(v)?.hold ? 'Stay in the vehicle' : null; }

  board(v: Car) {
    if (!mayDrive(v) || !borrowMayNow(v)) return;
    borrowUnlock(v);
    if (!v.spec.two && !this.approach?.car && !keptWay(v)) keepWay(v, chooseWay(this.ctx, v, this.ctx.services.player.position));
    if (this.approach?.board(v)) return;
    if (!coverMayWalk(v)) { keepWay(v, null); return; }
    const lock = this.lives.get(v)?.lock;
    if (!lock && theftAllowed() && this.breakIns.board(v)) return;
    if (!lock && borrowQuiet(v) && !grabbable(v.speed, true, v.spec.two)) { keepWay(v, null); return; }
    if (!lock && this.righting?.ask(v, () => this.board(v))) return;
    if (!lock) {
      if (!grabbable(v.speed, true, v.spec.two)) { keepWay(v, null); if (!v.spec.two) this.refuse('That car is moving too fast'); return; }
      const go = () => boardBus(this.ctx, v, () => { if (!coverMayWalk(v)) { keepWay(v, null); return; } this.keyed = true; try { this.host.enter(v); } finally { this.keyed = false; } }, () => this.people.standing(v), () => this.kept(v));
      const P = this.ctx.services.player as PlayerService & { comeDown?(v: Vehicle, go: () => void): boolean };
      if (v.spec.two || v.spec.l >= 7 || upness(v) < 0.9 || !P.comeDown?.(v, () => { if (v.alive && !v.disabled && !this.lives.get(v)?.lock) go(); })) go();
      return;
    }
    keepWay(v, null);
    this.sound('door_locked', 1, v.position); this.buzz(0.2, 90);
    if (lock.reason || !borrowQuiet(v)) this.toast(lock.reason ?? 'This vehicle is locked', 2.2);
    this.flash(v);
    if (lock.reason || !borrowQuiet(v)) this.ctx.events.emit('vehicle:locked', { vehicle: v });
  }

  private flash(v: Car) {
    if (v.indicator || v.spec.two) return;
    v.indicator = 'hazard';
    this.after(0.67, () => { if (v.indicator === 'hazard' && v.health > 0) v.indicator = null; });
  }

  taking(v: Car) {
    this.from.copy(this.ctx.services.player.position);
    if (v.spec.two) return;
    const l = this.lives.of(v);
    this.ousted = theftAllowed() && v.kind !== 'police' && !v.unoccupied && (v.driver === 'ai' || (!!l.leaving && v.driver === 'none' && this.people.ready));
    if (this.ousted && v.driver === 'none') this.oust(v);
    l.leaving = l.struck = 0;
    this.doors.end(v);
  }
  private oust(v: Car) {
    if (coverTheftOff()) return;
    const way = this.keyed ? keptWay(v) : null;
    this.people.jacked(v, this.from, way ? (way.side > 0 ? 'right' : 'left') : this.keyed ? this.doors.walkedTo(v) : undefined);
  }

  eject(v: Car) {
    if (coverTheftOff()) return true;
    if (v.unoccupied) return true;
    if (v.spec.two) return false;
    this.oust(v);
    return true;
  }

  entered(v: Car, stolen: boolean) {
    if (coverTheftOff()) stolen = this.ousted = false;
    const S = this.ctx.services;
    keepWay(v, null);
    this.offered = null; this.last = v;
    this.gas = this.stuck = this.fall = 0; this.cut = -1; this.misfire = 1; this.settling = false;
    stolen ||= this.ousted; this.ousted = false;
    if (stolen) noteTaken(v);
    if (v.spec.two) return;
    const l = this.lives.of(v);
    l.coast = 0;
    this.silence(l); this.judge(l, false);
    if (!this.keyed) return;
    if (upness(v) < 0.5) this.host.recover(v);
    this.doors.begin(v, false, this.from); takeMine(v, stolen);
    this.settling = true;
    if (stolen && !v.unoccupied) {
      S.player.shake(0.15);
      this.sound('body_rustle', 1.3);
      if (v.spec.mass < 6000) v.rollV += (Math.sign(frame(v, this.from.x, this.from.z)[0]) || -1) * 0.35;
      if (Math.abs(v.speed) > 1) this.sound('tire_chirp', 0.5);
    } else if (!stolen && this.breakIns.owned(v)) { this.flash(v); this.buzz(0.12, 70); if (v.kind !== 'bus') this.sound('car_lock', 0.4, v.position); }
    if (l.cond === 'critical') this.after(1.2, () => { if (this.host.current === v) this.toast('This engine is about to give out', 2.5); });
  }

  leave() {
    const v = this.host.current;
    if (!v) return;
    const S = this.ctx.services, hold = this.lives.get(v)?.hold;
    if (hold) { this.toast(hold, 2.5); this.cue('refuse', 'door_locked', 0.2, 90); return; }
    if (v.spec.two) { this.host.exit(); return; }
    const pick = askedSide(this.ctx.input);
    if (!this.halting.ask(v, pick)) this.getOut(v, pick);
  }

  private getOut(v: Car, pick: number) {
    const S = this.ctx.services;
    const vel: V3 = v.body?.isValid() ? { ...v.body.linvel() } : { x: 0, y: 0, z: 0 }, speed = Math.hypot(vel.x, vel.z);
    this.settling = false;
    if (S.player.turnBack?.(() => this.host.exit(), waitingAt(v))) { this.doors.end(v); return; }
    this.through(v, pick || backOutSide(S.player, v) || truckBackOut(v) || smallBackOut(v), () => this.host.exit());
    if (upness(v) < 0.5) return;
    if (!((speed < BAIL || coverTumbleOff()) && leaveBus(this.ctx, v, () => this.people.standing(v), () => this.kept(v)))) { this.doors.begin(v, true, S.player.position); takeMine(v); }
    const side = Math.sign(frame(v, S.player.position.x, S.player.position.z)[0]) || -1;
    if (v.spec.mass < 6000) { v.heaveV += 0.2; v.rollV += side * 0.2; }
    if (speed >= BAIL && harmAllowed()) this.bail(this.lives.of(v), vel, speed);
  }

  private through(v: Car, side: number, fn: () => void) {
    side = openSide(v, side) || roomierSide(this.ctx.physics, v);
    if (!side) { fn(); return; }
    let a = v.object.children.find((c) => c.name === 'anchor_exit');
    const own = !!a, was = a?.position.x ?? 0;
    if (!a) { a = new Object3D(); a.name = 'anchor_exit'; v.object.add(a); }
    a.position.x = side * (Math.abs(was) || 1);
    try { fn(); } finally { if (own) a.position.x = was; else a.removeFromParent(); }
  }

  private bail(l: Life, velocity: V3, speed: number) { if (!harmAllowed()) return;
    const S = this.ctx.services, P = S.player, wet = this.ground.wet(P.position.x, P.position.z, P.position.y);
    l.coast = this.ctx.time + 4; this.coasting = l;
    const e = { vehicle: l.v as Vehicle, velocity, speed, damage: wet ? Math.round(bailDamage(speed) / 3) : bailDamage(speed), handled: false };
    if (!mayHarm()) e.damage = 0;
    this.ctx.events.emit('vehicle:bailout', e);
    if (P.mode !== 'foot') return;
    if (wet) S.fx?.burst('splash', { x: P.position.x, y: P.position.y + 0.1, z: P.position.z }, { count: 12, scale: 1.2 });
    this.sound(wet ? 'splash_big' : 'body_fall', clamp(0.7 + speed / 40, 0.8, 1.4), undefined, 0.95 + this.rng() * 0.1);
    if (!wet) this.after(0.25, () => this.sound('scuff_hard', 1.2));
    P.shake(clamp(speed / 30, 0.3, 0.8));
    if (e.handled) return;
    if (refuse('bailout')) return;
    P.damage(e.damage, 'bailout');
    const act = P as Actor;
    if (wet || P.mode !== 'foot' || !act.perform) return;
    const face = yawFromDir(velocity.x, velocity.z);
    if (speed > 14) void act.perform('down', clamp(speed / 14, 1, 1.8), { hold: true, face });
    else void act.perform(clipOr(this.ctx, 'land_hard', 'jump_land'), 0.9, { hold: true, face });
  }


  drive(v: Car, k: Controls) {
    this.halting.brake(v, k);
    this.gas = v.disabled || k.handbrake ? 0 : k.throttle;
    if (this.doors.boarding(v) || jackHolds(v) || awaitsDriver(v)) { k.throttle = k.steer = 0; k.brake = 0.8; k.boost = k.handbrake = false; this.gas = 0; }
    else if (this.cut > -0.3 && k.throttle > 0 && !v.disabled) k.throttle *= 0.15 + 0.85 * ease(-this.cut / 0.3);
  }

  parked(v: Car) { return awaitsDriver(v) ? 1 : this.coasting?.v === v && this.coasting.coast > this.ctx.time && !v.depth ? 0.12 : hillBrake(v, this.ctx.time); }


  hurt(v: Car, loss: number) {
    if (loss <= 0) return;
    v.health = hurt(v.health, loss, (v.spec.two ? this.lives.get(v) : this.lives.of(v))?.rules);
  }

  crash(v: Car, o: Car | undefined, dv: number, ix: number, iz: number, was: 'parked' | 'driven' | 'empty') {
    const S = this.ctx.services, mine = this.host.current;
    if (refuseRide(v, o, 'roadlife')) return;
    this.jolt(v, dv, ix, iz);
    if (o && !unshaken(v, o)) this.jolt(o, dv, -ix, -iz);
    const struck = mine && (v === mine ? o : o === mine ? v : undefined);
    if (!struck || struck.spec.two || !AMBIENT.has(struck.owner)) return;
    const l = this.lives.of(struck);
    if (theftAllowed() && struck === o && was === 'parked' && o.owner === 'vehicles' && o.health > 0 && dv > 4 && this.rng() < 0.4) {
      for (const q of this.lives.map.values()) if (q.alarm) return;
      l.alarm = { until: this.ctx.time + 8, loop: S.audio?.loop('car_alarm', { at: o.position, volume: 0.6 }) ?? null };
      o.indicator = 'hazard';
    }
  }

  private silence(l: Life) {
    if (!l.alarm) return;
    l.alarm.loop?.stop(); l.alarm = null; l.v.lights = false;
    if (l.v.indicator === 'hazard') l.v.indicator = null;
  }

  private jolt(v: Car, dv: number, ix: number, iz: number) {
    if (v.spec.two) return;
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw), lx = ix * c - iz * s, lz = ix * s + iz * c, n = Math.hypot(lx, lz) || 1;
    const k = clamp(dv / 12, 0.25, 1.4) * (v.spec.mass > 5000 ? 0.5 : 1);
    v.pitchV -= (lz / n) * k * 0.8;
    v.rollV += (lx / n) * k;
    v.heaveV -= 0.35 * k;
  }

  private judge(l: Life, tell = true) {
    const v = l.v, now = conditionOf(v.health, v.flooded), was = l.cond;
    if (now === was) return;
    l.cond = now; l.since = this.ctx.time;
    if (v === this.host.current && tell && !v.spec.two && (now === 'damaged' || now === 'critical') && RANK[now] < RANK[was]) {
      const bad = now === 'critical';
      this.toast(bad ? 'Engine failing. Find another ride soon' : 'Engine damaged. The car is losing power', 2.5);
      if (!this.shared) this.after(0.6, () => { if (this.host.current !== v) return; this.sound('bus_chime', 0.7, undefined, bad ? 0.8 : 1); this.buzz(bad ? 0.45 : 0.25, bad ? 300 : 150); });
    }
    this.ctx.events.emit('vehicle:condition', { vehicle: v, condition: now });
  }


  update(dt: number) {
    borrowTick();
    const held = this.host.current;
    if (held && inTransit(this.ctx)) this.halting.drop();
    if (held && this.halting.due(dt, held)) {
      const P = this.ctx.services.player, go = () => this.getOut(held, this.halting.side);
      if (P.mode === 'drive' && !this.lives.get(held)?.hold) { if (P.asKeyed) P.asKeyed(go); else go(); }
    } else if (!held) this.halting.drop();
    const now = this.ctx.time, mine = this.host.current;
    if (!mine && !this.target && this.ctx.input.pressed('vehicle') && this.free && !this.ctx.interactions.active.some((q) => q.action === 'vehicle')) this.whyNot();
    borrowTick();
    this.righting?.update(dt);
    this.doors.update(dt, mine);
    openForDriver(dt);
    this.still?.update(dt);
    if (this.settling && mine && !this.doors.boarding(mine) && !awaitsDriver(mine)) {
      this.settling = false;
      if (mine.spec.mass < 6000) { mine.heaveV -= 0.3; mine.rollV -= (Math.sign(mine.seat.x) || -1) * 0.25; }
      this.buzz(0.15, 60);
    }
    this.approach.update(dt); this.alarm?.update(dt);
    stepTruck(dt); direct(dt); this.jackFeel.update(dt);
    for (let i = this.later.length - 1; i >= 0; i--) if (this.later[i].at <= now) this.later.splice(i, 1)[0].fn();
    const sweep = (this.scanT -= dt) <= 0;
    if (sweep) this.scanT = 0.5;
    for (const l of this.lives.map.values()) {
      const v = l.v;
      this.judge(l);
      if (l.struck) {
        if (v.driver === 'none') { l.struck = 0; l.leaving = now + 0.8; } else if (v.kinematic || v.driver !== 'ai' || now - l.struck > 40) l.struck = 0;
      }
      if (l.leaving && now > l.leaving && restsNow(v, now - l.leaving)) {
        l.leaving = 0;
        if (v.driver === 'none' && v.kind !== 'police' && this.dist(v) < 70) this.people.abandon(v, l.blamed);
      }
      if (l.alarm) {
        if (now > l.alarm.until || v.disabled || v.driver !== 'none') this.silence(l);
        else { l.alarm.loop?.setPosition(v.position); v.lights = (now * 1.5) % 1 < 0.5; }
      }
      if (sweep && v !== mine && !l.alarm && !l.leaving && !l.struck && !this.kept(v) && now > l.coast && now - v.lastCrash > 10) this.lives.map.delete(v);
    }
    this.breakIns.update(dt);
    if (schemed(this.ctx.input)) rescueOf(this.host).step(mine, this.ctx.services.player.mode === 'drive', dt);
    if (mine && !mine.spec.two) this.watch(mine, dt);
    this.comers.update(dt);
    if (this.people.busy) this.people.update(dt);
  }

  late() { if (this.people.count) this.people.late(); }

  private watch(v: Car, dt: number) {
    const P = this.ctx.services.player, live = P.mode === 'drive', sp = Math.abs(v.speed), c = v.chassis;
    this.cut = Math.max(-1, this.cut - dt);
    if (!live || !c || v.disabled) { this.stuck = this.fall = this.gas = 0; return; }
    if (v.flipped > ROLLOVER) {
      this.host.recover(v);
      this.toast('Back on your wheels', 1.5);
      return;
    }
    const beached = c.grounded < 2 && sp < 1;
    this.fall = beached ? this.fall + dt : 0;
    const trying = Math.abs(this.gas) > 0.5 && sp < 0.8 && !v.depth;
    this.stuck = trying ? this.stuck + dt : Math.max(0, this.stuck - dt * (sp > 2 ? 4 : 0.6));
    if (v.health < CRITICAL && this.gas > 0.5 && v.speed > 3 && (this.misfire -= dt) <= 0 && engineHealth(this.ctx, v) < CRITICAL) this.sputter(v);
  }

  wedged(v: Car) {
    if (schemed(this.ctx.input)) { const R = rescueOf(this.host); this.stuck = R.wedged(v) ? STUCK + 1 : 0; if (v === this.host.current) R.clear(); }
    const stuck = this.stuck > STUCK && v === this.host.current && !v.spec.two && inset(this.ground.bounds, v.cur.x, v.cur.z) > TURN_BACK && upness(v) > 0.5;
    this.stuck = this.fall = 0;
    if (v === this.host.current && !v.spec.two) this.after(0.3, () => { if (this.host.current === v) { v.heaveV -= 0.6; this.cue('bump', 'bump_suspension', 0.3, 140); } });
    return stuck;
  }

  private help() {
    const v = this.host.current;
    if (schemed(this.ctx.input)) return rescueOf(this.host).label(v);
    if (!v || v.spec.two || v.disabled) return '';
    return v.flipped > 1 ? 'Flip vehicle over' : this.stuck > STUCK || this.fall > 3 ? 'Reset vehicle' : '';
  }

  private sputter(v: Car) {
    const S = this.ctx.services, ill = 1 - engineHealth(this.ctx, v) / CRITICAL, vel = v.chassis!.preVel;
    this.misfire = 2.8 - ill * 1.4 + this.rng();
    this.cut = 0.18 + ill * 0.25;
    v.pitchV -= 0.25;
    const pipe = v.model.exhaust[0]?.[1];
    if (pipe && !v.object.userData.electric) {
      this.sound(S.audio?.has?.('engine_misfire') ? 'engine_misfire' : 'backfire', 0.7 + ill * 0.4, undefined, 0.85 + this.rng() * 0.25);
      S.fx?.burst('smoke', spot(v, pipe[0], pipe[1], pipe[2]), { count: 2, scale: 0.35, color: '#222222', velocity: vel.clone().multiplyScalar(0.8) });
    }
    S.player.shake(0.06 + ill * 0.06);
  }
}
