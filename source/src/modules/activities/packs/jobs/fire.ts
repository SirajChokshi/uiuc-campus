import { allowedKinds, keepPlanned, plannedAllowed } from '../../peaceful-missions/jobs/variants.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import type { Action } from '../../../../core/input.ts';
import { roleGender, type Anim, type Appearance } from '../../../characters/api.ts';
import type { FxEmitter, FxKind, FxOpts } from '../../../fx/api.ts';
import { endSpot, overFlames, sharedFire, showSpot, spotBurst, spotHandle } from '../../../fx/fire/missions/spots.ts';
import { engineBay } from '../../../fx/driving/model.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import { atWheel, Hose, inReach, REACH as JET, triggerHeld } from '../../lead-drive/hose.ts';
import { bracketed } from '../../keys-jobs/caps.ts';
import { hoseHints } from '../../keys-jobs/hose.ts';
import { holdFor } from '../../njobs/kerbside.ts';
import { judged } from '../../nplay/goals.ts';
import type { Session } from '../../packs.ts';
import { KINDS, MOST_LIT, RANGE, type Behaviour, type Call, type Crew, type FireEvents, type FirePlan, type FireState, type SimEvent, type Spot, type SpotSpec, type ThreatKind, type V3 } from '../../play-jobs/fire/api.ts';
import { CHEERS, CHIEF as WHO, NEXT, ROAD } from '../../play-jobs/fire/chain/lines.ts';
import { planShift } from '../../play-jobs/fire/chain/plan.ts';
import { sampleShift, settleSamples } from '../../play-jobs/fire/perf-play-jobs/sample.ts';
import { expose, force, forcedCall, pageCtx, readForced } from '../../play-jobs/fire/debug.ts';
import { publish } from '../../play-jobs/fire/events.ts';
import { guard, safely } from '../../play-jobs/fire/guard.ts';
import { withinReach } from '../../play-jobs/fire/hard-play-pad/reach.ts';
import { Tactics } from '../../play-jobs/fire/hose/tactics.ts';
import { bystander, settleCall, watcher } from '../../play-jobs/fire/people.ts';
import { DEFS } from '../../play-jobs/fire/registry.ts';
import { victims } from '../../play-jobs/fire/rescue/victims.ts';
import { bindLive } from '../../play-jobs/fire/scout/ground.ts';
import { snap } from '../../play-jobs/fire/scout/snap.ts';
import { model, preload, type PropForm } from '../../play-jobs/fire/scenery.ts';
import { simFeedback } from '../../play-jobs/fire/sim/feedback.ts';
import { callScore, Sim, type Cell } from '../../play-jobs/fire/sim/sim.ts';
import { surroundings } from '../../play-jobs/fire/vantage.ts';
import { screenOf } from '../../play-jobs/fire/hard-play-firesweep/frame.ts';
import { due, take, type Held, type Scene } from '../../play-jobs/fire/hard-play-firesweep/shot.ts';
import { Approach } from '../../play-jobs/fire/hard-play-firesweep/approach.ts';
import { bindWorld, FireWorld, planInWorld } from '../../play-world/fire/shift.ts';
import { keepWon, nearlyOut, opens, seekTap, settleDown } from '../../play-fix/fire/clock.ts';
import { kit } from '../../plan.ts';
import { pick, type Sites } from '../../sites.ts';
import type { Ctx } from '../../../../core/types.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from './panel.ts';
import { roleAmong } from '../../persona.ts';
import { readSaves, sure } from './people.ts';
import { Stream, prop } from './props.ts';
import { at, local, type Rng, type Roads } from './roads.ts';
import { Tank, clamp, toward } from './rules.ts';
import { inView, Shift, type Fader, type Figure, type Setup } from './shift.ts';

expose(() => allowedKinds('jobs-fire', Object.fromEntries(KINDS.map((k) => [k, DEFS[k].variants]))) as Record<(typeof KINDS)[number], readonly string[]>);

const saves = new WeakMap<Sites, () => void>();
export const bindFire = (sites: Sites, ctx: Ctx) => {
  const read = () => readSaves(ctx.services.characters, () => ctx.state?.flags);
  saves.set(sites, read); read();
  bindWorld(sites, ctx); bindLive(sites, ctx.services);
};

export function planFire(roads: Roads, from: XZ, level: number, rng: Rng, rough: boolean): Setup<FirePlan> | null {
  if (rough) return sampleShift(roads, from, level, rng);
  settleSamples(roads);
  saves.get(roads.sites)?.();
  const q = !forcedCall() ? readForced(pageCtx()) : null, asked = q ?? forcedCall(), tag = asked ? JSON.stringify(asked) : '';
  if (q) { force(q); try { return planInWorld(roads, from, level, rng, tag, (r) => planShift(roads, from, level, r, rough)); } finally { force(null); } }
  return planInWorld(roads, from, level, rng, tag, (r) => planShift(roads, from, level, r, rough));
}

const FLAME = '#ff8a3c';
const OUTS = ['Fire out!', 'Soggy!', 'Doused!', 'Extinguished!'];
const WORDS: Record<ThreatKind, [string, string]> = { victim: ['Rescued!', 'They got out alone'], stakes: ['Saved!', 'Too late!'], hazard: ['Cooled off', 'It blew!'], spread: ['Spread cut off', 'Fire spreading!'], surge: ['Surge smothered', 'Fire surges!'] };
const MOST_FX = MOST_LIT * 2 + 4, MOST_SPOTS = 24, MOST_ACTORS = 14, MOST_CARS = 10, MOST_PROPS = 30;
const LINGER = 12;

interface Fire extends Spot { flame?: FxEmitter; smoke?: FxEmitter; glow: number; haze: number; smokeAt: V3; wet: number; lift: number;
    fore?: number;
    seat?: [number, number] }

