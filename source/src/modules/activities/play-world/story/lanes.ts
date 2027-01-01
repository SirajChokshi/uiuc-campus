import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { clearArea } from '../hooks.ts';
import { questWorld, type Area, type Clearing, type QuestWorld } from '../index.ts';

export const layerOf = (ctx: Ctx | undefined): QuestWorld | null => (ctx?.services?.questWorld ? questWorld(ctx) : null);

export const kept = new WeakSet<Vehicle>();

let legs = 0;
export function clearFor(ctx: Ctx, c: Clearing, area: Area): () => void {
  const w = layerOf(ctx);
  if (!w) return clearArea(ctx, area, c, () => false).off;
  const s = w.take({ key: `story-way:${++legs}`, area: { at: [1e6 + (legs % 1000) * 10, 1e6], r: 1 } });
  s.clear({ ...c, stay: false }, area);
  return () => s.done(false);
}

export function unjam(ctx: Ctx, at: XZ, r: number) {
  const w = layerOf(ctx);
  clearArea(ctx, { at, r }, { traffic: 0, buses: false }, (p, k) => !!w?.seen(p, k)).off();
}
