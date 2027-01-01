import { rd, rw } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { Yard, type Mark } from './work-floor.ts';
import { jobOf } from './work-kinds.ts';
import { furnished, layOut } from './work-layout.ts';

const painted = new WeakMap<Plan, Map<number, Mark[]>>();

export function layWork(f: Floor, r: PRoom, usual?: () => Laid): Laid | undefined {
  const job = jobOf(f, r);
  if (!job) return undefined;
  if (job.trade === 'warehouse' && usual) {
    const had = usual().items, racks = had.filter((i) => i.kind === 'rack' && i.model).length;
    if (racks >= 6 && racks > had.filter((i) => i.kind === 'machine').length) return undefined;
  }
  let Y = new Yard(f, r);
  layOut(Y, job);
  if (!Y.walkable()) {
    Y = new Yard(f, r);
    const A = Y.long, [, , c0, c1] = A.span(r.inner);
    Y.openWalks(A, (c0 + c1) / 2, Math.min(rw(r.inner), rd(r.inner)) < 6 ? 0.7 : 1);
    layOut(Y, job);
    if (!Y.walkable()) return undefined;
  }
  if (Y.defer || !furnished(Y)) return undefined;
  let marks = painted.get(f.plan);
  if (!marks) painted.set(f.plan, (marks = new Map()));
  marks.set(r.i, Y.marks);
  return { items: Y.items, npcs: Y.npcs };
}

export const pass: Pass = {
  room: layWork,
  draw(f, stage) {
    for (const list of painted.get(f.plan)?.values() ?? []) for (const { r, c } of list) stage.M.quad('paint', c, [r.x0, 0.012, r.z1], [rw(r), 0, 0], [0, 0, -rd(r)]);
  },
};