export class FireShift extends Shift<FirePlan> implements Crew {
  i = -1; tank: Tank; fires: Fire[] = []; aim: Fire | null = null; spraying = false; arrived = false; focus: Fire | null = null; toTap = false;
  sim: Sim = new Sim({ spots: [] }); tactics!: Tactics; onScene = 0;
  private live: Behaviour[] = []; private idle = 0; private ticked = -1; private bystanders: Figure[] = []; private over = false; private offs: (() => void)[] = []; private engaged = false; private scores: [number, number][] = [];
  private filling = false; private redraw = 0; private breather = 0;
  private nozzle: THREE.Object3D; private stream = new Stream(); private crackle?: Fader; private rush?: Fader; private hiss?: Fader;
  private set: THREE.Object3D[] = []; private crowd: Figure[] = []; private cars: Vehicle[] = []; private fading: Fire[] = [];
  private from = new THREE.Vector3(); private to = new THREE.Vector3(); private land = new THREE.Vector3(); private wetAt = { x: 0, y: 0, z: 0 };
  dousing = false; private total = 0; private free = 0; private lowWarned = false; private buzz = 0;
  private force = 1; private fan = 0; private framed = false; private renew = 0; private lookAt = { x: 0, y: 0, z: 0 };
  private shot: { from: V3; at: V3; fov: number; mid: V3; post: XZ; view: Held } | null = null; private approach = new Approach(); private glad = ''; private hush = 0; private warnedAt = -9; private blowAt = -9; private tried = 0; private began = 0;

    private world?: FireWorld | null;

  constructor(s: Session, c: Setup<FirePlan>, v: Vehicle) {
    keepPlanned('jobs-fire', c.plan.scenes);
    readSaves(s.ctx.services.characters, () => s.ctx.state?.flags);
    c.plan.scenes.forEach((sc) => settleCall(sc, s.ctx.services.characters));
    super(s, c, v); this.verb = 'fire engine';
    this.world = FireWorld.of(this);
    this.tank = new Tank(this.L.tank);
    this.nozzle = this.attach(prop('nozzle', false), 0, v.size.y * 0.88, -v.size.z * 0.08);
    this.nozzle.scale.setScalar(1.25);
  }

  get scene() { return this.L.scenes[this.i]; }
  get call(): Call { return this.scene; }
  get shift() { return this as Shift<FirePlan>; }
  get ctx() { return this.s.ctx; }
  get index() { return this.i; }
  get spots(): readonly Spot[] { return this.fires; }
  get refilling() { return this.filling; }
  get burning() { return this.fires.filter((f) => this.sim.cells[f.i].lit); }

  get picked() { return !!this.tactics?.picked; }
  aimAt(i: number | null) { this.tactics.lock(i === null ? null : this.fires[i] ?? null); }
  own(off: () => void) { if (this.over || !this.s.live) safely('cleanup', off, undefined); else this.offs.push(off); }
  send<K extends keyof FireEvents>(name: K, e: FireEvents[K]) { this.s.ctx.events?.emit(name, e as never); }
  mark(key: object, where: V3, icon: Icon) { this.icon(key, where, clamp(dist(this.here, [where.x, where.z]) * 0.022, 0.45, 3), icon); }
  actor(p: XZ, yaw: number, anim: Anim = 'idle', look?: Partial<Appearance>): Figure | null {
    if (this.over || !this.s.live || this.crowd.length >= MOST_ACTORS) return null;
    const who = look?.gender ? sure(look, look.occupation ?? 'bystander', null, this.S.characters) : watcher(this.scene, look, roleAmong(look?.role, look?.occupation) ?? 'bystander', `${p[0]}:${p[1]}`);
    const f = this.world ? this.world.actor(this, p, yaw, anim, who) : this.person(p, yaw, kit.student(this.rng, { backpack: false, ...who }), anim, 'idle');
    if (f && look?.gender && f.ch?.gender && (f.ch.gender !== who.gender || (roleGender(who.role) && f.ch.appearance?.role !== who.role))) f.ch.setAppearance(who);
    if (f) this.crowd.push(f);
    return f;
  }
  vehicle(kind: VehicleKind, p: XZ, yaw: number, o: SpawnOpts = {}) {
    if (this.over || this.cars.length >= MOST_CARS) return null;
    if (this.world) { const kept = this.s.live ? this.world.car(kind, p, yaw, o) : null; if (kept) this.cars.push(kept); return kept; }
    const v = this.car(kind, p, yaw, o);
    if (v) { holdFor(this.s.ctx, v.object, 2.4, 5.8, v.yaw); this.S.vehicles.setDamageRules?.(v, { scale: 0 }); this.cars.push(v); }
    return v;
  }
  prop(form: PropForm, p: XZ, yaw: number, id?: string) {
    const kept = !this.over && this.set.length < MOST_PROPS ? this.world?.prop(form, p, yaw, id) : undefined;
    if (kept) { this.set.push(kept); return kept; }
    const o = model(this.s.ctx, form, p[0] * 7 + p[1], id), g = this.s.ground(p);
    o.position.set(g.x, g.y, g.z); o.rotation.y = yaw;
    if (this.over || this.set.length >= MOST_PROPS) return o;
    this.root.add(o);
    const r = form === 'hydrant' || form === 'cone' ? 1 : 3;
    holdFor(this.s.ctx, o, r, r); this.set.push(o);
    return o;
  }
  add(spec: SpotSpec) { if (this.over || !this.s.live || this.fires.length >= MOST_SPOTS) return null; const i = this.sim.add(spec); return i < 0 ? null : this.stage1(i); }

  start() {
    force(null); preload(this.s.ctx, this.L.scenes);
    this.ride.siren = true;
    (this.world ? this.stage.root : this.root).add(this.stream.mesh);
    this.s.cleanup(() => { this.stream.dispose(); this.unframe(); this.S.player.focusCamera?.(null); for (const f of this.fires) endSpot(f); for (const f of this.fading) endSpot(f); });
    const view = () => this.view();
    publish(view);
    const input = this.s.ctx.input, was = input.veto;
    let switched = -1;
    const mine = (a: Action, fresh: boolean) => {
      if (a === 'horn' && this.working && !this.closing && this.s.live && this.driving) {
        if (fresh && switched !== this.s.ctx.time) { switched = this.s.ctx.time; this.tactics.next(); }
        return true;
      }
      return !!was?.(a, fresh);
    };
    input.veto = mine;
    hoseHints(this.panel, input, () => this.working && this.driving);
    this.s.cleanup(() => { this.wind(); this.hose.cut(); this.carry(); publish(null, view); if (input.veto === mine) input.veto = was; });
    this.rush = this.loop('fountain', 0, undefined, 1.35, 8); this.hiss = this.loop('steam', 0, undefined, 0.9, 3);
    this.emit('splash', () => (this.spraying && this.hose.head > 0.8 ? this.wetAt : null), { rate: 40, scale: 1.8, radius: 0.7 });
    this.emit('steam', () => (this.dousing && !sharedFire(this.s.ctx) ? this.wetAt : null), { rate: 14, scale: 2, radius: 0.8 });
    this.action({ label: () => 'Hold to spray', ready: () => this.working && this.tank.water > 0 && !this.filling && !this.sim.over, run: () => {},
      refusal: () => (this.working && this.sim.over ? '' : !this.arrived || this.breather > 0 ? 'No fire in reach yet' : this.filling ? 'Refilling. Wait for a full tank' : 'Tank empty. Refill at the hydrant') });
    this.next();
  }
  private get working() { return this.arrived && this.breather <= 0; }
  private hose = new Hose();
  private get canSpray() { return this.s.live && this.working && !this.sim.over && !this.closing && !this.filling && atWheel(this.s.ctx, this.s.car, this.ride) && triggerHeld(this.s.ctx.input); }

