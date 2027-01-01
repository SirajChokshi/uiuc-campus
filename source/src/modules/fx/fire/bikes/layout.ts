import type { V3 } from '../../../../core/physics.ts';
import type { FirePatch, PatchShape } from '../api.ts';
import { bikeVent, type BikeFrame } from './kind.ts';

export type BikePart = 'engine' | 'tank' | 'battery' | 'tyre' | 'saddle' | 'spill';

export interface BikePatch extends FirePatch {
  part: BikePart;
  rest: V3;
  side: number;
  vent: number;
  plume: number;
  lights: number;
  tall: number;
  aim: V3 | null;
  rim: number;
}

function patch(part: BikePart, shape: PatchShape, x: number, y: number, z: number, width: number, length: number, lights: number, vent: number, plume: number, more: Partial<BikePatch> = {}): BikePatch {
  const side = Math.abs(x) > 0.02 ? Math.sign(x) : 0;
  return {
    part, shape, at: { x, y, z }, rest: { x, y, z }, width, length, catches: lights, lights, side, vent, plume, smoke: plume,
    tall: 1, aim: null, rim: 0, ...more,
  };
}

function tyre(f: BikeFrame, y: number, z: number, from: number, to: number, n: number, vent: number, tall: number): BikePatch[] {
  const out: BikePatch[] = [], seg = Math.max(0.08, ((Math.PI * 2 * f.r) / n) * 0.8);
  for (let i = 0; i < n; i++) {
    const k = Math.ceil(i / 2) * (i % 2 ? 1 : -1), a = (k * Math.PI * 2) / n;
    out.push(patch('tyre', 'seam', 0, y + Math.cos(a) * f.r, z + Math.sin(a) * f.r, f.tyre + 0.03, seg, from + ((to - from) * i) / Math.max(1, n - 1), i ? vent * 0.3 : vent, 0.6, { tall, rim: a }));
  }
  return out;
}

