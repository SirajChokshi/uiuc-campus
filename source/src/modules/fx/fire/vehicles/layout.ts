import type { Vehicle } from '../../../vehicles/api.ts';
import type { Model } from '../../../vehicles/model.ts';
import type { DamageReport } from '../../../vehicles/wreck/api.ts';
import type { Fuel } from '../api.ts';
import { heavyWorks } from '../../../vehicles/wreck/smoke/heavy.ts';
import { readAnchors } from '../../anchors.ts';
import { carPatches } from './car.ts';
import { crushOf } from './crumple.ts';
import { electricPatches } from './electric.ts';
import { heavyPatches } from './heavy.ts';
import type { Hull } from './hull.ts';
import { Kit, type BodyPatch, type Fit } from './kit.ts';

export type BodyKind = 'car' | 'electric' | 'bus' | 'truck';

const isElectric = (v: Vehicle) => {
  const e = v.object.userData.electric as boolean | undefined;
  return typeof e === 'boolean' ? e : !!(v as Vehicle & { model?: Model }).model?.electric;
};

export function kindOf(v: Vehicle): BodyKind {
  switch (v.kind) {
    case 'bike': case 'scooter': return 'car';
    case 'bus': return 'bus';
    case 'truck': case 'firetruck': case 'ambulance': return 'truck';
    case 'sedan': case 'hatchback': case 'suv': case 'pickup': case 'van': case 'sports': case 'taxi': case 'police':
      if (heavyWorks(v)) return 'truck';
      return isElectric(v) ? 'electric' : 'car';
    default: { const never: never = v.kind; return never; }
  }
}

export const burns = (v: Vehicle) => v.kind !== 'bike' && v.kind !== 'scooter';

export const fuelOf = (v: Vehicle): Fuel => (isElectric(v) ? 'battery' : 'vehicle');

export function fullIn(k: BodyKind) {
  switch (k) {
    case 'car': case 'electric': return 3.5;
    case 'bus': return 30;
    case 'truck': return 7;
    default: { const never: never = k; return never; }
  }
}

export const carLike = (k: BodyKind) => k === 'car' || k === 'electric';

export function layout(v: Vehicle, H: Hull, rep: DamageReport | null, bias: number): BodyPatch[] {
  const f: Fit = { v, H, crush: crushOf(v, rep), rep, bias, out: [] };
  const kind = kindOf(v), ev = isElectric(v);
  switch (kind) {
    case 'car': carPatches(f); break;
    case 'electric': electricPatches(f); break;
    case 'bus': case 'truck': heavyPatches(f, kind === 'bus', ev); break;
    default: { const never: never = kind; return never; }
  }
  let lead: BodyPatch | null = null;
  for (const p of f.out) if (p.lick >= 0 && (!lead || p.lick < lead.lick)) lead = p;
  if (lead) lead.lick = lead.lights = lead.catches = 0;
  const pipe = ev ? null : readAnchors(v).exhaust;
  if (pipe) {
    const stack = pipe.y > 2, aside = !stack && pipe.z < H.stern - 0.8, s = pipe.x < 0 ? -1 : 1;
    const out = stack ? { x: 0, y: 1, z: 0 } : aside ? { x: s * 0.9, y: 0.3, z: 0.3 } : { x: 0, y: 0.3, z: 0.95 };
    new Kit(f).raw('pipe', pipe.x + (aside ? s * 0.05 : 0), pipe.y, pipe.z + (stack || aside ? 0 : 0.03), { width: 0.2, length: 0.2, shape: 'point', out, catches: 0.9, height: 0.3 }, 0, 0, 0).licksOnly = true;
  }
  return [...f.out.filter(vents), ...f.out.filter((p) => !vents(p))];
}

const vents = (p: BodyPatch) => p.vent > 0 && !p.licksOnly;
