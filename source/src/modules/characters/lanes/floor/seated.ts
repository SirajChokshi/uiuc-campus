import type { Ctx } from '../../../../core/types.ts';

export type SeatFloor = (x: number, y: number, z: number) => number;

const MOST = 0.45;
const KEPT = 512;

export function seatFloor(services: Pick<Ctx['services'], 'interiors' | 'homes'>): SeatFloor {
  const known = new Map<number, boolean>();
  let on: unknown = null;
  return (x, y, z) => {
    const I = services.interiors, floor = I?.floor;
    if (!floor?.survey || services.homes?.current) return y;
    const up = y - floor.floorY;
    if (up < 0.01 || up > MOST) return y;
    if (on !== floor || known.size > KEPT) { known.clear(); on = floor; }
    const key = (Math.round(x * 20) + 1e6) * 2e6 + Math.round(z * 20) + 1e6;
    let inside = known.get(key);
    if (inside === undefined) known.set(key, (inside = !!I!.clearance?.at(x, z)));
    return inside ? floor.floorY : y;
  };
}
