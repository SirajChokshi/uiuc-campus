import type { Kit, SignSpot } from '../build.ts';
import type { MeshBuf } from '../mesh.ts';
import type { Model } from '../model.ts';
import type { Edge } from '../poly.ts';

interface Pass { lod: number; fine: boolean; col: MeshBuf | null; model: Model; kit?: Kit }

export const live = (c: Pass) => c.fine && !c.col && !!c.kit?.facade && !c.model.site;

export const keeps = (c: Pass) => c.lod === 0 || (c.lod === 1 && live(c));

export function strip(c: Pass & { m: MeshBuf }, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (c.lod) c.m.wall(e, s0, s1, y0, y1, s0, y0, d); else c.m.relief(e, s0, s1, y0, y1, d);
}

export function corniceSection(k: number, y: number, h: number, stepped: boolean, far: boolean): [number, number][] {
  const at = (o: number, t: number): [number, number] => [o * k, y - h + t * h], cap: [number, number] = [0, y + 0.05];
  if (k < 0.25) return far ? [at(0, 0), at(0.3, 0.15), at(1, 0.5), at(1, 1), cap] : [at(0, 0), at(0.3, 0), at(0.3, 0.3), at(1, 0.5), at(1, 1), cap];
  if (stepped) return far ? [at(0, 0), at(0.18, 0.1), at(1, 0.85), at(1, 1), cap] : [at(0, 0), at(0.18, 0.08), at(0.18, 0.3), at(0.4, 0.38), at(0.4, 0.55), at(0.65, 0.63), at(0.65, 0.78), at(1, 0.85), at(1, 1), cap];
  const f = Math.max(0.08, 0.1 * k) / k;
  return far ? [at(f, 0), at(f, 0.42), at(0.84, 0.62), at(1, 1), cap] : [at(0, 0), at(f, 0.03), at(f, 0.42), at(0.3, 0.6), at(0.84, 0.63), at(0.84, 0.8), at(1, 0.97), at(1, 1), cap];
}

export const standsIn = (c: Pass) => c.lod === 0 && live(c) && c.kit!.close?.(c.model) === false;
