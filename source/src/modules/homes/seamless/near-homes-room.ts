
import type { Budget, Bytes } from '../../../core/memcap/index.ts';
import { nearHomeStats } from './near-homes.ts';

interface Home { ahead: { coming: boolean }; lods: { obj?: unknown }[]; away(x: number, z: number): number; evict(i: number): void }

export function roomIn(b: Budget, need: Bytes) {
  if (!b.active) return true;
  const u = b.measure(), l = b.limits;
  return !b.tight() && u.cpu + need.cpu <= l.cpu.soft && u.gpu + need.gpu <= l.gpu.soft && u.cpu + u.gpu + need.cpu + need.gpu <= l.total * 0.92;
}

export function freeFarther<H extends Home>(homes: readonly H[], self: H, x: number, z: number, d: number, idle: (e: H) => boolean, vacate: (e: H) => void, enough: () => boolean) {
  const list = homes.filter((e) => e !== self && e.lods.length > 1 && !e.ahead.coming && e.away(x, z) > d && idle(e)).sort((a, b) => b.away(x, z) - a.away(x, z));
  let n = 0;
  for (const e of list) {
    if (enough()) break;
    vacate(e);
    e.evict(0);
    if (!e.lods[0].obj) n++;
  }
  nearHomeStats.freed += n;
  return n;
}
