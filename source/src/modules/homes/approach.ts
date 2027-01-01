import type { Bounds, Building, WorldData, XZ } from '../../core/data.ts';
import { bbox, edgeDist, inRing } from '../world/util.ts';

export interface Approach { x: number; z: number; yaw: number; w: number; d: number }

export function strip(a: XZ, yaw: number, w: number, d: number): Approach {
  return { x: a[0] - (Math.cos(yaw) * w) / 2, z: a[1] + (Math.sin(yaw) * w) / 2, yaw, w, d };
}

export function touches(g: Approach, x: number, z: number, r: number) {
  const dx = x - g.x, dz = z - g.z, reach = g.w + g.d + r;
  if (Math.abs(dx) > reach || Math.abs(dz) > reach) return false;
  const c = Math.cos(g.yaw), s = Math.sin(g.yaw), u = dx * c - dz * s, v = dx * s + dz * c;
  return Math.hypot(Math.max(-u, u - g.w, 0), Math.max(-v, v - g.d, 0)) <= r;
}

const kept = new WeakMap<WorldData, Approach[]>();
const paved = new WeakMap<WorldData, { ring: XZ[]; b: Bounds }[]>();
export const keepOpen = (data: WorldData, list: Approach[]) => { kept.set(data, list); paved.set(data, []); };
export const keepPaved = (data: WorldData, ring: XZ[]) => void paved.get(data)?.push({ ring, b: bbox(ring) });

export function homeApproach(data: WorldData): (x: number, z: number, r?: number) => boolean {
  const list = kept.get(data) ?? [], own = paved.get(data) ?? [];
  const on = ({ ring, b }: (typeof own)[number], x: number, z: number, r: number) => x >= b.minX - r && x <= b.maxX + r && z >= b.minZ - r && z <= b.maxZ + r && (inRing(ring, x, z) || (r > 0 && edgeDist([ring], x, z) <= r));
  if (own.length) return (x, z, r = 0) => own.some((p) => on(p, x, z, r)) || list.some((g) => touches(g, x, z, r));
  return list.length ? (x, z, r = 0) => list.some((g) => touches(g, x, z, r)) : () => false;
}

export function approachRings(data: WorldData): XZ[][] {
  const rings = (kept.get(data) ?? []).map(({ x, z, yaw, w, d }): XZ[] => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return [[0, 0], [w, 0], [w, d], [0, d]].map(([u, v]): XZ => [x + u * c + v * s, z - u * s + v * c]);
  });
  return [...rings, ...(paved.get(data) ?? []).map((p) => p.ring)];
}

const stood = new WeakMap<WorldData, Map<string, Building>>();
export const keepStood = (data: WorldData) => void stood.set(data, new Map());
export const stand = (data: WorldData, id: string, b: Building) => void stood.get(data)?.set(id, b);

export function homeStands(data: WorldData): (id: string) => boolean {
  const ids = stood.get(data);
  return ids ? (id) => ids.has(id) : () => true;
}

export interface Grown { at: XZ; height: number; radius: number }
const TREES: Record<string, Grown[]> = {
  'osm:way/245487839': [{ at: [-426.9, -409.3], height: 10, radius: 5.5 }, { at: [-458.2, -435.7], height: 15, radius: 5.5 }],
};
export function homeTrees(data: WorldData): ((x: number, z: number) => Grown | undefined) | null {
  const list: Grown[] = [];
  for (const b of stood.get(data)?.values() ?? []) list.push(...(TREES[b.id] ?? []));
  return list.length ? (x, z) => list.find(({ at }) => Math.abs(at[0] - x) < 1.5 && Math.abs(at[1] - z) < 1.5) : null;
}
