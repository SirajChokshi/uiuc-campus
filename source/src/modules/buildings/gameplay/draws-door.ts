import type { Entrance } from '../../../core/data.ts';
import type { City } from '../model.ts';

export function drawsDoor(city: City, id: string, e: Entrance): boolean | undefined {
  const m = city.models.get(id);
  if (!m) return false;
  if (!m.detail || m.finish || !m.doors) return undefined;
  return m.doors.some((o) => o.src === e);
}
