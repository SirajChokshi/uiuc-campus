
import type * as THREE from 'three/webgpu';
import { waitsForHall } from '../../../core/hillclimb/walkin-ahead-hold.ts';
import { memcap, type Budget, type Bytes, type Pool } from '../../../core/memcap/index.ts';
import { motionOf } from '../../../core/preload-approach.ts';
import { tripTo } from '../../../core/seamless/tripcalm.ts';
import type { Ctx } from '../../../core/types.ts';
import { Lull, costOf, makeRoom } from '../../interiors/memcap/room.ts';
import { Kept, Tally } from '../../interiors/memcap/weigh.ts';
import type { Estate } from '../estate.ts';
import { swapsOf } from '../homes-entry/swap.ts';
import { HEADING } from '../preload.ts';
import { nearHomeStats } from '../seamless/near-homes.ts';
import { freeFarther, roomIn } from '../seamless/near-homes-room.ts';

type Open = { lods: Estate['lods']; shown: Estate['shown']; want: Estate['want']; trip: Estate['trip']; hold: Estate['hold']; ahead: Estate['ahead']; plan: Estate['plan']; evict: Estate['evict']; away: Estate['away']; } & Pick<Estate, 'here' | 'spec' | 'dressing'>;

export const MARGIN = 20;
const BACK = 0.8;
const GRACE = 8;
const COST = { cpu: 1, gpu: 2.2, tri: 50 };

export interface Keeper {
  homes: readonly Estate[];
  busy(): boolean;
  vacate(e: Estate): void;
}

const keepers = new WeakMap<object, HomeMemory>();
const refused = new WeakMap<object, number>();
interface Guard { pending: number; until: number; lull: Lull | null }
const guards = new WeakMap<object, Guard>();
const guard = (e: object): Guard => { let g = guards.get(e); if (!g) guards.set(e, (g = { pending: 0, until: -Infinity, lull: null })); return g; };

export function preparing<T>(ctx: Ctx, e: Estate, start: () => Promise<T>): Promise<T> {
  const g = guard(e);
  g.pending++;
  const p = start();
  const end = () => { g.pending--; g.until = ctx.time + GRACE; };
  p.then(end, end);
  return p;
}

export function roomFor(ctx: Ctx, e: Estate): () => void {
  const o = e as unknown as Open;
  if (!memcap.active || !(guard(e).pending || o.ahead.trips || o.ahead.owed)) return () => {};
  const need = needOf(ctx, e);
  if (o.ahead.owed) keepers.get(ctx)?.makeRoom(e, o.away(ctx.services.player.position.x, ctx.services.player.position.z), need);
  return makeRoom(need);
}

function needOf(ctx: Ctx, e: Estate): Bytes {
  const k = ctx.config.quality === 'ultra' ? 1 : ctx.config.quality === 'high' ? 0.6 : 0.2, c = costOf(e.entry, COST);
  return { cpu: c.cpu * k, gpu: c.gpu * k };
}

const elsewhere = (ctx: Ctx, e: Estate) => { const id = ctx.services?.interiors?.inside?.building?.id; return !!id && id !== e.b.id; };

export function mayPreload(ctx: Ctx, e: Estate, d: number) {
  if (guards.get(e)?.lull?.on || waitsForHall(ctx, d)) return false;
  return d < (HEADING.around ?? 0) || !elsewhere(ctx, e);
}

function weigh(r: unknown, o: THREE.Object3D, extra: readonly THREE.Texture[] = []): Bytes {
  const t = new Tally(r).object(o);
  for (const x of extra) t.texture(x);
  return t;
}

export class HomeMemory {
  private ctx: Ctx;
  private K: Keeper;
  private kept = new WeakMap<object, Kept>();
  private off: () => void;

  constructor(ctx: Ctx, K: Keeper, budget: Budget = memcap, clock?: () => number) {
    this.ctx = ctx; this.K = K;
    keepers.set(ctx, this);
    for (const e of K.homes) guard(e).lull = new Lull(budget, clock);
    this.off = budget.hold({ name: 'homes.models', tiers: ['idle'], held: () => this.held(), evict: (_t, want, pool) => this.evict(want, pool) });
  }
  dispose() { this.off(); if (keepers.get(this.ctx) === this) keepers.delete(this.ctx); for (const e of this.K.homes) guard(e).lull = null; }

  makeRoom(e: Estate, d: number, need: Bytes) {
    const enough = () => roomIn(memcap, need), p = this.ctx.services.player?.position;
    if (enough()) return true;
    if (!p || this.K.busy()) return false;
    freeFarther(this.K.homes as unknown as readonly (Open & Estate)[], e as unknown as Open & Estate, p.x, p.z, d, (h) => this.idle(h, 0), (h) => {
      guard(h).lull?.taken();
      this.K.vacate(h);
    }, enough);
    return enough();
  }

