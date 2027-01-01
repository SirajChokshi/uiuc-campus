

import { wayIn } from '../../../core/hillclimb/walkin-way.ts';
import { GROUP, refreshQueries, type Physics, type RAPIER } from '../../../core/physics.ts';
import type { Load } from '../hero.ts';
import type { Doorway, PartMaker } from './walkin-api.ts';
import { solidOf } from './walkin-cross-parts.ts';
import { holds, onStale } from './walkin-dh-merge-live.ts';
import { footings, stoopOf, type Footing } from './walkin-dh-stoop.ts';
import { floors, settleWay } from './walkin-dh-stoop-way.ts';
import { stairOn } from './walkin-dh-view.ts';

const NEAR = 30;

export function layFooting(ph: Physics, all: Footing[] = footings()): RAPIER.Collider[] {
  const out = all.map((f) => ph.addTrimesh(f.pos, f.idx, { kind: 'ground', id: `stoop:${f.s.id}` }, GROUP.ground));
  if (out.length) refreshQueries(ph);
  return out;
}

interface Body { floorAt?(x: number, top: number, z: number, depth: number, mask?: number): { y: number } | null }

const make: PartMaker = (w) => {
  const ctx = w.ctx;
  if (ctx.config?.capture || !ctx.physics) return null;
  const ph = ctx.physics, all = footings(), cols = layFooting(ph, all);
  const laid = new Map<string, RAPIER.Collider[]>();
  all.forEach((f, i) => { const k = `${f.s.interior}:${f.s.exit}`; laid.set(k, [...(laid.get(k) ?? []), cols[i]]); });
  onStale((interior, exit) => {
    const k = `${interior}:${exit}`, l = laid.get(k);
    if (!l) return;
    laid.delete(k);
    for (const c of l) ph.remove(c);
    refreshQueries(ph);
  });
  floors.by = {
    inner: (load) => solidOf(load as Load),
    outer: () => {
      const b = (ctx.services?.player as unknown as { body?: Body } | undefined)?.body;
      if (!b?.floorAt || w.owner?.inside || w.owner?.hero) return null;
      return (x, z, top, depth) => b.floorAt!(x, top, z, depth, GROUP.ground | GROUP.static)?.y;
    },
    stoop: (d) => { const q = d as Doorway; return q.spec && q.exit ? stoopOf(q) : null; },
  };
  return {
    fitted(d: Doorway) {
      const p = ctx.services?.player?.position;
      if (d.spec && d.exit) holds(ctx, d.spec, d.exit, d.door, !!p && !w.owner?.inside && !w.owner?.hero && Math.hypot(p.x - d.at.x, p.z - d.at.z) < NEAR);
      return d;
    },
    crossed(c) {
      const way = c.inside ? undefined : wayIn(ph);
      if (way && way.m === c.door.at && !stairOn(way)) settleWay(c.door, way, c.load);
    },
  };
};
export default make;
