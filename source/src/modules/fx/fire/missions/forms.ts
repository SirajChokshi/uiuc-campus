import type { V3 } from '../../../../core/physics.ts';
import type { FirePatch, Fuel, PatchShape } from '../api.ts';

export type MissionForm = 'window' | 'door' | 'roof' | 'car' | 'tank' | 'dumpster' | 'bin' | 'grease' | 'gas' | 'grill' | 'table' | 'transformer';

export interface FormLook {
  fuel: Fuel;
  size: V3;
  lift: number;
  creep: number;
  linger: number;
  height?: number;
  embers?: number;
  light?: number;
}

export interface CarFrame { fore: number; lift: number }

const v = (x: number, y: number, z: number): V3 => ({ x, y, z });

export const FORMS: Record<MissionForm, FormLook> = {
  window: { fuel: 'building', size: v(2, 1.5, 0.3), lift: 1, creep: 2.5, linger: 10, light: 1.1 },
  door: { fuel: 'building', size: v(1.3, 2.2, 0.3), lift: 0.3, creep: 2, linger: 10, height: 0.85, light: 1.2 },
  roof: { fuel: 'building', size: v(4.2, 0.4, 3), lift: 8, creep: 3.5, linger: 12, height: 1.2, embers: 1.3, light: 1.4 },
  car: { fuel: 'vehicle', size: v(1.85, 1.5, 4.6), lift: 0.9, creep: 3, linger: 10 },
  tank: { fuel: 'fuel', size: v(1.2, 0.6, 1), lift: 0.7, creep: 1.2, linger: 8, height: 1.1 },
  dumpster: { fuel: 'trash', size: v(2, 1.4, 1.5), lift: 1.5, creep: 2.2, linger: 10, height: 1.2 },
  bin: { fuel: 'trash', size: v(0.65, 1, 0.7), lift: 1, creep: 1.5, linger: 7, height: 1.1 },
  grease: { fuel: 'grease', size: v(1.2, 1, 0.85), lift: 1, creep: 1, linger: 8, height: 1.2 },
  gas: { fuel: 'gas', size: v(1.6, 1.2, 0.55), lift: 0.8, creep: 0.8, linger: 5, height: 1.4 },
  grill: { fuel: 'wood', size: v(0.75, 1, 0.55), lift: 1, creep: 1.6, linger: 8, height: 1.5, embers: 1.4 },
  table: { fuel: 'wood', size: v(1.8, 0.8, 1.6), lift: 0.8, creep: 2.8, linger: 9, height: 1.2 },
  transformer: { fuel: 'electric', size: v(1.1, 1.1, 1.1), lift: 0.9, creep: 1.5, linger: 7, height: 1.4, embers: 1.5 },
};

export const isForm = (f: string): f is MissionForm => Object.hasOwn(FORMS, f);

const WALL = 0.45;
const OUT = v(0, 0, -1);
const HALF = Math.PI / 2;

const patch = (shape: PatchShape, x: number, y: number, z: number, width: number, length: number, catches: number, more: Partial<FirePatch> & { part?: string } = {}): FirePatch =>
  ({ shape, at: v(x, y, z), width, length, catches, ...more });

function top(w: number, l: number, y: number, k = 1, z0 = 0): FirePatch[] {
  return [
    patch('area', 0, y + 0.03, z0, w * 0.75, l * 0.8, 0, { height: 1.15 * k }),
    patch('area', -w * 0.2, y, z0 - l * 0.1, w * 0.65, l * 0.85, 0.2, { height: 0.95 * k }),
    patch('area', w * 0.2, y, z0 + l * 0.05, w * 0.65, l * 0.85, 0.4, { height: k }),
    patch('area', 0.02 * w, y, z0 + l * 0.18, w * 0.8, l * 0.65, 0.6, { height: 0.9 * k }),
  ];
}

function opening(w: number, h: number, sill: number, room: number, door: boolean): FirePatch[] {
  const z = WALL, low = sill + h * 0.3, k = 1.5 + 0.15 * Math.min(2, Math.max(0, room)), deep = door ? 0.7 : 0.6;
  return [
    patch('opening', 0, low, z, w * 0.85, h * 0.6, 0, { out: OUT, height: 1.25 * k, smoke: 1.1 }),
    patch('opening', -w * 0.15, low + h * 0.03, z - 0.04, w * 0.7, h * 0.55, 0.15, { out: OUT, height: 1.15 * k, smoke: 0.8 }),
    patch('opening', w * 0.15, low + h * 0.05, z - 0.06, w * 0.7, h * 0.55, 0.3, { out: OUT, height: 1.1 * k, smoke: 0.8 }),
    patch('area', -w * 0.1, sill + 0.05, z - 0.25, w * 0.8, deep, 0.1, { height: k, smoke: 0.4 }),
    patch('area', w * 0.12, sill + 0.08, z - 0.3, w * 0.8, deep, 0.6, { height: 0.9 * k, smoke: 0.4 }),
  ];
}

