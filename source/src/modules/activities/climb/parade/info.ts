import type { AssetEntry } from '../../../../core/assets.ts';
import type { RideFit } from '../../../characters/api.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';

export type V3 = [number, number, number];
export type ParadeKind = 'float' | 'vehicle' | 'mount' | 'prop' | 'held' | 'pickup';

export interface Limit { axis: 'x' | 'y' | 'z'; min: number; max: number }
export interface Sway { axis: V3; deg: number; hz: number }

export interface Placement { at: V3; yaw?: number; scale?: number | V3 }
export type Fit = V3 | [number, number, number, number] | Placement;
export interface Fits {
  mount?: string; anchor?: string; reference?: string;
  side?: 'left' | 'right';
  body_m?: V3; at?: V3; scale?: number | V3;
  by_model?: Record<string, Fit>;
  fallback?: Record<string, [number, number]> | V3;
  fallback_z?: Record<string, number>;
  rule?: { x: number; y: number; z: number; z_len?: number; s?: number; s_min?: number; s_max?: number };
  [k: string]: unknown;
}
export interface Ride { kind: VehicleKind; model?: string; pose?: string; seat?: V3; seat_offset_m?: V3; fit?: RideFit; [k: string]: unknown }

export interface ParadeInfo {
  kind: ParadeKind;
  title?: string; order?: number; replaces?: string;
  rival?: boolean;
  flat?: boolean;
  deck_m?: number; wheel_radius_m?: number;
  states?: string[];
  limits?: Record<string, Limit>;
  sway?: Record<string, Sway>;
  fits?: Fits;
  text_area?: Record<string, { size_m: [number, number]; center: V3 }>;
  glow?: string;
  ride?: Ride;
  fx?: Record<string, { direction?: V3; [k: string]: unknown }>;
  size: V3;
  solids: { center: V3; size: V3 }[];
  [k: string]: unknown;
}

type Col = { type?: string; center?: V3; size?: V3; parts?: Col[] };

export function infoOf(e: AssetEntry | undefined): ParadeInfo | null {
  const p = e?.extra?.parade as ParadeInfo | undefined;
  if (!e || !p || typeof p !== 'object') return null;
  const col = e.collider as Col | undefined;
  const solids = (col?.parts ?? (col ? [col] : [])).flatMap((c) => (c.size ? [{ center: c.center ?? [0, c.size[1] / 2, 0] as V3, size: c.size }] : []));
  return { ...p, size: e.scale?.size_m ?? [1, 1, 1], solids };
}

export function fitOn(fits: Fits = {}, v: Pick<Vehicle, 'kind' | 'size' | 'modelId' | 'seat'>, over?: Fit, right = false): Placement {
  const { fallback: f, fallback_z, rule: r, at: a, body_m: b } = fits, { x, y, z } = v.size, seat = v.seat?.z;
  const given = over ?? (v.modelId ? fits.by_model?.[v.modelId] : undefined);
  const k = Array.isArray(f) ? undefined : f?.[v.kind] ?? f?.default, kz = fallback_z?.[v.kind] ?? fallback_z?.default;
  let p: Placement = { at: a && b ? [a[0] * x / b[0], a[1] * y / b[1], a[2] * z / b[2]] : a ?? [0, y, 0], scale: fits.scale ?? 1 };
  if (given) p = Array.isArray(given) ? { at: [given[0], given[1], given[2]], scale: given[3] ?? p.scale } : { scale: p.scale, ...given };
  else if (r) p = {
    at: [-r.x * x, r.y * y, seat === undefined && r.z_len !== undefined ? r.z_len * z : (seat ?? 0) + r.z],
    scale: r.s ? Math.min(r.s_max ?? Infinity, Math.max(r.s_min ?? 0, y * r.s)) : p.scale,
  };
  else if (Array.isArray(f)) p.at = [f[0] * x, f[1] * y, (seat ?? 0) + f[2]];
  else if (k) p.at = [0, y + k[1], z * k[0]];
  else if (kz !== undefined) p.at = [0, y - 0.03, z * kz];
  if (!right || over || fits.side || !p.at[0]) return p;
  return { ...p, at: [-p.at[0], p.at[1], p.at[2]], yaw: (p.yaw ?? 0) + Math.PI };
}
