
import type { AssetEntry } from '../../../../../core/assets.ts';
import type { Polygon, XZ } from '../../../../../core/data.ts';
import { yawForward } from '../../../../../core/geo.ts';
import type { InsetCut } from '../../../../../core/insets.ts';
import type { Model } from '../../../model.ts';
import { edgesOf, obb, obbPoint, polyArea, segDist, wings, type Edge, type OBB, type Ring } from '../../../poly.ts';

export const STOREY = 2;
const GROUND = 6;
export const WHOLE = 1e4;

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const tall = (v: unknown) => { const n = num(v); return n !== undefined && n >= 0.05 ? n : undefined; };

export interface Seat { y?: unknown; y_offset?: unknown; yaw?: unknown }
export interface Laid { y?: number; yaw?: number; center?: XZ; cover?: readonly { top: number; modelled?: boolean; center?: XZ; yaw?: number }[] }

export function frontTop(e: Pick<AssetEntry, 'scale' | 'extra'>, p: Seat, floor: number | undefined, laid?: Laid): number {
  const spec = (e.extra?.storefront ?? {}) as { modular_height_m?: unknown; mount_size_m?: unknown; fit?: unknown };
  const mount = Array.isArray(spec.mount_size_m) ? spec.mount_size_m[1] : undefined;
  const h = tall(spec.modular_height_m) ?? tall(mount) ?? tall(e.scale?.size_m?.[1]);
  const y = num(laid?.y) ?? num(floor);
  if (h === undefined || y === undefined) return WHOLE;
  let top = y + (num(p.y) ?? num(p.y_offset) ?? 0) + h;
  if (spec.fit === true) for (const c of laid?.cover ?? []) if (c.modelled) top = Math.max(top, c.top);
  return top;
}

export const insetTop = (c: Partial<Pick<InsetCut, 'box'>>) => num(c.box?.[4]) ?? WHOLE;

type Host = Pick<Model, 'b' | 'base' | 'height' | 'masses' | 'detail'>;

export function heldTo(m: Host, top: number): number {
  if (!(top < WHOLE) || !m.masses?.length) return WHOLE;
  const levels = m.b.levels || Math.round(m.height / 3.6);
  if (levels < 2) return WHOLE;
  let i = 0;
  m.masses.forEach((q, k) => { if (q.grounded && (!m.masses[i].grounded || q.area > m.masses[i].area)) i = k; });
  const q = m.masses[i], st = m.detail?.[i]?.style;
  const storey = st ? st.ground?.h ?? st.floorH : m.b.groundFloorHeight ?? m.b.floorHeight ?? m.height / levels;
  const held = Math.max(top, q.y0 + Math.min(storey, GROUND));
  const roof = Math.max(q.y1, ...m.masses.filter((o) => o.area > 60).map((o) => o.y1));
  return roof - held < STOREY ? WHOLE : held;
}

export interface Touch { top: number; sides: number;   plain?: boolean }

export interface Region extends OBB, Touch {   sides: number }
export const ALL = 15;

export function sidesOf(o: OBB, nx: number, nz: number) {
  const u = nx * o.ux + nz * o.uz, v = nz * o.ux - nx * o.uz;
  return (u > 0.5 ? 1 : u < -0.5 ? 2 : 0) | (v > 0.5 ? 4 : v < -0.5 ? 8 : 0);
}

export function frontSides(o: OBB, ring: Ring, at: XZ | undefined, yaw: unknown): number {
  const a = num(yaw), f = a === undefined ? undefined : yawForward(a);
  if (!at) return f ? sidesOf(o, f[0], f[1]) : ALL;
  let best: Edge | undefined, d = Infinity;
  for (const e of edgesOf(ring)) {
    if (e.len < 1) continue;
    const k = segDist(at[0], at[1], e.a, e.b).d + (f ? 6 * (1 - (e.nx * f[0] + e.nz * f[1])) : 0);
    if (k < d) { d = k; best = e; }
  }
  return best ? sidesOf(o, best.nx, best.nz) || ALL : ALL;
}

export function insetSides(o: OBB, ring: Ring, c: Partial<Pick<InsetCut, 'has' | 'box' | 'volumes'>>): number {
  if (!c.has || !c.box) return ALL;
  const spans = c.volumes?.length ? c.volumes.map((v) => (v.bottom + v.top) / 2) : [(c.box[1] + c.box[4]) / 2];
  const ys = [...new Set(spans.map((y) => Math.round(y * 2) / 2))];
  let sides = 0;
  for (const e of edgesOf(ring)) {
    const k = sidesOf(o, e.nx, e.nz);
    if (e.len < 1.5 || (sides & k) === k) continue;
    let hit = 0;
    for (let t = 0.5; t < e.len && hit < 2; t += 0.75) if (ys.some((y) => c.has!(e.a[0] + e.tx * t, y, e.a[1] + e.tz * t, 0.3))) hit++;
    if (hit >= 2 || (hit && e.len < 2.5)) sides |= k;
  }
  return sides || ALL;
}

export const regionOf = (ring: Ring, top: number, sides = ALL): Region => ({ ...obb(ring), top, sides });

const PARTS = 6;

export function partsOf(r: Region, poly: Polygon): Region[] {
  if (polyArea([poly[0]]) > 0.92 * 4 * r.hl * r.hw) return [r];
  for (const tol of [0.8, 2, 4]) {
    const w = wings([poly[0]], r, tol);
    if (!w || w.length < 2 || w.length > PARTS) continue;
    return w.map(({ a0, b0, a1, b1 }) => { const [cx, cz] = obbPoint(r, (a0 + a1) / 2, (b0 + b1) / 2); return { ...r, cx, cz, hl: (a1 - a0) / 2, hw: (b1 - b0) / 2 }; });
  }
  return [r];
}

export const RETURN = { deep: 3, inset: 0.4 };

export function onHeldSide(r: Region, x: number, z: number, nx: number, nz: number): boolean {
  if (r.sides === ALL) return true;
  const dx = x - r.cx, dz = z - r.cz;
  const u = dx * r.ux + dz * r.uz, v = dz * r.ux - dx * r.uz, nu = nx * r.ux + nz * r.uz, nv = nz * r.ux - nx * r.uz;
  const side = (bit: number, face: number, back: number, across: number) => !!(r.sides & bit) && (face > 0.5 || (back < RETURN.deep && across > RETURN.inset && face > -0.5));
  return side(1, nu, r.hl - u, r.hw - Math.abs(v)) || side(2, -nu, r.hl + u, r.hw - Math.abs(v)) || side(4, nv, r.hw - v, r.hl - Math.abs(u)) || side(8, -nv, r.hw + v, r.hl - Math.abs(u));
}