  private wind() {
    const live = this.live; this.live = [];
    for (const b of live) b.end?.();
    const t = this.tactics as Tactics | undefined;
    if (t && !this.over) safely('hose', () => t.end(), undefined);
    this.over = true;
    for (const f of this.offs.splice(0)) safely('cleanup', f, undefined);
  }

  private clearScene() {
    this.wind(); this.over = false;
    for (const f of this.fires) if (f.flame || f.smoke) this.fading.push(f);
    if (this.world) { this.fires = []; this.aim = null; this.set = []; this.crowd = []; this.bystanders = []; this.cars = []; this.crackle?.end(1); this.crackle = undefined; return; }
    for (const v of this.cars) this.leaveCar(v);
    for (const o of this.set) this.leaveProp(o);
    for (const f of this.crowd) { f.after(2.5, () => { if (!f.moving) f.play('idle'); }); this.linger(() => f.p, () => this.drop(f)); }
    this.fires = []; this.aim = null; this.set = []; this.crowd = []; this.bystanders = []; this.cars = [];
    this.crackle?.end(1); this.crackle = undefined;
  }

  private stage1(i: number): Fire {
    const spec = this.sim.cells[i].spec, host = spec.on !== undefined ? this.fires[spec.on] : undefined;
    let vehicle = host?.vehicle, o = host?.prop, p: XZ = [...spec.at];
    if (!host) {
      if (spec.form === 'car') {
        vehicle = this.vehicle(spec.car?.kind ?? this.world?.body(p) ?? pick(['sedan', 'suv', 'hatchback'] as const, this.rng), p, spec.yaw, { modelId: spec.car?.model, color: spec.car?.color }) ?? undefined;
        if (vehicle) vehicle.indicator = 'hazard';
      } else if (!spec.facade && spec.form !== 'tank') o = this.prop(spec.form, p, spec.yaw, spec.model);
    }
    const bay = vehicle && !host ? engineBay(vehicle.kind, vehicle.size, vehicle.seat) : undefined;
    const g = spec.base ?? this.s.ground(p).y, lift = bay ? bay.y : spec.up;
    const src = { x: p[0], y: g + lift, z: p[1] };
    const real = spec.facade ? snap(this.s.ctx, spec) : null;
    if (real && !(spec.form === 'door' && dist(real.at, p) > 1.2 && this.sim.victims.some((v) => v.blockers.includes(i)))) {
      p = [...real.at]; src.x = p[0]; src.z = p[1]; src.y = real.y;
      if (spec.form !== 'roof' && spec.up < 3) {
        const floor = Math.max(g, this.s.ground(p).y), lo = spec.form === 'door' ? 0.3 : 0.9;
        src.y = clamp(real.y, floor + lo, floor + (spec.form === 'door' ? 0.8 : 1.7));
      }
    }
    if (vehicle && bay) { const q = local(p, vehicle.yaw, -bay.z); src.x = q[0]; src.z = q[1]; }
    const f: Fire = { i, spec, at: p, src, smokeAt: { x: src.x, y: src.y + 2.5, z: src.z }, vehicle, prop: o, dist: dist(this.here, p), glow: 0, haze: 0, wet: 0, lift, fore: bay ? -bay.z : undefined };
    if (host && vehicle) {
      const dx = p[0] - host.spec.at[0], dz = p[1] - host.spec.at[1], s = Math.sin(host.spec.yaw), c = Math.cos(host.spec.yaw);
      f.seat = [-dx * s - dz * c, dx * c - dz * s];
    }
    this.fires[i] = f;
    if (this.sim.cells[i].lit) { this.total++; this.light(f); }
    return f;
  }

  private next() {
    this.clearScene();
    const sc = this.L.scenes[++this.i];
    settleCall(sc, this.S.characters);
    this.arrived = false; this.engaged = false; this.filling = false; this.tank.water = this.tank.size; this.lowWarned = false; this.onScene = 0; this.approach = new Approach(); this.idle = 0; this.ticked = -1; this.framed = false; this.toTap = false; this.focus = null;
    this.ride.siren = true;
    this.world?.next(this, this.i);
    if (!this.world && (dist(this.here, sc.stop.center) > 200 || !inView(this.s.ctx, sc.stop.center))) this.S.traffic?.clear?.(sc.stop.center[0], sc.stop.center[1], 60);
    this.sim = new Sim(sc.recipe, this.level);
    sc.recipe.spots.forEach((_, i) => this.stage1(i));
    for (const d of sc.decor ?? []) if (d.form === 'car') this.vehicle(d.car?.kind ?? 'sedan', d.at, d.yaw, { modelId: d.car?.model, color: d.car?.color }); else this.prop(d.form, d.at, d.yaw);
    if (!sc.hydrant.mapped) this.prop('hydrant', sc.hydrant.at, sc.hydrant.yaw);
    for (const p of sc.crowd ?? []) { const f = this.actor(p, kit.yawTo(p, sc.stop.lane), 'wave', bystander(sc, p)); if (f) this.bystanders.push(f); }
    this.tactics = new Tactics(this); this.glad = sc.lines.bye; this.began = this.s.elapsed;
    const staged = !!this.s.ctx.input;
    const join = (what: string, make: () => Behaviour | undefined) => { const b = safely(what, make, undefined); if (b) this.live.push(guard(what, b)); };
    if (staged && this.sim.victims.length) join('victims', () => victims(this));
    if (staged && DEFS[sc.kind]?.live && plannedAllowed('jobs-fire', sc)) join(sc.kind, () => DEFS[sc.kind].live!(this));
    if (staged) join('sim', () => simFeedback(this));
    this.world?.settled();
    if (this.i) this.s.time = Math.min(this.time, 20) + sc.time;
    this.sound('police_radio', 0.8);
    this.also(WHO, sc.lines.call);
    this.goal(sc.lines.go, sc.stop.lane);
    this.s.step.progress = this.L.scenes.length > 1 ? `Call ${this.i + 1}/${this.L.scenes.length}` : '';
    this.panel.bars([]); this.panel.say(this.novice ? 'Floor it! Hold [Shift] to boost' : sc.lines.advice);
    this.phase('dispatch');
  }

