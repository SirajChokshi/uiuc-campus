
import type { Ctx } from '../../../../core/types.ts';
import { giveRolled, rolledOf, withRolled } from '../../drive-rollover/saved.ts';
import type { Vehicle } from '../../api.ts';
import type { DentBook, Dents } from '../../dents.ts';
import type { Car } from '../../vehicle.ts';
import { PARTS, type Blow } from '../api.ts';
import type { Slice, Wreck } from '../state.ts';
import { Autosave } from './autosave.ts';
import { hostKeeper, type Keeper, type SavedDamage } from './saved.ts';
import { TopUps } from './topup.ts';

export interface Works {
  ctx: Ctx;
  book: DentBook;
  slices: readonly Slice[];
  of(v: Car, d: Dents): Wreck;
  mend(d: Dents): void;
  hush(on: boolean): void;
}

interface Seeded { seed: number; look: number; health: number }

const LISTS = ['lamps', 'wheels', 'tyres', 'glass'] as const;
const NEAR = 0.01;
const LONG_AGO = 600;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const out = (a: ArrayLike<number>) => Array.from(a, r3);
const some = (a: ArrayLike<number>) => { for (let i = 0; i < a.length; i++) if (a[i] > 0) return true; return false; };
const pin = (to: Float32Array, from: number[]) => {
  let moved = false;
  for (let i = 0; i < to.length; i++) { if (Math.abs(to[i] - from[i]) > NEAR) moved = true; to[i] = from[i]; }
  return moved;
};
const usable = (v: Vehicle): v is Car => !!(v as Car)?.spec && !(v as Car).spec.two;

export const restoring = (w: Wreck) => w.own.restoring === true;

export class Kept implements Keeper {
  private k: Works;
  private live = new Map<Wreck, { model: Car['model']; spec: Car['spec'] }>();
  private left = new WeakMap<Car, SavedDamage | undefined>();

  private topUps: TopUps;
  private autosave: Autosave;

  constructor(k: Works) {
    this.k = k; hostKeeper(this);
    const topUps = (this.topUps = new TopUps(k.ctx));
    if (k.book.watch) k.book.watch.holds = (d) => topUps.holds(d);
    k.ctx.events.on('vehicle:repaired', (e) => { if (e.health < 99.5 && usable(e.vehicle)) topUps.mend(() => { k.book.get(e.vehicle as Car); }); });
    this.autosave = new Autosave(k.ctx, (v) => (usable(v) ? this.record(v) : null));
  }

  opened(w: Wreck) { this.live.set(w, { model: w.car.model, spec: w.car.spec }); this.autosave.watch(w.car); return w; }

  frame() {
    if (!this.live.size) return;
    for (const [w, on] of this.live) {
      const v = w.car, d = w.dents;
      if (d.wreck === w && d.owed(v.health) < 0) this.k.book.get(v);
      if (d.wreck !== w) { this.live.delete(w); continue; }
      if (v.alive === false) { this.release(v); continue; }
      if (v.model !== on.model) {
        if (v.model?.key !== undefined && v.model.key === on.model?.key) on.model = v.model;
        else this.refit(w, on.spec);
      }
    }
  }

  private release(v: Car) {
    const w = this.record(v);
    this.left.set(v, w ? this.write(w, this.live.get(w)?.spec ?? v.spec) : undefined);
    if (w) { this.live.delete(w); this.k.mend(w.dents); }
    return this.left.get(v);
  }

  private refit(w: Wreck, was: Car['spec']) {
    const v = w.car, s = this.write(w, was);
    this.k.mend(w.dents);
    this.live.delete(w);
    this.give(v, s);
  }

  private record(v: Car) {
    const d = this.k.book.get(v) ?? this.k.book.marked(v);
    return d ? this.k.of(v, d) : null;
  }

  save(v: Vehicle) {
    if (!usable(v)) return undefined;
    if (v.alive === false) return this.left.has(v) ? this.left.get(v) : this.release(v);
    const w = this.record(v);
    return w ? this.write(w, this.live.get(w)?.spec ?? v.spec) : undefined;
  }

