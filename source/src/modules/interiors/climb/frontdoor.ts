
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';

interface Front { door: Entrance; room: string; kind: string;   exit: XZ }

const FRONTS: Record<string, Front> = {
  'osm:way/335831588': { door: { at: [-1377.75, -234], yaw: 1.5614, name: 'Tepper Electric', kind: 'storefront', width: 1.9 }, room: '0.3', kind: 'sales_floor', exit: [-1377.4, -234] },
  'osm:way/546424234': { door: { at: [-1411.5, -197.2], yaw: -1.5708, name: 'Starcrest Cleaners', kind: 'storefront', width: 1.9 }, room: '0.4', kind: 'order_counter', exit: [-1411.8, -197.2] },
};
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function frontDoors(id: string, list: Entrance[]): Entrance[] {
  const F = FRONTS[id];
  if (!F || !list.length || list.some((e) => gap(e.at, F.door.at) < 8 || Math.cos((e.yaw || 0) - F.door.yaw) > 0.7)) return list;
  return [...list, F.door];
}

export function frontExit(L: InteriorLayout, b: Building, ents: Entrance[]): InteriorLayout {
  const F = FRONTS[b.id];
  if (!F || !ents.includes(F.door)) return L;
  try {
    const f = L.floors.find((q) => q.level === 0);
    if (!f?.rooms.some((r) => r.id === F.room && r.kind === F.kind) || f.openings.some((o) => o.kind === 'exit' && gap(o.at, F.exit) < 2)) return L;
    f.openings = [...f.openings, { at: [F.exit[0], F.exit[1]], yaw: F.door.yaw, width: 1.8, kind: 'exit' }];
  } catch (err) { console.warn(`[interiors] could not open the front door of ${b.id}`, err); }
  return L;
}
