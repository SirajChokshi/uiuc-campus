import type { Builder } from '../build-chunk.ts';
import type { Model } from '../model.ts';
import { packGrid } from './mem-wheap-grid.ts';

export const FURNITURE_SPENT = ['occ', 'spaced', 'fences', 'rails', 'curbs', 'fountains', 'hasAsset', 'beacons', 'flashed', 'rules', 'full', 'crowns', 'partial', 'masts', 'loose', 'fitted', 'held', 'walled', 'pylons', 'authored', 'art', 'stood'];
export const GRAPH_SPENT = ['snap', 'alias'];
export const PAGE_ONLY = { F: ['entries'], g: ['byId', 'byRoad', 'within'] };

function drop(owner: object, names: string[]) {
  const o = owner as Record<string, unknown>;
  for (const n of names) o[n] = null;
}

export function releaseModel(M: Model) {
  drop(M.F, FURNITURE_SPENT);
  drop(M.g, GRAPH_SPENT);
  M.L.cover = packGrid(M.L.cover);
  M.g.segs = packGrid(M.g.segs);
  M.F.bld = packGrid(M.F.bld);
}

export function releaseWorker({ M }: Builder) {
  releaseModel(M);
  M.F.racks.close();
  drop(M.F, PAGE_ONLY.F);
  drop(M.g, PAGE_ONLY.g);
}
