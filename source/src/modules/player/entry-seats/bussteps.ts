import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp } from '../camrig/math.ts';

type P3 = readonly [number, number, number];
interface Notes {
  anchors?: Record<string, unknown>;
  pivots?: Record<string, unknown>;
  doors?: Record<string, { width_m?: number; inside?: string }>;
  interior?: { floor_y?: number; ceiling_y?: number; z_range?: [number, number] };
}
type Bodied = Vehicle & { model?: { key?: string; doorTime?: number }; flap?: number; trailer?: { bend: number } | null; leaves?: { leaves: { open: number }[] } | null };

export interface Tread { x: number; y: number }

export interface Doorway {
  z: number; width: number;
  treads: Tread[];
  floor: number; ceiling: number;
  top: number;
  seat: { x: number; y: number; z: number };
  cab: boolean;
}

const isP3 = (p: unknown): p is P3 => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every(Number.isFinite);
const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

const RISE = 0.22, DEPTH = 0.25;

export function flight(x: number, low: number, floor: number): Tread[] {
  const n = Math.max(0, Math.round((floor - low) / RISE)), out: Tread[] = [];
  for (let i = 0; i < n; i++) out.push({ x: x - i * DEPTH, y: low + ((floor - low) * i) / n });
  out.push({ x: x - n * DEPTH, y: floor });
  return out;
}

export function doorwayOf(ctx: Ctx | undefined, v: Vehicle): Doorway {
  const hw = v.size.x / 2, hl = v.size.z / 2, d = v.doorFor?.('driver'), seats = v.cabin?.seats;
  const key = (v as Bodied).model?.key ?? v.modelId, N = (key ? ctx?.assets?.entries?.get?.(key)?.extra : undefined) as Notes | undefined;
  const front = N?.doors?.door_front, inside = N?.anchors?.[front?.inside ?? 'anchor_entry_front'], sill = N?.pivots?.door_front;
  const s = seats?.[0]?.at ?? v.seat;
  const z = d?.id === 'bus' ? d.center.z : -hl + 1;
  const seat = { x: s?.x ?? -0.7, y: s?.y ?? 0.95, z: s?.z ?? z };
  const cushion = seats?.[1]?.at.y;
  const floor = isP3(inside) ? clamp(inside[1], 0.2, 1.6) : cushion ? clamp(cushion - 0.45, 0.3, 1.4) : 0.4;
  const edge = isP3(sill) ? Math.min(hw, Math.abs(sill[0])) : hw - 0.04;
  const low = isP3(sill) ? clamp(sill[1], 0.2, floor) : Math.min(floor, 0.4);
  const treads = flight(edge, low, floor), last = treads[treads.length - 1];
  const room = N?.interior, ceiling = num(room?.ceiling_y) ? room.ceiling_y : v.size.y - 0.3;
  return {
    z, width: num(front?.width_m) ? clamp(front.width_m, 0.7, 1.4) : 1.1, treads, floor, ceiling,
    top: Math.min(last.x - 0.3, isP3(inside) ? Math.max(inside[0], last.x - 0.45) : 0.55),
    seat, cab: seat.z < z - 0.5 && (room?.z_range?.[0] ?? -hl) > seat.z,
  };
}

export function treadAt(w: Doorway, x: number) {
  let y = -Infinity;
  for (const t of w.treads) if (x <= t.x) y = t.y;
  return y;
}

export function doorsOpen(v: Vehicle) {
  const b = v as Bodied;
  if (b.model?.doorTime && b.flap !== undefined) return b.flap * b.flap * (3 - 2 * b.flap);
  return 1;
}

const OPENING = 0.32;

export function hurryDoors(v: Vehicle, dt: number) {
  const b = v as Bodied, slow = b.model?.doorTime;
  if (!slow || slow <= OPENING || b.flap === undefined || b.flap >= 1) return;
  const opening = (b.leaves?.leaves[0]?.open ?? 0) > 0 || (v.owner === 'transit' && b.flap > 0);
  if (opening) b.flap = Math.min(1, b.flap + dt * (1 / OPENING - 1 / slow));
}

export const bent = (v: Vehicle) => Math.abs((v as Bodied).trailer?.bend ?? 0) > 0.12;
