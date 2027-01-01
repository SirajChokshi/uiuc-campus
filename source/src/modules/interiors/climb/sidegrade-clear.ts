import type { Ctx } from '../../../core/types.ts';
import { openTerrain } from '../../player/body.ts';
import { sink, sunk } from '../../player/sunk-floor.ts';
import { carving, prisms, type Carve } from '../carve.ts';
import { clearGround } from '../clearing.ts';
import { rCenter, rPoly } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { depthOf, wellsOf, type Well } from './sidegrade-well.ts';

const WALL = 0.2;

export function spaceOf(plan: Pick<Plan, 'rooms' | 'frame' | 'height'>, y: number, ground?: (x: number, z: number) => number): Carve | null {
  let h = Math.max(plan.height, 2.5);
  for (const r of plan.rooms) h = Math.max(h, r.h);
  const near = (w: Well) => !ground || w.legs.some((l) => ground(...plan.frame.toWorld(...rCenter(l))) > y - w.drop - 1.5);
  return carving(wellsOf(plan).filter((w) => w.drop > 0 && near(w)).flatMap((w) => w.legs.flatMap((l) => prisms(plan.frame.polyToWorld(rPoly(l)), y - w.drop - 0.3, y + h + 0.3, WALL))));
}

export function clearEntries(ctx: Ctx, plan: Plan, y: number, off: (() => void)[]) {
  const deep = depthOf(plan);
  if (!deep) return;
  try {
    const C = spaceOf(plan, y, ctx.geo ? (x, z) => ctx.geo.height(x, z) : undefined);
    if (!C) return;
    const ph = ctx.physics;
    if (ph) {
      const { x0, z0, x1, z1 } = C.all;
      const end = sink(ph, { x0: x0 - 1, z0: z0 - 1, x1: x1 + 1, z1: z1 + 1, lo: y - deep - 1.5, hi: Math.max(C.hi, y + plan.height) });
      openTerrain.add(ph);
      off.push(() => { end(); if (!sunk(ph)) openTerrain.delete(ph); });
    }
    if (ctx.scene) off.push(clearGround(ctx, C));
  } catch (err) { console.warn('[interiors] could not clear the ground from sunken steps', err); }
}