  private phase(phase: FireEvents['fire:incident']['phase'], more: Partial<FireEvents['fire:incident']> = {}) {
    const c = this.scene;
    if (c) this.send('fire:incident', { phase, kind: c.kind, variant: c.variant, title: c.lines.title, place: c.place.name, setting: c.place.setting, index: this.i, count: this.L.scenes.length, at: this.s.ground(c.place.center), setbacks: this.sim.setbacks, ...more });
  }

  private room(must: boolean) {
    let n = 0, old: Fire | undefined;
    for (const f of this.fires) {
      if (f.flame) n++;
      if (f.smoke) { n++; if (!this.sim.cells[f.i].lit && !this.sim.targetable(f.i) && (!old || f.wet < old.wet)) old = f; }
    }
    if (n < MOST_FX) return true;
    if (old) { old.smoke!.stop(); old.smoke = undefined; old.haze = 0; old.wet = 0; return true; }
    return must;
  }
  private blaze(f: Fire) {
    if (f.flame || !this.s.live) return;
    this.room(true);
    f.flame = spotHandle(f);
  }
  private light(f: Fire) {
    this.blaze(f);
    this.puff(f, true);
    if (!this.arrived) { f.glow = 1.25; f.haze = 1; }
    if (this.world) { this.world.burnt(f.vehicle); if (!this.arrived && this.world.seen(f.at)) { f.glow = 0.2; f.haze = 0.1; } }
    this.glowUp(f, 0);
    if (!f.spec.facade) this.S.fx?.decal('scorch', { x: f.src.x, y: f.src.y - f.lift, z: f.src.z }, { size: 4 });
  }
  private puff(f: Fire, must = false) {
    if (f.smoke || !this.s.live || !this.room(must)) return;
    f.smoke = spotHandle();
  }
  private glowUp(f: Fire, dt: number, c: Cell | null = this.sim.cells[f.i]) {
    const live = !!c && this.s.live && !this.over, lit = live && c.lit, warn = live && !lit && this.arrived && this.sim.targetable(f.i);
    if (lit) { this.blaze(f); this.puff(f, true); } else if (warn) this.puff(f);
    f.glow = toward(f.glow, lit ? 0.35 + c.heat * 0.9 : 0, dt * (lit ? 1.2 : 2.5));
    f.haze = toward(f.haze, lit ? 0.4 + c.heat * 0.6 : warn ? 0.3 + c.warm * 0.5 : f.wet > 0 ? 0.25 * clamp(f.wet / 12) : 0, dt * 0.8);
    if (f.flame) { f.flame.strength = f.glow; if (!lit && f.glow <= 0) { f.flame.stop(); f.flame = undefined; } }
    if (f.smoke) { f.smoke.strength = f.haze; if (!lit && !warn && f.haze <= 0) { f.smoke.stop(); f.smoke = undefined; } }
    if (!live) { endSpot(f); return; }
    const water = this.dousing ? (f === this.aim ? 1 : this.tactics?.beside.includes(f) ? 0.5 : 0) : 0;
    showSpot(this.s.ctx, f, { lit, heat: c.heat, embers: c.embers, warm: c.warm, water, smoke: f.smoke ? Math.max(0.05, f.haze) : 0 }, lit && dt === 0 && f.glow > 1);
  }
  override burst(kind: FxKind, where: V3, o: FxOpts) { if (!spotBurst(this.s.ctx, this.fires, kind, where, o)) super.burst(kind, where, o); }

  private quiet() { this.hose.shut(); this.carry(); }
  private carry() {
    this.spraying = this.hose.open; this.dousing = this.hose.wet;
    this.rush?.set(this.spraying ? 1.6 : this.filling && this.s.live && this.driving && this.working && !this.closing ? 0.8 : 0);
    this.hiss?.set(this.dousing ? 0.7 : 0);
    if (!this.hose.shown) this.stream.mesh.visible = false;
  }
  settle(dt: number) {
    this.world?.tick(dt);
    if (this.arrived && !this.closing && this.breather <= 0) keepWon(this.s, this.sim);
    if (this.hose.head > 0 && !inReach(this.ride.position, this.land)) this.hose.cut();
    this.hose.step(dt, this.canSpray);
    this.carry();
  }
  parkedOff(dt: number) { this.quiet(); this.tend(dt); this.fade(dt); this.redraw = 0; this.unframe(); }
  rest(dt: number) { if (this.s.live) this.tend(dt); this.crackle?.set(0); }
  retire(won = true) {
    if (won) this.wind();
    if (this.world) {
      this.stream.mesh.removeFromParent();
      if (!won) { this.s.say = () => {}; this.giveUp(); }
      this.world.end(won);
      this.hose.cut(); this.carry();
      return;
    }
    super.retire(won);
    this.hose.cut(); this.carry();
  }
  giveUp() {
    if (this.breather <= 0 && !this.closing) this.phase('abandon');
    this.wind();
    this.quiet(); this.filling = false; for (const c of this.sim.cells) c.b.heat = 0;
    if (!this.world) for (const f of this.crowd) if (f.lift > 0.5 && !f.carried && !f.each) this.drop(f);
    super.giveUp();
  }
  private fade(dt: number) {
    if (this.fading.length) this.fading = this.fading.filter((f) => { f.wet -= dt * 3; this.glowUp(f, dt, null); return !!(f.flame || f.smoke); });
  }

  private tend(dt: number) {
    const me = this.here;
    for (const f of this.fires) {
      f.wet = Math.max(0, f.wet - dt);
      this.glowUp(f, dt);
      if (f.vehicle) {
        const q = f.vehicle.position, yaw = f.vehicle.yaw, c: XZ = [q.x, q.z], n = f.seat ? local(c, yaw, f.seat[0], f.seat[1]) : local(c, yaw, f.fore ?? 0), g = f.seat ? n : c;
        f.at[0] = g[0]; f.at[1] = g[1]; f.src.x = f.smokeAt.x = n[0]; f.src.z = f.smokeAt.z = n[1]; f.src.y = q.y + f.lift; f.smokeAt.y = f.src.y + 2.5;
      }
      f.dist = dist(me, f.at);
    }
  }