  private write(w: Wreck, spec: Car['spec']): SavedDamage {
    const parts: SavedDamage['parts'] = {};
    for (const p of PARTS) { const s = w.parts[p]; if (s !== 'whole') parts[p] = s; }
    return {
      v: 1, health: r3(w.car.health), size: [r3(spec.w), r3(spec.h), r3(spec.l)], seed: (w.dents as unknown as Seeded).seed,
      zones: out(w.zones), lamps: out(w.lamps), wheels: out(w.wheels), tyres: out(w.tyres), glass: out(w.glass), engine: r3(w.engine), parts,
      blows: w.blows.map((b) => [b.x, b.y, b.z, b.nx, b.nz, b.spread, b.amount, b.force, b.cost].map(r3)), ...withRolled(rolledOf(w)),
    };
  }

  load(v: Vehicle, s: SavedDamage) {
    if (!usable(v) || v.alive === false) return false;
    if (v.health >= 99.5 && s.health < 99.5) return false;
    const d = this.k.book.entry(v);
    if (d.wreck) { this.live.delete(d.wreck); this.k.mend(d); }
    try { return this.give(v, s); } catch (e) {
      console.warn('[wreck] restore', e);
      this.k.mend(d); d.follow(100); d.changed?.(0);
      return false;
    }
  }

  hidden(v: Vehicle) {
    if (!usable(v)) return false;
    const w = this.k.book.peek(v)?.wreck;
    return !!w && (some(w.tyres) || !!rolledOf(w));
  }

  private give(v: Car, s: SavedDamage) {
    const { book, slices, ctx } = this.k, d = book.entry(v), { w: W, h: H, l: L } = v.spec, now = v.health;
    const seed = d as unknown as Seeded;
    seed.seed = s.seed; seed.look = 2 * Math.floor(((Math.abs(s.seed) * 0.618034) % 1) * 64);
    d.follow(100); d.zones.fill(0);
    d.follow(s.health);
    const w = this.k.of(v, d);
    const kx = W / s.size[0], ky = H / s.size[1], kz = L / s.size[2], c = Math.cos(v.yaw), n = Math.sin(v.yaw);
    let owed = 0;
    for (const b of s.blows) owed += b[8];
    w.own.restoring = true; giveRolled(w, s.rolled);
    this.k.hush(true);
    try {
      for (const [x0, y0, z0, nx, nz, spread, amount, force, cost] of s.blows) {
        const x = x0 * kx, y = y0 * ky, z = z0 * kz;
        owed -= cost;
        v.health = Math.min(99, s.health + Math.max(0, owed));
        d.hit(x, z, nx, nz, spread, amount, W, L);
        const b: Blow = { vehicle: v, x, y, z, nx, nz, spread, amount, force, cost, time: (ctx.time ?? 0) - LONG_AGO,
          at: { x: v.position.x + x * c + z * n, y: v.position.y + y, z: v.position.z - x * n + z * c } };
        w.keep(b); w.packBlows();
        for (const q of slices) q.blow?.(w, b);
      }
      v.health = s.health;
      let off = pin(d.zones, s.zones);
      const worn = !s.blows.length && some(s.zones);
      if (worn) for (const q of slices) q.worn?.(w, 1);
      const settle = () => {
        let moved = false;
        for (const f of LISTS) moved = pin(w[f], s[f]) || moved;
        moved = Math.abs(w.engine - s.engine) > NEAR || moved;
        w.engine = s.engine;
        for (const p of PARTS) { const was = s.parts[p] ?? 'whole'; if (w.parts[p] !== was) { w.parts[p] = was; moved = true; } }
        return moved;
      };
      off = settle() || off;
      if (off && !worn && s.health < 99.5) { for (const q of slices) q.worn?.(w, 1); pin(d.zones, s.zones); settle(); }
      w.rev++;
    } finally {
      v.health = now;
      delete w.own.restoring;
      this.k.hush(false);
    }
    if (Math.abs(now - s.health) > 0.1) this.topUps.mend(() => { book.get(v); }); else seed.health = now;
    return true;
  }
}
