import type { Area, Road } from '../../core/data.ts';
import type { VehicleKind } from './api.ts';

export type Pool = 'private' | 'fuel' | 'work' | 'shared' | 'own';

type Mix = readonly [VehicleKind, number][];

export interface Use {
  fill: number; vary: number;
  mix: Mix;
  pool?: Pool;
  paid?: boolean;
  reserved?: boolean;
}

const ANY: Mix = [['sedan', 34], ['suv', 30], ['hatchback', 14], ['pickup', 11], ['van', 5], ['sports', 4], ['sedan', 2]];
const VISITOR: Mix = [['sedan', 38], ['hatchback', 20], ['suv', 27], ['pickup', 7], ['van', 3], ['sports', 5]];
const PERMIT: Mix = [['sedan', 42], ['hatchback', 24], ['suv', 24], ['pickup', 5], ['van', 2], ['sports', 3]];
const STAFF: Mix = [['sedan', 36], ['suv', 38], ['hatchback', 12], ['pickup', 8], ['van', 4], ['sports', 2]];
const MIXED: Mix = [['sedan', 40], ['hatchback', 22], ['suv', 27], ['pickup', 6], ['van', 2], ['sports', 3]];
const FLEET: Mix = [['pickup', 34], ['van', 32], ['suv', 24], ['sedan', 10]];

export const LOT: Use = { fill: 0.35, vary: 0.45, mix: ANY };
export const CURB: Use = { fill: 0.25, vary: 0.45, mix: ANY };
export const BAY: Use = { fill: 0.45, vary: 0.4, mix: ANY };

const meteredLot: Use = { fill: 0.4, vary: 0.25, mix: VISITOR, pool: 'private' };
const meteredCurb: Use = { fill: 0.38, vary: 0.22, mix: VISITOR, pool: 'private', paid: true };
const permitCurb: Use = { fill: 0.38, vary: 0.22, mix: PERMIT, pool: 'private', reserved: true };

const LOT_USES: Record<string, Use> = {
  metered: meteredLot,
  'faculty/staff rental': { fill: 0.45, vary: 0.25, mix: STAFF, pool: 'private', reserved: true },
  'faculty/staff/student rental': { fill: 0.48, vary: 0.25, mix: MIXED, pool: 'private', reserved: true },
  'department rental': { fill: 0.4, vary: 0.2, mix: FLEET, pool: 'work', reserved: true },
  'alternate rental': { fill: 0.06, vary: 0.1, mix: MIXED, pool: 'private' },
  shuttle: { fill: 0.15, vary: 0.15, mix: MIXED, pool: 'private' },
};

const lookup = (t: Record<string, Use>, k: string | undefined) => (k && Object.hasOwn(t, k.toLowerCase()) ? t[k.toLowerCase()] : undefined);

export const lotUse = (a: Area | undefined, fallback: Use = LOT): Use => lookup(LOT_USES, a?.tags?.parking_use) ?? fallback;

export function curbUse(r: Road, side: number, meter = false): Use {
  const t = r.tags, k = meter ? 'metered' : t?.[`parking:kind:${side > 0 ? 'right' : 'left'}`] ?? t?.['parking:kind:both'];
  if (k === 'permit') return permitCurb;
  if (k !== 'metered') return CURB;
  const usd = Number(t?.['parking:usd_per_hour']);
  return usd > 0 ? { ...meteredCurb, fill: meteredCurb.fill + Math.min(0.06, Math.max(-0.06, (usd - 0.75) * 0.12)) } : meteredCurb;
}

export const occupancy = (u: Use, r: number) => u.fill + r * u.vary;

export function pickKind(r: number, u: Use = LOT): VehicleKind {
  let t = r * 100;
  for (const [k, w] of u.mix) { if ((t -= w) < 0) return k; }
  return 'sedan';
}

export const capacityOf = (tags: Record<string, string> | undefined) => {
  const n = parseInt(tags?.capacity ?? '', 10);
  return n > 0 ? n : 0;
};