  tick(dt: number) {
    const sc = this.scene, me = this.here, input = this.s.ctx.input;
    this.tend(dt);
    this.fade(dt);
    if (this.breather > 0) { this.crackle?.set(0); if ((this.breather -= dt) <= 0) { this.breather = 0; this.next(); } return; }
    if (!this.arrived) {
      if (dist(me, sc.stop.lane) > 75 && !this.fires.some((f) => f.dist < RANGE && this.sim.cells[f.i].lit)) { if (this.silence > 10 && this.s.elapsed > 14 && dist(me, sc.stop.lane) > 150) this.chat(WHO, ROAD); return; }
      this.arrived = true; this.redraw = 0; this.ride.siren = false; this.sound('bus_brake', 0.5); this.sound('objective', 0.6);
      this.crackle = this.loop('fire', 1, this.s.ground(sc.place.center, 1));
      this.S.pedestrians?.alarm(sc.place.center[0], sc.place.center[1], 25);
      for (const f of this.bystanders) if (f.anim === 'wave' && !f.moving) { f.face(sc.place.center); f.play(this.rng() < 0.5 ? 'film' : 'talk', 'talk'); }
      this.panel.callout(sc.lines.title, FLAME, sc.lines.advice); this.hush = this.onScene + 3; this.warnedAt = this.blowAt = -9;
      this.say(sc.lines.who, sc.lines.here);
      this.phase('arrive');
      for (const b of this.live) b.arrive?.();
    }
    this.onScene += dt;
    this.tactics.tick(dt);
    const look = this.S.player.cameraYaw;
    const pick = this.tactics.aim(dt) as Fire | null, aim = pick && pick.dist <= JET - 4 ? pick : null;
    if (!this.shot && Math.abs(input.lookX) > 0.05) { this.free = 1.5; this.framed = false; } else this.free = Math.max(0, this.free - dt);
    if (aim !== this.aim) { this.redraw = 0; if (aim) { this.sound('hover', 0.8); this.send('fire:target', { at: aim.src, label: aim.spec.label, form: aim.spec.form }); } }
    this.aim = aim;
    this.frameIt(aim, dt);

    if (input.pressed('attack') && this.tank.water <= 0) this.refuse('Tank empty. Refill at the hydrant');
    const want = triggerHeld(input), flow = want && this.canSpray ? this.tank.spray(dt) : 0, head = this.hose.head;
    if (!!flow !== this.spraying) {
      this.spraying = !!flow;
      if (flow) { this.sound('splash', 0.6); this.feel(0.3, 100); }
      else if (want && this.tank.water <= 0) { this.sound('engine_misfire', 0.7); this.alarm('Tank empty', 'Refill at the hydrant in the blue ring', 'error'); this.send('fire:water', { state: 'empty', at: this.s.ground(me) }); this.say(WHO, 'We’re blowing kisses now. Find the hydrant!'); }
    }
    if (this.tank.share < 0.25 && !this.lowWarned && !nearlyOut(this.sim)) { this.lowWarned = true; this.alarm('Water running low', 'The hydrant is marked in blue'); this.send('fire:water', { state: 'low', at: this.s.ground(me) }); }
    const tx = aim ? aim.src.x : me[0] - Math.sin(look) * 22, tz = aim ? aim.src.z : me[1] - Math.cos(look) * 22, ty = aim ? aim.src.y : this.ride.position.y;
    this.to.set(tx, ty, tz);
    if (head <= 0 || !inReach(this.ride.position, this.land)) this.land.copy(this.to); else this.land.lerp(this.to, 1 - Math.exp(-dt * 8));
    this.wetAt.x = this.land.x; this.wetAt.y = this.land.y; this.wetAt.z = this.land.z;
    this.dousing = this.spraying && !!aim && head > 0.7 && this.land.distanceTo(this.to) < 3;
    if (flow) this.force += (flow - this.force) * Math.min(1, dt * 4);
    if (flow) this.hose.ask(this.dousing);
    if (this.spraying && (this.buzz -= dt) <= 0) { this.buzz = 0.25; this.feel(this.dousing ? 0.14 : 0.07, 260); }
    if (!this.engaged && (opens(this.spraying, this.fires, this.sim) || (dist(me, sc.stop.center) < 14 && Math.abs(this.ride.speed) < 6) || this.overdue())) this.engaged = true;
    if (this.dousing && aim) this.sim.spray(aim.i, dt, flow * this.tactics.power(aim, dt));
    if (this.engaged) this.sim.tick(dt, this.dousing && aim ? aim.i : -1, this.dousing && aim ? this.tactics.beside.map((s) => s.i) : []);
    for (const e of this.sim.take()) this.react(e);
    for (const b of this.live) b.tick?.(dt);
    if (!this.s.live || this.closing) return;
    for (const e of this.sim.take()) this.react(e);

    const { hookup, at: tap } = sc.hydrant;
    const atTap = dist(me, hookup) < 9 && Math.abs(this.ride.speed) < 3.5;
    const near = dist(hookup, sc.stop.center) < 16 || (!!this.aim && this.aim.dist < 20);
    if (atTap && !this.filling && (this.toTap || (this.tank.share < (near ? 0.3 : 0.6) && !want))) { this.filling = true; this.sound('bus_brake', 0.9); this.sound('splash_big', 0.5); this.redraw = 0; this.burst('splash', this.s.ground(tap, 0.5), { count: 14 }); this.send('fire:water', { state: 'refill', at: this.s.ground(tap) }); }
    if (this.filling) {
      if (this.tank.share > 0.3) this.lowWarned = false;
      if (!atTap) this.filling = false;
      else if (this.tank.fill(dt)) { this.filling = false; this.redraw = 0; this.sound('checkpoint', 0.6); this.sound('impact_metal', 0.3); this.feel(0.3); this.panel.callout('Tank full', COOL); this.pop(hookup, COOL); this.send('fire:water', { state: 'full', at: this.s.ground(tap) }); }
    }
    this.crackle?.set(Math.min(1.6, this.sim.burning * 0.4));
    this.idle = this.sim.over ? this.idle + dt : 0;
    if (this.sim.over && (this.idle > LINGER || !this.live.some((b) => b.busy?.()))) { this.done(); return; }
    if ((this.redraw -= dt) <= 0) { this.redraw = 0.15; this.show(); }
  }
  private unframe() {
    const P = this.S.player;
    if (this.shot) { this.shot = null; P.cameraShot?.(null, { blend: 0.7 }); }
    else if (this.framed) P.focusCamera?.(null);
    this.framed = false;
    if (this.tactics) this.tactics.fixed = false;
  }
  private overdue() {
    let near = Infinity;
    for (const f of this.fires) if (this.sim.cells[f.i].lit) near = Math.min(near, f.dist);
    const roads = this.c.roads;
    return (this.approach ??= new Approach()).due(this.onScene, this.here, this.scene.stop.center, near, roads?.router ? (a, b) => roads.drive(a, b) : undefined);
  }
  private staged(): Scene {
    return { call: this.scene, sim: this.sim, fires: this.fires, person: (q) => {
      const car = q.car !== undefined ? this.fires[q.car]?.vehicle : undefined, g = car ? car.position : this.s.ground(q.at);
      return { x: g.x, y: g.y + (car ? car.size.y + (q.how === 'roof' ? 1 : 0) : (q.up ?? 0) + 1.2), z: g.z };
    } };
  }
  private takeShot(aim: Fire, again?: Held) {
    const P = this.S.player, v = this.ride, ctx = this.s.ctx;
    if (!P.cameraShot) return false;
    const env = surroundings(ctx, aim.at, (x, z) => this.s.ground([x, z]).y);
    const rig = { x: v.position.x, y: v.position.y, z: v.position.z, yaw: v.yaw, w: v.size.x, h: v.size.y, l: v.size.z };
    const screen = screenOf((ctx.camera as THREE.PerspectiveCamera).aspect, ctx.ui);
    const view = take(this.staged(), env, rig, aim, ctx.camera.position, screen, !!again || this.tactics.picked, again?.from);
    if (!view || (again && !view.clear)) return false;
    const shot = (this.shot = { from: view.from, at: { ...view.at }, fov: view.fov, mid: view.at, post: this.here, view });
    this.lookAt.x = view.at.x; this.lookAt.y = view.at.y; this.lookAt.z = view.at.z;
    P.cameraShot(() => (this.shot === shot ? shot : null), { blend: 0.9 });
    this.framed = this.tactics.fixed = true;
    return true;
  }
  private frameIt(aim: Fire | null, dt: number) {
    const P = this.S.player, input = this.s.ctx.input;
    if (this.shot) {
      const s = this.shot;
      const pedal = input.held('forward') || input.held('back');
      if (P.cameraShotActive === false || Math.abs(this.ride.speed) > 4 || dist(this.here, s.post) > 4 || (!aim && (!this.sim.burning || this.toTap)) || seekTap(this.toTap, this.filling, this.here, this.scene.hydrant.hookup) || (pedal && !this.spraying && (this.tried += dt) > 0.15)) { this.unframe(); this.free = 1.5; return; }
      if (!pedal) this.tried = 0;
      if (aim && due(s.view, this.staged(), aim, dt, this.spraying) && this.takeShot(aim, s.view)) return;
      if (aim) {
        const k = 1 - Math.exp(-dt * 2.5), w = 0.12;
        s.at.x += (s.mid.x + (aim.src.x - s.mid.x) * w - s.at.x) * k; s.at.y += (s.mid.y + (aim.src.y + 0.6 - s.mid.y) * w - s.at.y) * k; s.at.z += (s.mid.z + (aim.src.z - s.mid.z) * w - s.at.z) * k;
      }
      return;
    }
    const sp = Math.abs(this.ride.speed), parked = sp < 1.5 && !this.toTap && !input.held('forward') && !input.held('back') && !!aim && aim.dist < 28;
    if (aim && !this.framed && this.free <= 0 && P.cameraShot && ((this.spraying && sp < 3.5) || parked)) {
      this.tried = 0;
      if (this.takeShot(aim)) return;
      this.free = 3; return;
    }
    if (P.cameraShot) return;
    const want = !!aim && (this.framed || (this.spraying && this.free <= 0)) && Math.abs(this.ride.speed) < 5;
    if (aim) { const k = this.framed ? 1 - Math.exp(-dt * 3) : 1; this.lookAt.x += (aim.src.x - this.lookAt.x) * k; this.lookAt.y += (aim.src.y - this.lookAt.y) * k; this.lookAt.z += (aim.src.z - this.lookAt.z) * k; }
    if (want && (!this.framed || (this.renew -= dt) <= 0)) { this.framed = true; this.renew = 8; P.focusCamera?.(() => this.lookAt, { seconds: 12, distance: 14 + clamp((aim!.src.y - this.ride.position.y - 4) * 0.5, 0, 6) }); }
    else if (!want && this.framed) { this.framed = false; P.focusCamera?.(null); }
  }

