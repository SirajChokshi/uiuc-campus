
import * as THREE from 'three/webgpu';
import type { Entrance, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { BuildingScope, MaterialsService } from '../../materials/api.ts';
import type { FloorInfo, InteriorFloor, RoomInfo } from '../api.ts';
import { Trim } from '../arch.ts';
import { Atlas } from '../atlas.ts';
import type { BuildOpts, Built } from '../build.ts';
import { showBowl } from '../fix/bowl-view.ts';
import { pullApart } from '../fix/clutter-apart.ts';
import { clearWells } from '../fix/onward-pavilions-draw.ts';
import { clearanceOf, withOpenness } from '../gen/clearance.ts';
import { foreseeingSurfaces } from '../hillclimb/ldmods-surfaces.ts';
import { Quick } from '../hillclimb/walkin-quick-floor.ts';
import type { Interiors } from '../index.ts';
import type { Exit } from '../plan.ts';
import { furnitureOrder } from '../seamless/doors-load.ts';
import { surveyOf } from '../survey.ts';
import { glowModels } from '../v2/glow.ts';
import { usesVenue } from '../venue.ts';
import { buildSliced, type SlicedOpts } from './inslice-build.ts';
import { budgetOf, fineAllowance } from './inslice-cap.ts';
import { asking, refineWithin, type Ask } from './inslice-fine.ts';
import { materialsOf } from './inslice-materials.ts';
import { ABANDONED, Slicer } from './inslice-pace.ts';
import { Prep, Walls, drawWhole, isFurniture } from './inwalk-draw.ts';
import { Claim } from './inwalk-engine.ts';
import { Painted, shapeOf } from './inwalk-light.ts';

export type Ready = Awaited<ReturnType<Interiors['ready']>>;
export type Staged = Awaited<ReturnType<Interiors['stage']>>;
export type Live = NonNullable<Interiors['live']>;
export type Ahead = NonNullable<Interiors['ahead']>;
export type Owner = {
  inside: Interiors['inside']; floor: Interiors['floor']; live: Interiors['live']; heroes: Interiors['heroes']; site: Interiors['site'];
  shown: Interiors['shown']; left: Interiors['left']; fading: Interiors['fading']; moving: Interiors['moving']; transit: Interiors['transit']; ahead: Interiors['ahead'];
  lib: Interiors['lib']; surf: Interiors['surf']; low: Interiors['low']; beyond: Interiors['beyond'];
  walkIns: Interiors['walkIns']; homesIn: Interiors['homesIn']; requests: Interiors['requests']; editors: Interiors['editors']; cache: Interiors['cache'];
  walled: Interiors['walled']; tenant: Interiors['tenant']; free: Interiors['free']; memory: Interiors['memory']; fore: Interiors['fore']; approach: Interiors['approach']; foresee: Interiors['foresee'];
  go: Interiors['go']; serial: Interiors['serial']; enterVia: Interiors['enterVia']; leave: Interiors['leave']; load: Interiors['load']; put: Interiors['put'];
  unload: Interiors['unload']; warm: Interiors['warm']; ready: Interiors['ready']; stage: Interiors['stage']; floorBehind: Interiors['floorBehind']; exitFor: Interiors['exitFor'];
  kitFor: Interiors['kitFor']; describe: Interiors['describe']; wire: Interiors['wire']; populate: Interiors['populate']; ground: Interiors['ground'];
  passage: Interiors['passage']; layable: Interiors['layable']; setFurniture: Interiors['setFurniture'];
};

export interface Sliced {
  readonly ready: Promise<Built>;
  readonly progress: number;
  readonly geometry?: number;
  tick(dt: number): void;
  hurry(now?: boolean): void;
  covers(x: number, z: number): boolean;
  need(x: number, z: number): Promise<void>;
  occupy(): void; vacate(): void; dispose(): void; stand?(on: boolean): void;
  stow?(x: number, z: number): string[];
}
export type Maker = (o: BuildOpts, s: SlicedOpts) => Sliced;

export type State = 'planning' | 'loading' | 'building' | 'preparing' | 'ready' | 'inside' | 'refused' | 'freed';

export interface Host {
  admit(h: Held): boolean;
  knows?(h: Held): boolean;
  usable(h: Held): boolean;
  lower?(h: Held): boolean;
  settled(h: Held): void;
  maker?: Maker;
  stair?: { floor(R: Ready): InteriorFloor | undefined; at: XZ; yaw: number; also: XZ[];   R?: Ready };
}

const DRAW = 1500, PRESSED = 800;
const CLOSE = 5, WAITS = 10;
const SOON = 5, NOW = 2;
const ROUGH = 1.6, SLOW = 45;
const EARLY = 8;
const LEARN = 2000;
const AGAIN = 0.4;

export class Held {
  readonly id: string;
  readonly door: Entrance;
  state: State = 'planning';
  R!: Ready; f!: InteriorFloor; st!: Staged;
  exit: Exit | undefined;
  live: Live | null = null;
  readonly slicer: Slicer;
  readonly done: Promise<boolean>;
  why = '';
  build: Sliced | null = null;
  maker?: Maker;
  private ctx: Ctx; private O: Owner; private host: Host;
  private use: Owner['lib']['use'];
  private job: Ahead;
  private took: Ahead | null = null;
  private kit: string[] = [];
  private owns = false; private taken = false; private hurried = false; private coming = false; private tending = false;
  private rushed = false;
  private calm: number;
  private claimed: (() => void) | null = null;
  private clock = 0; private usual = 0; private rested = false;
  private asks: Ask[] = []; private version = 0; private again = 0; private sharpened = false;
  private atlas: Atlas | null = null;
  private prep: Prep;
  readonly light: Painted;
  readonly walls: Walls;
  engine: Claim | null = null;
  private eta = Infinity;
  private whole = 0;
  private share = 0;
  readonly quick: Quick;

  constructor(ctx: Ctx, O: Owner, host: Host, id: string, door: Entrance, slice: number, use: Owner['lib']['use']) {
    this.ctx = ctx; this.O = O; this.host = host; this.id = id; this.door = door; this.use = use;
    this.slicer = new Slicer(slice); this.calm = slice; this.quick = new Quick(O.lib, O.beyond);
    this.prep = new Prep(ctx); this.light = new Painted(ctx); this.walls = new Walls(ctx.renderer);
    this.job = { id, now: false, p: Promise.resolve(null as never), pace: { rest: () => this.slicer.next(), turn: () => this.slicer.turn(), all: (s) => this.slicer.all(s) } };
    this.done = this.make().then(() => true, (e) => {
      if (e !== ABANDONED && !this.over) { console.warn(`[inwalk] could not prepare ${id}`, e); this.why = 'failed'; }
      this.dispose(this.why ? 'refused' : 'freed');
      return false;
    });
  }

  get over() { return this.state === 'refused' || this.state === 'freed'; }
  get progress() { if (this.state === 'ready' || this.state === 'inside') return 1;
    if (this.state === 'preparing') return 0.8 + 0.2 * (1 - this.prep.left / (this.prep.all || 1));
    return this.build ? 0.4 + Math.min(0.6, this.build.progress) * 0.66 : this.share; }
  private async wait<T>(p: T | Promise<T>): Promise<T> { const v = await p; if (this.over) throw ABANDONED; return v; }
  private refuse(why: string): never { this.why ||= why; throw ABANDONED; }

  private async make() {
    const { ctx, O, slicer: S } = this, lib = O.lib;
    await (this.quick.pressed ? null : S.next());
    const R = (this.R = this.host.stair?.R ?? await this.wait(O.ready(this.id)));
    if (R.units.length) this.refuse('home');
    const stair = this.host.stair, g = stair ? stair.floor(R) : O.floorBehind(R, this.door);
    if (!g) this.refuse('stair');
    const f = (this.f = g);
    if (!stair && (f.under?.length || f.basement || f.level < 0) && !this.host.lower?.(this)) this.refuse('below');
    this.share = 0.1;
    this.job.of = { R, f };
    await S.turn();
    const was = O.ahead;
    if (this.quick.unpaced) this.job.now = true;
    let st: Staged | null = null;
    if (stair?.R) {
      const beyond = O.beyond.take(R, f, stair.at, O.live ?? undefined);
      if (beyond) st = await this.wait(Promise.resolve(beyond).catch(() => null));
    } else {
      O.ahead = null; O.left = null; O.fore?.stop();
      if (was && was.of?.R === R && was.of.f === f && !was.drop) {
        this.took = was;
        if (this.quick.unpaced) was.now = true;
        st = await this.wait(was.p.catch(() => null));
        if (!st) this.took = null;
      } else if (was) was.drop = true;
    }
    if (!st) {
      const p = O.stage(R, f, stair?.at, this.job);
      this.job.p = p;
      st = await this.wait(p);
    }
    this.st = st; this.share = 0.3;
    const { plan, y } = st;
    if (st.homes.length) this.refuse('home');
    this.exit = stair ? undefined : O.exitFor(plan, this.door);
    if (!this.exit && !stair) this.refuse('exit');
    const entry = stair ? plan.frame.toLocal(...stair.at) : this.exit!.land ?? this.exit!.spot;
    await S.turn();
    let known = this.host.knows?.(this) ?? true;
    for (const until = performance.now() + LEARN; !known && !this.rushed && performance.now() < until; known = this.host.knows!(this)) { await S.next(); if (this.over) throw ABANDONED; }
    if (!S.run(() => this.host.usable(this))) this.refuse(known ? 'door' : 'unknown');
    if (!this.host.admit(this)) this.refuse('budget');
    this.engine = new Claim(this.hurried);
    this.engine.near(this.eta);

    this.state = 'loading'; this.owns = true;
    const kit = S.run(() => O.kitFor(R.b, plan));
    this.kit = [...kit.map((a) => lib.kitKey(a)), ...glowModels(plan)];
    const mine = new Set([...this.kit, ...plan.items.flatMap((it) => it.model ?? [])]);
    if (this.hurried) this.claim(mine);
    const early = furnitureOrder(plan.items, entry, this.kit).first.slice(0, this.kit.length + EARLY);
    const kept = this.quick.kept(mine, plan.items, entry);
    void this.use([...kept, ...early], early, !this.hurried).catch(() => {});
    this.quick.planned(plan, S);
    this.quick.idle(ctx, S, () => this.over || this.state === 'inside');
    this.quick.early(plan.items, entry, this.kit, EARLY);
    const mats: Partial<MaterialsService> | undefined = materialsOf(ctx);
    const scope: Promise<BuildingScope | undefined> | undefined = mats?.forBuilding && usesVenue(mats.buildingMaterials?.(this.id) ?? [], R.L) ? mats.forBuilding(this.id).catch(() => undefined) : undefined;
    let adopted = false;
    try {
      const { wait } = await S.all(foreseeingSurfaces(ctx, O.surf, R.L, plan, O.tenant, kit.length ? new Trim(kit, R.b, undefined, plan.family) : undefined));
      if (wait) await this.wait(wait);
      const got = await scope;
      if (this.over) throw ABANDONED;
      O.surf.adopt(got); adopted = true;
      if (this.kit.length) await this.wait(lib.add(this.kit));
      await S.turn();
      S.run(() => pullApart(plan, st.laid.npcs, st.keep, lib.chosen));
      const make = (): BuildOpts => {
        this.atlas?.dispose();
        this.atlas = new Atlas(O.low ? 1024 : 2048, true);
        return { ctx, plan, layout: R.L, y, surf: O.surf, lib, atlas: this.atlas, tenant: O.tenant, stairs: st.stairs, homes: st.homes, trim: kit.length ? new Trim(kit.filter((a) => lib.models.has(lib.kitKey(a))), R.b, undefined, plan.family) : undefined };
      };
      const d = this.exit?.door, at = stair ? stair.at : this.inside(this.exit!), far = d ? plan.frame.toWorld(d.at[0] + d.n[0] * 5, d.at[1] + d.n[1] * 5) : [at[0] - Math.sin(stair!.yaw) * 4, at[1] - Math.cos(stair!.yaw) * 4] as XZ;
      this.state = 'building';
      this.prep.aim(at, y, far);
      const raise = async (built: Built): Promise<Live> => {
        const group = new THREE.Group(); group.name = 'custom';
        const info: FloorInfo = { level: f.level, floorY: y, height: plan.height, rooms: [], group };
        const live: Live = { kit: this.kit, plan, y, R, built, atlas: this.atlas!, info, ways: st.ways, rooms: new Map<string, RoomInfo>(), stairs: st.stairs, homes: st.homes, keep: st.keep, opts: st.opts, defaults: plan.items.slice(), off: [], room: -1 };
        function* describe() {
          for (const r of plan.rooms) { const ri = withOpenness(live, O.describe(live, r)); info.rooms.push(ri); live.rooms.set(r.src.id, ri); yield; }
          clearanceOf(live);
        }
        await S.all(describe());
        if (!this.rushed && !this.over) S.run(() => this.quick.light.begin(ctx, O, live, st, this.build));
        return live;
      };
      let raised: Promise<Live> | null = null;
      this.quick.draw = async (built, stop) => {
        raised = raise(built);
        await raised;
        if (!this.rushed && !this.engine?.pending && !stop()) await this.prep.run(built.group, S, () => DRAW, () => stop() || this.rushed);
      };
      const B = (this.build = (this.maker ?? this.host.maker ?? buildSliced)(make(), { at, yaw: stair ? stair.yaw : yawFromDir(far[0] - at[0], far[1] - at[1]), also: stair ? stair.also : [plan.frame.toWorld(...this.exit!.spot)], kit: this.kit, wide: 16, sliceMs: S.budget, draw: false, remake: make, slicer: S, quick: this.quick }));
      if (this.hurried) B.hurry(this.rushed);
      void B.ready.then(() => this.unclaim(), () => this.unclaim());
      const built = await this.wait(B.ready);
      if (stair && !S.run(() => this.host.usable(this))) this.refuse('door');
      const live: Live = (this.live = await this.wait(raised ?? raise(built)));
      this.state = 'preparing';
      this.prep.aim(at, y, far);
      this.version = lib.version;
      if (!this.rushed) {
        const most = () => (this.hurried ? PRESSED : DRAW), t0 = performance.now();
        while (this.engine.pending && !this.prep.works && !this.rushed && performance.now() - t0 < most()) { await S.next(); if (this.over) throw ABANDONED; }
        const spent = this.engine.on ? performance.now() - t0 : 0;
        await this.quick.prepare(this.prep, built.group, S, () => most() - spent);
        await this.quick.light.wait(this.quick.pressed ? 300 : 1000);
      }
      if (this.over) throw ABANDONED;
      if (!this.rushed) {
        await (this.quick.pressed ? S.turn() : S.next());
        if (this.over) throw ABANDONED;
        this.paint();
        await S.all(this.walls.gather(built.group));
      }
      this.host.settled(this);
      this.state = 'ready';
      this.quick.finish();
      this.tend();
    } finally {
      if (!adopted) void scope?.then((s) => s?.release());
    }
  }

  inside(x: Exit): XZ { return this.st.plan.frame.toWorld(x.door.at[0] + x.door.n[0] * 0.8, x.door.at[1] + x.door.n[1] * 0.8); }

  covers(x: Exit) { return !!this.build && (x === this.exit || this.build.covers(...this.inside(x))); }
  need(x: Exit) { if (this.build && !this.covers(x)) void this.build.need(...this.inside(x)).catch(() => {}); }

  private paint() { const l = this.live; if (l && !this.light.held && this.prep.works) this.slicer.run(() => this.light.paint(shapeOf(l.R.b, l.R.L.floors ?? [], l.info))); }

  private tend() {
    const l = this.live;
    if (this.tending || !l || this.state !== 'ready') return;
    this.tending = true; this.again = AGAIN;
    const lib = this.O.lib;
    if (lib.version !== this.version) {
      this.version = lib.version;
      this.asks = this.slicer.run(() => asking(lib, () => l.built.update()));
    }
    if (this.coming && !this.sharpened) {
      this.sharpened = true;
      const most = fineAllowance(budgetOf(this.ctx), this.ctx.config.quality);
      if (most) {
        if (!this.asks.length) this.asks = this.slicer.run(() => { lib.version++; this.version = lib.version; return asking(lib, () => l.built.update()); });
        void refineWithin(lib, this.asks.splice(0), most, () => this.slicer.next(true), () => this.state !== 'ready').catch(() => {});
      }
    }
    this.paint();
    void this.prep.run(l.built.group, this.slicer, () => Infinity, () => this.state !== 'ready').catch(() => {}).finally(() => { this.tending = false; });
  }

  near(eta: number) {
    if (this.over || this.state === 'inside') return;
    this.coming = true; this.eta = eta; this.quick.near(eta);
    if (this.quick.unpaced) { this.job.now = true; if (this.took) this.took.now = true; }
    this.engine?.near(eta);
    if (this.hurried) return;
    const k = Math.min(1, Math.max(0, (SOON - eta) / (SOON - NOW)));
    this.slicer.budget = this.state === 'ready' ? this.calm : this.calm + (CLOSE - this.calm) * k;
  }
  private claim(keys: Iterable<string | undefined> = this.st?.plan.items.map((it) => it.model) ?? []) {
    if (!this.claimed && this.O.memory) this.claimed = this.O.memory.claim(keys);
  }
  private unclaim() { this.claimed?.(); this.claimed = null; }
  hurry() {
    if (this.hurried || this.over || this.state === 'inside') return;
    this.hurried = true; this.job.now = true; this.quick.hurry();
    this.engine?.hurry();
    if (this.took) this.took.now = true;
    if (this.owns && this.state !== 'ready') this.claim();
    this.slicer.budget = Math.max(this.slicer.budget, WAITS);
    this.build?.hurry();
  }

  rush() {
    this.rushed = this.hurried = this.job.now = true; this.light.drop(); this.quick.rushNow();
    if (this.took) this.took.now = true;
    if (this.owns && this.state !== 'ready') this.claim();
    this.slicer.now = true; this.slicer.release(); this.build?.hurry(true);
    return this.done;
  }

  tick(dt: number) {
    const now = performance.now(), gap = this.clock ? now - this.clock : 0;
    this.clock = now;
    const rough = !this.hurried && !this.rested && this.state !== 'inside' && gap > SLOW && gap > this.usual * ROUGH;
    if (gap > 0) this.usual = this.usual ? this.usual + (Math.min(gap, 100) - this.usual) * 0.05 : Math.min(gap, 50);
    this.rested = rough;
    if (!this.rushed && this.state !== 'ready' && this.state !== 'inside') this.quick.pace(this.slicer, this.state, this.calm);
    if (!rough) { if (this.build) this.build.tick(dt); else this.slicer.tick(); }
    if (this.state === 'ready' && (this.again -= dt) <= 0) this.tend();
    if (this.state === 'inside') this.quick.inside(dt);
    if ((this.state === 'inside' || this.stood) && this.live && (this.whole -= dt) <= 0) { this.whole = 0.25; this.show(); }
  }
  arrived() { this.show(); this.walls.raise(); }
  private show() {
    if (!this.live) return;
    const P = this.prep, all = !P.works;
    drawWhole(this.ctx.renderer, this.live.built.group, (m) => all || !(isFurniture(m) || this.quick.defers(m)) || P.has(m));
  }

  private stood = false;
  stand(on: boolean) {
    if (this.state !== 'ready' || this.stood === on) return;
    this.stood = on;
    this.build!.stand?.(on);
    if (on) this.show();
  }

  take(): Live {
    const { ctx, O, st } = this, live = this.live!;
    if (this.taken) live.info = { ...live.info };
    this.taken = true; this.slicer.budget = this.calm;
    this.state = 'inside'; this.stood = false;
    O.beyond.take(live.R, this.f, undefined, undefined);
    O.left = null;
    if (O.ahead) { O.ahead.drop = true; O.ahead = null; }
    O.fore?.stop(); O.approach?.used();
    this.build!.occupy();
    if (!this.rushed) this.quick.arrived(ctx, live.plan);
    this.claim();
    const end = this.claimed; this.claimed = null;
    if (end) void this.O.lib.settled?.then(end, end);
    ctx.scene.add(live.info.group);
    live.off = []; live.room = -1;
    if (this.host.stair) {
      const B = ctx.services.buildings, over = (this.f.under ?? []).filter((o) => !B?.isHidden?.(o));
      for (const o of over) B?.setHidden(o, true);
      live.off.push(() => { for (const o of over) B?.setHidden(o, false); });
    }
    const bowl = showBowl(ctx, this.id, live.R.L, live.plan, live.y);
    if (bowl) live.off.push(bowl);
    live.off.push(clearWells(ctx, live.plan, live.y));
    O.wire(live);
    const crowd = live.off.length;
    O.populate(live, st.laid.npcs);
    live.info.survey = surveyOf(live.plan, live.R.L, st.laid.npcs, st.ways.filter((w) => !w.exit).map((w) => w.spot), live.off.slice(crowd), ctx.assets?.entries);
    O.walled.unlist(live.plan, live.info);
    return live;
  }

  give(): Live { const live = this.take(); this.dispose(); return live; }

  park() {
    const { ctx, O } = this, live = this.live!;
    O.beyond.clear();
    if (O.inside) ctx.events.emit('interior:unload', { ...O.inside, floor: live.info });
    for (const off of live.off.splice(0)) off();
    live.room = -1;
    live.info.group.clear();
    for (const r of live.info.rooms) { r.group.clear(); live.info.group.add(r.group); }
    live.info.group.removeFromParent();
    O.live = null; O.floor = null;
    this.build!.vacate();
    this.hurried = this.coming = this.sharpened = false; this.asks = []; this.version = this.O.lib.version; this.again = 1;
    this.state = 'ready'; this.quick.departed();
  }

  handBack() {
    const O = this.O;
    if (!this.st || this.owns || O.ahead) return;
    const job: Ahead = { id: this.id, of: this.job.of, now: true, p: Promise.resolve(this.st) };
    O.ahead = job;
    O.foresee?.(job, this.door, this.st.plan);
  }

  dispose(as: State = 'freed') {
    if (this.over) return;
    this.job.drop = true; this.quick.drop(); this.light.drop(); this.unclaim(); this.engine?.release();
    const B = this.build, live = this.live;
    this.live = null; this.build = null;
    if (this.state === 'inside' && live && B) {
      this.state = 'freed';
      live.off.push(() => live.info.group.removeFromParent());
      const built = live.built, free = built.dispose;
      built.dispose = () => { built.dispose = free; B.dispose(); };
      return;
    }
    this.state = as;
    this.slicer.drop();
    B?.dispose(); this.atlas?.dispose(); this.atlas = null;
    if (this.owns) { this.owns = false; this.O.surf.release(); void this.use([]); }
  }
}
