
import * as THREE from 'three/webgpu';
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { refreshQueries, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { MaterialsService } from '../../materials/api.ts';
import type { FloorInfo, InteriorFloor, Spot } from '../api.ts';
import { Trim } from '../arch.ts';
import { Atlas } from '../atlas.ts';
import type { BuildOpts, Built } from '../build.ts';
import { isShut } from '../fix/access-garagedoors.ts';
import { showBowl } from '../fix/bowl-view.ts';
import { pullApart } from '../fix/clutter-apart.ts';
import { clearWells } from '../fix/onward-pavilions-draw.ts';
import { outOfShaft } from '../fix/cores-liftfront.ts';
import { withOpenness } from '../gen/clearance.ts';
import { arrival } from '../gen/stairs.ts';
import { polyArea } from '../geom.ts';
import { foreseeingSurfaces } from '../hillclimb/ldmods-surfaces.ts';
import { exitBehind, leadsIn, looksFirst, shutOn } from '../hillclimb/walkin-kinds-rules.ts';
import type { Interiors } from '../index.ts';
import type { Exit, Plan } from '../plan.ts';
import { surveyOf } from '../survey.ts';
import { doorY } from '../threshold.ts';
import { glowModels } from '../v2/glow.ts';
import { usesVenue } from '../venue.ts';
import { materialsOf } from './inslice-materials.ts';
import { buildSliced, latch, type SlicedBuild } from './inslice-build.ts';
import { budgetOf, footprint, guess, type Footprint, type Urgency } from './inslice-cap.ts';
import { ABANDONED, HURRY, Slicer, type Steps } from './inslice-pace.ts';

export { buildSliced, type SlicedBuild, type SlicedOpts } from './inslice-build.ts';
export { slicedBuild } from './inslice-steps.ts';
export { useBudget, type Budget, type Footprint, type Urgency } from './inslice-cap.ts';

type Open = { inside: Interiors['inside']; fore: Interiors['fore']; approach: Interiors['approach']; memory: Interiors['memory']; floor: Interiors['floor']; live: Interiors['live']; hero: Interiors['hero']; heroes: Interiors['heroes']; walkIns: Interiors['walkIns']; homesIn: Interiors['homesIn']; requests: Interiors['requests']; editors: Interiors['editors']; layable: Interiors['layable']; entrances: Interiors['entrances']; passage: Interiors['passage']; site: Interiors['site']; walled: Interiors['walled']; transit: Interiors['transit']; fading: Interiors['fading']; resuming: Interiors['resuming']; ready: Interiors['ready']; floorBehind: Interiors['floorBehind']; stage: Interiors['stage']; ahead: Interiors['ahead']; left: Interiors['left']; came: Interiors['came']; beyond: Interiors['beyond']; lib: Interiors['lib']; surf: Interiors['surf']; low: Interiors['low']; tenant: Interiors['tenant']; kitFor: Interiors['kitFor']; exitFor: Interiors['exitFor']; spotFor: Interiors['spotFor']; describe: Interiors['describe']; wire: Interiors['wire']; populate: Interiors['populate']; enterVia: Interiors['enterVia']; load: Interiors['load']; leave: Interiors['leave']; serial: Interiors['serial']; ground: Interiors['ground'] };
type Ready = Awaited<ReturnType<Open['ready']>>;
type Staged = Awaited<ReturnType<Open['stage']>>;
type Live = NonNullable<Open['live']>;

export interface SliceOpts {
  sliceMs?: number;
  fill?: boolean;
  draw?: boolean;
  urgency?: Urgency;
  keep?: (f: SlicedFloor) => boolean;
}
export type SliceState = 'planning' | 'building' | 'ready' | 'inside' | 'failed' | 'freed';

export interface FloorDoorway {
  floor: SlicedFloor; exit: Exit; door: Entrance; building: Building;
  at: V3; nx: number; nz: number; yaw: number; width: number; height: number;
  out: V3; in: V3; reachOut: number; reachIn: number;
  how: 'walk' | 'lead';
}
export interface FloorLoad { group: THREE.Group; built: Built; plan: Plan; y: number; level: number }

export interface EnterOpts {
  stay?: boolean; at?: XZ; yaw?: number;
  door?: Entrance;
  hide?: boolean;
}

export interface SlicedFloor {
  readonly id: string;
  readonly door: Entrance;
  readonly state: SliceState;
  readonly entryReady: boolean;
  readonly progress: number;
  readonly whenReady: Promise<boolean>;
  readonly whenDone: Promise<boolean>;
  readonly bytes: number;
  readonly footprint: Footprint;
  readonly load: FloorLoad | null;
  readonly doorway: FloorDoorway | null;
  readonly spot: Spot | null;
  doorwayOf(exit: Exit, door?: Entrance): FloorDoorway;
  readyAt(x: number, z: number): boolean;
  want(): void;
  showOnly(on: boolean): THREE.Object3D | null;
  enter(o?: EnterOpts): Promise<boolean>;
  leave(o?: { stay?: boolean; exit?: Exit }): Promise<boolean>;
  free(): void;
}

export interface FloorsAhead {
  ready(id: string, door?: Entrance): boolean;
  want(id: string, door?: Entrance): SlicedFloor | null;
  keep(id: string): boolean;
  holds(id: string): boolean;
  update(dt: number): void;
}

const jobs = new WeakMap<object, Job>();
const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const open = (ctx: Ctx) => ctx.services.interiors as unknown as Open | undefined;
const MB = 1048576;

function doorOf(I: Open, ctx: Ctx, id: string, door?: Entrance): Entrance | null {
  if (ctx.config.capture || I.inside || I.live || I.hero || I.transit || I.fading || I.resuming) return null;
  const b = ctx.geo.buildings.get(id);
  if (!b || I.walkIns.has(id) || I.heroes.home(id) !== id || I.homesIn.has(id) || I.editors.has(id) || !I.layable(id)) return null;
  for (const r of I.requests.values()) if (r.buildingId === id) return null;
  const list = door ? [door] : I.entrances(b), e = door ?? list.find((q) => q.main) ?? list[0];
  if (!e?.at) return null;
  if (I.passage(b, e) || I.site.closed(id, e) || !leadsIn(I.site, id, e) || I.walled.closed(b, e) || isShut(id, e)) return null;
  return e;
}

export function canSlice(ctx: Ctx, id: string, door?: Entrance) { const I = open(ctx); return !!I && !!doorOf(I, ctx, id, door); }

export const heldFloor = (ctx: Ctx): SlicedFloor | null => { const I = open(ctx); return (I && jobs.get(I)) ?? null; };

export function startFloor(ctx: Ctx, id: string, door?: Entrance, opts: SliceOpts = {}): SlicedFloor | null {
  const I = open(ctx), e = I && doorOf(I, ctx, id, door);
  if (!I || !e) return null;
  const was = jobs.get(I);
  if (was?.serves(id, e)) return was;
  if (I.memory?.mayWarm === false) return null;
  was?.free();
  const b = ctx.geo.buildings.get(id)!, u = opts.urgency ?? 'ahead', size = guess(polyArea(b.polygon), ctx.config.quality);
  if (!budgetOf(ctx).admit(size, u)) return null;
  const job = new Job(ctx, I, id, e, opts, u);
  jobs.set(I, job);
  if (I.memory && !I.memory.holder) I.memory.holder = () => (!holdsFloor(I) ? null : jobs.get(I)!.entering ? 'entering' : 'held');
  job.charge(size);
  job.start();
  return job;
}

export function floorsAhead(ctx: Ctx, opts: SliceOpts = {}, far = 30): FloorsAhead {
  const o = { ...opts, keep: opts.keep ?? (() => true) };
  let idle = false;
  return {
    ready: (id, door) => { const I = open(ctx), j = I && jobs.get(I); return !!j && j.state === 'ready' && j.serves(id, door ?? j.door); },
    want: (id, door) => { const j = startFloor(ctx, id, door, o); j?.want(); return j; },
    keep: (id) => { const j = heldFloor(ctx); return !!j && j.id === id && !!o.keep?.(j); },
    holds: (id) => heldFloor(ctx)?.id === id,
    update: () => {
      const j = heldFloor(ctx);
      if (!j) { idle = false; return; }
      if (j.state === 'inside') { idle = true; return; }
      const p = ctx.services.player.position;
      if (idle && j.state === 'ready' && Math.hypot(p.x - j.door.at[0], p.z - j.door.at[1]) > far) { idle = false; j.free(); }
    },
  };
}

export const holdsFloor = (svc: object) => { const j = jobs.get(svc); return !!j && j.state !== 'inside'; };
export const staysPut = (svc: object) => jobs.get(svc)?.stay;
export const hidesShell = (svc: object) => jobs.get(svc)?.hides ?? true;
export function tickFloor(svc: object, dt: number) { jobs.get(svc)?.tick(dt); }
export function takeFloor(svc: object, R: Ready, f: InteriorFloor, at?: XZ, prev?: Live, door?: Entrance): Promise<Live> | undefined {
  return jobs.get(svc)?.take(R, f, at, prev, door);
}
export const keepFloor = (svc: object) => jobs.get(svc)?.park() ?? false;

class Job implements SlicedFloor {
  state: SliceState = 'planning';
  entryReady = false;
  load: FloorLoad | null = null;
  doorway: FloorDoorway | null = null;
  spot: Spot | null = null;
  stay: true | { at: XZ; yaw: number } | undefined;
  hides = true;
  footprint: Footprint = footprint(0, 0);
  readonly id: string;
  readonly door: Entrance;
  readonly slicer: Slicer;
  planned = 0;
  build: SlicedBuild | null = null;
  private ctx: Ctx; private I: Open; private opts: SliceOpts; private u: Urgency;
  private R?: Ready; private f?: InteriorFloor; private st?: Staged;
  private atlas?: Atlas; private live?: Live;
  private kit: string[] = [];
  private owns = false; private taken = false;
  private share = 0;
  private t0 = performance.now();
  private a = latch(); private z = latch();
  private via?: Entrance;

  constructor(ctx: Ctx, I: Open, id: string, door: Entrance, opts: SliceOpts, u: Urgency) {
    this.ctx = ctx; this.I = I; this.id = id; this.door = door; this.opts = opts; this.u = u;
    this.slicer = new Slicer(opts.sliceMs);
  }

  get whenReady() { return this.a.p; }
  get whenDone() { return this.z.p; }
  get bytes() { return this.footprint.bytes; }
  get progress() { return this.build ? (this.entryReady ? this.build.progress : 0.4 + this.build.progress * 0.4) : this.share; }
  get entering() { return this.taken; }
  private get over() { return this.state === 'freed' || this.state === 'failed'; }
  private get key() { return `generated:${this.id}`; }
  private async wait<T>(p: T | Promise<T>): Promise<T> { const v = await p; if (this.over) throw ABANDONED; return v; }

  charge(size = this.measure(), u = this.u) {
    this.u = u; this.footprint = size;
    budgetOf(this.ctx).hold(this.key, size, u === 'now' ? null : () => { if (this.taken || this.state === 'inside') return false; this.end('freed'); }, u);
  }
  private measure() {
    const geo = this.build?.geometry ?? 0, img = this.atlas?.tex.image as { width: number; height: number } | undefined, P = this.st?.plan;
    return footprint(geo + (P ? P.grid.n * 8 : 0), geo + (img ? img.width * img.height * 5.33 : 0) + this.I.lib.resident * MB);
  }

  serves(id: string, e: Entrance) {
    if (id !== this.id || this.over || this.state === 'inside') return false;
    if (dist(e.at, this.door.at) < 0.5) return true;
    if (!this.R || !this.st || !this.entryReady || this.I.floorBehind(this.R, e) !== this.f) return false;
    const P = this.st.plan, x = this.I.exitFor(P, e);
    return !!x && this.build!.covers(...P.frame.toWorld(...(x.land ?? x.spot)));
  }

  start() {
    const I = this.I, old = I.ahead;
    I.ahead = null; I.left = null; I.fore?.stop();
    const reuse = old && old.id === this.id && !old.drop ? old : null;
    if (old && !reuse) old.drop = true;
    this.work(reuse).catch((e) => {
      if (this.over) return;
      console.warn(`[interiors] could not build ${this.id} ahead`, e);
      this.end('failed');
    });
  }

  private async work(reuse: Open['ahead']) {
    const { I, ctx, slicer: S } = this, lib = I.lib;
    await S.next();
    const R = (this.R = await this.wait(I.ready(this.id)));
    if (R.units.length || I.walkIns.has(this.id)) throw new Error('not a plain floor');
    const f = (this.f = I.floorBehind(R, this.door));
    this.share = 0.1;
    await S.turn();
    const pace = { rest: () => S.next(), turn: () => S.turn(), all: <T>(s: Steps<T>) => S.all(s) };
    const fresh = () => I.stage(R, f, undefined, { id: this.id, of: { R, f }, now: false, p: null!, pace });
    let staging: Promise<Staged>;
    if (reuse?.of?.R === R && reuse.of.f === f) { if (S.now) reuse.now = true; staging = reuse.p.catch(fresh); }
    else { if (reuse) reuse.drop = true; staging = fresh(); }
    const st = (this.st = await this.wait(staging)), { plan, y } = st;
    this.planned = Math.round(performance.now() - this.t0);
    const side = I.site.beside(this.id, this.door), visit = side ? I.site.far!.judge(side, this.door, R, st) : null;
    if (shutOn(this.id, this.door) || (side && !visit)) throw new Error('that door is shut');
    this.state = 'building';

    await S.turn();
    const exit = side ? exitBehind(I.site, I.heroes, this.id, st, this.door, I.exitFor(plan, this.door), (x, z) => I.ground(x, z)) : I.exitFor(plan, this.door);
    const spot = (this.spot = outOfShaft(plan, visit ? I.spotFor({ plan, y } as Live, plan.frame.toWorld(...visit.at), visit.inward + plan.frame.angle) : I.spotFor({ plan, y } as Live, undefined, undefined, this.door), arrival));
    const also: XZ[] = exit ? [plan.frame.toWorld(...exit.spot), plan.frame.toWorld(exit.door.at[0] + exit.door.n[0] * 0.8, exit.door.at[1] + exit.door.n[1] * 0.8)] : [];
    const kit = S.run(() => I.kitFor(R.b, plan));
    this.kit = [...kit.map((a) => lib.kitKey(a)), ...glowModels(plan)];
    this.owns = true;
    const mine = new Set([...this.kit, ...plan.items.flatMap((it) => it.model ?? [])]);
    await this.wait(lib.use([...lib.models.keys()].filter((k) => mine.has(k)), []));
    const mats: Partial<MaterialsService> | undefined = materialsOf(ctx);
    const scope = mats?.forBuilding && usesVenue(mats.buildingMaterials?.(this.id) ?? [], R.L) ? mats.forBuilding(this.id).catch(() => undefined) : undefined;
    const surfaces = (await S.all(foreseeingSurfaces(ctx, I.surf, R.L, plan, I.tenant, kit.length ? new Trim(kit, R.b, undefined, plan.family) : undefined))).wait;
    if (surfaces) await this.wait(surfaces);
    const own = await scope;
    if (this.over) { own?.release(); throw ABANDONED; }
    I.surf.adopt(own);
    if (this.kit.length) await this.wait(lib.add(this.kit));
    S.run(() => pullApart(plan, st.laid.npcs, st.keep, lib.chosen));

    const make = (): BuildOpts => {
      this.atlas?.dispose();
      this.atlas = new Atlas(I.low ? 1024 : 2048);
      return { ctx, plan, layout: R.L, y, surf: I.surf, lib, atlas: this.atlas, tenant: I.tenant, stairs: st.stairs, homes: st.homes, trim: kit.length ? new Trim(kit.filter((a) => lib.models.has(lib.kitKey(a))), R.b, undefined, plan.family) : undefined };
    };
    const B = (this.build = buildSliced(make(), { at: spot.at, yaw: spot.yaw, also, kit: this.kit, fill: this.opts.fill, draw: this.opts.draw, remake: make, slicer: S }));
    if (this.u === 'near') B.hurry();
    const built = await this.wait(B.ready);
    this.live = this.assemble(built);
    const dispose = built.dispose.bind(built);
    built.dispose = () => { dispose(); this.gone(); };
    await S.all(this.describe(this.live));
    this.load = { group: built.group, built, plan, y, level: f.level };
    this.doorway = exit ? this.doorwayOf(exit, this.door) : null;
    this.entryReady = true; this.state = 'ready';
    this.charge();
    this.a.set(true);
    void B.done.then((ok) => { if (ok && !this.over) this.charge(); this.z.set(ok); });
  }

  private assemble(built: Built): Live {
    const { plan, y, ways, stairs, homes, keep, opts } = this.st!, group = new THREE.Group();
    group.name = 'custom';
    const info: FloorInfo = { level: this.f!.level, floorY: y, height: plan.height, rooms: [], group };
    return { kit: this.kit, plan, y, R: this.R!, built, atlas: this.atlas!, info, ways, rooms: new Map(), stairs, homes, keep, opts, defaults: plan.items.slice(), off: [], room: -1 };
  }
  private *describe(l: Live): Steps {
    for (const r of l.plan.rooms) {
      const ri = withOpenness(l, this.I.describe(l, r));
      l.info.rooms.push(ri); l.rooms.set(r.src.id, ri);
      yield;
    }
  }

  doorwayOf(exit: Exit, door: Entrance = exit.out): FloorDoorway {
    const { plan: P, y } = this.st!, d = exit.door, F = P.frame, at = F.toWorld(d.at[0], d.at[1]);
    const back = F.toWorld(d.at[0] - d.n[0], d.at[1] - d.n[1]), nx = back[0] - at[0], nz = back[1] - at[1];
    const reachIn = Math.min(2.5, Math.max(0.9, dist(d.at, exit.spot)));
    const inner = F.toWorld(d.at[0] + d.n[0] * reachIn, d.at[1] + d.n[1] * reachIn), out: XZ = [at[0] + nx * 1.6, at[1] + nz * 1.6];
    const ground = doorY(door) ?? this.I.ground(out[0], out[1]), [ex, ez] = yawForward(door.yaw);
    const straight = dist(at, door.at) < 3 && ex * nx + ez * nz > 0.7 && Math.abs(ground - y) < 0.8;
    return { floor: this, exit, door, building: this.R!.b, at: { x: at[0], y, z: at[1] }, nx, nz, yaw: yawFromDir(nx, nz), width: Math.max(0.9, d.w), height: d.h,
      out: { x: out[0], y: ground, z: out[1] }, in: { x: inner[0], y, z: inner[1] }, reachOut: 1.6, reachIn, how: straight ? 'walk' : 'lead' };
  }

  readyAt(x: number, z: number) { return this.entryReady && this.build!.readyAt(x, z); }

  want() {
    if (this.over || this.state === 'inside' || this.u === 'near') return;
    this.charge(this.footprint, 'near');
    this.slicer.budget = Math.max(this.slicer.budget, HURRY);
    this.slicer.release();
    this.build?.hurry();
  }

  showOnly(on: boolean) {
    if (!this.load) return null;
    if (this.state === 'ready') this.build!.show(on);
    return this.load.group;
  }

  async enter(o: EnterOpts = {}) {
    if (this.state === 'inside') return true;
    if (!this.entryReady) this.want();
    if (!(await this.whenReady) || this.state !== 'ready' || this.I.inside || this.I.transit) return false;
    this.stay = o.stay ? true : o.at ? { at: o.at, yaw: o.yaw ?? this.ctx.services.player.yaw } : undefined;
    this.hides = o.hide !== false;
    const I = this.I, door = o.door ?? this.door, lends = looksFirst(I.site, this.R!.L, this.id, door);
    if (lends) I.ahead = { id: this.id, of: { R: this.R!, f: this.f! }, now: true, p: Promise.resolve(this.st!) };
    try { await this.I.enterVia(this.id, {}, door); }
    catch (e) { console.warn(`[interiors] could not enter ${this.id}`, e); }
    finally { this.stay = undefined; this.hides = true; if (lends && I.ahead?.of?.R === this.R) I.ahead = null; }
    return (this.state as SliceState) === 'inside';
  }

  async leave(o: { stay?: boolean; exit?: Exit } = {}) {
    const { I, ctx } = this, S = ctx.services, st = I.inside;
    if (this.state !== 'inside' || !st || I.live !== this.live || I.transit) return false;
    await I.serial(async () => {
      if (I.live !== this.live) return;
      if (!o.stay) return I.leave(o.exit ?? this.doorway?.exit);
      I.came = null; I.site.far!.visit = null;
      if (!this.park()) { this.end('freed'); I.live = null; I.floor = null; }
      I.left = st.building.id; I.inside = null;
      S.buildings?.setHidden(st.building.id, false);
      S.env?.setIndoors(false);
      refreshQueries(ctx.physics);
      ctx.events.emit('interior:exit', { building: st.building });
    });
    return !I.inside;
  }

  take(R: Ready, f: InteriorFloor, at?: XZ, prev?: Live, door?: Entrance): Promise<Live> | undefined {
    if (this.over || this.state === 'inside') return undefined;
    if (this.R !== R || this.f !== f || at || prev || this.I.resuming || this.taken) { this.end('freed'); return undefined; }
    this.taken = true;
    return this.hand(door);
  }

  private async hand(door: Entrance | undefined): Promise<Live> {
    const { I, ctx, slicer: S } = this;
    if (!this.entryReady) {
      S.now = true; S.release(); this.build?.hurry(true);
      const ok = await this.whenReady;
      S.now = false;
      if (!ok) return I.load(this.R!, this.f!, undefined, undefined, door);
    }
    const l = this.live!, P = l.plan, B = ctx.services.buildings, p = ctx.services.player.position;
    const to = this.stay === true ? [p.x, p.z] as XZ : this.stay ? this.stay.at : I.spotFor(l, undefined, undefined, door).at;
    await this.build!.need(to[0], to[1]);
    I.beyond.take(l.R, this.f!, undefined, undefined);
    I.left = null; I.fore?.stop(); I.approach?.used();
    this.state = 'inside'; this.taken = false;
    if (door && door !== this.via) { this.via = door; const x = I.exitFor(P, door); if (x) this.doorway = this.doorwayOf(x, door); }
    this.build!.occupy();
    this.charge(this.footprint, 'now');
    const over = (this.f!.under ?? []).filter((o) => !B?.isHidden?.(o));
    for (const o of over) B?.setHidden(o, true);
    l.off = [() => l.info.group.removeFromParent(), () => { for (const o of over) B?.setHidden(o, false); }];
    l.room = -1;
    ctx.scene.add(l.info.group);
    const bowl = showBowl(ctx, l.R.b.id, l.R.L, P, l.y);
    if (bowl) l.off.push(bowl);
    l.off.push(clearWells(ctx, P, l.y));
    I.wire(l);
    const crowd = l.off.length, npcs = this.st!.laid.npcs;
    I.populate(l, npcs);
    l.info.survey = surveyOf(P, l.R.L, npcs, [...l.homes.map((h) => h.spot), ...l.ways.filter((w) => !w.exit).map((w) => w.spot)], l.off.slice(crowd), ctx.assets?.entries);
    I.walled.unlist(P, l.info);
    return l;
  }

  private strip() {
    const { I, ctx } = this, l = this.live!;
    I.beyond.clear();
    if (I.inside) ctx.events.emit('interior:unload', { ...I.inside, floor: l.info });
    for (const off of l.off.splice(0)) off();
    for (const g of l.info.group.children.slice()) if (g.name.startsWith('room:')) g.clear(); else g.removeFromParent();
  }

  park() {
    const { I } = this, l = this.live;
    if (this.state !== 'inside' || !l || I.live !== l || !this.opts.keep?.(this)) return false;
    if (l.plan.items.length !== l.defaults.length || l.plan.items.some((it, i) => it !== l.defaults[i])) return false;
    const size = this.measure();
    if (!budgetOf(this.ctx).admit(size, 'idle')) return false;
    this.strip();
    I.live = null; I.floor = null;
    this.build!.vacate();
    this.state = 'ready';
    this.charge(size, 'idle');
    return true;
  }

  tick(dt: number) {
    const I = this.I;
    if (this.build) this.build.tick(dt); else this.slicer.tick();
    if (this.state === 'inside') {
      return;
    }
    if (!this.taken && (I.inside || I.hero)) this.end('freed');
  }

  private gone() {
    if (this.over) return;
    this.state = 'ready'; this.owns = false; this.atlas = undefined; this.end('freed');
  }

  free() { if (this.state !== 'inside' && !this.taken) this.end('freed'); }

  private end(state: 'freed' | 'failed') {
    if (this.over) return;
    const { I } = this;
    if (this.state === 'inside' && this.live && I.live === this.live) this.strip();
    this.state = state; this.entryReady = false;
    this.slicer.drop();
    this.a.set(false); this.z.set(false);
    if (jobs.get(I) === this) jobs.delete(I);
    budgetOf(this.ctx).drop(this.key);
    this.build?.dispose(); this.atlas?.dispose();
    if (this.owns) {
      I.surf.release();
      if ((!I.live || I.live === this.live) && !I.hero) void I.lib.use([]);
    }
    this.owns = false; this.footprint = footprint(0, 0);
    this.build = null; this.load = null; this.doorway = null;
    this.atlas = this.live = undefined;
  }
}
