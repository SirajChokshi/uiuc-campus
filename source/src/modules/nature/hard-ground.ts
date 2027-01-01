import { hardGrounds, type HardGround, type HardGrounds } from '../../core/hard-ground.ts';
import type { Plant } from './layout.ts';

export const EDGE = 0.7;

export function giveWay(list: Plant[], from: number, hard: HardGrounds = hardGrounds) {
  let any = false;
  for (let n = from; n < list.length; n++) {
    const p = list[n];
    if (p.hidden || p.kind === 'ivy') continue;
    if (hard.near(p.x, p.z, Math.min(0.8, 0.3 * Math.max(p.sx, p.sz)))) p.hidden = any = true;
  }
  return any;
}

export const touches = (g: HardGround, x: number, z: number, r: number) => g.maxX > x - r && g.minX < x + r && g.maxZ > z - r && g.minZ < z + r;
