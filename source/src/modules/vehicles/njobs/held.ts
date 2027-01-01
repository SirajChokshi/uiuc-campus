import type { Vehicle, VehicleKind } from '../api.ts';
import { reserved } from '../drive-hooks/reserve.ts';
import { intrusion } from '../spacing.ts';

interface Fleet { remove(v: Vehicle): void }
interface Hold { x: number; z: number; fx: number; fz: number; hw: number; hl: number; live: () => boolean }
interface Lot { parked: () => Iterable<Vehicle>; kept: (v: Vehicle) => boolean; holds: Hold[] }

const lots = new WeakMap<object, Lot>();
const body = (x: number, z: number, yaw: number, w: number, l: number) => ({ x, z, fx: -Math.sin(yaw), fz: -Math.cos(yaw), hw: w / 2, hl: l / 2 });

export function openLot(fleet: Fleet, parked: () => Iterable<Vehicle>, kept: (v: Vehicle) => boolean) { lots.set(fleet, { parked, kept, holds: [] }); }

export function holdGround(fleet: Fleet | undefined, x: number, z: number, yaw: number, w: number, l: number, live: () => boolean) {
  const lot = fleet && lots.get(fleet);
  if (!lot) return;
  const h = { ...body(x, z, yaw, w, l), live };
  lot.holds = lot.holds.filter((o) => o.live());
  lot.holds.push(h);
  for (const v of [...lot.parked()]) if (intrusion(h, body(v.position.x, v.position.z, v.yaw, v.size.x, v.size.z)) > 0 && !lot.kept(v)) fleet!.remove(v);
}

export function held(fleet: Fleet, s: { x: number; z: number; yaw: number; kind: VehicleKind }) {
  if (reserved(fleet, s)) return true;
  const lot = lots.get(fleet);
  if (!lot?.holds.length) return false;
  for (let i = lot.holds.length - 1; i >= 0; i--) {
    const h = lot.holds[i], dx = s.x - h.x, dz = s.z - h.z;
    if (dx * dx + dz * dz > 400) continue;
    if (!h.live()) { lot.holds.splice(i, 1); continue; }
    const [w, l] = s.kind === 'bike' || s.kind === 'scooter' ? [0.7, 1.9] : s.kind === 'bus' || s.kind === 'truck' ? [2.6, 12] : [2.1, 5.4];
    if (intrusion(h, body(s.x, s.z, s.yaw, w, l)) > 0) return true;
  }
  return false;
}
