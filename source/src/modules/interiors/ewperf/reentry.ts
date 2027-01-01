
import type * as THREE from 'three/webgpu';
import type { Entrance, XZ } from '../../../core/data.ts';
import { waits } from '../../../core/indoor-progress.ts';
import { memcap, type Budget, type Bytes, type Pool } from '../../../core/memcap/index.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorFloor } from '../api.ts';
import type { Built } from '../build.ts';
import type { Pushes } from '../fix/clutter-push.ts';
import { forgetVisit } from '../fix/prompts-names.ts';
import type { Npc } from '../furnish.ts';
import { spotsOf } from '../indoor-cars-draw.ts';
import type { Interiors } from '../index.ts';
import type { Instances } from '../instances.ts';
import type { Model } from '../library.ts';
import { exitGap, type Plan } from '../plan.ts';
import { Tally } from '../memcap/weigh.ts';
import { surveyOf } from '../survey.ts';
import { KEEP, type KeepLimits } from './reentry-cap.ts';
import { discard, lookOf, restore, stow, type Look } from './reentry-look.ts';
import { Footprint, Ledger, expectEffects } from './reentry-world.ts';

type Ready = Awaited<ReturnType<Interiors['ready']>>;
type Live = NonNullable<Interiors['live']>;
type Owner = {
  inside: Interiors['inside']; floor: Interiors['floor']; live: Interiors['live']; lib: Interiors['lib']; surf: Interiors['surf'];
  beyond: Interiors['beyond']; ahead: Interiors['ahead']; transit: Interiors['transit']; fading: Interiors['fading']; moving: Interiors['moving'];
  resuming: Interiors['resuming']; heroes: Interiors['heroes']; homesIn: Interiors['homesIn']; editors: Interiors['editors']; requests: Interiors['requests'];
  shown: Interiors['shown']; site: Interiors['site']; memory: Interiors['memory']; walled: Interiors['walled'];
  wire: Interiors['wire']; populate: Interiors['populate']; left: Interiors['left']; unload: Interiors['unload'];
  warm: Interiors['warm']; floorBehind: Interiors['floorBehind']; load: Interiors['load']; leave: Interiors['leave']; update: Interiors['update'];
};
type Draws = { sets: { m: Model; lods: unknown[] }[]; forget(s: unknown, i: number): void; version: number };

const EVERY = 0.5;
const SAME = 0.5;
const SOLID = 400;

const drawsOf = (root: THREE.Object3D) => {
  const out: Draws[] = [];
  root.traverse((o) => { const d = (o as { detailOf?: Instances }).detailOf; if (d) out.push(d as unknown as Draws); });
  return out;
};
const serves = (was: XZ | undefined, at: XZ | undefined) => !was || !at || Math.hypot(was[0] - at[0], was[1] - at[1]) < SAME;

function order(plan: Plan, kit: string[], at: XZ | undefined, door: Entrance | undefined) {
  const exit = plan.exits.slice().sort((m, n) => (door ? exitGap(m, door) - exitGap(n, door) : 0))[0];
  const c: XZ = at && Number.isFinite(at[0] + at[1]) ? plan.frame.toLocal(at[0], at[1]) : exit?.land ?? exit?.spot ?? plan.links[0]?.spot ?? plan.pt(Math.max(0, plan.root));
  const gap = new Map<string, number>();
  for (const it of plan.items) if (it.model) gap.set(it.model, Math.min(gap.get(it.model) ?? Infinity, Math.hypot(it.x - c[0], it.z - c[1])));
  const list = [...gap.keys()].sort((m, n) => gap.get(m)! - gap.get(n)!);
  return { all: [...kit, ...list], first: [...kit, ...(list.length > 16 ? list.filter((k, i) => gap.get(k)! < 18 || i < 8) : list)] };
}

interface Floor { foot: Footprint; live: Live; f: InteriorFloor; at?: XZ; npcs: Npc[]; keys: string[]; state: { spoilt: boolean } }
interface Kept extends Floor { look: Look; models: Map<string, Model>; since: number; outside: boolean; bytes: Bytes; own: Bytes; sized?: boolean }

