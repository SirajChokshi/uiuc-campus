import type { Polygon } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';

const WAS: [number, number][] = [[509.4, 116], [498.4, 116], [498.4, 108], [509.4, 108]];
const D = 112.4;
const suite = (end: number): Polygon => [[[509.4, end], [497.6, end], [497.6, 105.5], [509.4, 105.5]]];

export function suiteD(f: InteriorFloor, end = D) {
  const room = f.rooms.find((r) => r.id === '0.4' && r.tenant === 'kung-fu-tea-2');
  const ring = room?.polygon[0];
  if (!room || !ring || ring.length !== 4 || !WAS.every(([x, z]) => ring.some((p) => Math.hypot(p[0] - x, p[1] - z) < 0.2))) return;
  const z = Math.min(Math.max(end, D), 121.5);
  room.polygon = suite(z);
  for (const o of f.openings) if (o.between?.includes('0.4') && Math.abs(o.at[1] - 116) < 0.2) o.at = [o.at[0], z];
}

const HOST = 'osm:relation/19645296', OWN = 'int_kung_fu_tea_2';

export function keepsFitting(id: string, heroes: Iterable<[string, { spec: { id: string } }]>) {
  if (id !== HOST) return false;
  let own = false;
  for (const [at, h] of heroes) {
    if (at !== id) continue;
    if (h.spec.id !== OWN) return false;
    own = true;
  }
  return own;
}