  private outcome(f: Fire, what: ThreatKind, good: boolean, label: string, quiet: boolean) {
    this.send('fire:outcome', { at: f.src, what, good, label });
    if (good) { this.burst('steam', f.src, { scale: 2.5 }); this.S.fx?.accent?.('glint', f.src, { strength: 0.8, color: GOOD, radius: 1.5 }); }
    else { this.burst('fire', f.src, { scale: 2.5 }); this.burst('sparks', f.src, { count: 30, scale: 1.5 }); }
    if (quiet) return;
    if (good) { this.sound('splash_big', 0.6); this.award(this.c.pay * 0.03, WORDS[what][0], GOOD, label); return; }
    if (what === 'hazard') { this.sound('explosion', 0.35, f.src, 1.3); this.burst('smoke', f.src, { scale: 3 }); this.accent(4); }
    this.alarm(WORDS[what][1], label, 'wreck_ignite');
  }

  private worthWarning(e: Extract<SimEvent, { type: 'warn' }>) {
    if (e.what === 'surge') return true;
    if (this.onScene < this.hush || this.onScene - this.warnedAt < 4) return false;
    if (this.sim.cause(e) !== 'wind') {
      const on = this.aim?.i ?? -1, th = this.sim.threats(), t = th.find((q) => q.at === e.at && q.what === e.what);
      if (t && (on === t.at || (t.who !== undefined && this.sim.victims[t.who]?.blockers.includes(on)))) return false;
      if (t && this.dousing && th.some((q) => q !== t && q.left <= t.left + 2 && (q.at === on || this.sim.hazards.some((h) => h.at === q.at && h.source === on)))) return false;
    }
    this.warnedAt = this.onScene;
    return true;
  }

