import type { XZ } from './data.ts';

export const INDOOR_KINDS = ['generated', 'plan', 'hero', 'walkin', 'home'] as const;
export type IndoorKind = (typeof INDOOR_KINDS)[number];

export interface SavedInterior {
  kind: IndoorKind;
  building: string;
  id: string;
  level: number;
  x: number; y: number; z: number; yaw: number;
  floor?: number;
  door?: XZ;
  atHome?: boolean;
  alone?: boolean;
  back?: { x: number; y: number; z: number; yaw: number };
}

const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length < 300;
const finite = (...v: unknown[]) => v.every((n) => typeof n === 'number' && Number.isFinite(n));
export const r2 = (v: number) => Math.round(v * 100) / 100;

export function savedInterior(v: unknown): SavedInterior | null {
  const q = v as Partial<SavedInterior> | null | undefined;
  if (!q || typeof q !== 'object' || !INDOOR_KINDS.includes(q.kind as IndoorKind) || !text(q.building) || !text(q.id) || !finite(q.level, q.x, q.y, q.z, q.yaw)) return null;
  const { kind, building, id, level, x, y, z, yaw } = q as SavedInterior;
  const out: SavedInterior = { kind, building, id, level, x, y, z, yaw };
  if (finite(q.floor)) out.floor = q.floor;
  if (Array.isArray(q.door) && q.door.length === 2 && finite(q.door[0], q.door[1])) out.door = [q.door[0], q.door[1]];
  if (q.atHome === true) out.atHome = true;
  if (q.alone === true) out.alone = true;
  if (q.back && finite(q.back.x, q.back.y, q.back.z, q.back.yaw)) out.back = { x: q.back.x, y: q.back.y, z: q.back.z, yaw: q.back.yaw };
  return out;
}

export function need(ok: unknown, why: string): asserts ok { if (!ok) throw new Error(why); }