function car(w: number, h: number, l: number, f: CarFrame): FirePatch[] {
  const s = f.fore < 0 ? -1 : 1, fore = Math.abs(f.fore), roof = h - f.lift, belt = h * 0.68 - f.lift, cab = Math.min(1.8, l * 0.4);
  const z = (d: number) => (d + fore) * s, hood = Math.max(0.6, Math.min(1.4, 2 * (l / 2 - fore)));
  const screen = -fore + hood / 2, side = w / 2 - 0.05, win = Math.max(0.4, roof - belt), back = l / 2 - 0.4;
  return [
    patch('area', 0, 0.02, 0, w * 0.85, hood * 1.2, 0, { part: 'bay', slope: 0.12 * s, height: 1.25 }),
    patch('area', 0, 0.06, z(screen - 0.1), w * 0.85, 1, 0.2, { part: 'bay', slope: 0.2 * s, height: 1.1 }),
    patch('area', 0, belt - 0.05, z(screen + cab * 0.5), w * 0.65, cab, 0.3, { part: 'cabin', height: 0.3 }),
    patch('opening', -side, belt + win * 0.45, z(screen + cab * 0.5), cab * 0.8, win, 0.4, { part: 'window', out: v(-1, 0, 0), yaw: HALF, height: 0.9 }),
    patch('opening', side, belt + win * 0.45, z(screen + cab * 0.5), cab * 0.8, win, 0.45, { part: 'window', out: v(1, 0, 0), yaw: HALF, height: 0.9 }),
    patch('area', 0, 0.05, z(back), w * 0.8, Math.max(0.8, back - screen - cab + 0.6), 0.7, { part: 'rear', height: 0.9 }),
  ];
}

export function formPatches(form: MissionForm, size: V3, o: { lift?: number; room?: number; car?: CarFrame } = {}): FirePatch[] {
  const w = size.x, h = size.y, l = size.z, lift = o.lift ?? FORMS[form].lift, y = h - lift, ground = -lift;
  switch (form) {
    case 'window': return opening(w, h, 0.15, o.room ?? 2, false);
    case 'door': return opening(w, h, -0.25, o.room ?? 2, true);
    case 'roof': return [
      ...top(w, l, 0.2),
      patch('seam', 0, 0.15, -l / 2 + 0.2, 0.4, w * 0.9, 0.45, { yaw: HALF, out: v(0, 0.8, -0.6), height: 1.2 }),
      patch('area', -w * 0.05, 0.25, -l * 0.15, w * 0.9, l * 0.7, 0.7, { height: 1.1 }),
    ];
    case 'car': return car(w, h, l, o.car ?? { fore: l * 0.35, lift });
    case 'tank': return [
      patch('area', 0, ground + 0.03, 0, w * 1.2, l * 1.2, 0, { height: 1 }),
      patch('jet', 0, 0, 0, 0.3, 0.3, 0.1, { out: v(0.2, 0.95, 0.2), height: 1.4 }),
      patch('area', 0, 0.05, 0, w, l, 0.25, { height: 1.2 }),
      patch('area', w * 0.25, ground + 0.03, l * 0.1, w * 1.1, l * 1.1, 0.45, { height: 0.9 }),
      patch('area', -w * 0.25, ground + 0.03, -l * 0.1, w * 1.1, l * 1.1, 0.65, { height: 0.9 }),
    ];
    case 'dumpster': return [
      ...top(w * 0.95, l * 0.95, y - 0.03, 1.1),
      patch('area', 0, y, -l * 0.2, w * 0.9, l * 0.65, 0.7, { height: 0.9 }),
    ];
    case 'bin': return [
      patch('area', 0, y, 0, w * 0.95, l * 0.95, 0, { height: 1.1 }),
      patch('area', -w * 0.15, y + 0.02, -l * 0.1, w * 0.75, l * 0.8, 0.3, { height: 0.95 }),
      patch('area', w * 0.15, y + 0.03, l * 0.1, w * 0.75, l * 0.8, 0.6, { height: 1 }),
    ];
    case 'grease': return [
      patch('area', 0, y, 0, w * 0.9, l * 0.9, 0, { height: 1.3 }),
      patch('area', -w * 0.15, y + 0.03, 0, w * 0.75, l * 0.85, 0.25, { height: 1.15 }),
      patch('area', w * 0.15, y + 0.02, 0.03, w * 0.75, l * 0.85, 0.45, { height: 1.2 }),
      patch('jet', 0.05, y + 0.05, 0, 0.4, 0.4, 0.6, { out: v(0, 1, 0), height: 1.3 }),
    ];
    case 'gas': return [
      patch('jet', 0, 0.1, -l / 2, 0.3, 0.3, 0, { out: v(0, 0.85, -0.5), height: 1.8 }),
      patch('area', 0, y - 0.1, 0, w * 0.7, l * 1.2, 0.2, { height: 1.2 }),
      patch('jet', -w * 0.2, y, 0, 0.25, 0.25, 0.4, { out: v(-0.1, 0.99, -0.05), height: 1.5 }),
      patch('area', w * 0.15, y - 0.05, 0, w * 0.7, l * 1.1, 0.6, { height: 1.1 }),
    ];
    case 'grill': return [
      patch('area', 0, y, 0, w * 0.85, l * 0.95, 0, { height: 1.1 }),
      patch('area', -w * 0.18, y, 0.02, w * 0.65, l * 0.85, 0.3, { height: 0.95 }),
      patch('area', w * 0.18, y + 0.02, -0.02, w * 0.65, l * 0.85, 0.6, { height: 1 }),
    ];
    case 'table': return [
      ...top(w, l * 0.65, y),
      patch('area', 0, y - 0.35, -l * 0.35, w * 0.9, l * 0.4, 0.5, { height: 0.9 }),
      patch('area', 0, y - 0.35, l * 0.35, w * 0.9, l * 0.4, 0.7, { height: 0.9 }),
    ];
    case 'transformer': return [
      patch('area', 0, y, 0, w * 0.8, l * 0.8, 0, { height: 1.1 }),
      patch('jet', 0, y + 0.1, 0, 0.2, 0.2, 0.15, { out: v(0.1, 1, 0), height: 1.5 }),
      patch('area', -w * 0.15, y - 0.05, -l * 0.1, w * 0.75, l * 0.85, 0.4, { height: 1 }),
      patch('area', w * 0.15, y - 0.03, l * 0.1, w * 0.75, l * 0.85, 0.65, { height: 1 }),
    ];
    default: { const never: never = form; return never; }
  }
}
