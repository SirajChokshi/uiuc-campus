import type { Road, XZ } from '../../../core/data.ts';

export const BESIDE = 8;

const STREETS = new Set<Road['kind']>(['primary', 'secondary', 'tertiary', 'residential']);
const closed = (r: Road) => {
  const a = r.tags?.motor_vehicle ?? r.tags?.access;
  return a === 'no' || a === 'private' || !!r.bridge || !!r.tunnel;
};

function gap(x: number, z: number, [ax, az]: XZ, [bx, bz]: XZ) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

export function nearestStreet(roads: readonly Road[] | undefined, x: number, z: number, r: number) {
  let street = Infinity, service = Infinity;
  for (const road of roads ?? []) {
    const main = STREETS.has(road.kind);
    if ((!main && road.kind !== 'service') || !(road.points?.length > 1) || closed(road)) continue;
    for (let i = 1; i < road.points.length; i++) {
      const d = gap(x, z, road.points[i - 1], road.points[i]);
      if (main) { if (d < street) street = d; } else if (d < service) service = d;
    }
  }
  return street < r ? street : Math.min(street, service);
}

export function stopReach(roads: readonly Road[] | undefined, x: number, z: number, radius: number, usual: number, reach: number) {
  const d = Math.max(0, nearestStreet(roads, x, z, radius + reach) - radius);
  return Math.min(reach, Math.max(usual, Number.isFinite(d) ? d + BESIDE : usual));
}

export class StopReach {
  private at: number | null = null;
  private usual: number;
  constructor(usual: number) { this.usual = usual; }
  of(roads: readonly Road[] | undefined, x: number, z: number, radius: number, reach: number) {
    if (!Array.isArray(roads) || !roads.length) return Math.min(this.usual, reach);
    return (this.at ??= stopReach(roads, x, z, radius, this.usual, reach));
  }
}

export const BAND_SPEED = 6.5, REGAIN = 1.5;
export const BAND_STOOD = 1.5;
export const BAND_TURN = 0.6;

export class BandAsk {
  on = false;
  private low = 0;
  private yaw = 0;
  ask(v: number, yaw: number) {
    if (this.on) return;
    this.on = true; this.low = v; this.yaw = yaw;
  }
  left(v: number, yaw: number) {
    if (!this.on || v < 0) return false;
    this.low = Math.min(this.low, v);
    return v - this.low > REGAIN || (v > 2 && Math.abs(Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw))) > BAND_TURN);
  }
  drop() { this.on = false; }
}
