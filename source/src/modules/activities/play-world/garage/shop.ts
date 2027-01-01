import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import type { Lot } from '../../packs/garage/lots.ts';
import { questWorld, type QuestSet, type SetOpts } from '../index.ts';
import { reachOf } from '../sight.ts';
import { clearCar, moveCar } from './keep.ts';

export const shopSet = (lot: Lot): SetOpts => ({ key: `garage:shop:${lot.id}`, area: { at: lot.at, r: 12 }, layout: `${Math.round(lot.at[0])},${Math.round(lot.at[1])}` });
export const yardSet = (lot: Lot): SetOpts => ({ key: `garage:yard:${lot.id}`, area: { at: lot.at, r: 14 }, layout: 'yard' });

const manned = new WeakSet<Ctx>();

export class Desks {
  private h: PackHost; private lots: readonly Lot[]; private staff: (lot: Lot) => (() => void) | undefined;
  private on = new Map<Lot, () => void>();
  private clock = 0;

  constructor(h: PackHost, lots: readonly Lot[], staff: (lot: Lot) => (() => void) | undefined) {
    this.h = h; this.lots = lots; this.staff = staff;
    h.ctx.events?.on?.('player:teleport', () => { this.clock = 0; });
  }

  has(lot: Lot) { return this.on.has(lot); }

  update(dt: number) {
    if ((this.clock -= dt) > 0) return;
    this.clock = 0.5;
    const p = this.h.here, w = questWorld(this.h.ctx), R = reachOf(this.h.ctx);
    for (const lot of this.lots) {
      const off = this.on.get(lot), d = dist(lot.at, p);
      if (!off && d < R.load && w.areas.loaded(lot.at, false)) {
        let npc: (() => void) | undefined;
        try { npc = this.staff(lot); } catch {   }
        const lamp = this.h.ctx.services.env?.addLamp(this.h.ground(lot.desk, 3), '#ffe2b8', 3, 14);
        this.on.set(lot, () => { npc?.(); lamp?.(); });
      } else if (off && (d >= R.unload || !w.areas.loaded(lot.at, true))) { off(); this.on.delete(lot); }
    }
  }
}

export function shops(h: PackHost, lots: readonly Lot[], staff: (lot: Lot) => (() => void) | undefined) {
  if (h.ctx.services.pedestrians) manned.add(h.ctx);
  for (const lot of lots) questWorld(h.ctx).fixture({ ...shopSet(lot), activity: 'garage-pickup', stage(set) { set.clear({ parked: true, stay: true }, { at: lot.at, r: 6 }); } });
  return new Desks(h, lots, staff);
}

export const staffed = (ctx: Ctx) => manned.has(ctx);

export function greet(ctx: Ctx, lot: Lot, anim: 'wave' | 'cheer' = 'wave') {
  const p = ctx.services.real?.near(lot.desk[0], lot.desk[1], 2.5).find((q) => q.actor && q.alive && !q.released);
  if (!p?.actor || p.hurt || p.seized) return;
  try { if (!p.actor.emote?.(anim, 3)) p.actor.play(anim, 3); } catch {   }
}

export function openBay(ctx: Ctx, lot: Lot) {
  const w = questWorld(ctx);
  if (!w.find(yardSet(lot).key)) return;
  const y = w.take(yardSet(lot));
  clearCar(ctx, y, 'delivered');
  y.done();
}

export const INTAKE = 20;

export function deliver(ctx: Ctx, lot: Lot, v: Vehicle, whose: string) {
  const y: QuestSet = questWorld(ctx).take(yardSet(lot));
  moveCar(ctx, v, y, 'delivered', { fate: 'away', grace: INTAKE, lock: `${whose} car is with the shop` });
  y.done(true);
}
