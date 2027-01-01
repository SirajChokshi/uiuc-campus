
import type * as THREE from 'three/webgpu';
import { memcap, type Budget, type Bytes, type Pool, type Tier } from '../../../core/memcap/index.ts';
import type { Ctx } from '../../../core/types.ts';
import { preparedBytes } from '../gen/wayfinding.ts';
import type { Hero, Load } from '../hero.ts';
import type { Interiors } from '../index.ts';
import type { Model } from '../library.ts';
import type { Plan } from '../plan.ts';
import { floorCost, heroCost } from './cost.ts';
import { Lull, makeRoom } from './room.ts';
import { Kept, Tally } from './weigh.ts';

type Open = { site: Interiors['site']; live: Interiors['live']; heroes: Interiors['heroes']; hero: Interiors['hero']; transit: Interiors['transit']; moving: Interiors['moving']; fading: Interiors['fading']; resuming: Interiors['resuming']; lib: Interiors['lib']; ahead: Interiors['ahead']; beyond: Interiors['beyond']; left: Interiors['left']; shown: Interiors['shown']; walked: Interiors['walked']; } & Pick<Interiors, 'inside'>;

const REACH = 12;
const EVERY = 1;

interface Item { bytes: Bytes; rank: number; free(): void }

const sum = (list: Iterable<Bytes>): Bytes => { const s = { cpu: 0, gpu: 0 }; for (const b of list) { s.cpu += b.cpu; s.gpu += b.gpu; } return s; };

export function shed(items: Item[], want: number, pool: Pool): number {
  let got = 0;
  for (const it of items.filter((q) => q.bytes[pool] > 0).sort((a, b) => a.rank - b.rank)) {
    if (got >= want) break;
    it.free();
    got += it.bytes[pool];
  }
  return got;
}

function weighLoad(t: Tally, l: Load) {
  t.object(l.group);
  for (const w of l.walls ?? []) t.object(w);
  t.array(l.v).array(l.i);
  const rig = (l.light as { rig?: { field?: THREE.Texture } } | null)?.rig;
  t.texture(rig?.field);
  return t;
}
function weighHero(r: unknown, l: Load): Bytes {
  const t = new Tally(r);
  if (l.parts) for (const w of l.parts.walls) t.object(w);
  return weighLoad(t, l);
}
function weighModels(r: unknown, models: readonly Model[]): Bytes {
  const t = new Tally(r);
  for (const m of models) for (const l of m.lods) for (const p of l.parts) t.geometry(p.geo).material(p.mat);
  return t;
}
function weighPlan(p: Plan): number {
  const t = new Tally();
  for (const v of Object.values(p)) if (ArrayBuffer.isView(v)) t.array(v);
  return t.cpu + preparedBytes(p);
}

export class IndoorMemory {
  readonly lull: Lull;
  private ctx: Ctx;
  private budget: Budget;
  private I: Open;
  private off: (() => void)[] = [];
  private heroes = new WeakMap<object, Kept>();
  private held = new Kept(2000);
  private spare = new Kept(2000);
  private plans = new WeakMap<object, number>();
  private wait = 0;
  holder: (() => 'held' | 'entering' | null) | null = null;

  constructor(ctx: Ctx, svc: Interiors, budget: Budget = memcap, clock?: () => number) {
    this.ctx = ctx; this.budget = budget; this.I = svc as unknown as Open;
    this.lull = new Lull(budget, clock);
    const hold = () => this.lull.on, I = this.I;
    I.lib.spare.hold = hold; I.beyond.hold = hold;
    this.off.push(
      budget.hold({ name: 'interiors.authored', tiers: ['idle'], held: () => this.authoredHeld(), evict: (_t, want, pool) => this.evictAuthored(want, pool) }),
      budget.hold({ name: 'interiors.furniture', tiers: ['spare', 'idle'], held: () => sum([this.heldNow(), this.spareNow()]), evict: (t, want, pool) => this.evictFurniture(t, want, pool) }),
    );
  }

  dispose() { for (const f of this.off.splice(0)) f(); }

  private get crossing() { const I = this.I; return I.transit > 0 || I.fading || I.moving || !!I.resuming; }

