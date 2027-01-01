import type { V3 } from '../../../core/physics.ts';
import type { DoorSide } from '../api.ts';
import { clearOfThief } from '../entry-seats/busdriver.ts';
import type { Car } from '../vehicle.ts';

interface Door { at: V3; side: DoorSide; lx: number; lz: number }

function busDoor(v: Car) {
  const d = v.spec.l >= 8 && !v.doorHinged.left && !v.doorHinged.right ? v.doorFor?.('driver') : null;
  return d?.id === 'bus' ? d : null;
}

export function byBusDoor<W extends { o: number[] | null; found: Door | null | undefined; doored: boolean }>(
  v: Car, way: W, avoid: V3 | null, free: (side: number, avoid: V3 | null, at: [number, number]) => Door | null,
): W {
  const d = busDoor(v);
  if (!d) return way;
  const side = d.side === 'left' ? -1 : 1, x = side * (v.spec.w / 2 + 0.65), z = d.center.z;
  for (const at of (avoid && clearOfThief(v)) || []) {
    const found = free(side, avoid, at);
    if (found) return { ...way, o: null, found, doored: true };
  }
  for (const dz of [0, 1.3, -1.3, 2.2]) {
    const found = free(side, avoid, [x, z + dz]);
    if (found) return { ...way, o: null, found, doored: true };
  }
  return { ...way, o: null };
}
