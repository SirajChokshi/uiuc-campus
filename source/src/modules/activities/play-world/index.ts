import type { Ctx } from '../../../core/types.ts';
import type { PackHost } from '../packs.ts';
import type { QuestSet, QuestWorld, SetOpts } from './api.ts';
import { World } from './world.ts';

export type * from './api.ts';
export type { Drawn, FigureOpts } from './figures.ts';

const loose = new WeakMap<object, QuestWorld>();

export function questWorld(ctx: Ctx): QuestWorld {
  const w = ctx.services?.questWorld ?? loose.get(ctx);
  if (w) return w;
  const made = new World(ctx);
  loose.set(ctx, made);
  return made;
}

export const questSet = (ctx: Ctx, o: SetOpts): QuestSet => questWorld(ctx).take(o);

export function installWorld(ctx: Ctx, host: PackHost): QuestWorld {
  const w = new World(ctx, host);
  ctx.services.questWorld = w;
  return w;
}
