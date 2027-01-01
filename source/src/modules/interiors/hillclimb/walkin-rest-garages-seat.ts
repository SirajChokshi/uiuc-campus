
import type { Entrance } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorLayout } from '../api.ts';
import { seatFloors, seatedOf } from '../ewperf/cause-seat.ts';
import { rebuilt } from '../gen/contain-rebuilt.ts';
import type { contain } from '../gen/contain.ts';
import { keepApart } from '../gen/exitseat.ts';
import { groundFloor } from '../plan.ts';

export const BOARDWALK = 'osm:way/275771391', PACIFICA = 'osm:way/1357930473';
const EXPECTED = 3;

export const garageRebuilt = (id: string) => (id === BOARDWALK || id === PACIFICA) && rebuilt(id);

export const ramped = (id: string, e: Entrance) => id === PACIFICA && e.kind === 'garage' && garageRebuilt(id);

export function containSeated(cut: typeof contain, host: object, ctx: Ctx): typeof contain {
  return (L, b, ents, generated, skip, around) => {
    if (b.id !== PACIFICA || skip || ctx.config?.capture || !garageRebuilt(b.id) || !L.floors.length) { cut(L, b, ents, generated, skip, around); return; }
    keepApart(ents);
    const trial: InteriorLayout = { ...L, floors: L.floors.map((f) => ({ ...f })) };
    seatFloors(ctx, host, { b, L: trial, generated, ents }, false);
    const by = seatedOf(groundFloor(trial))?.by ?? -EXPECTED;
    if (by >= 0) { cut(L, b, ents, generated, skip, around); return; }
    const took = new Map(trial.floors.map((f) => [f.level, seatedOf(f)?.by ?? by]));
    for (const f of L.floors) f.y += took.get(f.level) ?? by;
    try { cut(L, b, ents, generated, skip, around); } finally { for (const f of L.floors) f.y -= took.get(f.level) ?? by; }
  };
}
