
import type { XZ } from '../../../core/data.ts';
import type { MenuItem } from '../../hud/api.ts';

type Obj = Record<string, unknown>;
const objs = (v: unknown) => (Array.isArray(v) ? v.filter((q): q is Obj => !!q && typeof q === 'object') : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function withElevators(m: Obj): Obj[] {
  const links = objs(m.links);
  if (!Array.isArray(m.elevators)) return links;
  const last = new Map<unknown, Obj>(), out = [...links];
  const front = (s: Obj) => {
    const [x, z] = s.at as number[], yaw = s.yaw as number;
    return { at: [x - Math.sin(yaw) * 0.6, z - Math.cos(yaw) * 0.6], ...(fin(s.y) && { y: s.y }), yaw };
  };
  const stops = objs(m.elevators).filter((s) => fin(s.level) && fin(s.yaw) && Array.isArray(s.at) && s.at.length === 2 && s.at.every(fin)).sort((a, b) => (a.level as number) - (b.level as number));
  for (const s of stops) {
    const p = last.get(s.shaft);
    last.set(s.shaft, s);
    if (p && p.level !== s.level) out.push({ kind: 'elevator', mode: 'teleport', from: p.level, to: s.level, ...front(p), arrive: front(s) });
  }
  return out;
}

export interface StopFrame { x: number; z: number; ox: number; oz: number; rx: number; rz: number }

export const across = (s: StopFrame, x: number, z: number) => (x - s.x) * s.rx + (z - s.z) * s.rz;
export const depth = (s: StopFrame, x: number, z: number) => -((x - s.x) * s.ox + (z - s.z) * s.oz);
export const spot = (s: StopFrame, a: number, d: number): XZ => [s.x + s.rx * a - s.ox * d, s.z + s.rz * a - s.oz * d];

export const TAKE = 'Take elevator', MENU = 'Elevator';

export function floorMenu(here: number, label: string, others: readonly { level: number; item: MenuItem }[]): MenuItem[] {
  const lines = [...others, { level: here, item: { label, detail: 'You are here', disabled: true, run: () => {} } }];
  return lines.sort((a, b) => b.level - a.level).map((q) => q.item);
}

export const rideTime = (from: number, to: number) => Math.min(2.5, Math.max(1.3, 1 + Math.abs(to - from) * 0.3));
