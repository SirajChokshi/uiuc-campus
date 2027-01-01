import type { Mesh } from 'three';
import { yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { Actor } from '../../pedestrians/api.ts';
import { keptBorrow } from '../peaceful-borrow-keep/keep.ts';
import { fuelStations } from '../../world/fuel/host.ts';
import { place, type Island, type Station } from '../../world/fuel/plan.ts';
import type { VehicleKind } from '../api.ts';
import { driverOf, noteWalker, onFoot } from '../occupant.ts';
import { frame, spot } from '../roadlife/state.ts';
import type { Spec } from '../specs.ts';
import { deckOf, fillerOf, hoseFor, Hoses, offHose, offSolid, onIsland, type Deck, type Filled, type Ground, type Hose } from './fuel-hose.ts';
import { Errands, hoseBlocks, WATCH, type Block, type Errand } from './fuel-walk.ts';

export interface Fuelling extends Filled {
  readonly id: number; readonly kind: VehicleKind; readonly position: V3;
  spec: Spec;
  yaw: number; speed: number; health: number; driver: string; alive: boolean; spot: string | null; sheltered?: boolean;
}
export type Loss = 'taken' | 'struck' | 'scared';
export type Adopt<C> = (car: C, a: Actor, why: Loss, line?: string) => () => void;

export interface Stance { at: V3; filler: V3; yaw: number; hose: Hose | null }

export const REACH: Record<Quality, number> = { low: 70, medium: 85, high: 100, ultra: 105 };
const SLACK = 10, EVERY = 0.4;
export const OFF_CAR = 0.42, OFF_ISLAND = 0.3;
const BESIDE = 0.55;
export const OFF_HOSE = 0.45, OFF_FITTING = 0.4;

const ROBBED = ['Hey! I\'m still filling that up!', 'I just paid for that gas!', 'Come on, the nozzle was still in!', 'That\'s a full tank you\'re taking!'];

const PUMP_SPOT = /^fuel:(.+):p(\d+)\.(-?1)$/;
export function pumpSpot(id: string | null): { station: string; island: number; side: number } | null {
  const m = id ? PUMP_SPOT.exec(id) : null;
  return m && { station: m[1], island: Number(m[2]), side: Number(m[3]) };
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export function stanceAt(car: Filled, island: Island, side: number, deck: Deck = deckOf(island), ground?: Ground): Stance | null {
  const { w, l } = car.spec, hw = w / 2;
  const [px, pz] = place(island, side * island.hw, 0), [across] = frame(car, px, pz), flank = Math.sign(across);
  const room = Math.abs(across) - hw;
  if (!flank || room < OFF_CAR + OFF_ISLAND - 0.05) return null;
  const f = fillerOf(car), fz = f.z, hose = hoseFor(car, deck, side, flank, ground);
  const filler = hose?.filler ?? spot(car, flank * f.x, f.y, fz);
  const away = hose && frame(car, hose.path[0].x, hose.path[0].z)[1] >= fz ? -1 : 1;
  const off = clamp(room - OFF_ISLAND, OFF_CAR, OFF_CAR + 0.1), limit = l / 2 + 0.5;
  const clear = (at: V3) => {
    if (hose && offHose(hose, at.x, at.z) < OFF_HOSE) return false;
    const [x, z] = onIsland(island, at.x, at.z);
    return deck.solids.every((q) => offSolid(q, x, z) >= (q.kind === 'kerb' ? OFF_ISLAND - 0.05 : OFF_FITTING));
  };
  const stand = (at: V3): Stance => ({ at, filler, yaw: yawFromDir(filler.x - at.x, filler.z - at.z), hose });
  for (const dir of [away, -away]) for (let d = BESIDE; d < 2.5; d += 0.1) {
    const sz = fz + dir * d;
    if (Math.abs(sz) > limit) break;
    for (const o of [off, OFF_CAR]) { const at = spot(car, flank * (hw + o), 0, sz); if (clear(at)) return stand(at); }
  }
  return null;
}

const WAITING: [Anim, number, number][] = [['hands_on_hips', 6, 12], ['idle', 5, 10], ['phone', 6, 12]];
const FIDGETS: Anim[] = ['check_watch', 'look_around'];

interface Customer<C extends Fuelling> {
  car: C; id: string; deck: Deck; side: number; a: Actor; stance: Stance; spec: C['spec']; mesh?: Mesh;
  home: { x: number; z: number }; t: number; pose?: Anim; hit: () => void; back: boolean; errand?: Errand; alarm?: number;
}
interface Site { s: Station; x: number; z: number; r: number; spots?: string[]; decks?: Deck[] }

export class FuelCustomers<C extends Fuelling> {
  private ctx: Ctx; private parked: ReadonlyMap<string, C>; private adopt: Adopt<C>;
  private sites: Site[]; private reach: number; private rng: () => number;
  private list: Customer<C>[] = [];
  private left = new Set<string>();
  private wait = 0;
  private hoses: Hoses | null;
  private errands: Errands<Customer<C>>;

  constructor(ctx: Ctx, parked: ReadonlyMap<string, C>, adopt: Adopt<C>) {
    this.ctx = ctx; this.parked = parked; this.adopt = adopt;
    this.reach = REACH[ctx.config.quality] ?? REACH.high;
    this.rng = ctx.rng('fuel-customers');
    this.hoses = ctx.scene ? new Hoses(ctx.scene) : null;
    this.errands = new Errands(ctx, ctx.rng('fuel-walk'));
    this.sites = (fuelStations(ctx.data) ?? []).filter((s) => s.islands.length).map((s) => {
      const x = s.islands.reduce((n, i) => n + i.at[0], 0) / s.islands.length, z = s.islands.reduce((n, i) => n + i.at[1], 0) / s.islands.length;
      return { s, x, z, r: Math.max(...s.islands.map((i) => Math.hypot(i.at[0] - x, i.at[1] - z) + i.hl + 4)) };
    });
  }

  get customers(): readonly { car: C; actor: Actor; stance: Stance; errand?: Errand }[] { return this.list.map((c) => ({ car: c.car, actor: c.a, stance: c.stance, errand: c.errand })); }

  update(dt: number) {
    if ((this.wait -= dt) <= 0) { this.wait = EVERY; this.scan(); }
    if (!this.list.length) return;
    this.errands.tick(dt);
    for (let i = this.list.length - 1; i >= 0; i--) this.tend(i, dt);
  }

  private get on() { const P = this.ctx.services.pedestrians; return !!P?.spawnActor && P.density > 0; }

  private scan() {
    const S = this.ctx.services, me = S.player?.position;
    if (!me || !this.sites.length) return;
    if (!this.on) { while (this.list.length) this.drop(this.list.length - 1); return; }
    for (const q of this.sites) {
      if (Math.abs(q.x - me.x) > this.reach + q.r || Math.abs(q.z - me.z) > this.reach + q.r || gap(q, me) > this.reach + q.r) continue;
      q.spots ??= q.s.islands.flatMap((_, i) => [-1, 1].map((side) => `fuel:${q.s.id}:p${i}.${side}`));
      for (const id of q.spots) {
        const car = this.parked.get(id);
        if (!car || this.left.has(id) || gap(car.position, me) > this.reach || !this.stands(car, id) || this.list.some((c) => c.id === id)) continue;
        const at = pumpSpot(id)!;
        q.decks ??= [];
        this.spawn(car, id, (q.decks[at.island] ??= deckOf(q.s.islands[at.island], q.s)), at.side);
      }
      if (q.s.store && this.list.length && gap(q, me) < WATCH && this.errands.due(q.s)) this.errands.offer(q.s,
        this.list.filter((c) => q.spots!.includes(c.id) && !c.back && (!c.a.state || c.a.state === 'idle') && gap(c.a.position, c.stance.at) < 0.5),
        (c) => c.stance.at, (c) => this.inWay(c));
    }
  }

  private inWay(c: Customer<C>): Block[] {
    return this.list.flatMap((o) => {
      const b = hoseBlocks(o.stance.hose);
      if (o !== c && !o.errand) b.push({ x: o.a.position.x, z: o.a.position.z, fx: 0, fz: 1, hw: 0.25, hl: 0.25 });
      return b;
    });
  }

  private stands(car: C, id: string) { return car.alive && car.spot === id && car.driver === 'none' && car.health > 0 && !car.sheltered; }

  private stance(car: C, deck: Deck, side: number) {
    const W = this.ctx.services.world, y = car.position.y;
    const ground = (x: number, z: number) => { const g = W?.groundY?.(x, z, y); return Number.isFinite(g) ? g! : y; };
    const stance = stanceAt(car, deck.island, side, deck, ground);
    if (stance) stance.at.y = ground(stance.at.x, stance.at.z);
    return stance;
  }
  private hang(c: Customer<C>) {
    this.hoses?.remove(c.mesh);
    c.mesh = c.stance.hose ? this.hoses?.add(c.stance.hose) : undefined;
  }

  private spawn(car: C, id: string, deck: Deck, side: number) {
    const S = this.ctx.services, stance = this.stance(car, deck, side);
    if (!stance) { this.left.add(id); return; }
    const look = driverOf(S.characters, car);
    const c = { car, id, deck, side, stance, spec: car.spec, home: { x: car.position.x, z: car.position.z }, t: 0, back: false } as Customer<C>;
    c.hit = () => { const i = this.list.indexOf(c); if (i >= 0) this.release(i, 'scared'); };
    const a = S.pedestrians.spawnActor!(stance.at, stance.yaw, { ...onFoot(look), anim: 'idle', indoor: false, greet: false, onHit: () => c.hit() });
    if (!a) return;
    noteWalker(S.characters, a, look);
    c.a = a;
    this.list.push(c);
    this.hang(c);
    this.settle(c);
  }

  private clip(anim: Anim): Anim { const C = this.ctx.services.characters; return !C?.clipInfo || C.clipInfo(anim) ? anim : 'idle'; }
  private pick<T>(list: T[]) { return list[Math.floor(this.rng() * list.length) % list.length]; }

  private settle(c: Customer<C>) {
    c.back = false;
    c.a.face(c.stance.filler);
    this.idle(c);
  }
  private idle(c: Customer<C>) {
    const fresh = WAITING.filter((w) => w[0] !== c.pose), other = fresh.filter((w) => !this.list.some((o) => o.pose === w[0]));
    const [anim, lo, hi] = this.pick(other.length ? other : fresh);
    c.pose = anim;
    c.a.play(this.clip(anim));
    c.t = lo + this.rng() * (hi - lo);
    return anim;
  }

  private tend(i: number, dt: number) {
    const c = this.list[i], { car, a } = c, me = this.ctx.services.player.position;
    if (a.state === 'removed') { this.take(i); return; }
    const e = c.errand, away = !!e && !e.inside && !e.unmoved;
    if (!car.alive || car.sheltered) { if (away && gap(a.position, me) < WATCH) this.wander(i); else this.drop(i); return; }
    if (keptBorrow(car)) { this.left.add(c.id); if (e?.inside) this.drop(i); else this.wander(i); return; }
    const loss = car.driver === 'player' ? 'taken' : car.spot !== c.id || car.driver !== 'none' || car.health <= 0 || gap(car.position, c.home) > 0.5 ? 'struck' : null;
    if (loss) {
      if (e?.inside) {
        if (gap(a.position, me) > this.reach) { this.left.add(c.id); this.drop(i); return; }
        if (c.alarm === undefined) { c.alarm = 2; this.hoses?.remove(c.mesh); c.mesh = undefined; }
        if ((c.alarm -= dt) > 0) return;
      }
      this.release(i, loss); return;
    }
    if (c.alarm !== undefined) { this.release(i, 'struck'); return; }
    if (gap(car.position, me) > this.reach + SLACK) { this.drop(i); return; }
    if (car.spec !== c.spec) {
      const next = this.stance(car, c.deck, c.side);
      c.spec = car.spec;
      if (!next) { this.drop(i); return; }
      c.stance = next; this.hang(c);
      if (e) e.home = { x: next.at.x, z: next.at.z }; else a.face(next.filler);
    }
    if (e) {
      const end = e.update(dt);
      if (end === 'home') { this.errands.end(c, e.visited); this.settle(c); }
      else if (end === 'lost') { this.left.add(c.id); if (e.inside) this.drop(i); else this.wander(i); }
      return;
    }
    if ((c.t -= dt) > 0) return;
    if (c.back) { if (a.state === 'walk') { c.t = 0.5; return; } this.settle(c); return; }
    if (a.state && a.state !== 'idle') { c.t = 1; return; }
    if (gap(a.position, c.stance.at) > 0.5) {
      c.back = true; c.t = 0.5;
      void a.walkTo(c.stance.at, { speed: 1.4, within: 0.3 });
      return;
    }
    if (this.idle(c) === 'idle') { const f = this.clip(this.pick(FIDGETS)); if (f !== 'idle') a.play(f); }
  }

  private take(i: number) { const [c] = this.list.splice(i, 1); this.hoses?.remove(c.mesh); if (c.errand) this.errands.end(c); return c; }
  private wander(i: number) { const { a } = this.take(i); if (a.dismiss) void a.dismiss(); else a.remove(); }
  private drop(i: number) { this.take(i).a.remove(); }

  private release(i: number, why: Loss) {
    const c = this.take(i);
    this.left.add(c.id);
    c.hit = this.adopt(c.car, c.a, why, why === 'taken' ? this.pick(ROBBED) : undefined);
  }
}