export class Returns {
  private ctx: Ctx;
  private O: Owner;
  private budget: Budget;
  private limits: KeepLimits;
  private ledger: Ledger | null = null;
  private floors = new WeakMap<Built, Floor>();
  private kept: Kept | null = null;
  private going: 'floor' | 'out' | null = null;
  private wait = 0;
  private coming: string[] = [];
  private trip: { f: InteriorFloor; at?: XZ } | null = null;
  readonly stats = { kept: 0, reused: 0, evicted: 0, refused: 0, mb: 0 };

  constructor(ctx: Ctx, svc: object, budget: Budget = memcap, limits?: KeepLimits) {
    this.ctx = ctx; this.O = svc as Owner; this.budget = budget;
    this.limits = limits ?? KEEP[ctx.config.quality] ?? KEEP.medium;
    const beyond = this.O.beyond, pass = beyond.passing.bind(beyond);
    beyond.passing = (unload) => this.during('floor', () => pass(unload));
    beyond.back = { has: (R, f, at) => !!this.find(R, f, at) };
    const warm = this.O.warm.bind(this.O);
    this.O.warm = (id, via) => { const k = this.kept; if (!(k?.outside && k.live.R.b.id === id && this.O.floorBehind(k.live.R, via ?? k.live.R.ents[0]) === k.f)) warm(id, via); };
    this.hook();
    budget.hold({ name: 'interiors.kept', tiers: ['idle'], held: () => this.held(), evict: (_t, _w, pool) => this.evict(pool) });
  }

  private get on() { return this.budget.active && !this.ctx.config.capture; }
  private get room() { return this.on && !this.budget.tight() && !this.O.memory?.lull.short; }
  private get crossing() { const O = this.O; return O.transit > 0 || O.fading || O.moving; }

  private fits(R: Ready) {
    const O = this.O, id = R.b.id;
    if (R.units.length || O.homesIn.has(id) || O.editors.has(id) || O.heroes.has(id)) return false;
    for (const r of O.requests.values()) if (r.buildingId === id) return false;
    return true;
  }
  private during<T>(how: 'floor' | 'out', fn: () => T): T { this.going = how; try { return fn(); } finally { this.going = null; } }

  private hook() {
    const O = this.O, load = O.load.bind(O), leave = O.leave.bind(O), unload = O.unload.bind(O);
    const wire = O.wire.bind(O), populate = O.populate.bind(O), update = O.update.bind(O);
    O.load = async (R, f, at, prev, door) => {
      const kept = this.take(R, f, at, prev, door);
      if (kept) return kept;
      const trip = (this.trip = this.on && this.fits(R) ? { f, at } : null);
      if (trip) { this.ledger ??= new Ledger(this.ctx.physics); expectEffects(true); }
      try { return await load(R, f, at, prev, door); } finally { if (trip) { this.trip = null; expectEffects(false); } this.done?.(); }
    };
    O.leave = (via, retraced) => { this.leaving = true; return leave(via, retraced).finally(() => { this.leaving = false; }); };
    O.unload = () => {
      if (this.leaving && !this.going) { this.leaving = false; this.going = 'out'; }
      let parked = false;
      try { parked = this.park(); } finally { this.going = null; }
      if (!parked) unload();
    };
    O.wire = (live) => { this.wiring(live); wire(live); };
    O.populate = (live, npcs) => { const F = this.floors.get(live.built); if (F) F.npcs = npcs; populate(live, npcs); };
    O.update = (dt) => { this.update(dt); update(dt); };
    this.ctx.events.on('player:teleport', () => { const k = this.kept; if (k?.outside && !this.crossing) this.check(k); });
    this.ctx.scene.addEventListener('childadded', ({ child }) => { if (this.trip && child.userData.light && child.name.startsWith('interior:')) this.shown(); });
  }
  private leaving = false;
  private odd = false;

  private shown() {
    const scene = this.ctx.scene, extra = (e: { child: THREE.Object3D }) => { if (e.child.name !== 'custom') this.odd = true; };
    this.odd = false;
    scene.addEventListener('childadded', extra);
    this.done = () => { scene.removeEventListener('childadded', extra); this.done = null; };
    queueMicrotask(() => this.done?.());
  }
  private done: (() => void) | null = null;