  private react(e: SimEvent) {
    this.redraw = 0;
    const F = this.fires;
    if (e.type === 'caught') { this.total++; this.light(F[e.at]); }
    if (e.type === 'wave') for (const f of this.burning) if (!f.flame || f.wet > 0) { f.wet = 0; this.total++; this.light(f); }
    let quiet = false;
    if (e.type === 'wave') { this.hush = this.onScene + 3; if (this.shot) { this.shot.view.wave = true; this.shot.view.since = 0; } }
    if (e.type === 'lost' || e.type === 'blown' || e.type === 'burst') this.blowAt = this.onScene;
    const fallout = e.type === 'caught' && this.blowAt === this.onScene && !this.sim.cause(e);
    if (e.type === 'warn' && !this.worthWarning(e)) return;
    if (fallout || (e.type === 'warn' && this.onScene < this.hush)) {
      const panel = this.panel, say = panel.callout;
      panel.callout = (t, c, n) => say.call(panel, t, c, n, true);
      try { for (const b of this.live) if (b.on?.(e)) quiet = true; } finally { panel.callout = say; }
      quiet = true;
    } else for (const b of this.live) if (b.on?.(e)) quiet = true;
    switch (e.type) {
      case 'out': {
        const f = F[e.at], left = this.sim.burning; f.wet = 12;
        this.send('fire:out', { at: f.src, form: f.spec.form, left });
        this.burst('steam', f.src, { scale: 3 });
        if (!f.spec.facade && f.lift < 3) { this.S.fx?.decal('wet', { x: f.src.x, y: f.src.y - f.lift, z: f.src.z }, { size: 5 }); this.pop(f.at, COOL); }
        this.sound('splash_big', 0.7); this.sound('checkpoint', 0.4); this.feel(0.45, 220);
        if (left && !quiet) this.panel.callout(this.any(OUTS), GOOD, `${left} to go`, true);
        break;
      }
      case 'caught': {
        const f = F[e.at];
        this.send('fire:spread', { at: f.src, from: F[e.from]?.src ?? f.src, form: f.spec.form, label: f.spec.label });
        this.burst('fire', f.src, { scale: 2 }); this.sound('wreck_ignite', 1, f.src);
        if (!quiet) this.alarm('Fire spreading!', f.spec.label, 'notify');
        break;
      }
      case 'warn': { const f = F[e.at]; this.send('fire:warn', { at: f.src, what: e.what, label: f.spec.label }); if (!quiet) { this.panel.callout(e.what === 'surge' ? 'Surge coming!' : 'Look out!', WARN, f.spec.label); this.sound('gust', 0.7, f.src); this.touch('warn', 0.5, 150); } break; }
      case 'soaked': this.outcome(F[e.at], 'spread', true, F[e.at].spec.label, quiet); break;
      case 'cooled': this.outcome(F[e.at], 'hazard', true, F[e.at].spec.label, quiet); break;
      case 'blown': this.outcome(F[e.at], 'hazard', false, F[e.at].spec.label, quiet); break;
      case 'saved': this.outcome(F[e.at], 'stakes', true, e.what, quiet); break;
      case 'lost': this.outcome(F[e.at], 'stakes', false, e.what, quiet); break;
      case 'held': this.outcome(F[e.at], 'surge', true, F[e.at].spec.label, quiet); break;
      case 'burst': this.outcome(F[e.at], 'surge', false, F[e.at].spec.label, quiet); break;
      case 'freed': case 'fled': {
        const v = this.sim.victims[e.who], saved = e.type === 'freed';
        this.send('fire:rescue', { at: this.s.ground(v.at), name: v.name, saved });
        if (quiet) break;
        if (saved) { this.S.fx?.accent?.('rise', this.s.ground(v.at), { strength: 0.8, color: GOOD }); this.sound('cheer', 0.6); this.award(this.c.pay * 0.06, `${v.name} is safe!`, GOOD); }
        else { this.panel.callout(`${v.name} got out alone`, WARN, 'No rescue bonus'); this.sound('ooh', 0.6); }
        break;
      }
      case 'wave': this.send('fire:wave', { at: this.s.ground(this.scene.place.center), wave: e.wave }); if (!quiet) { this.alarm('Flare-up!', 'The fire isn’t done yet', 'wreck_ignite'); this.accent(4); } break;
      default: { const never: never = e; void never; }
    }
  }

  private show() {
    const sc = this.scene, lit = this.burning, n = lit.length;
    this.s.step.progress = n ? `${n} burning` : '';
    const near = lit.reduce<Fire | null>((a, b) => (!a || b.dist < a.dist - 4 ? b : a), this.focus && lit.includes(this.focus) ? this.focus : null);
    this.focus = this.aim ?? near;
    this.toTap = !this.sim.over && (this.tank.share < 0.08 || (this.toTap && this.tank.share < 1 && (this.filling || this.tank.share < 0.6)));
    const goal = this.live.map((b) => b.goal?.()).find(Boolean) ?? sc.lines.goal;
    if (this.toTap) this.goal('Refill at the hydrant', sc.hydrant.hookup);
    else {
      const f = this.focus, post = f?.spec.post ?? sc.stop.center;
      this.goal(goal, f && !f.spec.post && dist(post, f.at) > Math.min(RANGE, this.tactics.range()) - 2 ? f.at : post);
    }
    const aim = this.aim;
    let bars: Bar[] = [{ label: 'Water tank', value: this.tank.share, color: this.tank.share < 0.25 ? BAD : COOL, urgent: this.toTap && !this.filling }];
    if (aim) bars.push({ label: `▸ ${aim.spec.label}`, value: this.sim.gauge(aim.i), color: this.sim.cells[aim.i].lit ? FLAME : COOL });
    const threats = this.sim.threats();
    for (const t of threats.slice(0, 3)) bars.push({ label: t.label, value: t.share, color: t.share < 0.35 ? BAD : WARN, urgent: t.share < 0.35, text: `${Math.max(0, Math.ceil(t.left))}s` });
    const soon = this.engaged ? threats.find((t) => t.what !== 'surge' && t.left <= 3) : undefined, sec = soon ? Math.ceil(soon.left) : -1;
    if (sec > 0 && sec !== this.ticked) this.sound('timer_tick', 0.45);
    this.ticked = sec;
    for (const b of this.live) bars = b.bars?.(bars) ?? bars;
    this.panel.bars(this.tactics.bars(bars).slice(0, 6));
    this.panel.say(this.filling ? 'Refilling…' : this.toTap ? 'Tank empty. Stop in the blue ring by the hydrant' : this.hint());
  }

