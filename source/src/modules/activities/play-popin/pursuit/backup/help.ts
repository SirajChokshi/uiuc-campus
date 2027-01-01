import type { XZ } from '../../../../../core/data.ts';
import type { Markers } from '../../../fx.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { Bar } from '../../../packs/jobs/panel.ts';
import type { Shift } from '../../../packs/jobs/shift.ts';
import type { Chase, Scene } from '../contract.ts';
import type { Ground } from './plan.ts';
import type { Grade, Quarry } from './rules.ts';
import { castLook, seatDriver } from '../../../play-world/persona.ts';

export interface Call {
  sh: Shift<unknown>; sc: Scene; chase: Chase; ground: Ground; grade: Grade; who: Quarry;
  left: () => number;
    refund: () => void;
    cap: (v: number) => void;
    limp: (seconds: number, share: number) => void;
    credit: (why: string) => void;
    after: (fn: (dt: number) => boolean) => void;
}

export interface Help {
  readonly cars: Vehicle[];
  readonly label: string;
  tick(dt: number): boolean;
  bar(): Bar;
  paint(fx: Markers): void;
  end(how: string | null): void;
}

export const tacticsOf = (c: Chase) => c.tactics;

export const officerLook = (sh: Shift<unknown>, seed: number) => castLook({ seed, outfit: 'police' }, { role: 'officer' }, sh.S.characters);

export function cruiser(sh: Shift<unknown>, p: XZ, yaw: number, seed: number): Vehicle | null {
  const v = sh.car('police', p, yaw, { driver: 'ai' });
  if (!v) return null;
  v.siren = true;
  sh.S.vehicles.setDamageRules?.(v, { scale: 0 });
  seatDriver(sh.S.characters, v, officerLook(sh, seed), { role: 'officer' });
  return v;
}

export function flag(sh: Shift<unknown>, key: unknown, p: { x: number; y: number; z: number }) {
  const d = Math.hypot(p.x - sh.s.here[0], p.z - sh.s.here[1]);
  sh.icon(key, { x: p.x, y: p.y + d * 0.012, z: p.z }, clamp(d * 0.022, 0.8, 7), 'shield');
}

export function frame(v: Vehicle, o: { x: number; z: number }) {
  const dx = o.x - v.position.x, dz = o.z - v.position.z, s = Math.sin(v.yaw), c = Math.cos(v.yaw);
  return { f: -dx * s - dz * c, r: dx * c - dz * s };
}
