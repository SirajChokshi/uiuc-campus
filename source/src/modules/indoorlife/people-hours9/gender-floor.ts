import { inPolygon } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { FloorInfo } from '../../interiors/api.ts';
import { buildingOf, floorGenders, type GenderPlace } from './gender-place.ts';

const floors = new WeakMap<FloorInfo, (GenderPlace | null)[]>();

export function earlyAt(ctx: Ctx, x: number, z: number, y: number): GenderPlace | null | undefined {
  const I = ctx.services.interiors, f = I?.floor, st = I?.inside;
  if (!f?.survey || !st || Math.abs(f.floorY - y) > 1.5) return undefined;
  let list = floors.get(f);
  if (!list) {
    const urinals = new Set(f.survey.items().filter((it) => /urinal/.test(`${it.kind} ${it.src ?? ''}`)).map((it) => it.room));
    list = floorGenders(f.rooms.map((r, i) => ({ room: r.room, kind: r.kind, at: r.box.center, urinal: urinals.has(i) })),
      buildingOf([st.interior.name, st.building.name], st.interior.kind || st.building.kind || ''), f.survey.floorName?.(f.level),
      (id) => ctx.data?.businesses?.find((b) => b.id === id)?.name);
    floors.set(f, list);
  }
  let best = -1;
  f.rooms.forEach((r, i) => { if ((best < 0 || r.area < f.rooms[best].area) && inPolygon(r.room.polygon, x, z)) best = i; });
  return best < 0 ? undefined : list[best];
}
