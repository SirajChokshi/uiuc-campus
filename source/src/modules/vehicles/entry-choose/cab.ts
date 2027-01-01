import type { Vehicle } from '../api.ts';
import type { CarDoors } from '../dooranim/control.ts';
import type { Car } from '../vehicle.ts';

export type Leaf = NonNullable<ReturnType<CarDoors['of']>>;

interface Known { sill: number; roof: number; flank: number; steps: readonly (readonly [number, number, number])[] }

const HEAVY: Known = { sill: 1.15, roof: 2.7, flank: 1.16, steps: [[0.6, 1.16, 0.5], [0.88, 1.16, 0.5]] };
const KNOWN: Record<string, Known> = {
  veh_svc_truck_box: { sill: 1.0, roof: 2.35, flank: 1.03, steps: [[0.57, 1.0, 0.18]] },
  veh_svc_truck_food: { sill: 1.0, roof: 2.75, flank: 1.2, steps: [[1.0, 1.14, 0.4]] },
  veh_svc_truck_refuse_front: { sill: 1.25, roof: 2.72, flank: 1.22, steps: [[0.53, 1.18, 0.02], [0.85, 1.18, 0.05]] },
  veh_svc_truck_stepvan: { sill: 1.08, roof: 2.85, flank: 1.25, steps: [[0.5, 1.25, 0.5]] },
  veh_svc_truck_garbage: { sill: 1.15, roof: 2.72, flank: 1.15, steps: [[0.65, 1.15, 0.55]] },
  veh_svc_truck_bucket: HEAVY,
  veh_svc_truck_plow: HEAVY,
  veh_svc_truck_salt_fs: HEAVY,
  veh_svc_truck_reefer: { sill: 1.21, roof: 2.62, flank: 1.19, steps: [[0.49, 1.19, 0.55], [0.79, 1.13, 0.55]] },
  veh_svc_truck_tow: { sill: 0.62, roof: 2.05, flank: 1.2, steps: [[0.41, 1.15, 0.6]] },
  truck: { sill: 0.8, roof: 2.33, flank: 1.1, steps: [[0.47, 1.1, 0.7]] },
};

export interface Hold { out: number; y: number; z: number }

export interface Cab {
  side: number;
  leaf: Leaf;
  slides: boolean;
  z0: number; z1: number; skin: number;
  flank: number; sill: number; roof: number;
  steps: Hold[];
  seat: Hold;
  handle: Hold;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function truckCab(v: Vehicle) {
  if (v?.kind !== 'truck') return false;
  const s = v.cabin?.seats[0], leaf = (v.doors as Partial<CarDoors> | undefined)?.of?.('driver');
  return !!s && !s.yaw && Math.abs(s.at.x) >= 0.2 && s.at.y > 0.85 && !!leaf?.plan && !leaf.row && leaf.plan.side === Math.sign(s.at.x);
}

export function cabOf(v: Vehicle, side: number, seat: { x: number; y: number; z: number }): Cab | null {
  const leaf = (v.doors as Partial<CarDoors> | undefined)?.of?.({ x: seat.x, z: seat.z });
  if (!leaf?.plan || leaf.plan.side !== side || leaf.row) return null;
  const p = leaf.plan, car = v as Car, key = car.model?.key ?? v.modelId ?? '';
  const k = Object.hasOwn(KNOWN, key) ? KNOWN[key] : guess(car, p.x, p.z0, p.z1, seat.y, p.cut?.y0, p.cut?.y1);
  const len = p.z1 - p.z0;
  return {
    side, leaf, slides: !!p.slide, z0: p.z0, z1: p.z1, skin: p.x, flank: Math.max(k.flank, p.x), sill: k.sill, roof: k.roof,
    steps: k.steps.map(([y, out, dz]) => ({ y, out, z: p.z0 + clamp(dz, 0, len - 0.15) })),
    seat: { out: seat.x * side, y: seat.y, z: seat.z },
    handle: { out: leaf.handle.x * side, y: leaf.handle.y, z: leaf.handle.z },
  };
}

function guess(v: Car, skin: number, z0: number, z1: number, seat: number, cut?: number, top?: number): Known {
  const sill = cut ?? clamp(seat - 0.45, 0.5, 1.4), n = sill > 1.05 ? 2 : 1, steps: [number, number, number][] = [];
  let z = (z0 + z1) / 2;
  const w = v.model?.wheels?.find((q) => q.front);
  if (w && Math.abs(w.z - z) < w.y + 0.2) z = clamp(w.z + (z < w.z ? -1 : 1) * (w.y + 0.25), z0 + 0.1, z1 - 0.15);
  for (let i = 1; i <= n; i++) steps.push([(sill * i) / (n + 1), skin + 0.05, z - z0]);
  return { sill, roof: top ?? seat + 1.05, flank: skin + 0.05, steps };
}

export function onLeaf(c: Cab, out: number, z: number, o: { out: number; z: number }) {
  const p = c.leaf.plan, k = c.leaf.open;
  if (p.slide) { o.out = out + (p.out ?? 0) * k; o.z = z + p.slide * k; return o; }
  const a = p.side * Math.abs(p.angle) * k, cs = Math.cos(a), sn = Math.sin(a), dx = out * c.side - p.hx, dz = z - p.hz;
  o.out = (p.hx + cs * dx + sn * dz) * c.side; o.z = p.hz - sn * dx + cs * dz;
  return o;
}
