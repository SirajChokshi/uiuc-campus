import type { Item } from '../furnish.ts';
import type { Mesher } from '../mesher.ts';
import type { Sheet } from './rule-workshop-art.ts';
import type { Trade } from './swap-goods-bench.ts';
import { drawStocked } from './swap-goods.ts';

type Fitted = Item & { fix?: string };
export type Stocked = 'rack' | 'load' | 'sacks' | 'table' | 'shelving';
const KIND: Record<Stocked, [string, [number, number, number]]> = {
  rack: ['rack', [2.7, 3.2, 1.1]], load: ['crates', [1.2, 1.3, 1.0]], sacks: ['crates', [1.2, 1.1, 1.0]], table: ['workbench', [2.2, 0.92, 1.1]], shelving: ['shelf', [1.8, 2.1, 0.6]],
};
export const isStocked = (p: string): p is Stocked => Object.hasOwn(KIND, p);

export function stocked(p: Stocked, trade: Trade, room: number, tint: number, size = KIND[p][1]): Fitted {
  const [w, h, d] = size;
  return { kind: KIND[p][0], src: p, x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: true, tint: Math.abs(tint) % 12, room, fix: `wt:stock:${p}:${trade}` };
}

export const drawStock = (M: Mesher, it: Fitted, sheet: Sheet, fine: boolean, scale: number) =>
  drawStocked(M, { ...it, fix: `swap:${it.fix!.slice(9)}` }, sheet, fine, scale);
