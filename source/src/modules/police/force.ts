import { shelterFigures } from '../../core/intrusion.ts';
import { inTransit, underLock } from '../../core/seamless/lock.ts';
import * as THREE from 'three/webgpu';
import { Nearby, type NearbyHost } from './people-search/nearby.ts';
import type { Building, Road, XZ } from '../../core/data.ts';
import { followers } from './move-action/followers.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../core/geo.ts';
import { Vandal, type VandalDesk } from './npolice/vandal.ts';
import { GROUP } from '../../core/physics.ts';
import { chart } from './nhome/chart.ts';
import { leftover, tendQuests, watchQuests as watchJobs } from './people-quest3/index.ts';
import { calmForce, mayBowl } from './peaceful-lead/block.ts';
import type { Ctx } from '../../core/types.ts';
import { channel } from './nhome/channel.ts';
import type { Anim, Appearance, Character, Gender } from '../characters/api.ts';
import { seatPartner } from './bugseat/partner.ts';
import { newOfficer, personaFor, settle, shownBy } from './people-cops/persona.ts';
import { air, nextBy, note, sayAs, speakerOf, type Desk as Speakers } from './people-cops/speakers.ts';
import { signOf } from './tactics/radio.ts';
import { climbOut, climbingOut } from '../characters/animcarin/officer.ts';
import { Crews } from './crew.ts';
import { roadblocks, type Roadblocks } from './bugtraffic/index.ts';
import type { Ped } from '../pedestrians/api.ts';
import { Riders } from './npolice/riders.ts';
import type { Vehicle } from '../vehicles/api.ts';
import { pullOut } from './bugenter/pullout.ts';
import { Arrests } from './njack/stage.ts';
import type { ChaseOptions, Crime, PoliceService } from './api.ts';
import { strideOf } from '../pedestrians/people-street/stride.ts';
import { cruising, joinTraffic, takeBack } from './cruise.ts';
import { Skater } from './nchase/skater.ts';
import { knockable, reeling } from './knocked.ts';
import { oust, ousting } from './nbridge1/ousted.ts';
import { Scenes } from './nfence/scene.ts';
import { patrolDoor, strayPatrol } from './njack/patrol.ts';
import { walkBeat } from './njam/beat.ts';
import { Witnesses, type Desk } from './npolice/witness.ts';
import type { Host } from './tactics/host.ts';
import { hubOf } from './pursuit/hub.ts';
import { keepApart } from './nchase2/spacing.ts';
import { Tactics } from './tactics/tactics.ts';
import { Boarding } from './bugactors/boarding.ts';
import { Chopper } from './chopper.ts';
import { AirSupport, type AirHost } from './air/support.ts';
import { CRIME_TEXT, ESCALATE, LEVEL_TEXT, LINES } from './chatter.ts';
import { approach, Driver, type Body, type DriveGoal } from './driver.ts';
import { Wrench } from './njack/wrench.ts';
import { clamp, dist, isStreet, laneOf, laneOffset, Obstacles, Path, RoadGraph, smooth, type Edge, type Snap } from './nav.ts';
import { Decks } from './nbridge1/decks.ts';
import { staysAboard } from './entry-riders/aboard.ts';
import { openPassages } from './npolice/walls.ts';
import { Torches } from './npolice/torch.ts';
import { findStations, releasePoint, type Station } from './stations.ts';
import { units } from './bugtraffic/livery.ts';
import type { Units } from './bugtraffic/units.ts';
import { Manhunt } from './bugenter/manhunt.ts';
import { Glows, strobe } from './visuals.ts';
import { Discharge } from './njack/discharge.ts';
import { strobeGlow } from './rendering/strobe.ts';
import { fineFor, pedHitSeverity, ramSeverity, RESPONSE, Wanted } from './wanted.ts';
import { leaveFor } from '../../core/seamless/tripflow-land.ts';
import { BUMP, hitWeight, ramWeight, remark, TRIFLE, type Notice } from './tolerance/tolerance.ts';
import { watchWindDown, windingDown } from './people-jobs/winddown.ts';
import { Tumbles } from './npolice/tumble.ts';
import { mayHarm, refuseBy } from '../../core/peaceful-vehicles.ts';
import { awaitsRuling, settleQuests, watchQuests } from './people-quest1/index.ts';
import { berth } from './people-quest1/berth.ts';

type CarMode = 'patrol' | 'chase' | 'search' | 'parked' | 'block' | 'leave';
type CopMode = 'patrol' | 'chase' | 'search' | 'return' | 'down' | 'leave' | 'hold';

interface Car {
  v: Vehicle; d: Driver; mode: CarMode; y: number;
  crew: number; flank: boolean; repath: number; goal: XZ; sees: boolean;
  age: number; idle: number; edge?: { e: Edge; fwd: boolean };
  slot: number; check: number; stops: { x: number; z: number; node: string; road: Road; back: number }[]; red: number; avoid: Set<Edge>; road: Road | null; rank: number; cutting: boolean; pulling: boolean; lane: number;
  fix: number;
}

interface Cop {
  id: number; position: THREE.Vector3; yaw: number; state: CopMode; ch: Character; look: Appearance; gender: Gender; name: string;
  car: Car | null; path: Path | null; s: number; goal: XZ; repath: number;
  speed: number; sees: boolean; timer: number; stamina: number; stuck: number; age: number; anim: string; side: number; fresh: boolean; anchor: XZ; anchorT: number; push: XZ; wait: number; grab: number;   barred: boolean;
}

const QUALITY = { low: { cars: 3, cops: 4, patrol: 1 }, medium: { cars: 4, cops: 6, patrol: 1 }, high: { cars: 6, cops: 8, patrol: 2 }, ultra: { cars: 7, cops: 10, patrol: 2 } };

