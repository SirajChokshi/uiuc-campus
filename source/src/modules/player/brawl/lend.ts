import type { V3 } from '../../../core/physics.ts';
import { offeredWards } from '../../../core/peaceful-vehicles.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { LendExtras } from '../entry-lend/api.ts';
import type { EngageOptions, MeleeBody } from '../melee/api.ts';

export interface RunDown { vehicle: Vehicle; speed: number; dirX: number; dirZ: number; knock: boolean; crime: boolean }

export interface Lendable extends LendExtras {
  readonly position: V3;
  open(): boolean;
  lend(): MeleeBody | null;
  runOver?(hit: RunDown): boolean | void;
}

export interface Offered {
  who: Lendable; opts: EngageOptions;
  turn?: number;
  lent?: MeleeBody | null;
  of?: object;
}

const safely = <T>(f: () => T, or: T): T => { try { return f(); } catch (e) { console.warn('[melee] offer', e); return or; } };

function same(a: Lendable, b: Lendable) {
  if (a === b) return true;
  if (a.key !== undefined || b.key !== undefined) return a.key === b.key;
  if (a.position && a.position === b.position) return true;
  return safely(() => {
    const x = a.body?.(), c = a.character?.();
    return (!!x && x === b.body?.()) || (!!c && c === b.character?.());
  }, false);
}

export class Offers {
  readonly all = new Set<Offered>();
  busy: (o: Offered) => boolean = () => false;

  add(who: Lendable, opts: EngageOptions = {}, of?: object) {
    offeredWards.all = this.all;
    if (!who || typeof who !== 'object') return () => {};
    opts ??= {};
    let o = this.find(who);
    if (!o) { o = { who, opts, of }; this.all.add(o); }
    const e = o, turn = (e.turn = (e.turn ?? 0) + 1);
    e.who = who; e.opts = opts;
    if (of) e.of = of;
    return () => { if (e.turn === turn) this.all.delete(e); };
  }
  find(who: object): Offered | undefined {
    for (const o of this.all) if (o.who === who || o.of === who || same(o.who, who as Lendable)) return o;
    return undefined;
  }
  remove(who: object) { const o = this.find(who); if (o) this.all.delete(o); }
  live(o: Offered) {
    if (!this.all.has(o)) return false;
    return safely(() => { const q = o.who.position; return !!q && Number.isFinite(q.x + q.y + q.z) && (typeof o.who.open !== 'function' || !!o.who.open()); }, false);
  }
  near(p: V3, r: number) {
    const out: Offered[] = [];
    for (const o of this.all) {
      if (o.who.ride) continue;
      const q = safely(() => o.who.position, null);
      if (q && Math.abs(q.x - p.x) < r && Math.abs(q.z - p.z) < r && Math.hypot(q.x - p.x, q.z - p.z) < r && this.live(o) && !this.busy(o)) out.push(o);
    }
    return out;
  }
}