  private weigh(h: Hero): Bytes | null {
    const l = h.loaded;
    if (!l) return null;
    let k = this.heroes.get(l);
    if (!k) this.heroes.set(l, (k = new Kept(5000)));
    return k.get(l, () => weighHero(this.ctx.renderer, l));
  }
  private costs = new WeakMap<Hero, Bytes>();
  private coming(h: Hero): Bytes {
    let c = this.costs.get(h);
    if (!c) { const e = this.ctx.assets?.get?.(h.spec.id); this.costs.set(h, (c = e ? heroCost(this.ctx, e, h.spec) : { cpu: 0, gpu: 0 })); }
    return c;
  }
  private authoredHeld() {
    const all: Bytes[] = [];
    for (const h of this.I.heroes.values()) if (h.loading) all.push(this.weigh(h) ?? this.coming(h));
    return sum(all);
  }
  private gap(h: Hero) {
    const p = this.ctx.services.player.position;
    let d = Infinity;
    for (const t of this.I.shown.keys()) if (this.I.heroes.at(t.b.id, t.e) === h) d = Math.min(d, Math.hypot(t.at.x - p.x, t.at.z - p.z));
    return d;
  }
  private wanted(h: Hero) {
    const I = this.I, v = this.ctx.services.player?.vehicle, p = this.ctx.services.player.position;
    if (I.inside || (v && Math.abs(v.speed) > 3)) return false;
    for (const t of I.shown.keys()) if (Math.hypot(t.at.x - p.x, t.at.z - p.z) < REACH && I.heroes.at(t.b.id, t.e) === h && I.site.warms(h.spec, t, I.left)) return true;
    return false;
  }
  mayPreload(h: Hero) { return h.loading || !this.lull.short; }

  private evictAuthored(want: number, pool: Pool) {
    const I = this.I, items: Item[] = [];
    for (const h of I.heroes.values()) {
      if (!h.loading) continue;
      if (h === I.hero || h.needed || h.here || (this.crossing && !this.elsewhere(h))) continue;
      if (I.inside?.building.id === h.spec.b.id) continue;
      const near = this.wanted(h), d = Math.min(this.gap(h), 1e4);
      items.push({ bytes: this.weigh(h) ?? this.coming(h), rank: (near ? 1e5 : 0) - d, free: () => { if (near) this.lull.taken(); h.release(); } });
    }
    return shed(items, want, pool);
  }
  private elsewhere(h: Hero | null) {
    if (this.claiming) return !!h;
    for (const o of this.I.heroes.values()) if (o.needed && o.loading && o !== this.I.hero) return !h || o.spec.b.id !== h.spec.b.id;
    return false;
  }

  private heldNow() { const lib = this.I.lib; return this.held.get(lib.models.size * 4096 + (lib.version & 4095), () => weighModels(this.ctx.renderer, lib.own(false))); }
  private spareNow(): Bytes {
    const I = this.I, lib = I.lib, b = this.spare.get(lib.models.size * 4096 + lib.spare.size, () => weighModels(this.ctx.renderer, lib.own(true)));
    let plans = 0;
    for (const j of I.beyond.pending) plans += this.planOf(j);
    return { cpu: b.cpu + plans, gpu: b.gpu };
  }
  private planOf(j: { p: Promise<{ plan: Plan }>; keys?: string[] }) {
    let n = this.plans.get(j);
    if (n === undefined && j.keys) {
      this.plans.set(j, (n = 0));
      void j.p.then((st) => this.plans.set(j, weighPlan(st.plan)), () => {});
    }
    return n ?? 0;
  }
  get mayWarm() { return !this.lull.on; }

  private evictFurniture(tier: Tier, want: number, pool: Pool) {
    const I = this.I, lib = I.lib;
    if (tier === 'spare') {
      if (this.crossing) return 0;
      this.spare.drop();
      const n = this.spareNow()[pool];
      if (n <= 0) return 0;
      this.lull.taken();
      I.beyond.shed(); lib.dropSpare(); this.spare.drop();
      return n;
    }
    if (I.live || (this.crossing && !this.elsewhere(null)) || this.holder?.() === 'entering') return 0;
    this.held.drop();
    const n = this.heldNow()[pool];
    if (n <= 0) return 0;
    this.lull.taken();
    void lib.use([]);
    this.held.drop();
    return n;
  }

  private claiming = false;
  claim(keys: Iterable<string | undefined>): () => void {
    const lib = this.I.lib, missing = new Set<string>();
    for (const k of keys) if (k && !lib.models.has(k)) missing.add(k);
    this.claiming = true;
    try { return makeRoom(floorCost(missing.size, this.ctx.config.quality), this.budget); } finally { this.claiming = false; }
  }

  update(dt: number) {
    if ((this.wait -= dt) > 0) return;
    this.wait = EVERY;
    const I = this.I;
    if (this.crossing) return;
    if (!I.live && I.walked && I.ahead) { I.ahead.drop = true; I.ahead = null; }
    if (!I.live && !I.ahead && !this.holder?.() && I.lib.models.size && I.lib.own(false).length) void I.lib.use([]);
  }
}

export const holdInteriors = (ctx: Ctx, svc: Interiors) => new IndoorMemory(ctx, svc);
