
import type { Ctx } from '../core/types.ts';
import { groundElsewhere } from '../modules/interiors/clearing.ts';
import { clearWells } from '../modules/interiors/fix/onward-pavilions-draw.ts';
import { floorCells } from '../modules/interiors/intrusion.ts';
import { hostOf } from '../modules/interiors/intrusion-rules.ts';
import type { Any } from './api.ts';

type Pit = { ring: readonly (readonly [number, number])[]; lo: number; hi: number };

export function wellsOf(ctx: Ctx, h: Any): Pit[] {
  const was = groundElsewhere.clear, out: Pit[] = [];
  groundElsewhere.clear = (C) => { out.push(...C.prisms); return () => {}; };
  try {
    for (const e of h.build?.solids?.effects ?? []) if (!e.end) e.start()();
    clearWells(ctx, h.live.plan, h.live.y)();
  } catch {   } finally { groundElsewhere.clear = was; }
  return out;
}

export function foresee(bridge: { space: ((ctx: Ctx, S: Any) => Any) | null }) {
  const was = bridge.space;
  if (!was) return;
  bridge.space = (ctx, S) => {
    const I: Any = ctx.services.interiors, h = S?.interiors?.held, l = h?.live;
    if (!l?.plan || !I?.heroes || I.walkIns?.has?.(l.R.b.id)) return was(ctx, S);
    return { id: `${l.R.b.id}/${l.info.level}`, authored: false, cells: floorCells(l.plan, l.y, hostOf(l.R.b, l.R.L.kind, I.tenants?.get(l.R.b.id) ?? [])), held: [], ground: wellsOf(ctx, h) };
  };
}
