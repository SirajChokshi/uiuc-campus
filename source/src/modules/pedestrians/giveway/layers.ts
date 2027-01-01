import { HIGHEST, LOWEST, type Ground, type Levels } from '../levels.ts';
import type { WalkNet } from '../network.ts';
import { cellKey } from '../util.ts';

const CELL = 8, MARGIN = 16;

export function layered(levels: Levels, net: WalkNet, ground: Ground) {
  const known = new Map<number, boolean>();
  const over = (x: number, z: number) => ground(x, z, HIGHEST) - ground(x, z, LOWEST) > 0.5;
  return (x: number, z: number) => {
    if (!levels.near(x, z)) return false;
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = cellKey(i, j);
    let v = known.get(k);
    if (v !== undefined) return v;
    const cx = (i + 0.5) * CELL, cz = (j + 0.5) * CELL, r = MARGIN + CELL / 2;
    v = false;
    for (const e of net.edgesNear(cx, cz, r)) {
      if (!e.deck && !e.bridge) continue;
      const q = e.line.sample(e.line.project(cx, cz));
      if (Math.hypot(q.x - cx, q.z - cz) < r) { v = true; break; }
    }
    for (let u = -1; u <= 1 && !v; u++) for (let w = -1; w <= 1 && !v; w++) v = over(cx + u * CELL * 1.5, cz + w * CELL * 1.5);
    known.set(k, v);
    return v;
  };
}
