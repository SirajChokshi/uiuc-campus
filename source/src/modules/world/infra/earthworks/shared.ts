import type { Kit } from '../kit.ts';
import { tuftSize } from './seams-plants-tufts.ts';

export const COVER = 'earthworks.cover', FRINGE = 'earthworks.fringe', SCRUB = 'earthworks.scrub';

export const MIX_SOIL = 0, MIX_RIPRAP = 1, MIX_LESSER = 2;
export const MIX_SPAN = 512;


export const CREST = 2;
export const KEEP = 6;
export const REACH = 9;

export const Plant = { Grass: 0, Seeded: 1, Dry: 2, Goldenrod: 3, Forb: 4, Bramble: 5, Leaves: 6, LeavesAlt: 7 };

const byte = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));

export function vert(k: Kit, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, mix: number, a: number, b: number, cover: number, light: number) {
  k.pos.push(x, y, z); k.nor.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127));
  k.uv.push(u, Math.min(Math.max(v, 1), MIX_SPAN - 2) + mix * MIX_SPAN);
  k.col.push(byte(a), byte(b), byte(cover), byte(light / 1.5));
  return k.n - 1;
}

export function plant(k: Kit, x: number, y: number, z: number, cell: number, yaw: number, h: number, wide: number, light: number, lx = 0, lz = 0, fit = true) {
  if (!k.idx.length) k.idx.push(0, 0, 0);
  if (fit) [h, wide] = tuftSize(cell, h, wide);
  k.pos.push(x, y, z); k.nor.push(Math.round(lx * 127), 0, Math.round(lz * 127)); k.uv.push(yaw, h);
  k.col.push(cell, byte(wide / 2.4), byte(light / 1.5), 255);
}
