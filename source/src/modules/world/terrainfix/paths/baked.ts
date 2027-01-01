import type { AssetEntry } from '../../../../core/assets.ts';
import type { Tile } from './aprons.ts';

export const DIR = 'modules/world/terrainfix/paths', NAME = 'aprons.json', FILE = `${DIR}/${NAME}`;
export const VERSION = 1;

export interface Site { id: string; of: string; probe: number[]; tiles: Tile[] }
export interface Baked { version: number; stamp: string; sites: Site[] }

const r = (v: number) => Math.round(v * 100);
export function heroKey(e: AssetEntry) {
  const h = (e.extra?.hero ?? {}) as { origin?: number[] };
  return [e.extra?.revision ?? '', ...(h.origin ?? []).map(r), ...(e.lods ?? []).map((l) => l?.triangles ?? 0)].join('|');
}
export const landmarkKey = (origin: readonly number[]) => origin.map(r).join('|');

export function fresh(b: Baked | null | undefined, keyOf: (id: string) => string | undefined, grade: (x: number, z: number) => number): Tile[] {
  if (!b || b.version !== VERSION || !b.stamp || !Array.isArray(b.sites)) return [];
  const out: Tile[] = [];
  for (const s of b.sites) {
    if (!s || keyOf(s.id) !== s.of || !Array.isArray(s.probe) || !Array.isArray(s.tiles)) continue;
    let same = true;
    for (let k = 0; k + 2 < s.probe.length; k += 3) if (!(Math.abs(grade(s.probe[k], s.probe[k + 1]) - s.probe[k + 2]) < 0.02)) same = false;
    if (same) out.push(...s.tiles);
  }
  return out;
}