  private wiring(live: Live) {
    const trip = this.trip, watched = !!this.done;
    this.done?.();
    if (!trip || !watched || !this.ledger) return;
    const b = live.built, { f, at } = trip, foot = new Footprint(this.ledger);
    foot.gather(live.R.L.buildingId);
    if (this.odd || f.under?.length || live.homes.length || spotsOf(live.plan).length) return;
    const keys = [...new Set([...live.kit, ...live.plan.items.flatMap((i) => i.model ?? [])])], state = { spoilt: false };
    const again = b.rebuildFurniture;
    b.rebuildFurniture = () => { state.spoilt = true; again(); };
    this.floors.set(b, { foot, live, f, at, npcs: [], keys, state });
  }

  private find(R: Ready, f: InteriorFloor, at?: XZ) {
    const k = this.kept;
    return k && k.live.R === R && k.f === f && serves(k.at, at) && this.whole(k) ? k : null;
  }
  private whole(k: Kept) {
    const lib = this.O.lib;
    for (const [key, m] of k.models) if (lib.models.get(key) !== m) return false;
    return !k.keys.some((key) => lib.broken.has(key));
  }

  private park(): boolean {
    const O = this.O, l = O.live, how = this.going;
    this.going = null;
    const F = l && how ? this.floors.get(l.built) : undefined;
    if (!l || !F || !O.inside) return false;
    const pushes = l.built.group.userData.pushes as Pushes | null | undefined;
    if (F.state.spoilt || pushes?.moved || !this.room || !this.fits(l.R)) { this.stats.refused++; return false; }
    this.drop();
    const lib = O.lib, models = new Map<string, Model>();
    for (const key of F.keys) { const m = lib.models.get(key); if (m) models.set(key, m); }
    const outside = how === 'out';
    if (outside) O.beyond.clear();
    this.ctx.events.emit('interior:unload', { ...O.inside, floor: l.info });
    for (const off of l.off) off();
    l.off = [];
    const look = lookOf(O.surf, l.built.group);
    F.foot.lift();
    l.built.group.removeFromParent();
    stow(O.surf, look);
    O.live = null; O.floor = null;
    for (const d of drawsOf(l.built.group)) {
      for (const s of d.sets) for (let i = 0; i < s.m.lods.length - 1; i++) if (s.lods[i]) d.forget(s, i);
      d.version = -1;
    }
    this.pin(models.keys());
    const k: Kept = { ...F, look, live: l, models, since: this.ctx.time, outside, bytes: { cpu: 0, gpu: 0 }, own: { cpu: 0, gpu: 0 } };
    this.kept = k;
    this.stats.kept++;
    this.weigh(k);
    if (outside) this.limit(k);
    return true;
  }

