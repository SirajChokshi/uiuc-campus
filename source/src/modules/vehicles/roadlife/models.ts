import type { AssetEntry } from '../../../core/assets.ts';
import type { BodyInfo, VehicleKind } from '../api.ts';
import { isRare, seasonOf, specOf } from '../assets.ts';
import { cornerGrip, driveTune, torque } from '../drive/tune.ts';
import { Grading } from '../grade.ts';
import type { Spec } from '../specs.ts';

export const SIXTY = 26.8224;

export function sprint(s: Spec, to = SIXTY, upgrade = 1) {
  const u = driveTune(s), dt = 1 / 60, accel = s.accel * u.accel * upgrade;
  if (to >= s.top) return Infinity;
  let v = 0, t = 0, power = 0;
  while (v < to && t < 60) {
    power = Math.min(1, power + dt * 9 * u.base.response);
    const was = v;
    v += accel * torque(v / s.top, u.base.torque) * (0.65 + 0.35 * power) * dt;
    if (v >= to) return t + (dt * (to - was)) / (v - was);
    t += dt;
  }
  return Infinity;
}

function info(id: string, s: Spec, e?: AssetEntry): BodyInfo {
  const kg = e?.extra?.mass_kg, u = driveTune(s);
  return {
    id, tags: e?.tags ?? [],
    sprint: sprint(s), sprintWith: (k) => sprint(s, SIXTY, k), topSpeed: s.top, grip: cornerGrip(u, s.grip, 20) / 9.81, brake: s.brake * u.brake, damage: s.tough,
    mass: typeof kg === 'number' && kg > 0 && !s.two ? Math.min(s.mass * 1.6, Math.max(s.mass * 0.7, kg)) : s.mass,
  };
}

export class Lineup {
  private byKind = new Map<VehicleKind, BodyInfo[]>();
  private entries: () => Iterable<AssetEntry>;
  private grading: Grading | null = null;
  constructor(entries: () => Iterable<AssetEntry>) { this.entries = entries; }

  of(kind: VehicleKind): readonly BodyInfo[] {
    let list = this.byKind.get(kind);
    if (!list) {
      const s = specOf(kind), all = (this.grading ??= new Grading([...this.entries()].filter((e) => e.category === 'vehicles'))).models(kind).filter((e) => !isRare(e) && !seasonOf(e));
      list = all.length ? all.map((e) => info(e.id, s, e)) : [info(kind, s)];
      this.byKind.set(kind, list);
    }
    return list;
  }
}
