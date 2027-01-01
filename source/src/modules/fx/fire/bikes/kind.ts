import type { Vehicle } from '../../../vehicles/api.ts';
import type { Model } from '../../../vehicles/model.ts';
import { classify } from '../../../vehicles/twowheel/profile.ts';
import { isShare } from '../../../vehicles/twowheel/ridefeel/share.ts';
import type { Fuel } from '../api.ts';

export type BikeKind = 'pedal' | 'ebike' | 'scooter' | 'moped';

interface Ride {
  model?: Model;
  modelId?: string;
  spec?: { name?: string; axles?: readonly number[]; r?: number; tw?: number };
  chassis?: { profile?: { cls?: string } } | null;
}

export const isBike = (v: { kind?: string }) => v.kind === 'bike' || v.kind === 'scooter';

export function bikeKind(v: Vehicle): BikeKind {
  const b = v as Vehicle & Ride, m = b.model, key = m?.key || b.modelId || '', name = b.spec?.name ?? '';
  if (/moped|moto/i.test(`${key} ${name}`) || b.chassis?.profile?.cls === 'moped') return 'moped';
  if (v.kind === 'scooter') return 'scooter';
  const told = v.object?.userData?.electric as boolean | undefined;
  const electric = told === true || !!m?.electric || /ebike|ecommuter|electric|veo/i.test(key);
  const share = !!m && isShare({ model: m });
  const cls = classify({ kind: 'bike', key, electric, standing: false, share }, { name });
  return cls === 'ebike' || cls === 'veo' || cls === 'cargo' ? 'ebike' : 'pedal';
}

export function bikeFuel(k: BikeKind): Fuel {
  switch (k) {
    case 'moped': case 'pedal': return 'vehicle';
    case 'ebike': case 'scooter': return 'battery';
    default: { const never: never = k; return never; }
  }
}

export interface BikeFrame {
  kind: BikeKind;
  fz: number; rz: number; fy: number; ry: number; r: number;
  tyre: number;
  sy: number; sz: number;
  standing: boolean;
  cy: number; cz: number;
  hy: number; hz: number;
}

export function bikeFrame(v: Vehicle): BikeFrame {
  const b = v as Vehicle & Ride, m = b.model, kind = bikeKind(v), l = v.size.z;
  const F = m?.wheels?.find((w) => w.front), R = m?.wheels?.find((w) => !w.front);
  const r = Math.min(0.5, Math.max(0.08, m?.wheelR || b.spec?.r || (kind === 'scooter' ? 0.15 : 0.32)));
  const fz = F?.z ?? b.spec?.axles?.[0] ?? -l * 0.32, rz = R?.z ?? b.spec?.axles?.[1] ?? l * 0.32;
  const standing = kind === 'scooter' && (m ? m.anim === 'ride_stand' : /kick|compact|longboard|plain/.test(b.modelId ?? ''));
  const top = m?.surface?.[1] ?? (standing ? r * 1.2 : v.seat?.y || v.size.y * 0.8), sy = standing ? Math.min(top, 0.3) : top, sz = m?.surface?.[2] ?? (standing ? 0 : v.seat?.z ?? 0.22);
  const hand = m?.fit?.hand, crank = m?.fit?.crank;
  const hz = fz + (b.model?.forkShift ?? 0) + 0.15, hy = Math.min(sy + 0.1, r * 2 + 0.25);
  return {
    kind, fz, rz, fy: F?.y || r, ry: R?.y || r, r, tyre: Math.max(0.05, b.spec?.tw || 0.06),
    sy, sz, standing, cy: crank ? sy + crank[1] : r * 0.95, cz: crank ? sz + crank[2] : sz - 0.15,
    hy: hand ? Math.min(hy, sy + hand[1] - 0.1) : hy, hz,
  };
}

export function bikeVent(f: BikeFrame) {
  switch (f.kind) {
    case 'moped': return { x: 0, y: f.ry + 0.08, z: f.rz - f.r * 0.9 };
    case 'ebike': return { x: 0, y: (f.cy + f.hy) / 2 + 0.05, z: (f.cz + f.hz) / 2 };
    case 'scooter': return f.standing ? { x: 0, y: f.sy, z: (f.fz + f.rz) / 2 } : { x: 0, y: f.ry + 0.05, z: (f.fz + f.rz) / 2 };
    case 'pedal': return { x: 0, y: f.ry + f.r, z: f.rz };
    default: { const never: never = f.kind; return never; }
  }
}