  private weigh(k: Kept) {
    const r = this.ctx.renderer, t = new Tally(r), L = k.look;
    k.live.built.group.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (m.isInstancedMesh) t.attribute(m.instanceMatrix);
      else if (m.geometry && m.parent?.parent?.name !== 'bath-door') t.geometry(m.geometry);
    });
    t.texture(k.live.atlas.tex).texture(L.light).texture(L.light.userData.gain).texture(L.light.userData.glow);
    for (const f of L.faces) t.texture(f);
    for (const w of L.weaves.values()) t.texture(w);
    for (const v of Object.values(k.live.plan)) if (ArrayBuffer.isView(v)) t.array(v);
    k.own = { cpu: t.cpu + k.foot.size * SOLID, gpu: t.gpu };
    const all = new Tally(r), shared = k.outside ? null : new Set(this.O.lib.own(false));
    for (const m of k.models.values()) if (!shared?.has(m)) for (const p of m.lods[m.lods.length - 1].parts) all.geometry(p.geo).material(p.mat);
    k.bytes = { cpu: k.own.cpu + all.cpu, gpu: k.own.gpu + all.gpu };
  }

  private limit(k: Kept) {
    const n = k.bytes.cpu + k.bytes.gpu;
    this.stats.mb = Math.round(n / 1048576);
    if (n > this.limits.bytes) { this.stats.refused++; this.drop(); }
  }

  private held(): Bytes { return this.kept?.own ?? { cpu: 0, gpu: 0 }; }
  private evict(pool: Pool) {
    const k = this.kept;
    if (!k || this.crossing) return 0;
    const n = k.own[pool];
    this.stats.evicted++;
    this.O.memory?.lull.taken();
    this.drop();
    return n;
  }

  private pin(keys: Iterable<string>) { this.O.lib.spare.pin([...this.coming, ...keys]); }

  drop() {
    const k = this.kept;
    if (!k) return;
    this.kept = null; this.stats.mb = 0;
    k.live.built.dispose(); k.live.atlas.dispose(); discard(k.look);
    this.pin([]);
  }

  private take(R: Ready, f: InteriorFloor, at?: XZ, prev?: Live, door?: Entrance): Promise<Live> | null {
    const k = this.kept;
    if (!k) return null;
    if (this.ctx.time - k.since > (k.outside ? this.limits.outside : this.limits.inside)) { this.drop(); return null; }
    if (this.find(R, f, at) !== k || this.O.resuming || (at && !prev)) {
      if (k.live.R !== R || k.f === f || !this.whole(k)) this.drop();
      return null;
    }
    return this.stand(k, at, prev, door);
  }

  private async stand(k: Kept, at: XZ | undefined, prev: Live | undefined, door: Entrance | undefined): Promise<Live> {
    const O = this.O, ctx = this.ctx, lib = O.lib, was = k.live, { plan, R } = was;
    this.kept = null; this.stats.mb = 0;
    this.coming = [...k.models.keys()];
    try {
      if (O.ahead) { O.ahead.drop = true; O.ahead = null; }
      const ahead = O as { fore?: { stop(): void }; approach?: { used(): void } };
      ahead.fore?.stop(); ahead.approach?.used();
      void O.beyond.take(R, k.f, at, prev)?.catch(() => {});
      if (prev) O.beyond.passing(() => O.unload());
      O.left = null;
      void lib.readable(plan.items);
      const { all, first } = order(plan, was.kit, at, door);
      await waits('models', lib.use(all, first));
      await lib.readable(plan.items);
    } catch (e) { this.coming = []; this.drop(); this.kept = k; this.drop(); throw e; }
    this.coming = []; this.pin((this.kept as Kept | null)?.models.keys() ?? []);
    restore(O.surf, k.look, was.atlas.tex, plan);
    lib.version++;
    k.foot.stand();
    forgetVisit(plan);
    ctx.scene.add(was.built.group);
    const group = was.info.group;
    group.clear();
    for (const r of was.info.rooms) { r.group.clear(); group.add(r.group); }
    ctx.scene.add(group);
    const info: Live['info'] = { ...was.info, survey: undefined };
    const live: Live = { ...was, info, off: [() => group.removeFromParent()], room: -1 };
    this.floors.set(was.built, { foot: k.foot, live, f: k.f, at: k.at, npcs: k.npcs, keys: k.keys, state: k.state });
    O.wire(live);
    void lib.settled.then(() => { if (O.live === live && lib.broken.size && plan.items.some((q) => q.model && lib.broken.has(q.model))) live.built.rebuildFurniture(); });
    const crowd = live.off.length;
    O.populate(live, k.npcs);
    info.survey = surveyOf(plan, R.L, k.npcs, was.ways.filter((w) => !w.exit).map((w) => w.spot), live.off.slice(crowd), ctx.assets?.entries);
    O.walled.unlist(plan, info);
    this.stats.reused++;
    return live;
  }

  private update(dt: number) {
    const k = this.kept;
    if (!k || (this.wait -= dt) > 0) return;
    this.wait = EVERY;
    if (this.crossing) return;
    this.check(k);
  }

  private check(k: Kept) {
    const O = this.O, id = k.live.R.b.id, age = this.ctx.time - k.since;
    if (!this.whole(k) || this.budget.tight()) { this.drop(); return; }
    if (O.live) {
      if (O.live.R !== k.live.R || age > this.limits.inside) this.drop();
      else if (!k.sized) { k.sized = true; this.weigh(k); this.limit(k); }
      return;
    }
    if (O.inside || age > this.limits.outside) { this.drop(); return; }
    const p = this.ctx.services.player.position;
    if (!k.live.R.ents.some((e) => Math.hypot(e.at[0] - p.x, e.at[1] - p.z) < this.limits.far) && ![...O.shown.keys()].some((t) => O.site.same(t.b.id, id) && Math.hypot(t.at.x - p.x, t.at.z - p.z) < this.limits.far)) this.drop();
  }
}

export const keepReturns = (ctx: Ctx, svc: Interiors) => ((svc as unknown as { again?: Returns }).again = new Returns(ctx, svc));
