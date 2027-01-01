import type { Entrance } from '../../../core/data.ts';
import type { DoorSill } from '../api.ts';
import { pt2 } from '../mesh.ts';
import type { City } from '../model.ts';

export function doorSill(city: City, id: string, e: Entrance): DoorSill | null | undefined {
  const m = city.models.get(id);
  if (!m) return null;
  if (!m.detail || m.finish || !m.doors) return undefined;
  const o = m.doors.find((d) => d.src === e);
  if (!o) return null;
  const w = o.wall.e;
  return { at: pt2(w, o.s, o.seat ?? 0), y: o.ground + o.rise, face: [w.nx, w.nz], width: o.w };
}