  freePassed(e: Estate) {
    const o = e as unknown as Open, l = o.lods[0], p = this.ctx.services.player?.position, g = guard(e);
    if (!p || o.lods.length < 2 || !l.obj || l.obj === o.shown || o.here || o.trip || o.ahead.trips || o.ahead.coming || g.pending || this.ctx.time < o.hold || this.ctx.time < g.until || this.K.busy()) return;
    if (o.away(p.x, p.z) < l.max || swapsOf(this.ctx)?.holds(l.obj)) return;
    this.K.vacate(e);
    o.evict(0);
    if (!l.obj) nearHomeStats.passed++;
  }

  private size(e: Open, i: number): Bytes {
    const o = e.lods[i].obj!;
    let k = this.kept.get(o);
    if (!k) this.kept.set(o, (k = new Kept(5000)));
    return k.get(o, () => weigh(this.ctx.renderer, o, i === 0 ? e.dressing?.textures() : undefined));
  }
  private held(): Bytes {
    const s = { cpu: 0, gpu: 0 };
    for (const e of this.K.homes as unknown as readonly Open[]) for (let i = 0; i < e.lods.length - 1; i++) if (e.lods[i].obj) { const b = this.size(e, i); s.cpu += b.cpu; s.gpu += b.gpu; }
    return s;
  }

  idle(home: Estate, i: number): boolean {
    const e = home as unknown as Open, l = e.lods[i], ctx = this.ctx, p = ctx.services.player?.position, g = guard(e);
    if (!p || !l?.obj || i >= e.lods.length - 1 || l.obj === e.shown || (e.want >= 0 && i >= e.want)) return false;
    if (e.here || e.trip || e.ahead.trips || g.pending || ctx.time < e.hold || ctx.time < g.until) return false;
    if (this.K.busy() && !this.leftBehind(e, l.max)) return false;
    if (i > 0 && i === e.plan.ahead) return false;
    if (swapsOf(ctx)?.holds(l.obj)) return false;
    const d = e.away(p.x, p.z);
    if (d < l.max + MARGIN) return false;
    const [x, , z] = e.spec.origin, m = motionOf(ctx, ctx.services.player, ctx.time);
    return !(d < l.max + HEADING.far && m.closing(x, z) > BACK);
  }

  private leftBehind(e: Open, max: number) {
    const t = tripTo();
    return !!t && e.away(t.x, t.z) > max + 80 && this.K.homes.some((h) => h.here && (h as unknown as Open).away(t.x, t.z) < 30);
  }

  private evict(want: number, pool: Pool) {
    const p = this.ctx.services.player?.position;
    if (!p) return 0;
    const list: { e: Open; i: number; d: number }[] = [];
    for (const e of this.K.homes as unknown as readonly Open[]) for (let i = 0; i < e.lods.length - 1; i++) if (this.idle(e as unknown as Estate, i)) list.push({ e, i, d: e.away(p.x, p.z) });
    list.sort((a, b) => b.d - a.d);
    let got = 0;
    for (const { e, i } of list) {
      if (got >= want) break;
      this.kept.get(e.lods[i].obj!)?.drop();
      const n = this.size(e, i)[pool];
      if (n <= 0) continue;
      if (i === 0) { guard(e).lull?.taken(); this.K.vacate(e as unknown as Estate); }
      e.evict(i);
      if (!e.lods[i].obj) got += n;
    }
    return got;
  }
}

export function owedPreload(ctx: Ctx, e: Estate, d: number) {
  const o = e as unknown as Open, reach = d < o.lods[0].max;
  if (!o.ahead.owed || (!reach && guards.get(e)?.lull?.on)) return false;
  if (d >= (HEADING.around ?? 0) && elsewhere(ctx, e)) return false;
  if (!reach && ctx.time < (refused.get(e) ?? -Infinity)) return false;
  const K = keepers.get(ctx), need = needOf(ctx, e);
  const room = K ? K.makeRoom(e, d, need) : roomIn(memcap, need);
  if (!room && !reach) { refused.set(e, ctx.time + 1); nearHomeStats.refused++; return false; }
  nearHomeStats.owed++;
  return true;
}

export function drivePreload(ctx: Ctx, e: Estate, d: number) {
  if (!memcap.active) return false;
  if (mayPreload(ctx, e, d) && roomIn(memcap, needOf(ctx, e))) return true;
  nearHomeStats.driveRefused++;
  return false;
}

export function freePassed(ctx: Ctx, e: Estate) {
  keepers.get(ctx)?.freePassed(e);
}
