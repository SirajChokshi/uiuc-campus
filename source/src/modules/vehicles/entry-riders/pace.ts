import type { Vehicle } from '../api.ts';
import { hands, type Grip } from '../entry-hands/grip.ts';

export const exitPace = (speed: number) => { const sp = Math.abs(speed); return sp < 0.8 ? 1 : 2 + sp * 1.5; };

export function hurryDoor(v: Vehicle, body: object, t: number) {
  const leaves = (v.doors as { leaves?: readonly { grips: Grip[] }[] } | undefined)?.leaves;
  if (!leaves) return;
  for (const l of leaves) for (const g of l.grips) {
    if (g.body !== body || g.over) continue;
    if (g.progress) { if (g.age < t) g.age = t; } else if (g.t < t) g.t = t;
  }
  for (const h of hands) if (h.body === body && h.exit) h.shuts = false;
}
