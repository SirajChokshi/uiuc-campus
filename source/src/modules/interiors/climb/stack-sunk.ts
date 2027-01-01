
import type { InteriorLayout } from '../api.ts';
import { polyArea } from '../geom.ts';

const DEEP = 2.5;

const area = (f: InteriorLayout['floors'][number]) => f.rooms.reduce((s, r) => s + (r.polygon?.[0]?.length && r.kind !== 'void' ? polyArea(r.polygon) : 0), 0);

export function sinkFloor(L: InteriorLayout, level: number, held: Map<number, number>, joined: Set<number>, street: number): boolean {
  const i = L.floors.findIndex((f) => f.level === level), f = L.floors[i], up = L.floors[i + 1];
  const y = held.get(level), over = up && held.get(up.level);
  if (!f || f.basement || !up || y === undefined || over === undefined || !joined.has(level)) return false;
  if (street - y < DEEP || Math.abs(over - street) > DEEP / 2 || area(up) < area(f) * 0.5) return false;
  f.basement = true;
  return true;
}
