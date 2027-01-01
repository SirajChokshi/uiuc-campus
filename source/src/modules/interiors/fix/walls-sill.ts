import { sunkBy } from '../climb/sidegrade-well.ts';
import type { Mesher } from '../mesher.ts';
import type { Plan } from '../plan.ts';

const DEPTH = 0.3, LAP = 0.04, STEP = 0.5, DROP = 1.2;

export function sills(plan: Plan) {
  return plan.walls.flatMap((w) => ((w.left < 0) !== (w.right < 0) ? w.cuts.filter((c) => c.kind === 'exit').map((c) => ({ w, c })) : []));
}

export function laySills(M: Mesher, plan: Plan) {
  for (const { w, c } of sills(plan)) {
    M.place(w.a[0], -sunkBy(plan, c), w.a[1], Math.atan2(-w.dz, w.dx));
    const out = w.left < 0 ? 1 : -1, mid = (c.t0 + c.t1) / 2, cw = c.t1 - c.t0;
    const slab = (m: 'stone' | 'metal' | 'concrete', col: number, from: number, to: number, top: number, wide = cw) => M.box(m, col, mid, -DROP, (out * (from + to)) / 2, wide, DROP + top, to - from, 'b');
    slab('stone', 0x8c8880, -LAP, DEPTH, 0.008);
    M.box('metal', 0xa8aaac, mid, 0.008, out * DEPTH / 2, cw, 0.006, 0.12, 'b');
    slab('concrete', 0xa8a49c, DEPTH, DEPTH + STEP, -0.01, cw + 0.4);
  }
  M.place();
}