  private hint() {
    const own = bracketed(this.live.map((b) => b.hint?.()).find(Boolean) ?? '') || undefined;
    if (this.sim.over) return own ?? '';
    const keys = this.tactics.hint() ?? (this.aim ? 'Hold [E] or click to spray' : 'Drive closer to reach the flames');
    if (!own) return keys;
    if (/\[(E|H|Shift)\]/.test(own)) return withinReach(this, own, this.tactics.range());
    const extra = keys.split(' · ').filter((k) => !(this.spraying && k.includes('[E]'))).slice(0, 1)[0];
    return extra ? `${own} · ${extra}` : own;
  }

  private done() {
    this.quiet(); this.unframe(); this.aim = null; this.toTap = false; this.focus = null; this.filling = false;
    this.sound('cheer', 0.7);
    this.bystanders.forEach((f, n) => f.after(n * 0.3, () => { if (f.moving) return; f.face(this.here); f.play(n ? 'clap' : 'cheer', 'cheer'); settleDown(f, 6 + n * 0.4); }));
    const bad = this.sim.setbacks, spare = clamp(1 - (this.s.elapsed - this.began) / this.scene.time);
    if (!bad) this.task(true, 'Handled cleanly'); else { this.combo.hit(false); this.cheerUp('All fires out'); }
    this.s.step.progress = '';
    this.panel.bars([]); this.panel.say('');
    this.scores.push([bad, spare]);
    this.phase('done', { score: callScore(bad, spare) });
    if (this.i < this.L.scenes.length - 1) {
      if (this.scene.lines.bye && (!bad || this.scene.lines.bye !== this.glad)) this.say(this.scene.lines.who, this.scene.lines.bye); else this.say(WHO, this.any(NEXT));
      this.goal('All out!');
      this.addTime(3); this.breather = 2.5; return;
    }
    const n = this.scores.length, avg = (k: 0 | 1) => this.scores.reduce((t, s) => t + s[k], 0) / n;
    const rate = ([b, t]: number[]) => callScore(b / Math.max(1, n * 0.6), t);
    const score = rate([avg(0) * n, avg(1)]);
    judged(this.s, [
      { label: 'Setbacks', v: avg(0) * n, best: 0, step: 1, show: (v) => String(Math.round(v)), aim: (v) => (v < 0.5 ? '0' : `≤${Math.round(v)}`) },
      { label: 'Time left', v: avg(1), best: 0.25, step: 0.05, show: (v) => `${Math.round(v * 100)}%`, aim: (v) => `${Math.round(v * 100)}%+` },
    ], rate, score);
    this.finish(`${this.total} ${this.total === 1 ? 'fire' : 'fires'} out`, score > 0.8 && n > 1 ? [WHO, this.any(CHEERS)] : [this.scene.lines.who, this.scene.lines.bye], score, 0.75 + 0.35 * score, 1.8);
  }

  private view(): FireState | null {
    const c = this.scene;
    if (!c || !this.s.live) return null;
    return {
      kind: c.kind, variant: c.variant, title: c.lines.title, place: c.place.name, setting: c.place.setting, index: this.i, count: this.L.scenes.length, level: this.level,
      phase: this.breather > 0 ? 'between' : this.arrived ? 'scene' : 'drive', water: this.tank.share, spraying: this.spraying, dousing: this.dousing, refilling: this.filling,
      burning: this.sim.burning, setbacks: this.sim.setbacks, aim: this.aim?.i ?? -1,
      spots: this.fires.map((f) => ({ i: f.i, label: f.spec.label, form: f.spec.form, at: f.src, heat: this.sim.cells[f.i].heat, targetable: this.sim.targetable(f.i) })),
      threats: this.sim.threats(),
      victims: this.sim.victims.map((v) => ({ name: v.name, at: this.s.ground(v.at), state: v.state, share: v.clock.share })),
    };
  }

  paint(fx: Markers) {
    const v = this.ride, st = this.stream, dt = this.dt;
    const rel = this.aim || this.spraying ? wrapAngle(yawFromDir(this.land.x - v.position.x, this.land.z - v.position.z) - v.yaw) : 0;
    this.nozzle.rotation.y += wrapAngle(rel - this.nozzle.rotation.y) * (1 - Math.exp(-dt * (this.aim || this.spraying ? 10 : 3)));
    const hose = this.hose;
    if (hose.head > 0 && (this.s.ctx.state.paused || !inReach(v.position, this.land))) { hose.cut(); this.carry(); }
    else if (hose.open && !this.canSpray) this.quiet();
    if (hose.shown) {
      overFlames(this.s.ctx, st.mesh);
      this.nozzle.updateMatrixWorld(); this.nozzle.localToWorld(this.from.set(0, 0.28, -1));
      this.fan = toward(this.fan ?? 0, this.tactics.nozzle === 'wide' ? 2.2 : 0, dt * 8);
      st.set(this.from, this.land, this.s.ctx.time, this.force, 1.5 - (this.S.env?.night ?? 0) * 0.9, hose.head, hose.tail, this.fan);
    } else st.mesh.visible = false;
    if (this.i < 0 || this.closing || this.breather > 0) return;
    const sc = this.scene;
    if (!this.arrived) { this.beacon(sc, sc.stop.lane, 7, this.s.color, this.s.icon); return; }
    if (this.toTap || this.tank.share < 0.5) this.beacon(sc.hydrant.hookup, sc.hydrant.hookup, this.filling ? 5.5 : 5, COOL, 'check');
    for (const b of this.live) b.paint?.(fx);
    for (const f of this.fires) {
      if (!this.sim.targetable(f.i)) continue;
      const on = f === this.aim, lit = this.sim.cells[f.i].lit;
      if (on) fx.frame(f.src.x, f.src.y + 0.8, f.src.z, 2.2, lit ? FLAME : COOL, this.dousing);
      this.icon(f, { x: f.src.x, y: f.src.y + 3.5, z: f.src.z }, clamp(f.dist * 0.02, 0.4, 3) * (on ? 1.3 : 0.8), lit ? 'flame' : 'bolt');
    }
  }
}