export class Force implements PoliceService {
  suspended = false;
  readonly wanted = new Wanted();
  readonly cars: Car[] = [];
  readonly cops: Cop[] = [];
  readonly units: Vehicle[] = [];
  readonly roads: RoadGraph;
  readonly walks: RoadGraph;
  readonly obs: Obstacles;
  private decks: Decks;
  stations: Station[] = [];
  readonly tac: Tactics;
  readonly callers: Witnesses;
  arrest = 0;
  known: XZ = [0, 0];
  private knownVel: XZ = [0, 0];
  private ctx: Ctx;
  private rng: () => number;
  readonly nearby: Nearby;
  private q: (typeof QUALITY)['high'];
  private glows = new Glows();
  private torches = new Torches(this.glows.group);
  private nextId = 1;
  private sightT = 0;
  private thinkT = 0;
  private spawnT = 0;
  private blockT = 0;
  readonly blocks: Roadblocks;
  private talkT = 0;
  private amnesty = 0;
  private routes = 0;
  private seen = false;
  private everSeen = false;
  private door: XZ | null = null;
  private sawEnter = false;
  private sprint = 7.5;
  private pace = 0;
  chopper: Chopper | null = null;
  private air: AirSupport | null = null;
  private lastPos: XZ = [NaN, NaN];
  private seenAt = -99;
  private skater = new Skater();
  private still = 0;
  private wrench?: Wrench;
  private racing = false;
  private hist: { t: number; vx: number; vz: number }[] = [];
  private mine = new Set<number>();
  private riders: Riders;
  private bust: { t: number; stage: number; done: boolean } | null = null;
  private arrests: Arrests;
  private lastSearch = false;
  private warnedArrest = false;
  private slot = 0;
  readonly squads: Units;
  private held = 0;
  private trail: XZ[] = [];
  private discharge: Discharge;
  private targetRoad: { x: number; z: number; s: Snap | null } = { x: Infinity, z: 0, s: null };
  private hinted = false;
  private called = false;
  private lostTrail = false;
  private tumbles: Tumbles;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    calmForce(this);
    this.squads = units(ctx, this);
    this.rng = ctx.rng('police');
    this.riders = new Riders(ctx);
    this.q = QUALITY[ctx.config.quality] ?? QUALITY.high;
    this.tumbles = new Tumbles(ctx);
    const { data } = ctx;
    this.roads = new RoadGraph(data.roads);
    this.discharge = new Discharge(ctx);
    this.walks = new RoadGraph(data.roads, (r) => r.kind === 'footway' || r.kind === 'path' || r.kind === 'cycleway', 3);
    this.obs = new Obstacles({ ...data, bounds: data.manifest.bounds });
    this.nearby = new Nearby(ctx, this as unknown as NearbyHost);
    this.decks = new Decks(data.roads, this.obs, (x, z) => this.groundY(x, z, 1e4) - this.groundY(x, z, -1e4) > 0.8);
    openPassages(this.obs, this.roads, () => this.trail);
    ctx.scene.add(this.glows.group);
    this.blocks = roadblocks(ctx, this);
    this.arrests = new Arrests(ctx, this as unknown as Host);
    this.tac = new Tactics(ctx, this as unknown as Host);
    this.callers = new Witnesses(ctx, this as unknown as Desk);
    calmForce(this);
  }

  get level() { return this.wanted.level; }
  get searching() { return this.wanted.searching; }
  get pursuing() { return this.level > 0 && (this.arrest > 0 || this.seen || (this.everSeen && !this.searching && !this.wanted.gaveUp)); }
  get escape() { return this.wanted.escape; }
  get officers() { return this.cops; }
  get indoorOfficers() { return followers(this.tac.inside && this.indoors ? this.tac.inside.squad : null); }
  get searchArea() { return this.searching ? { at: this.known, radius: this.resp.radius } : null; }
  private get resp() { return RESPONSE[this.level]; }
  private get S() { return this.ctx.services; }
  private get P() { return this.ctx.services.player; }
  private pick<T>(a: T[]) { return a[Math.floor(this.rng() * a.length)]; }

  start() {
    const { events, interactions } = this.ctx;
    this.stations = findStations(this.ctx.data, this.obs, (b) => this.S.buildings?.entrances(b) ?? b.entrances);
    for (const [i, s] of this.stations.entries()) this.S.hud?.addMarker({ id: `police:station${i}`, at: s.at, kind: 'police_station', label: s.name, color: '#3b6cff', icon: 'shield' });

    new Vandal(this.ctx, this as unknown as VandalDesk);
    watchWindDown(this.ctx); watchQuests(this.ctx, this);
    events.on('vehicle:enter', (e) => this.onEnter(e.vehicle, e.stolen));
    events.on('police:struck', (e) => { if (e.again) for (const k of ['punch', 'pedhit', `ped:${e.ped?.id}`]) this.wanted.forget(k); this.onPedHit(e); });
    events.on('vehicle:crash', (e) => this.onCrash(e.vehicle, e.other, e.x, e.z, e.force));
    events.on('ped:hit', (e) => { if (e.byPlayer && !awaitsRuling(this, e)) this.onPedHit(e); });
    watchJobs(this.ctx);
    events.on('player:attack', (e) => { if (!this.tac.feet.scuffle.attacked(e)) this.onAttack(e.x, e.z, e.yaw); });
    events.on('player:died', () => { if (!this.bust) this.clear(); this.amnesty = 10; });
    events.on('interior:enter', (e) => this.onInside(e.building));
    shelterFigures(this.ctx, 'officers', () => this.cops, (c) => c.ch.object);
    events.on('interior:exit', () => { this.door = null; this.sawEnter = false; });
    events.on('activity:start', (e) => { this.racing = /race/.test(e.activity.kind); });
    events.on('activity:end', () => { this.racing = false; });
    events.on('home:sleep', () => { if (this.level && !this.bust) this.escaped(); });

    interactions.add({
      label: 'Surrender', at: null, priority: -1,
      enabled: () => this.level > 0 && !this.bust && this.P.mode === 'foot' && this.arrest > 0.05 && (this.indoors ? !!this.tac.inside?.near(4) : this.nearestCop(4) !== null),
      run: () => this.startBust(),
    });
    this.tac.start();
  }


  report(crime: Crime, x: number, z: number) {
    if (!this.canReport()) return;
    if (!this.wanted.once(`r:${crime}`, this.ctx.time, 1.5)) return;
    this.wanted.once(`x:${crime}`, this.ctx.time, 0);
    this.commit(crime, x, z);
  }

  setLevel(level: number) {
    if (this.bust) return;
    const before = this.level;
    this.wanted.set(level, this.ctx.time);
    if (!this.level) { if (before) this.standDown(); return; }
    this.mark(this.P.position.x, this.P.position.z);
    if (!before) this.begin();
    if (this.level !== before) this.changed(before);
  }

  clear() {
    this.callers.drop();
    this.crews.forget();
    if (!this.level) { this.wanted.clear(); return; }
    this.wanted.clear();
    this.standDown();
  }

  get spotted() { return this.level > 0 && this.seen; }
  get lastKnown() { return this.level ? this.known : null; }
  get status() { return this.tac.status; }
  get disguised() { return this.tac.disguised; }
  disguise() { return this.tac.disguise(); }
  startChase(level: number, opts?: ChaseOptions) { this.tac.startChase(level, opts); }


  private jumped() {
    this.hist.length = 0; this.trail = []; this.lostTrail = true;
    this.seen = false; this.sightT = 0; this.arrest = 0;
    for (const c of this.cars) c.sees = false;
    for (const c of this.cops) c.sees = false;
  }

  private canReport() { return !this.suspended && !inTransit(this.ctx) && !this.bust && this.amnesty <= 0 && this.P.mode !== 'locked'; }

  private witnessed(x: number, z: number) {
    if (this.S.interiors?.inside) return false;
    for (const c of this.cars) if (c.crew > 0 && dist(c.d.x, c.d.z, x, z) < 45 && this.obs.sees(c.d.x, c.d.z, x, z)) return true;
    for (const c of this.cops) if (dist(c.position.x, c.position.z, x, z) < 40 && this.obs.sees(c.position.x, c.position.z, x, z)) return true;
    return !!this.nearby?.witnessed(x, z);
  }

  private incident(crime: Crime, severity: number, x: number, z: number) {
    if (!this.canReport()) return;
    this.wanted.once(`r:${crime}`, this.ctx.time, 0);
    if (this.wanted.recently(`x:${crime}`, this.ctx.time, 1.5)) return;
    if (this.racing && !this.level && (crime === 'reckless' || crime === 'hit_ped')) severity = Math.min(severity * 0.7, 0.6);
    if (severity < TRIFLE) return;
    const cop = crime === 'hit_police' || this.witnessed(x, z) || (!!this.level && this.seen);
    const who: Notice = cop ? 'officer' : this.callers.noticed(crime, x, z) ? 'bystander' : 'none';
    if (who === 'none') return;
    if (this.level) { if (this.wanted.judge(severity, cop, crime === 'reckless' || crime === 'hit_ped') === 'crime') this.callers.report(crime, x, z); return; }
    if (this.callers.call) { this.callers.report(crime, x, z); return; }
    const T = this.wanted.tolerance;
    if (T.note(crime, severity, who)) { this.callers.report(crime, x, z); return; }
    const line = cop ? remark(crime, T.strain, this.rng()) : null;
    if (line) this.say('Officer', line);
  }

  private commit(crime: Crime, x: number, z: number) {
    if (this.level && hubOf(this.tac)?.hush(crime, x, z)) return;
    const before = this.level, wasSearching = this.searching;
    const rose = this.tac.admit(crime, before, this.wanted.add(crime, this.ctx.time));
    this.mark(x, z);
    if (!before) { this.begin(); this.S.hud?.toast(CRIME_TEXT[crime] ?? 'Police alerted', 3); }
    else if (wasSearching) { this.wanted.searching = false; this.wanted.unseen = 0; this.wanted.grace = 5; }
    if (this.S.interiors?.inside && !this.door) this.door = this.doorOf(this.S.interiors.inside.building, x, z);
    if (rose) this.changed(before);
    if (this.door && this.indoors) this.tac.callIn(this.door);
  }

  private begin() {
    this.tac.begin();
    this.spawnT = 0.5; this.blockT = 15; this.everSeen = false; this.arrest = 0; this.held = 0; this.trail = []; this.called = false; this.lostTrail = false;
    this.nearby?.watch();
    for (const c of this.cars) if ((c.mode === 'patrol' || c.mode === 'leave') && dist(c.d.x, c.d.z, this.known[0], this.known[1]) < 130) this.enlist(c);
    for (const c of this.cops) if (c.state !== 'down') { c.state = 'chase'; c.repath = 0; c.path = null; }
    this.nearby?.begin();
  }

  private changed(before: number) {
    this.ctx.events.emit('police:level', { level: this.level });
    if (this.level > before) {
      if (this.level >= 3) this.S.hud?.toast(LEVEL_TEXT[this.level], 3);
      this.say('Dispatch', this.tac.rising(this.level) ?? ESCALATE[this.level], true);
    }
  }

  private mark(x: number, z: number) {
    this.known = [x, z];
    this.knownVel = [this.P.velocity.x, this.P.velocity.z];
  }

  private standDown() {
    this.tac.reset();
    this.arrest = 0; this.seen = false; this.warnedArrest = false;
    if (this.chopper) this.chopper.leaving = true;
    this.ctx.events.emit('police:level', { level: 0 });
    this.syncSearch();
    let kept = 0;
    Scenes.of(this.ctx, this).dismiss();
    for (const c of this.cars) {
      c.v.siren = false;
      c.age = 0; c.repath = 0;
      c.mode = c.mode === 'block' || kept++ >= 1 ? 'leave' : 'patrol';
      c.d.setPath([]);
      c.edge = undefined;
    }
    for (const c of this.cops) { if (c.state !== 'down') c.state = c.car ? 'return' : 'leave'; c.age = 0; c.repath = 0; }
  }

  private escaped() {
    const level = this.level, gaveUp = this.wanted.gaveUp;
    this.clear();
    this.amnesty = 3;
    this.ctx.events.emit('police:escaped', { level });
    if (gaveUp || !this.tac.getaway(level)) this.S.hud?.toast(this.pick(gaveUp ? LINES.gaveUp : LINES.escaped), 3.5);
  }

  private onEnter(v: Vehicle, stolen: boolean) {
    const car = this.cars.find((c) => c.v === v);
    if (car) {
      if (car.crew > 0 && this.canReport() && this.cops.length < this.q.cops) {
        const [fx, fz] = yawForward(car.d.yaw), o = car.d.hw + 1;
        const [x, z] = this.obs.nearestFree(car.d.x - fz * o, car.d.z + fx * o, 0.3, 4);
        oust(this.ctx, this.makeCop(x, z, car.d.yaw, 'chase', null, car), v, (a, b) => this.obs.free(a, b, 0.3), () => { this.still = 0; });
      }
      this.dropCar(car, false);
      v.siren = false;
      for (const c of this.cops) if (c.car === car) c.car = null;
    }
    if (!car && strayPatrol(v, stolen) && this.canReport() && this.cops.length < this.q.cops) {
      const [dx, dz] = patrolDoor(v), [x, z] = this.obs.nearestFree(dx, dz, 0.3, 4);
      oust(this.ctx, this.makeCop(x, z, v.yaw, 'chase', null, { v }), v, (a, b) => this.obs.free(a, b, 0.3), () => { this.still = 0; });
    }
    if (this.mine.has(v.id) && !car) return;
    this.mine.add(v.id);
    const { x, z } = v.position;
    if (car || (v.kind === 'police' && stolen)) {
      if (this.canReport()) { this.wanted.once('r:carjack', this.ctx.time, 0); this.commit('hit_police', x, z); }
      return;
    }
    if (!stolen || v.owner === 'activities') return;
    const light = v.kind === 'bike' || v.kind === 'scooter';
    this.incident('carjack', light ? 0.4 : 1, x, z);
  }

  private recentVel() {
    let best = { vx: this.P.velocity.x, vz: this.P.velocity.z }, bs = Math.hypot(best.vx, best.vz);
    for (const h of this.hist) { const s = Math.hypot(h.vx, h.vz); if (s > bs) { bs = s; best = h; } }
    return best;
  }

  private onPedHit(e: { ped: Ped; x: number; z: number; cause?: string; speed?: number; vehicle?: Vehicle }) {
    const now = this.ctx.time, v = e.vehicle ?? this.P.vehicle;
    const byCar = e.cause ? e.cause === 'vehicle' : this.P.mode === 'drive';
    if (byCar && refuseBy('vehicle', v, 'police')) return;
    if (byCar) {
      if (!v || !this.wanted.once(`ped:${e.ped?.id}`, now, 8)) return;
      const { vx, vz } = this.recentVel();
      const sev = pedHitSeverity(e.speed ?? Math.hypot(vx, vz), v.kind === 'bike' || v.kind === 'scooter');
      if (sev >= 0.25 && !this.wanted.once('pedhit', now, 2)) return;
      this.incident('hit_ped', hitWeight(sev, e.speed ?? Math.hypot(vx, vz)), e.x, e.z);
    } else if (this.P.mode === 'foot' && this.wanted.once('punch', now, 2)) {
      this.incident('assault', 0.55, e.x, e.z);
    }
  }

  private onCrash(a: Vehicle, b: Vehicle | undefined, x: number, z: number, force: number) {
    const me = this.P.vehicle;
    if (force < 3.5) return;
    if (!me || this.P.mode !== 'drive' || !b) return;
    const other = a === me ? b : b === me ? a : null;
    if (!other || other === me) return;
    this.ram(me, other, x, z);
  }

  private ram(me: Vehicle, other: Vehicle, x: number, z: number) {
    if (windingDown(this.ctx, me) || leftover(this.ctx, other)) return;
    const { vx, vz } = this.recentVel(), sp = Math.hypot(vx, vz);
    if (sp < 3) return;
    let ox = other.position.x - me.position.x, oz = other.position.z - me.position.z;
    const l = Math.hypot(ox, oz) || 1; ox /= l; oz /= l;
    const toward = vx * ox + vz * oz;
    const [fx, fz] = yawForward(other.yaw);
    const closing = toward - (fx * ox + fz * oz) * other.speed;
    if (toward < sp * 0.5) return;
    if (this.tumbles.mishap(me, other)) return;
    const car = this.cars.find((c) => c.v === other);
    if (car && this.level) return;
    if (!this.wanted.once(`ram:${other.id}`, this.ctx.time, 5)) return;
    const rider = this.riders.struck(me, other, sp, toward, closing);
    if (rider !== null) { if (rider < 0.25 || this.wanted.once('pedhit', this.ctx.time, 2)) this.incident('hit_ped', rider, x, z); return; }
    const police = !!car || (other.kind === 'police' && other.driver === 'ai');
    const crewed = police || !!this.nearby?.rammed(other), sev = ramSeverity(Math.min(closing, toward), crewed);
    if (!crewed && !this.wanted.once('ram', this.ctx.time, 1.5)) return;
    this.incident(crewed ? 'hit_police' : 'reckless', !crewed && this.tumbles.bump(me, other) ? (sev < 0.25 ? sev : BUMP) : ramWeight(sev, Math.min(closing, toward), crewed), x, z);
  }

  private onAttack(x: number, z: number, yaw: number) {
    const [fx, fz] = yawForward(yaw);
    let hit: Cop | null = null, bd = 2.4;
    for (const c of this.cops) {
      if (c.state === 'down' || Math.abs(c.position.y - this.P.position.y) > 2) continue;
      const dx = c.position.x - x, dz = c.position.z - z, d = Math.hypot(dx, dz);
      if (d < bd && (d < 1.4 || (dx * fx + dz * fz) / d > 0.3)) { hit = c; bd = d; }
    }
    if (!hit || this.bust) return;
    hit.state = 'down'; hit.timer = 4; hit.speed = 0; hit.sees = false;
    hit.push = [((hit.position.x - x) / (bd || 1)) * 4, ((hit.position.z - z) / (bd || 1)) * 4];
    hit.yaw = yawFromDir(x - hit.position.x, z - hit.position.z);
    this.anim(hit, 'down');
    this.arrest = 0;
    this.S.fx?.burst('dust', { x: hit.position.x, y: hit.position.y + 0.3, z: hit.position.z }, { count: 8 });
    this.S.audio?.play('punch', { at: hit.position });
    this.S.pedestrians?.alarm(x, z, 20);
    sayAs(this, hit, () => this.say('Officer', this.pick(LINES.hit), true));
    if (this.canReport() && this.wanted.once(`cop:${hit.id}`, this.ctx.time, 6)) {
      this.wanted.once('r:hit_police', this.ctx.time, 0);
      this.wanted.once('r:assault', this.ctx.time, 0);
      this.commit('hit_police', x, z);
    }
  }

  private doorOf(b: Building, x: number, z: number): XZ {
    const es = this.S.buildings?.entrances(b) ?? b.entrances ?? [];
    let best: XZ | null = null, bd = Infinity;
    for (const e of es) {
      const d = dist(x, z, e.at[0], e.at[1]);
      if (d < bd) { bd = d; const [fx, fz] = yawForward(e.yaw); best = [e.at[0] + fx * 2.5, e.at[1] + fz * 2.5]; }
    }
    return this.obs.nearestFree(...(best ?? [x, z]), 0.6, 100);
  }

  private onInside(b: Building) {
    if (!this.level) return;
    this.sawEnter = this.everSeen && this.ctx.time - this.seenAt < 2;
    this.door = this.doorOf(b, this.known[0], this.known[1]);
    if (this.tac.followIn(this.door, this.ctx.time - this.seenAt)) { this.sawEnter = true; this.known = this.door; this.arrest = 0; return; }
    if (this.sawEnter || this.wanted.grace > 0) this.known = this.door;
    this.arrest = 0;
    this.S.hud?.toast('Lay low inside until the heat dies down', 3);
  }


  update(dt: number) {
    if (dt <= 0) return;
    const now = this.ctx.time, p = this.P;
    this.routes = 2;
    this.amnesty -= dt;
    this.talkT -= dt;
    this.wanted.tolerance.update(dt);

    if (dist(p.position.x, p.position.z, this.lastPos[0], this.lastPos[1]) > 15) this.jumped();
    this.lastPos = [p.position.x, p.position.z];
    this.hist.push({ t: now, vx: p.velocity.x, vz: p.velocity.z });
    while (this.hist.length && now - this.hist[0].t > 0.4) this.hist.shift();
    this.skater.update(this.ctx, dt, this.level > 0 && !this.indoors, (x, z) => !!this.onStreet(x, z, 6));
    if (p.mode === 'foot' && this.skater.running) {
      const s = Math.hypot(p.velocity.x, p.velocity.z);
      this.pace += (Math.min(s, 9) - this.pace) * Math.min(1, dt * 2);
      if (this.pace > this.sprint) this.sprint = this.pace;
    }

    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i];
      if (!this.S.vehicles.all.includes(c.v)) this.dropCar(c, false);
      else if (c.v.driver === 'player') this.onEnter(c.v, true);
    }

    this.tac.update(dt);
    settleQuests(this); this.callers.update(dt);
    if (this.bust) this.updateBust(dt);
    else if (this.level && inTransit(this.ctx)) { if (this.seen) this.seenAt = now; }
    else if (this.level) this.updateChase(dt);
    this.blocks.update(dt);

    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = 0.5;
      if (!this.bust) this.dispatch();
    }
    this.spawnT -= dt; this.blockT -= dt;
    if (this.discharge.on) this.discharge.update(dt);

    for (const c of this.cars.slice()) this.updateCar(c, dt);
    this.decks.walk(() => { for (const c of this.cops.slice()) if (!climbingOut(c, dt)) this.updateCop(c, dt); });
    this.updateChopper(dt);
  }

  private get indoors() { return !!this.S.interiors?.inside; }

  private target(): XZ { return this.indoors && this.door ? this.door : this.known; }

  private updateChase(dt: number) {
    const p = this.P, r = this.resp;
    this.sightT -= dt;
    if (this.sightT <= 0) {
      this.sightT = 0.2;
      if (this.wanted.gaveUp && this.backInReach()) this.wanted.press(0, p.position.x, p.position.z, 0, 0, false, true);
      this.look();
      if (this.nearby?.look()) this.seen = true;
    }
    const tracking = this.seen || (this.everSeen && !this.indoors && !this.wanted.spent && !this.wanted.gaveUp && this.wanted.unseen < this.wanted.memory && p.mode !== 'ride');
    this.tac.track(dt);
    if (this.seen) this.lostTrail = false;
    if (!this.lostTrail && this.tac.trace(dt, (tracking || this.tac.clinging) && !this.indoors)) {
      if (this.seen) this.seenAt = this.ctx.time;
      this.mark(p.position.x, p.position.z);
      const tr = this.trail, lastT = tr[tr.length - 1];
      if (p.mode === 'drive' && (!lastT || dist(lastT[0], lastT[1], this.known[0], this.known[1]) > 5)) {
        if (lastT && dist(lastT[0], lastT[1], this.known[0], this.known[1]) > 40) tr.length = 0;
        tr.push(this.known);
        if (tr.length > 50) tr.shift();
      }
    }
    this.press(dt);
    if (this.seen) {
      if (!this.hinted && this.level <= 2 && this.wanted.chased > 3) { this.hinted = true; this.S.hud?.toast('Keep moving and break line of sight to lose the police', 4); }
      if (!this.everSeen) {
        this.everSeen = true;
        if (this.searching) this.tac.voice('found');
        else { if (!this.tac.voice('spot')) this.say('Officer', this.pick(LINES.spot), true); const o = this.cops.find((c) => c.sees); if (o) this.S.audio?.play('whistle', { at: o.position }); }
      }
      else if (this.searching) { if (!this.tac.voice('found')) this.say('Officer', this.pick(LINES.found), true); }
      else if (!this.tac.voice('chase')) this.say('Officer', this.pick(LINES.chase));
    }
    const away = dist(p.position.x, p.position.z, this.known[0], this.known[1]);
    const hub = hubOf(this.tac);
    let rate = (hub?.zoned ? hub.outside(p.position.x, p.position.z) : away > r.radius) ? 2 : 1;
    if (this.indoors) rate = this.S.homes?.current ? 5 : this.sawEnter ? 2 : 3;
    else if (p.mode === 'ride') rate *= 1.75;
    rate = this.tac.escapeRate(rate);
    if (this.wanted.grace > 0 && !this.indoors && !this.everSeen && !this.tac.pinned) {
      const k = Math.min(1, dt * (p.mode === 'drive' ? 1.5 : 0.8));
      this.known = [this.known[0] + (p.position.x - this.known[0]) * k, this.known[1] + (p.position.z - this.known[1]) * k];
      this.knownVel = [p.velocity.x, p.velocity.z];
    }
    const sp = Math.hypot(p.velocity.x, p.velocity.z);
    if (!this.everSeen && this.wanted.grace > 0 && this.wanted.grace < 1 && this.held < (away < 30 && sp < 2 ? 25 : 10) && away < 50 && (this.cars.some((c) => c.mode === 'chase' || c.mode === 'parked') || this.cops.length)) { this.wanted.grace = 1; this.held += 1; }
    const fleeing = sp > (p.mode === 'drive' ? 3 : 1.2);
    if (this.wanted.spent && !this.called && !this.seen && this.wanted.unseen < 1) { this.called = true; this.say('Dispatch', 'Call it off. Not worth the paperwork.', true); }
    if (this.wanted.tick(this.tac.feet.doors.waiting ? 0 : dt, this.seen || this.tac.clinging, rate * (1 + this.wanted.fatigue * 0.5), this.indoors, this.tac.wears(fleeing || (!this.seen && away > 20)))) { this.escaped(); return; }
    this.syncSearch();
    this.updateArrest(dt);
    (this.wrench ??= new Wrench(this.ctx, this as unknown as Host)).update(dt);
  }

  private press(dt: number) {
    const p = this.P, { x, z } = p.position, w = this.wanted;
    if (this.indoors || w.gaveUp) return;
    const drive = p.mode === 'drive', v = drive ? p.vehicle : null;
    const moving = Math.hypot(p.velocity.x, p.velocity.z) > 3;
    let caught = this.arrest > 0 || !!this.nearestCop(v ? Math.max(v.size.x, v.size.z) / 2 + 1.6 : 2.3);
    let gap = Infinity, barred = 0, free = 0;
    for (const c of this.cops) {
      if (c.state !== 'chase') continue;
      if (c.barred || c.stuck > 3) barred++; else free++;
      const d = dist(c.position.x, c.position.z, x, z), e = c.path?.end;
      gap = Math.min(gap, e ? Math.max(d, c.path!.len - c.s + dist(e[0], e[1], x, z)) : d);
    }
    for (const c of this.cars) {
      if (c.mode !== 'chase' || c.d.stuck > 4 || c.d.arrived) continue;
      const d = dist(c.d.x, c.d.z, x, z);
      if (drive && d < 60) free++;
      if (drive && moving && d < 30) caught = true;
      gap = Math.min(gap, d + 25);
    }
    if (w.press(dt, x, z, drive ? 40 : 20, gap, barred > 0 && !free, caught)) {
      this.seen = false;
      for (const c of this.cars) c.sees = false;
      for (const c of this.cops) c.sees = false;
      this.say('Dispatch', this.pick(LINES.standDown), true);
      this.S.hud?.toast('The police cannot get to you and are giving up', 3.5);
    }
  }

  private backInReach() {
    const { x, z } = this.P.position;
    if (this.indoors) return false;
    if (this.nearestCop(this.P.vehicle ? 4 : 2.3)) return true;
    if (this.wanted.strayed(x, z) < 10) return false;
    const c = this.nearestCop(35);
    return !!c && this.decks.walk(() => !this.obs.walledOff(c.position.x, c.position.z, x, z) && this.obs.clear(c.position.x, c.position.z, x, z));
  }

  private syncSearch() {
    if (this.searching === this.lastSearch) return;
    this.lastSearch = this.searching;
    this.ctx.events.emit('police:search', { searching: this.searching, at: this.known, radius: this.resp.radius });
    if (this.searching) {
      const withdrew = this.wanted.gaveUp;
      if (!withdrew && !this.tac.voice('lost')) this.say('Dispatch', this.pick(LINES.lost), true);
      for (const c of this.cars) if (c.mode === 'chase') {
        c.mode = 'search'; c.cutting = c.pulling = false; c.repath = 0; c.goal = this.known; c.age = 0; c.d.arrived = false;
        if (c.d.remaining < 12) { c.d.setPath([]); c.age = 3; }
      }
      for (const c of this.cops) if (c.state === 'chase') { c.state = 'search'; c.repath = 0; c.fresh = !withdrew; c.path = null; c.timer = 0; }
    } else if (this.level) {
      for (const c of this.cars) if (c.mode === 'search') { c.mode = 'chase'; c.repath = 0; }
      for (const c of this.cops) if (c.state === 'search') { c.state = 'chase'; c.repath = 0; }
    }
  }

  private look() {
    const p = this.P, env = this.S.env;
    let range = this.resp.sight * (1 - 0.25 * (env?.night ?? 0));
    if (env?.weather === 'fog') range *= 0.6; else if (env?.weather === 'rain' || env?.weather === 'storm' || env?.weather === 'snow') range *= 0.85;
    if (p.mode === 'drive') range *= p.vehicle && p.vehicle.size.x < 1 ? 1 : 1.3;
    range *= 1 - 0.45 * this.wanted.fatigue;
    if (!this.everSeen && p.mode === 'drive') range = Math.max(range, 75);
    const spent = this.wanted.spent;
    if (p.mode === 'ride') range *= 0.4;
    else range = this.tac.sight(range);
    const cap = this.tac.limit(false);
    this.tac.sees(spent ? 12 : range * 0.8 * (this.level <= 2 ? 0.8 : 1));
    const can = (x: number, y: number, z: number, yaw: number, had: boolean, k = 1) => {
      if (this.indoors || this.wanted.gaveUp) return false;
      const dx = p.position.x - x, dz = p.position.z - z, d = Math.hypot(dx, dz);
      let r = spent ? 12 : range * k * (had ? 1.15 : 1);
      if (this.searching) {
        const [fx, fz] = yawForward(yaw);
        if (!spent) r *= ((dx * fx + dz * fz) / (d || 1) > 0.2 ? 0.8 : 0.35) * (this.level <= 2 ? 0.8 : 1);
      }
      if (!had || !cap) r = Math.min(r, cap);
      if (d > r) return false;
      if (d < 6) return true;
      if (!this.obs.sees(x, z, p.position.x, p.position.z)) return false;
      if (!had && !this.tac.veil.clear(x, y, z, r)) return false;
      if (had && hubOf(this.tac)?.cuts(x, y, z)) return false;
      const dy = p.position.y - y, l = Math.hypot(dx, dy, dz);
      const hit = this.ctx.physics.raycast({ x, y: y + 1.6, z }, { x: dx / l, y: dy / l, z: dz / l }, l, GROUP.static);
      return !(hit && /landmark|building/i.test(hit.tag?.kind ?? '') && hit.dist < l - 1.5 && hit.dist > 1);
    };
    let any = false;
    for (const c of this.cars) { c.sees = c.mode !== 'leave' && c.mode !== 'patrol' && c.crew > 0 && can(c.d.x, c.y, c.d.z, c.d.yaw, c.sees); any ||= c.sees; }
    for (const c of this.cops) { c.sees = c.state !== 'down' && can(c.position.x, c.position.y, c.position.z, c.yaw, c.sees, p.mode === 'foot' ? (this.wanted.chased < 10 ? 1 : 0.8) : 1); any ||= c.sees; }
    this.seen = any || (!!this.chopper?.sees && !this.wanted.gaveUp);
    if (hubOf(this.tac)?.sees()) this.seen = true;
    chart(this, this.ctx, range, hubOf(this.tac)?.shown(cap) ?? cap);
  }

  private nearestCop(r: number) {
    const p = this.P.position;
    let best: Cop | null = null;
    for (const c of this.cops) {
      if (c.state === 'down' || Math.abs(c.position.y - p.y) > 2.5) continue;
      const d = dist(c.position.x, c.position.z, p.x, p.z);
      if (d < r) { r = d; best = c; }
    }
    return best;
  }

  private updateArrest(dt: number) {
    const p = this.P, sp = Math.hypot(p.velocity.x, p.velocity.z);
    let fill = 0;
    this.still = sp < 2.5 ? this.still + dt : 0;
    if (this.indoors && p.mode === 'foot') fill = this.tac.indoorFill();
    if (!this.indoors) {
      if (p.mode === 'foot') {
        const n = this.cops.filter((c) => c.state === 'chase' && dist(c.position.x, c.position.z, p.position.x, p.position.z) < 2.3 && Math.abs(c.position.y - p.position.y) < 2).length;
        if (n) fill = (sp < 2 ? 1 : this.tac.lazy ? 1 : sp < this.sprint * 0.8 ? (this.level <= 2 ? 0.3 : 0.5) : this.level <= 2 ? 0.1 : 0.15) * (1 + 0.3 * (n - 1));
      } else if (p.mode === 'drive' && sp < 2.5 && this.still > (this.level <= 2 ? 2.5 : this.tac.boxed ? 0.5 : 1.5)) {
        const v = p.vehicle!, reach = Math.max(v.size.x, v.size.z) / 2 + 1.6;
        if (this.nearestCop(reach)?.state === 'chase') fill = 0.8;
        else if (this.tac.boxed) fill = 1.3;
        else if (this.cars.filter((c) => c.mode !== 'leave' && dist(c.d.x, c.d.z, p.position.x, p.position.z) < 8).length >= 2) fill = 0.4;
      }
    }
    fill = this.tac.feet.grip() ?? this.tac.grip(fill);
    this.arrest = clamp(this.arrest + (fill ? (fill * dt) / this.resp.hold : -dt * (this.level <= 2 ? 0.6 : 0.35)), 0, 1);
    if (this.arrest > 0.1 && !this.warnedArrest) {
      this.warnedArrest = true;
      this.say('Officer', this.pick(LINES.grab), true);
      this.S.hud?.toast(p.mode === 'drive' ? 'They are pulling you out! Drive!' : 'Break free! Keep running!', 2.5);
    }
    if (this.arrest === 0) this.warnedArrest = false;
    if (this.arrest >= 1) this.startBust();
  }


  private startBust() {
    if (this.bust || !this.level || inTransit(this.ctx)) return;
    const fine = fineFor(this.level, this.ctx.state.money);
    this.tac.busted();
    this.discharge?.held(this.level);
    this.bust = { t: 0, stage: 0, done: false };
    const rode = this.P.mode === 'drive' ? this.P.vehicle : null;
    if (this.P.vehicle && this.P.mode === 'drive') { this.S.vehicles.exit(); if (this.P.vehicle) this.P.attach(null); }
    this.P.setLocked(true);
    pullOut(this.ctx, rode, rode && this.cops.length ? this.nearestCop(8)?.ch : null);
    for (const c of this.cops) if (c.state !== 'down') c.state = 'hold';
    const staged = this.arrests?.begin(this.level, fine, rode);
    if (!this.arrests?.banner(fine)) this.S.hud?.banner('Busted', fine ? `Fined $${fine}` : 'Let off with a warning. Times are tough.');
    if (fine > 0) {
      const before = this.ctx.state.money;
      const ok = this.S.activities?.pay(fine, 'Police fine');
      if (!ok && this.ctx.state.money === before) {
        this.ctx.state.money -= fine;
        this.ctx.events.emit('money:change', { delta: -fine, total: this.ctx.state.money, reason: 'Police fine' });
      }
    }
    this.ctx.events.emit('police:busted', { fine, staged });
    this.wanted.clear();
    this.arrest = 0; this.seen = false; this.warnedArrest = false;
    for (const c of this.cars) c.v.siren = false;
    this.ctx.events.emit('police:level', { level: 0 });
    this.syncSearch();
  }

  private updateBust(dt: number) {
    const b = this.bust!;
    if (this.arrests?.hold(b, dt)) return;
    b.t += dt;
    if (b.stage === 0 && b.t > 2.6) {
      b.stage = 1; b.t = 0;
      Promise.resolve(this.S.hud?.fade(1, 0.6)).catch(() => {}).then(() => { b.done = true; });
    } else if (b.stage === 1 && (b.done || b.t > 1.5)) {
      b.stage = 2; b.t = 0; b.done = false;
      void underLock(this.ctx, 'release', () => this.release(b));
    } else if (b.stage === 2 && b.done) {
      this.bust = null;
    }
  }

  private async release(b: { done: boolean }) {
    const here = this.arrests?.leave(), st = here ?? releasePoint(this.stations, this.ctx.data, this.P.position.x, this.P.position.z);
    try {
      if (!here) for (const c of this.cops.slice()) this.dropCop(c);
      if (!here) for (const c of this.cars.slice()) this.dropCar(c, true);
      this.dropChopper();
      if (this.indoors) await leaveFor(this.ctx, here ? null : st.at, () => this.S.interiors.exit());
      this.P.setLocked(false);
      if (!here) await this.P.teleport(st.at[0], st.at[1], st.yaw);
      if (!here) this.P.heal(100);
      if (!here) this.ctx.state.stamina = 100;
      this.ctx.state.flags['police.busts'] = Number(this.ctx.state.flags['police.busts'] ?? 0) + 1;
      this.ctx.state.save();
      this.discharge?.arrive(st);
    } catch (e) {
      console.warn('[police] release', e);
      this.P.setLocked(false);
    }
    this.hist.length = 0;
    this.amnesty = 8;
    this.spawnT = 6;
    void Promise.resolve(this.S.hud?.fade(0, 0.8)).catch(() => {});
    this.S.hud?.toast(here?.words ?? this.pick(LINES.released), 4);
    this.ctx.events.emit('police:released', { x: st.at[0], z: st.at[1], station: st.name });
    b.done = true;
  }

  private say(who: string, text: string, force = false) {
    if (!text || (!force && this.talkT > 0)) return;
    this.talkT = 9 + this.rng() * 6;
    const desk = channel(this), by = nextBy(this);
    desk.by = by ?? null;
    const line = desk.speak(who, text);
    desk.by = null;
    if (!line) return;
    note(this, speakerOf(this as unknown as Speakers, line[0], signOf, desk.unit ?? by));
    if (line[0] !== 'Officer') air(this, () => this.S.audio?.play('police_radio', { volume: 0.5 }));
    this.S.hud?.subtitle(...line);
  }


  private dispatch() {
    const p = this.P.position;
    const chasers: Car[] = [];
    for (const c of this.cars.slice()) {
      const d = dist(c.d.x, c.d.z, p.x, p.z), hidden = !this.inView(c.d.x, c.d.z);
      const chaseFar = this.level <= 2 ? 600 : 360;
      const far = c.mode === 'chase' ? (this.everSeen ? chaseFar : 400) : c.mode === 'leave' ? 160 : c.mode === 'block' ? this.blocks.reach(c) : c.mode === 'search' ? 500 : 340;
      const wrecked = c.v.health <= 0;
      const wedged = c.d.stuck > (c.mode === 'chase' ? 6 : 8) && (hidden || d > 120) && !(this.level <= 2 && this.everSeen);
      if ((d > far && (hidden || d > far + 150)) || wedged || (c.d.stuck > 20 && (hidden || d > 60)) || (wrecked && hidden && d > 40) || (c.mode === 'leave' && c.age > 25 && hidden)) this.dropCar(c, true);
      else if (wrecked && c.mode !== 'parked') { if (this.level) this.deploy(c); c.mode = 'parked'; c.v.siren = false; }
      else if (c.mode === 'chase') chasers.push(c);
    }
    const order = (c: Car) => dist(c.d.x, c.d.z, p.x, p.z) + c.rank * 4;
    chasers.sort((a, b) => order(a) - order(b));
    let rank = 0;
    for (const c of chasers) c.rank = c.cutting ? 0 : rank++;
    for (const c of this.cops.slice()) {
      const d = dist(c.position.x, c.position.z, p.x, p.z), hidden = !this.inView(c.position.x, c.position.z) && (d > 65 || this.tac.screen.hides(c.position.x, c.position.z));
      const far = c.state === 'leave' ? 70 : c.state === 'patrol' ? 200 : 260;
      if ((d > far && (hidden || d > far + 100)) || (c.state === 'leave' && c.age > 20 && hidden) || (c.stuck > 10 && hidden)) this.dropCop(c);
    }
    if (this.resp.chopper && !this.chopper && !this.searching && (this.air ??= new AirSupport(this.ctx, this as unknown as AirHost)).ready) {
      const a = this.rng() * Math.PI * 2, [tx, tz] = this.known;
      this.chopper = new Chopper(tx + Math.cos(a) * 260, this.groundY(tx, tz) + 80, tz + Math.sin(a) * 260, tx, tz, this.ctx.rng(`police-air${Math.round(a * 1000)}`));
      this.ctx.scene.add(this.chopper.object);
      this.say('Air One', this.pick(LINES.chopper), true);
    }
    tendQuests(this.ctx, this.suspended && !this.level, this.cars, (x, z) => this.inView(x, z), (c) => this.dropCar(c, true));
    if (this.spawnT > 0) return;

    if (!this.level) {
      this.spawnT = 4;
      if (this.suspended) return;
      if (this.roads.edges.length && this.cars.length < this.q.patrol) this.spawnCar(110, 260, 'patrol');
      else if (!this.cops.length && !this.indoors) this.spawnCop(60, 130, 'patrol');
      return;
    }
    if (this.tac.muster()) { this.spawnT = 1.5; return; }
    const [kx, kz] = this.known;
    const fix = this.level > 2 ? this.seen || this.wanted.grace > 0 : this.wanted.grace > 0 && !this.everSeen;
    if (this.P.mode === 'foot' && fix && !this.indoors && this.deepOffRoad(kx, kz) && this.cops.filter((c) => !c.car).length < Math.min(3, this.level) && this.cops.length < this.q.cops) {
      if (this.spawnCop(42, 65, 'chase')) { this.spawnT = 3; return; }
    }
    this.tac.recycle();
    if (this.tac.late(chasers) && !this.inView(chasers[0].d.x, chasers[0].d.z)) {
      const c = chasers[0], next = this.spawnCar(75, 130, 'chase');
      if (next && dist(next.d.x, next.d.z, kx, kz) < dist(c.d.x, c.d.z, kx, kz) - 40) { this.dropCar(c, true); this.spawnT = 2; return; }
      if (next) this.dropCar(next, true);
    }
    const active = this.cars.filter((c) => c.v.health > 0 && (c.mode === 'chase' || c.mode === 'search' || c.mode === 'parked')).length;
    const want = Math.min(this.P.mode === 'foot' && this.level >= 3 ? [0, 1, 2, 3, 3, 4][this.level] : this.resp.cars, this.q.cars);
    if (active < want && !(this.searching && active > 0)) {
      this.spawnT = this.level >= 3 ? 2.2 - (this.level - 3) * 0.5 : this.level === 2 && active ? 3.5 : active ? 6 : 3;
      if (this.tac.reinforce(active)) return;
      const flank = active > 0 && this.rng() < this.resp.flank;
      const c = this.spawnCar(this.everSeen ? 110 : 75, this.everSeen ? 190 : 130, 'chase', flank);
      if (c) { c.flank = flank; if (this.searching) c.mode = 'search'; }
      else if (this.P.mode === 'foot' && this.cops.length < Math.min(this.q.cops, this.level + 1)) this.spawnCop(45, 90, this.searching ? 'search' : 'chase');
      return;
    }
    if (this.resp.roadblock && this.blockT <= 0 && this.seen && this.P.mode === 'drive') {
      this.blockT = 8;
      if (!this.cars.some((c) => c.mode === 'block') && this.spawnBlock()) { this.blockT = 55 - this.level * 5; this.tac.blocked(); }
    }
  }

  private deepOffRoad(x: number, z: number) {
    const s = this.roads.snap(x, z, 60);
    return !s || (s.dist > 15 && !this.obs.clear(s.x, s.z, x, z));
  }

  private inView(x: number, z: number) {
    const cam = this.ctx.camera, dx = x - cam.position.x, dz = z - cam.position.z, d = Math.hypot(dx, dz);
    if (d < 25) return true;
    if (d > 320) return false;
    const [fx, fz] = yawForward(this.P.cameraYaw);
    return (dx * fx + dz * fz) / d > 0.45 && this.obs.sees(cam.position.x, cam.position.z, x, z);
  }

  private findRoadSpot(cx: number, cz: number, r0: number, r1: number, dir?: number, spread = Math.PI, urgent = false): Snap | null {
    if (!this.roads.edges.length) return null;
    const comp = this.roads.snapMain(cx, cz, 500);
    if (!comp) return null;
    const goal = this.snapStreet(cx, cz, 500, this.roads.comp(comp.edge)) ?? comp;
    const k = this.roads.comp(comp.edge);
    let fallback: Snap | null = null, best: Snap | null = null, bestLen = Infinity, tried = 0;
    for (let i = 0; i < 24; i++) {
      const a = dir === undefined || i > 14 ? this.rng() * Math.PI * 2 : dir + (this.rng() - 0.5) * 2 * spread;
      const r = r0 + this.rng() * (r1 - r0);
      const s = this.roads.snap(cx + Math.cos(a) * r, cz + Math.sin(a) * r, 60, (e) => this.roads.comp(e) === k && !e.road.tunnel && !e.road.bridge && (i > 12 || isStreet(e.road)));
      if (!s) continue;
      const d = dist(s.x, s.z, this.P.position.x, this.P.position.z);
      if (d < r0 * 0.7 || !this.obs.inBounds(s.x, s.z, 10) || this.S.vehicles.near(s.x, s.z, 14).length) continue;
      if (this.inView(s.x, s.z)) { if (d > 260) fallback ??= s; continue; }
      if (!urgent) return s;
      const route = new Path(this.roads.route(s, goal)).len || 1e4;
      let len = route;
      for (const c of this.cars) if (c.mode === 'chase' && dist(c.d.x, c.d.z, s.x, s.z) < 60) len += 100;
      if (len < bestLen) { bestLen = len; best = s; }
      if (++tried >= 4 || len < d * 1.5 + 30) break;
    }
    return best ?? fallback;
  }

  private makeCar(x: number, z: number, yaw: number, mode: CarMode): Car | null {
    let v: Vehicle | undefined;
    try { v = this.squads.spawn(mode, x, z, yaw, { owner: 'police', kinematic: true, driver: 'ai' }); } catch (e) { console.warn('[police] spawn', e); }
    if (!v) return null;
    v.owner = 'police'; v.driver = 'ai';
    v.setKinematic(true);
    const y = this.groundY(x, z);
    v.place(x, y, z, yaw, 0);
    const c: Car = {
      v, d: new Driver(this.obs, x, z, yaw, clamp(v.size.x / 2, 0.7, 1.4), clamp(v.size.z / 2, 1.6, 3.5)), mode, y,
      crew: Math.max(1, this.resp.crew), flank: false, repath: 0, goal: [x, z], sees: false, age: 0, idle: 0, slot: this.slot++, check: 0, stops: [], red: 0, avoid: new Set(), road: null, rank: 0, cutting: false, pulling: false, lane: 0, fix: 0,
    };
    c.d.probe = (dx, dz, len) => {
      const hit = this.ctx.physics.raycast({ x: c.d.x, y: c.y + 1, z: c.d.z }, { x: dx, y: 0, z: dz }, len, GROUP.static | GROUP.prop);
      return !!hit && hit.dist > 0.05 && Math.abs(hit.normal.y) < 0.6;
    };
    this.cars.push(c); this.units.push(v); knockable(c); this.squads.fit(c);
    if (this.S.characters) this.crews.seat(this.S.characters, v, c.crew, this.ctx.time);
    return c;
  }

  private enlist(c: Car) {
    takeBack(c, this.S.traffic);
    c.mode = 'chase'; c.repath = 0; c.flank = c.cutting = c.pulling = false; c.rank = this.cars.length; c.age = 0; c.check = 0; if (c.v.indicator) c.v.indicator = null; c.d.setPath([]); c.avoid.clear();
    c.v.siren = true;
  }

  private spawnCar(r0: number, r1: number, mode: CarMode, ahead = false) {
    const p = this.P.position, [tx, tz] = mode === 'patrol' ? [p.x, p.z] : this.target();
    const sp = Math.hypot(...this.knownVel);
    const moving = mode === 'chase' && sp > 6 && this.P.mode === 'drive';
    let s: Snap | null = null, tail = false;
    const other = Scenes.of(this.ctx, this).backup(r0, r1, mode) as Car | null; if (other) return other;
    const on = moving ? this.snapStreet(tx, tz, 30, this.roads.main) : null;
    if (on) {
      const dir = Math.atan2(this.knownVel[1], this.knownVel[0]);
      const fwd = on.dx * this.knownVel[0] + on.dz * this.knownVel[1] > 0;
      const back = this.everSeen ? 110 : 50;
      const opts: [boolean, number][] = ahead ? [[fwd, 140 + sp * 3]] : [[!fwd, back], [!fwd, back + 15], [!fwd, back + 35], [!fwd, back - 8]];
      for (const [f, len] of opts) {
        const q = this.roads.ahead(on, f, len, true);
        if (!q || q.edge.road.tunnel || dist(q.x, q.z, tx, tz) < len * 0.55 || !this.obs.inBounds(q.x, q.z, 10) || this.S.vehicles.near(q.x, q.z, 9).length) continue;
        if ((this.everSeen || f === fwd) && this.inView(q.x, q.z)) continue;
        s = q; tail = f !== fwd;
        break;
      }
      s ??= this.findRoadSpot(tx, tz, r0 + sp * 2, r1 + sp * 2, ahead ? dir : dir + (this.everSeen ? 0 : Math.PI), this.everSeen ? 2.4 : 1.3, true);
    }
    if (!s && mode === 'chase' && !moving) {
      const near = this.snapStreet(tx, tz, 40, this.roads.main), first = this.rng() < 0.5;
      for (const [f, len] of [[first, r0], [!first, r0], [first, r1], [!first, r1], [!first, r0 + 15], [first, r0 + 15]] as [boolean, number][]) {
        const q = near && this.roads.ahead(near, f, len, true);
        if (q && !q.edge.road.tunnel && dist(q.x, q.z, tx, tz) > r0 * 0.7 && this.obs.inBounds(q.x, q.z, 10) && !this.inView(q.x, q.z) && !this.S.vehicles.near(q.x, q.z, 12).length) { s = q; tail = true; break; }
      }
    }
    s ??= this.findRoadSpot(tx, tz, r0, r1, undefined, Math.PI, mode === 'chase') ?? this.findRoadSpot(tx, tz, r1, r1 + 150);
    if (!s) return null;
    let fwd = s.edge.road.oneway || this.rng() < 0.5;
    if (mode === 'chase') {
      const to = this.snapStreet(tx, tz, 500, this.roads.comp(s.edge));
      const r = to ? this.roads.route(s, to, { wrongWay: tail ? 1 : this.wrongWay }) : [];
      fwd = r.length > 1 ? (r[1][0] - r[0][0]) * s.dx + (r[1][1] - r[0][1]) * s.dz > 0 : (tx - s.x) * s.dx + (tz - s.z) * s.dz > 0;
    }
    const k = fwd ? 1 : -1, off = !fwd && s.edge.road.oneway ? -laneOf(s.edge.road) : laneOf(s.edge.road, mode === 'patrol' ? 1 : 0);
    const dx = s.dx * k, dz = s.dz * k;
    const c = this.makeCar(s.x - dz * off, s.z + dx * off, yawFromDir(dx, dz), mode);
    if (!c) return null;
    if (mode === 'patrol') { c.edge = { e: s.edge, fwd }; c.crew = 1; if (!joinTraffic(c, this.S.traffic)) { this.dropCar(c, true); return null; } }
    else { this.enlist(c); c.d.speed = tail && moving ? Math.min(sp + 3, 24) : 12; c.road = s.edge.road; c.lane = off; }
    return c;
  }

  private get wrongWay() { return 3 - 2 * this.resp.daring; }

  private spawnBlock() { return this.blocks.set(); }

  private dropCar(c: Car, remove: boolean) {
    const i = this.cars.indexOf(c);
    if (i < 0) return;
    takeBack(c, this.S.traffic);
    this.cars.splice(i, 1); this.units.splice(this.units.indexOf(c.v), 1);
    if (remove && this.S.characters) this.crews.gone(this.S.characters, c.v, c.crew, this.ctx.time, (v) => this.cars.find((k) => k.v === v)?.crew ?? 1);
    for (const o of this.cops) if (o.car === c) { o.car = null; if (o.state === 'return') o.state = 'leave'; }
    if (remove && c.v.driver !== 'player') this.S.vehicles.remove(c.v);
  }

  private groundY(x: number, z: number, near?: number) {
    const y = this.S.world?.groundY(x, z, near);
    return Number.isFinite(y) ? y : this.ctx.geo.height(x, z);
  }


  private streetOfTarget(x: number, z: number) {
    const k = this.targetRoad;
    if (dist(k.x, k.z, x, z) > 2) { k.x = x; k.z = z; k.s = this.onStreet(x, z, 3); }
    return k.s;
  }

  private onStreet(x: number, z: number, r = 3) {
    const s = this.snapStreet(x, z, r + 12);
    return s && s.dist < s.edge.road.width / 2 + r ? s : null;
  }

  private snapStreet(x: number, z: number, r: number, comp?: number): Snap | null {
    const ok = comp === undefined ? undefined : (e: Edge) => this.roads.comp(e) === comp;
    const any = this.roads.snap(x, z, r, ok);
    if (!any || isStreet(any.edge.road)) return any;
    return this.roads.snap(x, z, Math.min(r, 25, any.dist + 8), (e) => isStreet(e.road) && (!ok || ok(e))) ?? any;
  }

  private routeTo(c: Car, tx: number, tz: number, offroad: boolean): boolean {
    this.routes--;
    const d = c.d, direct = dist(d.x, d.z, tx, tz), daring = this.resp.daring;
    const a = this.snapStreet(d.x, d.z, 20, this.roads.main) ?? this.snapStreet(d.x, d.z, 200);
    const b = a && this.snapStreet(tx, tz, 500, this.roads.comp(a.edge));
    const opts = { heading: d.speed > 3 ? yawForward(d.yaw) : undefined, avoid: c.avoid.size ? c.avoid : undefined, wrongWay: direct < 150 ? 1 : this.wrongWay };
    let pts: XZ[] = a && b ? this.roads.route(a, b, opts) : [];
    if (pts.length < 2) {
      if (direct > 250) return false;
      d.setPath(smooth(this.obs.findPath(d.x, d.z, tx, tz, 1.6, 3, 2500), 5), true);
      return true;
    }
    let off = false;
    if (a!.dist > a!.edge.road.width / 2 + 4) {
      const lead = this.obs.findPath(d.x, d.z, a!.x, a!.z, 1.6, 3, 1500);
      pts = [...lead, ...pts.slice(1)]; off = true;
    }
    const gapOut = b!.dist - b!.edge.road.width / 2;
    if (offroad && gapOut > 5 && b!.dist < 220) {
      if (daring >= 0.6 && direct < 140 && new Path(pts).len > direct * 2.5) {
        const cut = this.obs.findPath(d.x, d.z, tx, tz, 1.8, 3, 2500), end = cut[cut.length - 1];
        if (cut.length > 1 && dist(end[0], end[1], tx, tz) < 15) { d.setPath(smooth(cut, 5), true); return true; }
      }
      pts = [...pts, ...this.obs.findPath(b!.x, b!.z, tx, tz, 1.6, 3, 2500).slice(1)]; off = true;
    }
    this.follow(c, pts, b!, off);
    return true;
  }

  private follow(c: Car, pts: XZ[], b: Snap, off = false, kept: XZ[] = []) {
    const [vx, vz] = this.knownVel, sp = Math.hypot(vx, vz);
    let more: XZ[] = [];
    if (!off && c.mode === 'chase' && (this.P.mode === 'drive' || this.skater.rolling) && sp > 4 && pts.length > 1) {
      const al = (vx * b.dx + vz * b.dz) / sp, e = pts[pts.length - 1], p = pts[pts.length - 2];
      const q = Math.abs(al) > 0.6 && (e[0] - p[0]) * vx + (e[1] - p[1]) * vz > 0 ? this.roads.ahead(b, al > 0, 35) : null;
      if (q) more = this.roads.route(b, q);
      if (more.length < 2 || new Path(more).len > 50) more = [];
    }
    c.d.setPath([...kept, ...smooth(more.length ? [...pts, ...more.slice(1)] : pts, 8)], off);
    const path = c.d.path;
    if (!path) return;
    const extra = more.length ? new Path(more).len : 0;
    c.fix = extra ? path.project(b.x, b.z, path.len - extra - 5, extra).s : path.len;
  }

  private extend(c: Car, tx: number, tz: number): boolean {
    const d = c.d, path = d.path;
    if (!path || d.offroad || d.stuck > 2 || d.remaining > 200) return false;
    const b = this.snapStreet(tx, tz, 30, this.roads.main) ?? this.snapStreet(tx, tz, 30);
    if (!b || b.dist > b.edge.road.width / 2 + 4) return false;
    const [vx, vz] = this.P.mode === 'drive' || this.skater.rolling ? this.knownVel : [0, 0], ksp = Math.hypot(vx, vz);
    const q = path.project(tx, tz, d.s, d.remaining), m = path.at(q.s);
    let join: number;
    const on = q.d < Math.max(6, b.edge.road.width / 2);
    if (on) {
      if (ksp > 4 && (m.dx * vx + m.dz * vz) / ksp < 0.3) return (m.dx * vx + m.dz * vz) / ksp > -0.5;
      if (ksp <= 4 ? q.s > c.fix - 10 : path.len - q.s > 20) return true;
      join = Math.max(d.s, q.s);
    } else {
      join = Math.max(d.s, Math.min(c.fix, path.len) - 6);
    }
    const here = path.at(join), end = path.at(Math.max(0, join - 3));
    const e = this.snapStreet(here.x, here.z, 15, this.roads.comp(b.edge));
    if (!e) return false;
    this.routes -= 0.5;
    let more = this.roads.route(e, b, { heading: [end.dx, end.dz] });
    if (more.length < 2) return false;
    const ext = new Path(more);
    if (ext.len > dist(here.x, here.z, b.x, b.z) * 1.6 + 20) return false;
    if (ext.len > 3) { const k = ext.at(Math.min(4, ext.len)); if ((k.x - here.x) * end.dx + (k.z - here.z) * end.dz < -1) return false; }
    if (!on && join < d.s + 4) return false;
    const cut = Math.max(d.s, join - 10), from = path.at(d.s), mid = path.at(cut), keep: XZ[] = [];
    if (cut - d.s > 0.5) {
      keep.push([from.x, from.z]);
      for (let i = 0; i < path.pts.length; i++) if (path.cum[i] > d.s + 0.5 && path.cum[i] < cut - 0.5) keep.push(path.pts[i]);
    }
    more = [[mid.x, mid.z]];
    for (const p of join - cut > 1 ? [[here.x, here.z] as XZ, ...ext.pts.slice(1)] : ext.pts.slice(1)) { const l = more[more.length - 1]; if (dist(l[0], l[1], p[0], p[1]) > 1.5) more.push(p); }
    if (more.length < 2) more.push([here.x + end.dx * 2, here.z + end.dz * 2]);
    this.follow(c, more, b, false, keep);
    return true;
  }

  private patrolPath(c: Car) {
    let cur = c.edge;
    if (!cur) {
      const s = this.snapStreet(c.d.x, c.d.z, 200);
      if (!s) return;
      if (s.dist > Math.max(10, s.edge.road.width / 2 + 4)) { this.routeTo(c, s.x, s.z, true); return; }
      const [fx, fz] = yawForward(c.d.yaw);
      cur = { e: s.edge, fwd: s.edge.road.oneway || fx * s.dx + fz * s.dz >= 0 };
    }
    const pts: XZ[] = [], first = cur.e.len;
    c.stops = [];
    let len = 0;
    for (let i = 0; i < 60 && len < 250; i++) {
      const seg = laneOffset(cur.fwd ? cur.e.pts : cur.e.pts.slice().reverse(), laneOf(cur.e.road, 1));
      for (const q of seg) { const l = pts[pts.length - 1]; if (!l || dist(l[0], l[1], q[0], q[1]) > 1) pts.push(q); }
      len += i ? cur.e.len : 0;
      const n: number = cur.fwd ? cur.e.b : cur.e.a, next = this.roads.wander(cur.e, n, this.rng);
      const node = cur.fwd ? cur.e.road.to : cur.e.road.from, tail = cur.fwd ? cur.e.pts[cur.e.pts.length - 1] : cur.e.pts[0];
      const end = cur.fwd ? cur.e.road.points[cur.e.road.points.length - 1] : cur.e.road.points[0];
      if (node && dist(tail[0], tail[1], end[0], end[1]) < 3) c.stops.push({ x: tail[0], z: tail[1], node, road: cur.e.road, back: (this.S.world?.control?.(node, cur.e.road)?.stopDistance ?? 9) + c.d.hl });
      if (next === cur.e && i > 0) break;
      cur = { e: next, fwd: next.a === n };
    }
    c.edge = cur;
    c.d.setPath(smooth(pts, 6));
    if (c.d.path) c.d.s = c.d.path.project(c.d.x, c.d.z, 0, first).s;
  }

  private bodies(c: Car, chase = false): Body[] {
    const out: Body[] = [], d = c.d, p = this.P, q = c.v;
    const calm = c.mode === 'patrol' || c.mode === 'leave';
    for (const v of this.S.vehicles.near(d.x, d.z, chase ? 75 : 60)) {
      if (v === q || Math.abs(v.position.y - c.y) > 4) continue;
      if (v.size.x < 1 && v.driver === 'none') continue;
      const [fx, fz] = yawForward(v.yaw), mine = v === p.vehicle;
      let peer = false;
      if (chase && v.owner === 'police') { const o = this.cars.find((k) => k.v === v); peer = !!o && o.mode === 'chase' && !c.cutting; }
      const gap = mine ? (Math.abs(v.speed) > 5 ? 5 : 2.5) : peer ? 6 : calm ? 2.5 : 1.5;
      out.push({ x: v.position.x, z: v.position.z, vx: fx * v.speed, vz: fz * v.speed, hw: v.size.x / 2, hl: v.size.z / 2, yaw: v.yaw, stop: mine && !c.cutting, peer, gap });
    }
    if (!p.vehicle && !this.indoors && dist(d.x, d.z, p.position.x, p.position.z) < 60)
      out.push(chase && this.skater.rolling ? this.skater.body(this.ctx) : { x: p.position.x, z: p.position.z, vx: 0, vz: 0, hw: 0.8, hl: 0.8, yaw: 0, stop: true, gap: this.level ? 6 : 3 });
    const [fx, fz] = yawForward(d.yaw), reach = calm ? 14 : 20;
    for (const o of this.S.pedestrians?.near(d.x + fx * reach, d.z + fz * reach, reach + 2) ?? [])
      if (Math.abs(o.position.y - c.y) < 3) out.push({ x: o.position.x, z: o.position.z, vx: o.velocity?.x ?? 0, vz: o.velocity?.z ?? 0, hw: 0.5, hl: 0.5, yaw: 0, stop: calm, gap: 2.5 });
    for (const o of this.cops) if (o.car !== c && dist(o.position.x, o.position.z, d.x, d.z) < 30) out.push({ x: o.position.x, z: o.position.z, vx: 0, vz: 0, hw: 0.4, hl: 0.4, yaw: 0, gap: 1.5 });
    return out;
  }

  private roadGoal(c: Car, speed: number, stopShort: number): DriveGoal {
    const d = c.d, r = this.resp, g: DriveGoal = { speed, stopShort, urgent: true, accel: r.accel, grip: r.grip, left: -4, right: 4, lane: 0, turnabout: true };
    if (!d.path || (d.offroad && !d.onRoad)) return g;
    if (!c.road) return g;
    const half = Math.max(1.5, c.road.width / 2 - d.hw + 0.3);
    g.lane = clamp(c.lane, -half, half);
    g.right = half;
    g.left = -half;
    g.squeeze = r.daring < 0.5 ? 2 : 2.5;
    return g;
  }

  private updateCar(c: Car, dt: number) {
    const d = c.d, p = this.P;
    c.age += dt; c.repath -= dt;
    if (!Scenes.of(this.ctx, this).holds(c, dt) && cruising(c, this.S.traffic, dt, this.cops.some((o) => o.car === c && o.state === 'return') && c.age < 20)) {
      c.v.unoccupied = false;
      const me = p.mode === 'drive' ? p.vehicle : null;
      if (me && dist(d.x, d.z, p.position.x, p.position.z) < 8 && touching(me, c.v)) { takeBack(c, this.S.traffic, 4); if (!this.level) this.ram(me, c.v, d.x, d.z); }
      return;
    }
    if (reeling(c, dt)) return;
    const dp = dist(d.x, d.z, p.position.x, p.position.z);
    const psp = Math.hypot(p.velocity.x, p.velocity.z);
    const onFoot = p.mode !== 'drive' && !this.skater.rolling;

    if (p.mode === 'drive' && p.vehicle && dp < 8 && !d.shoved && touching(p.vehicle, c.v)) {
      if (!this.level) this.ram(p.vehicle, c.v, d.x, d.z);
      const { vx, vz } = this.recentVel(), sp = Math.hypot(vx, vz), l = dp || 1;
      if (sp > 5 && !this.tac.braced(c) && (vx * (d.x - p.position.x) + vz * (d.z - p.position.z)) / l > 4) d.shove(vx * 0.45, vz * 0.45);
    }

    if (c.mode !== 'patrol' && c.mode !== 'leave' && (c.check -= dt) <= 0) {
      c.check = 0.3;
      d.onRoad = d.offroad && !!this.onStreet(d.x, d.z, 0.5);
      if (d.path && (c.mode === 'chase' || c.mode === 'search')) {
        const q = d.path.at(d.s + 8), n = this.snapStreet(q.x, q.z, 6);
        if (n) { c.road = n.edge.road; c.lane = laneOf(c.road) * (c.road.oneway && n.dx * q.dx + n.dz * q.dz < 0 ? -1 : 1); }
      }
    }

    switch (c.mode) {
      case 'patrol':
      case 'leave': {
        if (Scenes.of(this.ctx, this).leave(c, dt)) break;
        if (this.cops.some((o) => o.car === c && o.state === 'return') && c.age < 20) { d.halt(dt); break; }
        if ((!d.path || d.remaining < 25) && c.repath <= 0 && this.routes > 0) { this.routes--; c.repath = 2; this.patrolPath(c); }
        const lim = c.edge?.e.road.speedLimit || 11;
        let speed = clamp(lim * 0.85, 5, 14), red = false;
        const [fx, fz] = yawForward(d.yaw);
        for (const s of c.stops) {
          const ahead = (s.x - d.x) * fx + (s.z - d.z) * fz;
          const toLine = ahead - s.back;
          if (toLine < -2 || toLine > 40 || dist(s.x, s.z, d.x, d.z) > s.back + 40) continue;
          const sig = this.S.world?.signal(s.node, s.road);
          if ((sig === 'red' || (sig === 'yellow' && toLine > 15)) && c.red < 45) {
            red = true;
            speed = toLine < 1 ? 0 : Math.min(speed, Math.sqrt(8 * toLine));
          }
          break;
        }
        if (red && speed === 0) { c.red += dt; d.halt(dt); break; }
        if (!red && c.red < 45) c.red = 0; else if (c.red >= 45 && (c.red += dt) > 55) c.red = 0;
        d.update(dt, { speed, stopShort: 0, urgent: false, accel: 3, grip: 4.5, left: 0, right: 0 }, this.bodies(c));
        c.v.indicator = this.indicator(d);
        break;
      }
      case 'chase': {
        let [tx, tz] = this.target();
        const td = dist(d.x, d.z, tx, tz), close = td < 80, r = this.resp;
        const ksp = Math.hypot(...this.knownVel), ux = this.knownVel[0] / (ksp || 1), uz = this.knownVel[1] / (ksp || 1);
        const [fx, fz] = yawForward(d.yaw), same = fx * ux + fz * uz;
        const live = this.seen || this.tac.clinging || this.wanted.unseen < this.wanted.memory, driving = !onFoot && ksp > 4 && live;
        const minor = this.level <= 2;

        this.nearby?.pullUp(c);
        if (this.tac.steer(c, dt)) { c.idle = 0; break; }
        if (Scenes.of(this.ctx, this).arrive(c, dt)) break;
        if (c.pulling) {
          d.halt(dt, 9);
          if (Math.abs(d.speed) < 0.3) { c.pulling = false; if (onFoot || psp < 4) this.park(c); else c.repath = 0; }
          break;
        }
        const target = this.streetOfTarget(tx, tz);

        let lead = false;
        const meet = this.tac.aim(c);
        if (meet) { [tx, tz] = meet; lead = true; }
        else if (c.flank && driving && td > 70 && same < 0.3 && target) {
          const q = this.roads.ahead(target, target.dx * ux + target.dz * uz > 0, clamp((td / 30) * ksp * 0.7, 20, 90));
          if (q) { tx = q.x; tz = q.z; lead = true; }
        }

        const w = target ? target.edge.road.width : 0;
        c.cutting = !meet && c.flank && driving && this.seen && !!target && !!d.path && !d.offroad && r.daring >= 0.6 && isStreet(target.edge.road) &&
          (c.cutting ? same > 0.6 && td < 55 && w >= 8.5 : same > 0.85 && td < 40 && w >= 9);

        const moved = dist(tx, tz, c.goal[0], c.goal[1]);
        if (d.stuck > 5 && td > 40 && dp > 60 && !this.inView(d.x, d.z) && !this.inView(d.x + fx * 10, d.z + fz * 10)) { this.S.traffic?.clear?.(d.x + fx * 10, d.z + fz * 10, 12); d.recover(); }
        if (d.stuck > 3 && td > 50 && d.path && !d.offroad && c.avoid.size < 3) {
          const q = d.path.at(d.s + 40), jam = this.roads.snap(q.x, q.z, 15), cur = this.roads.snap(d.x, d.z, 15);
          if (jam && jam.edge !== cur?.edge && !c.avoid.has(jam.edge) && jam.edge !== this.roads.snap(tx, tz, 60)?.edge) { c.avoid.add(jam.edge); c.repath = 0; }
        }
        if (c.repath <= 0 && this.routes > 0 && (!d.path || moved > (close ? 5 : lead ? 30 : 15) || d.stuck > 4)) {
          c.repath = onFoot && close ? 0.25 : close ? 0.4 : 1.2;
          c.goal = [tx, tz];
          if (!target && this.followTrail(c)) this.routes--;
          else if (!(target && moved < 60 && this.extend(c, tx, tz))) {
            const allowed = onFoot ? r.daring >= 0.6 && td < 80 : r.daring >= 0.25 || td < 100;
            const cut = allowed && (this.seen || this.wanted.unseen < 3) && !this.indoors;
            if (!this.routeTo(c, tx, tz, cut)) c.repath = 3;
          }
        }

        const tired = this.wanted.fatigue, opening = !this.everSeen || this.wanted.chased < 8 || (!minor && c.age < 8);
        let speed = r.speed;
        if ((opening && (onFoot || td > 28)) || (!minor && td > 90)) speed = Math.max(r.speed * 1.2, Math.min(ksp + 10, 46)) * (1 - tired * 0.25);
        else if (!minor && driving && td < 70) speed = Math.max(r.speed, Math.min(ksp + 2 + this.level, r.speed * 1.25)) * (1 - tired * 0.25);
        else speed *= 1 - tired * (minor ? 0.4 : 0.25);
        if (driving) speed = this.tac.pace(speed, ksp, meet ? Math.max(td, 100) : td);
        else if (onFoot && this.level >= 2 && td > 60) speed = Math.max(speed, r.speed * 1.2);
        if (d.offroad && !d.onRoad) speed = Math.min(speed, onFoot ? 11 : 18);

        const along = d.path ? d.path.project(tx, tz, d.s, d.remaining + 1) : null;
        const over = along ? d.path!.len - along.s : 0;
        const onPath = !!along && along.d < 10 && over < 60;
        const tracked = onPath && driving, tail = onPath ? over : 0;
        let stopShort = 0;
        if (d.path && !lead && !c.cutting) {
          if (onFoot) stopShort = tail + 5 + Math.min(c.rank, 3) * 8;
          else if (tracked) stopShort = tail + this.tac.tailGap((minor ? 13 + tired * 12 : 11) + Math.min(c.rank, 4) * 12, c.rank);
          else if (close && !driving) stopShort = tail + 9 + Math.min(c.rank, 4) * 8;
          else stopShort = tail + Math.min(c.rank, 3) * 8;
        }
        if (this.skater.rolling) stopShort = this.skater.hold(c, tracked && !lead, tail, stopShort);
        const g = this.roadGoal(c, speed, stopShort), lo = g.left!, hi = g.right!;
        if (opening) { g.accel = Math.max(r.accel, 7); g.grip = Math.max(r.grip, 10); }
        if (driving) this.tac.tune(c, g);
        if (tracked && !c.cutting && !lead) g.pace = ksp;
        else if (onFoot && live && ksp > 2.5 && same > 0.3) g.pace = Math.max(3, ksp);
        if (c.cutting && along && hi - lo > 5) {
          const q = d.path!.at(along.s), side = -(tx - q.x) * q.dz + (tz - q.z) * q.dx;
          g.lane = clamp(side - lo > hi - side ? side - 3.4 : side + 3.4, lo, hi);
          g.stopShort = Math.max(0, over - 6); g.pace = ksp;
        } else {
          c.cutting = false;
          if (!onFoot && !driving && close && c.rank % 2 && hi - lo > 4) g.lane = clamp((g.lane ?? 0) - 3.2, lo, hi);
        }
        d.update(dt, g, this.bodies(c, true));
        c.idle = Math.abs(d.speed) < 1.5 ? c.idle + dt : 0;
        const left = d.remaining - stopShort;
        if (onFoot && p.mode === 'foot' && !this.indoors && (td < 13 + Math.max(0, d.speed) * 0.4 || (d.path && left < 3 && td < 30 + Math.min(c.rank, 3) * 8))) c.pulling = true;
        const slowTarget = onFoot || (psp < 3 && this.still > (minor ? 2.5 : 1));
        if (slowTarget && c.idle > 0.8 && (td < (onFoot ? 45 : 30 + Math.min(c.rank, 3) * 8) || (d.arrived && td < 220) || (d.stuck > 1.5 && td < (onFoot ? 90 : 45)) || (d.stuck > 3 && onFoot && td < 140))) this.park(c);
        break;
      }
      case 'search': {
        if (this.tac.overruns.any && this.tac.overruns.drive(c, dt)) break;
        if (hubOf(this.tac)?.drives(c, dt)) break;
        if (Manhunt.of(this.ctx, this).drive(c, dt)) break;
        if ((!d.path || d.arrived || (d.stuck > 4 && this.level > 2)) && c.repath <= 0 && this.routes > 0) {
          c.repath = 2;
          if (c.age > 2 || d.arrived) {
            const ksp = Math.hypot(...this.knownVel), base = ksp > 3 ? Math.atan2(this.knownVel[1], this.knownVel[0]) : this.rng() * 6.3;
            const spread = this.level <= 2 ? 4 : 2.6, fan = c.slot % 4 === 3 ? 6.3 : spread;
            const a = base + (((c.slot * 0.618 + this.rng() * 0.25) % 1) - 0.5) * fan, r = this.resp.radius * (0.4 + this.rng() * 0.6);
            const sn = this.roads.snap(this.known[0] + Math.cos(a) * r, this.known[1] + Math.sin(a) * r, 100, (e) => isStreet(e.road));
            if (sn) c.goal = [sn.x, sn.z];
          }
          c.goal = hubOf(this.tac)?.searchGoal(c) ?? c.goal;
          this.routeTo(c, c.goal[0], c.goal[1], false);
        }
        d.update(dt, this.roadGoal(c, this.level <= 2 ? 11 : 15, 2), this.bodies(c));
        if (onFoot && d.arrived && dist(d.x, d.z, this.known[0], this.known[1]) < 60 && c.crew > 0 && c.slot % 2 === 0) this.park(c);
        break;
      }
      case 'parked': {
        d.halt(dt);
        if (c.v.health <= 0) break;
        if (!this.level) { if (!this.bust) c.mode = 'leave'; break; }
        const [tx, tz] = this.target(), td = dist(d.x, d.z, tx, tz);
        const out = this.cops.filter((o) => o.car === c);
        const resume = (!onFoot && psp > 5 && td > 30) || td > (this.level <= 2 ? 400 : 200) || (this.searching && !onFoot && c.age > 10);
        if (resume && !this.indoors) {
          for (const o of out) if (o.state !== 'down') o.state = 'return';
          c.idle += dt;
          if ((!out.length && c.idle > (this.level <= 2 ? 2 : 0.5)) || c.idle > 8) {
            for (const o of out) { o.car = null; if (!this.inView(o.position.x, o.position.z)) this.tac.screen.dismiss(o); }
            c.crew = Math.max(c.crew, 1); c.mode = this.searching ? 'search' : 'chase'; c.repath = 0; c.idle = 0; c.goal = this.known; d.setPath([]); d.recover();
          }
        } else {
          c.idle = 0;
          if (!out.length && c.crew > 0 && this.cops.length < this.q.cops && !staysAboard(c)) this.deploy(c);
        }
        break;
      }
      case 'block': {
        if (this.blocks.hold(c, dt)) break;
        d.halt(dt);
        if (dp < 70 && psp < 6 && c.crew > 0 && this.level >= 4) this.deploy(c);
        const passed = (p.position.x - d.x) * c.goal[0] + (p.position.z - d.z) * c.goal[1] > (c.slot % 2 ? 30 : 14);
        if (passed || c.age > 40) {
          for (const o of this.cops) if (o.car === c) o.car = null;
          const pack = this.cars.filter((o) => o.mode === 'chase' || o.mode === 'search').length;
          c.crew = 1; c.repath = 0; c.age = 0; c.rank = pack;
          if (pack < Math.min(this.resp.cars, this.q.cars)) c.mode = this.searching ? 'search' : 'chase';
          else { c.mode = 'leave'; c.v.siren = false; c.repath = 6; }
        }
        break;
      }
      default: { const never: never = c.mode; void never; }
    }

    keepApart(c, this.cars, dt, this.obs, this.S.vehicles);
    const gy = this.groundY(d.x, d.z, c.y);
    c.y = Math.abs(gy - c.y) > 3 ? gy : c.y + (gy - c.y) * Math.min(1, dt * 15);
    c.v.place(d.x, c.y, d.z, d.yaw, d.speed);
    c.v.unoccupied = !c.crew && (c.mode === 'parked' || c.mode === 'block' || (c.mode === 'leave' && c.age < 20 && this.cops.some((o) => o.car === c && o.state === 'return')));
    seatPartner(this.crews, this.S.characters, c.v, c.crew);
  }

  private followTrail(c: Car): boolean {
    const d = c.d, tr = this.trail;
    if (this.P.mode !== 'drive' || tr.length < 3 || this.indoors || (!this.seen && this.wanted.unseen > 3)) return false;
    let bi = -1, bd = 14;
    for (let i = 0; i < tr.length - 1; i++) { const k = dist(d.x, d.z, tr[i][0], tr[i][1]); if (k < bd) { bd = k; bi = i; } }
    if (bi < 0) return false;
    let end = tr.length;
    if (this.resp.daring < 0.25) for (let i = bi; i < tr.length; i++) if (!this.onStreet(tr[i][0], tr[i][1], 4)) { end = i; break; }
    if (end - bi < 2) return false;
    d.setPath([[d.x, d.z], ...tr.slice(bi + 1, end)], true);
    return true;
  }

  private indicator(d: Driver): 'left' | 'right' | null {
    if (!d.path) return null;
    const a = d.path.at(d.s), b = d.path.at(d.s + 35), cr = a.dx * b.dz - a.dz * b.dx;
    return Math.abs(cr) < 0.7 ? null : cr > 0 ? 'right' : 'left';
  }

  private park(c: Car) { c.cutting = false; if (c.crew) this.S.audio?.play('car_door', { at: c.v.position }); c.mode = 'parked'; c.idle = 0; c.age = 0; c.d.stuck = 0; this.deploy(c); }

  private deploy(c: Car) {
    while (c.crew > 0 && this.cops.length < this.q.cops) {
      const [fx, fz] = yawForward(c.d.yaw), side = c.crew % 2 ? -1 : 1, o = (c.d.hw + 0.6) * side;
      let x = c.d.x - fz * o + fx * 0.3, z = c.d.z + fx * o + fz * 0.3;
      if (!this.obs.free(x, z, 0.3)) { x = c.d.x + fz * o; z = c.d.z - fx * o; }
      const cop = this.makeCop(x, z, c.d.yaw, this.searching ? 'search' : 'chase', c);
      if (!climbOut(this.S.characters, cop, c.v, this.ctx.camera.position, (a, b) => this.obs.free(a, b, 0.3))) c.v.doors?.use(c.v.doorFor?.({ world: { x, z } })?.side === 'right' ? 0 : 'driver', { entering: false, seconds: 0.9, sound: false });
      cop.wait = (this.level <= 2 ? 0.5 : 0.3) + (c.crew - 1) * 0.4;
      c.crew--;
    }
  }

  private updateChopper(dt: number) {
    const ch = this.chopper;
    if (!ch) return;
    if (!this.resp.chopper || this.bust) ch.leaving = true;
    this.air?.update(dt, ch, ...this.target());
    if (ch.gone) this.dropChopper();
  }

  private dropChopper() { this.chopper?.dispose(); this.chopper = null; }


  private crews = new Crews();
  private boarding = new Boarding({
    chars: () => this.S.characters, eye: () => this.ctx.camera.position, free: (x, z) => this.obs.free(x, z, 0.3), ground: (x, z, y) => this.groundY(x, z, y),
    anim: (c, a, s) => this.anim(c as Cop, a, s), sound: (n, v) => this.S.audio?.play(n, { at: v.position, volume: 0.7 }),
    seat: (o) => this.seatCop(o as Cop),
  });
  private seatCop(c: Cop) {
    const C = this.S.characters;
    this.crews.in(C, c.car!.v, c.car!.crew++, shownBy(C, c.ch, c.look) ?? c.look);
    this.dropCop(c, false);
  }
  private makeCop(x: number, z: number, yaw: number, state: CopMode, car: Car | null, from: Pick<Car, 'v'> | null = car, who?: Appearance | null) {
    const C = this.S.characters, any = newOfficer(C, Math.floor(this.rng() * 1e6));
    const asked = who ? settle(C, who) : from ? this.crews.out(C, from.v, car ? car.crew : 1, any) : this.crews.again(this.ctx.time, C) ?? settle(C, any);
    const ch = C.create(asked), look = shownBy(C, ch, asked) ?? asked, { gender, name } = personaFor(C, look, ch);
    const position = new THREE.Vector3(x, this.groundY(x, z), z);
    ch.object.position.copy(position); ch.object.rotation.y = yaw;
    this.ctx.scene.add(ch.object);
    const c: Cop = { id: this.nextId++, position, yaw, state, ch, look, gender, name, car, path: null, s: 0, goal: this.target(), repath: this.rng() * 0.3, speed: 0, sees: false, timer: 0, stamina: 1, stuck: 0, age: 0, anim: '', side: this.rng() < 0.5 ? -1 : 1, fresh: true, anchor: [x, z], anchorT: 0, push: [0, 0], wait: 0, grab: 0, barred: false };
    this.cops.push(c);
    this.anim(c, 'idle');
    return c;
  }

  private spawnCop(r0: number, r1: number, state: CopMode) {
    const p = state === 'patrol' ? this.P.position : { x: this.target()[0], z: this.target()[1] };
    let fallback: XZ | null = null;
    if (state !== 'patrol' && !this.indoors) {
      const at = this.tac.screen.arrive(p.x, p.z, Math.max(30, r0 * 0.8), r1 + 25, r1 * 1.5);
      if (at) return this.makeCop(at[0], at[1], yawFromDir(p.x - at[0], p.z - at[1]), state, null);
    }
    for (let i = 0; i < 24; i++) {
      const a = this.rng() * Math.PI * 2, r = r0 + this.rng() * (r1 - r0) + (i > 15 ? 20 : 0);
      let x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      const w = this.walks.snap(x, z, 40) ?? this.roads.snap(x, z, 40);
      if (w) { const o = w.edge.road.width > 5 ? w.edge.road.width / 2 + 1.5 : 0; x = w.x - w.dz * o; z = w.z + w.dx * o; }
      if (!this.obs.free(x, z, 0.5) || dist(x, z, this.P.position.x, this.P.position.z) < r0 * 0.7) continue;
      if (dist(x, z, this.P.position.x, this.P.position.z) <= 65 && !this.tac.screen.hides(x, z)) continue;
      if (state === 'chase' && !this.obs.clear(x, z, p.x, p.z)) continue;
      if (this.inView(x, z)) { if (dist(x, z, this.P.position.x, this.P.position.z) > 80) fallback ??= [x, z]; continue; }
      return this.makeCop(x, z, yawFromDir(p.x - x, p.z - z), state, null);
    }
    return fallback && this.makeCop(fallback[0], fallback[1], yawFromDir(p.x - fallback[0], p.z - fallback[1]), state, null);
  }

  private dropCop(c: Cop, reuse = true) {
    const i = this.cops.indexOf(c);
    if (i < 0) return;
    if (reuse && c.state !== 'down') this.crews.left(shownBy(this.S.characters, c.ch, c.look) ?? c.look, this.ctx.time, c.car?.v);
    this.boarding.drop(c);
    this.cops.splice(i, 1);
    c.ch.object.removeFromParent();
    c.ch.dispose();
  }

  private anim(c: Cop, a: Anim, speed = 0) {
    const key = `${a}${Math.round(speed * 2)}`;
    if (key === c.anim) return;
    c.anim = key;
    c.ch.play(a, speed);
  }

  private walkTo(c: Cop, tx: number, tz: number) {
    this.routes--;
    const { x, z } = c.position, d = dist(x, z, tx, tz);
    c.goal = [tx, tz];
    let pts: XZ[];
    if (d > 180 && !this.obs.clear(x, z, tx, tz)) {
      const g = this.roads, a = g.snap(x, z, 150), b = a && g.snap(tx, tz, 300, (e) => g.comp(e) === g.comp(a.edge));
      const r = a && b ? g.route(a, b) : [];
      pts = r.length > 1 ? [[x, z], ...r, [tx, tz]] : this.obs.findPath(x, z, tx, tz, 0.4, 2.5, 4000);
    } else pts = this.obs.findPath(x, z, tx, tz, 0.4, 1.5, 4000);
    c.path = pts.length > 1 ? new Path(pts) : null;
    const e = pts[pts.length - 1] ?? [x, z];
    c.barred = dist(e[0], e[1], tx, tz) > 2.5 || this.obs.walledOff(x, z, tx, tz);
    c.s = 0;
    this.tac.feet.planned(c);
  }

  private wanderCop(c: Cop, cx: number, cz: number, r: number) {
    if (c.state === 'patrol' && walkBeat(c, cx, cz, r, this.walks, this.roads, this.obs, this.rng)) return;
    for (let i = 0; i < 8; i++) {
      const a = this.rng() * Math.PI * 2, k = r * (0.4 + this.rng() * 0.6);
      let x = cx + Math.cos(a) * k, z = cz + Math.sin(a) * k;
      if (c.state === 'patrol') {
        const w = this.walks.snap(x, z, 30);
        if (w) { x = w.x; z = w.z; }
      }
      if (this.obs.free(x, z, 0.5) && dist(x, z, c.position.x, c.position.z) > 8) { this.walkTo(c, x, z); return; }
    }
  }

  private updateCop(c: Cop, dt: number) {
    if (this.boarding.move(c, dt)) return;
    if (this.tac.carry(c, dt) || this.tac.feet.move(c, dt)) return;
    if (this.bust && this.arrests.move(c, dt)) return;
    const p = this.P, pos = c.position;
    if (ousting(c, dt)) return;
    c.age += dt; c.repath -= dt; c.timer -= dt; c.wait -= dt;
    const dp = dist(pos.x, pos.z, p.position.x, p.position.z);
    let want = 0, face: number | null = null, pose: Anim = 'idle';
    if (this.blocks?.guard(c, dt)) return;
    const done = !c.path || c.s >= c.path.len - 0.4;

    if (mayHarm() && p.mode === 'drive' && p.vehicle && c.state !== 'down' && dp < p.vehicle.size.z / 2 + 0.4 && Math.abs(p.vehicle.speed) > 5) {
      const [fx, fz] = yawForward(p.vehicle.yaw), ox = pos.x - p.position.x, oz = pos.z - p.position.z;
      if (mayBowl() && Math.abs(ox * -fz + oz * fx) < p.vehicle.size.x / 2 + 0.3) {
        c.state = 'down'; c.timer = 5; c.speed = 0; c.sees = false; this.anim(c, 'down');
        const k = clamp(Math.abs(p.vehicle.speed) * 0.6, 4, 10), s = Math.sign(oz * fx - ox * fz) || 1, m = Math.sign(p.vehicle.speed);
        c.push = [(fx * m * 0.7 - fz * s * 0.7) * k, (fz * m * 0.7 + fx * s * 0.7) * k];
        this.S.fx?.burst('dust', pos, { count: 10 });
        this.S.audio?.play('crash_body', { at: pos });
        if (this.canReport() && (!this.level || (this.level > 2 && Math.abs(p.vehicle.speed) > 10)) && this.wanted.once('runover', this.ctx.time, 8)) this.commit('hit_police', pos.x, pos.z);
      }
    }

    switch (c.state) {
      case 'down': {
        const nx = pos.x + c.push[0] * dt, nz = pos.z + c.push[1] * dt, f = Math.exp(-dt * 4);
        if (this.obs.free(nx, nz, 0.3)) pos.set(nx, this.groundY(nx, nz, pos.y), nz);
        c.push = [c.push[0] * f, c.push[1] * f];
        if (c.timer <= 0) { c.wait = this.level && this.level <= 2 ? 1.5 : 0.5; c.state = this.bust ? 'hold' : this.level ? (this.searching ? 'search' : 'chase') : c.car ? 'return' : 'leave'; c.repath = 0; c.path = null; }
        break;
      }
      case 'hold':
        face = yawFromDir(p.position.x - pos.x, p.position.z - pos.z);
        pose = dp < 4 ? 'interact' : 'idle';
        break;
      case 'patrol':
        if ((want = berth(this.ctx, c, p.position, dp, this)) >= 0) break;
        want = 0;
        if (dp < 5) {
          face = yawFromDir(p.position.x - pos.x, p.position.z - pos.z);
          if (this.wanted.once(`hi:${c.id}`, this.ctx.time, 60)) sayAs(this, c, () => this.say('Officer', this.pick(LINES.idle), true));
        } else if (done) {
          if (c.path) { c.path = null; c.timer = 2 + this.rng() * 5; }
          if (c.id % 2 && c.timer > 1) pose = 'phone';
          if (c.timer <= 0 && this.routes > 0) { c.timer = 3; this.wanderCop(c, dp > 90 ? p.position.x : pos.x, dp > 90 ? p.position.z : pos.z, 50); }
        } else want = 1.5;
        break;
      case 'chase': {
        let [tx, tz] = this.target();
        const minor = this.level <= 2, v = this.seen ? p.vehicle : null;
        if (v && this.wrench?.move(c, dt)) return;
        if (v && v.size.x > 1.2) {
          const [fx, fz] = yawForward(v.yaw), o = v.size.x / 2 + 0.8;
          if (this.obs.free(tx + fz * o, tz - fx * o, 0.4)) { tx += fz * o + fx * 0.3; tz += -fx * o + fz * 0.3; }
        }
        const td = dist(pos.x, pos.z, tx, tz);
        const post = this.tac.aimFoot(c);
        if (post && dist(pos.x, pos.z, post[0], post[1]) > 1 && c.wait <= 0) [tx, tz] = post;
        const reach = p.vehicle && this.seen ? (v && v.size.x > 1.2 ? 0.5 : Math.max(p.vehicle.size.x, p.vehicle.size.z) / 2 + 0.6) : 1.1;

        if (minor && !p.vehicle && dp < 2.5 && Math.hypot(p.velocity.x, p.velocity.z) > 2 && !this.tac.lazy) {
          if ((c.grab += dt) > 3) { c.grab = 0; c.wait = 2.5; c.stamina = 0; sayAs(this, c, () => this.say('Officer', this.pick(LINES.slip), true)); }
        }
        if (c.wait > 0) { face = yawFromDir(tx - pos.x, tz - pos.z); pose = this.tac.wind.pose(c, c.car && c.age < 2 ? 'idle' : 'talk'); }
        else if (td < reach + 0.2 && !this.indoors) {
          face = yawFromDir(p.position.x - pos.x, p.position.z - pos.z); pose = 'interact'; c.path = null;
        } else {
          if (c.repath <= 0 && this.routes > 0 && (done || dist(tx, tz, c.goal[0], c.goal[1]) > Math.max(post ? 3 : 1.5, td * 0.15))) {
            c.repath = td < 30 ? 0.35 : 1.2;
            this.walkTo(c, tx, tz);
            if (c.barred) c.repath = Math.max(c.repath, 1);
          }
          const foot = p.mode === 'foot' && !this.indoors && (this.seen || !this.lostTrail);
          if (c.stamina <= 0) { c.stamina = 0.7; c.timer = minor ? 6 : 4; this.tac.winded(dp); }
          const tired = c.timer > 0;
          let boost = td <= 60 ? 1 : !this.everSeen ? 1.4 : minor ? 1 : 1.15;
          if (minor && !tired && c.age < 10 && c.stamina > 0.5 && td > 10) boost = Math.max(boost, 1.1 + 0.45 * (1 - c.age / 10));
          if (foot) want = this.sprint * Math.max(this.tac.stride(c, dp, tired, dt), !this.everSeen && !tired ? 1.1 : 0);
          else want = this.sprint * this.resp.run * (tired ? 0.65 : 1) * boost * (1 - this.wanted.fatigue * (minor ? 0.3 : 0.15));
          if (td < 6) want = Math.min(want, Math.max(2.5, td * 1.5 + Math.hypot(p.velocity.x, p.velocity.z)));
          if (!foot && !tired && (td < 40 || this.wanted.chased > 10)) c.stamina -= dt / (8 + this.level * 3);
        }
        break;
      }
      case 'search':
        c.stamina = Math.min(1, c.stamina + dt / 10);
        if (done) {
          if (c.path) { c.path = null; c.timer = this.tac.sweep.arrive(c, pos.x, pos.z) || 1.5 + this.rng() * 2; }
          face = c.yaw + Math.sin(this.ctx.time + c.id) * 0.8;
          const look = this.tac.sweep.pose(c, pos.x, pos.z, dt);
          if (look) { face = look.face; pose = look.anim; if (this.tac.sweep.guarding(c)) c.timer = 2; }
          if (c.timer <= 0 && this.routes > 0) {
            c.timer = 2;
            const [tx, tz] = this.target();
            if (c.fresh && dist(pos.x, pos.z, tx, tz) > 10) this.walkTo(c, tx, tz);
            else {
              const spot = this.indoors ? null : this.tac.searchSpot(c, tx, tz, 30 + this.level * 6);
              if (spot) this.walkTo(c, spot[0], spot[1]); else this.wanderCop(c, tx, tz, this.indoors ? 18 : 45);
            }
            c.fresh = false;
          }
        } else { const left = c.path!.len - c.s; want = this.tac.sweep.pace(c, left, left > 25 ? this.sprint * this.resp.run * 0.85 : 2.6); }
        break;
      case 'return': {
        if (!c.car) { c.state = this.level ? 'chase' : 'leave'; break; }
        const cd = dist(pos.x, pos.z, c.car.d.x, c.car.d.z);
        if (cd < c.car.d.hl + 1.2) { c.car.v.doors?.use(c.car.v.doorFor?.({ world: pos })?.side === 'right' ? 0 : 'driver'); this.seatCop(c); return; }
        if (c.repath <= 0 && this.routes > 0 && (done || dist(c.car.d.x, c.car.d.z, c.goal[0], c.goal[1]) > 3)) { c.repath = 1.5; this.walkTo(c, c.car.d.x, c.car.d.z); }
        want = 5;
        break;
      }
      case 'leave':
        if (done && c.repath <= 0 && this.routes > 0) {
          c.repath = 3;
          const a = Math.atan2(pos.z - p.position.z, pos.x - p.position.x) + (this.rng() - 0.5);
          const [x, z] = this.obs.nearestFree(pos.x + Math.cos(a) * 60, pos.z + Math.sin(a) * 60, 0.5, 20);
          this.walkTo(c, x, z);
        }
        want = 1.8;
        break;
      default: { const never: never = c.state; void never; }
    }

    if (c.state !== 'down') {
      let mx = 0, mz = 0;
      if (want > 0 && c.path && c.s < c.path.len - 0.3) {
        c.s = Math.max(c.s, c.path.project(pos.x, pos.z, c.s, 8).s);
        const t = c.path.at(c.s + 1.2), l = dist(pos.x, pos.z, t.x, t.z) || 1;
        mx = (t.x - pos.x) / l; mz = (t.z - pos.z) / l;
      } else want = 0;
      const pv = p.mode === 'drive' ? p.vehicle : null;
      if (pv && dp < 22 && Math.abs(pv.speed) > 4) {
        const sg = Math.sign(pv.speed), [fx, fz] = yawForward(pv.yaw), ox = pos.x - pv.position.x, oz = pos.z - pv.position.z;
        const al = (ox * fx + oz * fz) * sg, sd = -ox * fz + oz * fx;
        if (al > 0 && Math.abs(sd) < pv.size.x / 2 + 1.5) { const k = Math.sign(sd) || c.side; mx = -fz * k; mz = fx * k; want = 5; }
      }
      c.speed = approach(c.speed, Math.min(want, this.tac.cordon.top), dt * (want > c.speed ? (c.state === 'chase' ? 14 : 10) : 16));
      let nx = pos.x + mx * c.speed * dt, nz = pos.z + mz * c.speed * dt;
      const push = (ox: number, oz: number, r: number) => {
        const d = dist(nx, nz, ox, oz);
        if (d < r && d > 1e-4) { nx += ((nx - ox) / d) * (r - d); nz += ((nz - oz) / d) * (r - d); }
      };
      for (const o of this.cops) if (o !== c) push(o.position.x, o.position.z, 0.9);
      if (!p.vehicle && !this.indoors) push(p.position.x, p.position.z, 0.9);
      if (dp < 150) for (const v of this.S.vehicles.near(nx, nz, 8)) {
        if (c.state === 'return' && v === c.car?.v) continue;
        const [fx, fz] = yawForward(v.yaw), ox = nx - v.position.x, oz = nz - v.position.z;
        const al = ox * fx + oz * fz, sd = -ox * fz + oz * fx, hl = v.size.z / 2 + 0.35, hw = v.size.x / 2 + 0.35;
        if (Math.abs(al) < hl && Math.abs(sd) < hw) {
          const pa = hl - Math.abs(al), ps = hw - Math.abs(sd);
          const st = c.speed * dt, way = (off: number, along: number) => (Math.abs(off) > 0.3 ? Math.sign(off) : Math.abs(along) > 0.3 ? Math.sign(along) : c.side) * st;
          if (ps < pa) { const k = (Math.sign(sd) || 1) * ps, a = way(al, mx * fx + mz * fz); nx += -fz * k + fx * a; nz += fx * k + fz * a; }
          else { const k = (Math.sign(al) || 1) * pa, a = way(sd, mz * fx - mx * fz); nx += fx * k - fz * a; nz += fz * k + fx * a; }
        }
      }
      if (want > 0 && dp < 80) {
        const hit = this.ctx.physics.raycast({ x: pos.x, y: pos.y + 0.9, z: pos.z }, { x: mx, y: 0, z: mz }, 0.7, GROUP.prop | GROUP.static);
        if (hit && hit.dist > 0.01 && Math.abs(hit.normal.y) < 0.6) {
          let sx = -hit.normal.z, sz = hit.normal.x;
          const dotp = sx * mx + sz * mz;
          if ((Math.abs(dotp) > 0.2 ? dotp : c.side) < 0) { sx = -sx; sz = -sz; }
          nx = pos.x + sx * c.speed * dt; nz = pos.z + sz * c.speed * dt;
        }
      }
      if (!this.obs.inBuilding(pos.x, pos.z)) {
        [nx, nz] = this.decks.hold(pos.x, pos.z, ...this.obs.resolve(nx, nz, 0.35));
        if (this.obs.crosses(pos.x, pos.z, nx, nz, false)) { nx = pos.x; nz = pos.z; }
      }
      if ((c.anchorT += dt) > 1.5) {
        const moving = c.state === 'chase' ? !this.indoors && dp > 5 : c.state === 'return' || (c.state === 'search' && !!c.path);
        if (moving && dist(nx, nz, c.anchor[0], c.anchor[1]) < 1.2) { c.stuck += c.anchorT; c.path = null; c.side = -c.side; }
        else c.stuck = 0;
        c.anchor = [nx, nz]; c.anchorT = 0;
      }
      const stride = strideOf(c, nx, nz, dt);
      pos.set(nx, this.groundY(nx, nz, pos.y), nz);
      if (want > 0) face = yawFromDir(mx, mz);
      if (face !== null) c.yaw = wrapAngle(c.yaw + clamp(wrapAngle(face - c.yaw), -8 * dt, 8 * dt));
      if (stride > 0.4) this.anim(c, stride > 5.8 ? 'sprint' : stride > 2.6 ? 'run' : 'walk', stride);
      else this.anim(c, pose);
    }
    c.ch.object.position.copy(pos);
    c.ch.object.rotation.y = c.yaw;
    if (dp < 160) c.ch.update(dt);
  }


  draw() {
    const g = this.glows, night = this.S.env?.night ?? 0;
    g.gain = 1.2 + night * 0.6;
    this.squads.flash();
    g.begin();
    this.blocks.draw(g);
    for (const c of this.cars) {
      if (!c.v.siren || !c.v.object.visible) continue;
      const [fx, fz] = yawForward(c.d.yaw), h = c.v.size.y + 0.1;
      const eye = this.ctx.camera.position, e = strobeGlow(night, Math.hypot(eye.x - c.d.x, eye.z - c.d.z));
      for (const side of [0, 1]) {
        const k = strobe(this.ctx.time, side, c.v.id);
        if (!k) continue;
        const o = (side ? 1 : -1) * 0.4, x = c.d.x - fz * o, z = c.d.z + fx * o;
        const [r, gg, b] = side ? [0.1, 0.3, 1] : [1, 0.08, 0.06];
        g.addHalo(this.ctx.camera, x, c.y + h, z, e.halo, r, gg, b, e.glow);
        g.addPool(c.d.x - fz * o * 4, c.y, c.d.z + fx * o * 4, e.pool, r, gg, b, e.wash);
      }
    }
    const ch = this.chopper;
    ch?.craft.draw(g, this.ctx.camera, this.ctx.time, night);
    this.torches.begin(night);
    if (night > 0.4 && this.searching && !this.wanted.gaveUp && !this.tac.quit.on) for (const c of this.cops) if (c.state === 'search' && dist(c.position.x, c.position.z, this.P.position.x, this.P.position.z) < 90) this.torches.add(g, this.ctx.camera, c.id, c.position.x, c.position.y, c.position.z, c.yaw, this.ctx.time, night, (x, z, y) => this.groundY(x, z, y), (a, b, c2, d) => this.obs.sees(a, b, c2, d));
    this.torches.end();
    g.end();
  }
}

function touching(a: Vehicle, b: Vehicle) {
  const [fx, fz] = yawForward(a.yaw), [gx, gz] = yawForward(b.yaw), r = (a.size.x + b.size.x) * 0.52;
  for (const i of [-0.3, 0, 0.3]) for (const j of [-0.3, 0, 0.3])
    if (dist(a.position.x + fx * a.size.z * i, a.position.z + fz * a.size.z * i, b.position.x + gx * b.size.z * j, b.position.z + gz * b.size.z * j) < r) return true;
  return false;
}