export function bikePatches(f: BikeFrame, front = false, bias = 0): BikePatch[] {
  const s = bias < 0 ? -1 : 1, o = bikeVent(f), out: BikePatch[] = [];
  const rear = (a: number, b: number, n: number, vent = 0) => tyre(f, f.ry, f.rz, a, b, n, vent, 0.8);
  const fore = (a: number, b: number, n: number, vent = 0) => tyre(f, f.fy, f.fz, a, b, n, vent, 0.8);
  switch (f.kind) {
    case 'moped': {
      const tz = f.sz - 0.12, ty = f.sy - 0.15;
      out.push(
        patch('engine', 'area', 0, o.y + 0.08, o.z, 0.25, 0.35, 0, 1, 1, { tall: 1.2 }),
        patch('engine', 'seam', s * 0.15, o.y, o.z, 0.08, 0.4, 0.08, 0.8, 0.8, { aim: { x: s * 0.8, y: 0.6, z: 0 }, tall: 1.1 }),
        patch('engine', 'seam', -s * 0.15, o.y, o.z, 0.08, 0.4, 0.15, 0.6, 0.8, { aim: { x: -s * 0.8, y: 0.6, z: 0 }, tall: 1.1 }),
        patch('tank', 'seam', 0, ty, tz, 0.08, 0.4, 0.35, 0.2, 1, { tall: 1.5 }),
        patch('tank', 'area', 0, ty + 0.05, tz, 0.3, 0.35, 0.45, 0, 1, { tall: 1.5 }),
        patch('tank', 'jet', s * 0.14, ty, tz, 0.15, 0.15, 0.5, 0, 0.6, { aim: { x: s * 0.7, y: 0.7, z: 0 }, tall: 1.4 }),
        patch('saddle', 'area', 0, f.sy, f.sz + 0.08, 0.25, 0.5, 0.6, 0, 0.8, { tall: 1 }),
        patch('spill', 'area', 0, 0, tz, 0.7, 0.8, 0.65, 0, 0.6, { tall: 0.7 }),
        ...rear(0.55, 0.75, 3), ...fore(0.75, 0.85, 3),
      );
      break;
    }
    case 'ebike': {
      const dz = f.cz - f.hz, dy = f.cy - f.hy, len = Math.hypot(dz, dy) * 0.7, slope = dy / Math.max(0.1, dz);
      for (let i = 0; i < 3; i++) {
        const k = i === 0 ? 0 : i === 1 ? 1 : -1;
        out.push(patch('battery', 'area', 0, o.y + (k * dy * 0.22) + 0.04, o.z + k * dz * 0.22, 0.12, len / 2.5, i * 0.1, i ? 0.6 : 1, 0.9, { slope: Math.max(-1.5, Math.min(1.5, slope)), tall: 1.3 }));
      }
      out.push(
        patch('battery', 'jet', s * 0.06, o.y, o.z, 0.12, 0.12, 0.2, 0.5, 0.7, { aim: { x: s * 0.95, y: 0.3, z: 0 }, tall: 1.6 }),
        patch('battery', 'jet', -s * 0.06, o.y + dy * 0.15, o.z + dz * 0.15, 0.12, 0.12, 0.35, 0.3, 0.7, { aim: { x: -s * 0.95, y: 0.3, z: 0 }, tall: 1.6 }),
        patch('saddle', 'area', 0, f.sy + 0.02, f.sz, 0.15, 0.25, 0.55, 0, 0.6, { tall: 1 }),
        ...rear(0.5, 0.75, 4), ...fore(0.65, 0.85, 4),
      );
      break;
    }
    case 'scooter': {
      const len = (f.rz - f.fz) * 0.55;
      for (let i = 0; i < 3; i++) {
        const k = i === 0 ? 0 : i === 1 ? 1 : -1;
        out.push(patch('battery', 'area', 0, o.y + 0.02, o.z + k * len * 0.32, 0.16, len * 0.35, i * 0.1, i ? 0.6 : 1, 0.9, { tall: 1.3 }));
      }
      out.push(
        patch('battery', 'jet', s * 0.09, o.y - 0.02, o.z, 0.12, 0.12, 0.2, 0.5, 0.7, { aim: { x: s * 0.97, y: 0.25, z: 0 }, tall: 1.6 }),
        patch('battery', 'jet', -s * 0.09, o.y - 0.02, o.z + len * 0.2, 0.12, 0.12, 0.35, 0.3, 0.7, { aim: { x: -s * 0.97, y: 0.25, z: 0 }, tall: 1.6 }),
        patch('battery', 'seam', 0, o.y, o.z, 0.06, len, 0.4, 0.3, 0.5, { tall: 1.2 }),
        ...rear(0.55, 0.7, 3), ...fore(0.7, 0.85, 3),
      );
      if (!f.standing) out.push(patch('saddle', 'area', 0, f.sy + 0.02, f.sz, 0.2, 0.3, 0.6, 0, 0.7, { tall: 1 }));
      break;
    }
    case 'pedal':
      out.push(
        ...(front ? fore(0, 0.45, 6, 1) : rear(0, 0.45, 6, 1)),
        patch('saddle', 'area', 0, f.sy + 0.02, f.sz + 0.04, 0.16, 0.15, 0.35, 0.2, 0.7, { tall: 1.1 }),
        patch('saddle', 'area', 0, f.sy + 0.02, f.sz - 0.08, 0.1, 0.12, 0.5, 0, 0.5, { tall: 1 }),
        ...(front ? rear(0.55, 0.85, 6) : fore(0.55, 0.85, 6)),
      );
      break;
    default: { const never: never = f.kind; return never; }
  }
  for (const p of out) {
    p.height = p.tall;
    if (p.aim) p.out = { ...p.aim };
    if (p.part === 'tyre') p.slope = Math.max(-2, Math.min(2, -Math.tan(p.rim)));
  }
  return out;
}
