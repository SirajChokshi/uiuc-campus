import type { Building, Entrance } from '../../../core/data.ts';
import { entryHalls, seatHalls } from '../climb/entryhall.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { afterFitting } from '../climb/stairway-tie.ts';
import { entryFloor, groundFloor } from '../plan.ts';
import { recordSeats, sameDoor } from './exitseat.ts';

const SKIP = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const BY_NAME = new Set(['osm:way/621872387']);

export function fitExits(b: Building, L: InteriorLayout, ents: Entrance[], generated: boolean, skip: boolean, passages: () => { b: Building; host: Building; door: Entrance }[]) {
  if (skip || SKIP.has(b.id) || L.provenance?.status === 'fixture') return;
  try {
    entryHalls(b, L, ents, generated, () => passages().filter((q) => q.b.id === b.id || q.host.id === b.id).map((q) => q.door));
    const was = BY_NAME.has(b.id) ? new Map(ents.flatMap((e) => { const o = e.name ? b.entrances?.find((q) => q.name === e.name) : undefined; return o && !sameDoor(o, e) ? [[e, o.at] as const] : []; })) : undefined;
    const ways = passages().filter((q) => q.b.id === b.id || q.host.id === b.id), kept = ways.map((q) => q.door);
    const per = new Map<InteriorFloor, Entrance[]>();
    for (const e of ents) {
      if (!Number.isFinite(e.yaw)) { kept.push(e); continue; }
      if (ways.some((q) => q.b.id === b.id && sameDoor(q.door, e))) continue;
      const f = generated ? groundFloor(L) : entryFloor(L, ents, e, b.entrances);
      per.set(f, [...(per.get(f) ?? []), e]);
    }
    for (const [f, doors] of per) {
      const whole = f === groundFloor(L);
      if (whole && f.basement) continue;
      const owners = new Map<string, string>();
      for (const r of f.rooms) if (r.tenant && r.kind !== 'void' && !r.home) owners.set(r.id, r.tenant);
      seatHalls(b, L, f, ents, generated, { doors, kept, owners, kind: String(L.kind ?? ''), whole, ...(was?.size ? { was } : {}) });
    }
  } catch (err) { console.warn(`[interiors] could not seat exits in ${b.id}`, err); }
  afterFitting(L);
}
