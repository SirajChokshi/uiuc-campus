import { hashStr, segDist } from '../../util.ts';
import { SEATS } from './seats.ts';
import type { House } from './site.ts';

export interface Seat { x: number; z: number; y: number; yaw: number }

export const encodeSeats = (rows: [string, number, number, number[][]][]) => rows.map(([id, ox, oz, s]) =>
  [hashStr(id).toString(36), ...s.flatMap(([x, z, y, a]) => [Math.round((x - ox) * 20), Math.round((z - oz) * 20), Math.round(y * 20), Math.round(a * 50)])].join(','));

let table: Map<string, string> | null = null;
export function seatsOf(h: House): Seat[] {
  table ??= new Map(SEATS.map((r) => [r.slice(0, r.indexOf(',')), r]));
  const row = table.get(hashStr(h.b.id).toString(36));
  if (!row) return [];
  const v = row.split(',').slice(1).map(Number), o = h.ring[0], out: Seat[] = [];
  for (let i = 0; i + 3 < v.length; i += 4) {
    const s = { x: o[0] + v[i] / 20, z: o[1] + v[i + 1] / 20, y: v[i + 2] / 20, yaw: v[i + 3] / 50 };
    if (h.ring.some((a, j) => segDist(s.x, s.z, a, h.ring[(j + 1) % h.ring.length]) < 0.1)) out.push(s);
  }
  return out;
}
