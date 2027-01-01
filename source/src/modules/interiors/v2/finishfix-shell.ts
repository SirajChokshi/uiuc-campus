import type * as THREE from 'three/webgpu';
import type { BuildOpts } from '../build.ts';
import { shared } from './adopt-on.ts';
import { rgb, type Mat, type Mesher } from '../mesher.ts';
import { INDOOR_BRICK, takesBrick } from './finishfix-brick.ts';
import { calm, calmGrain, matteCeilings } from './finishfix-ceiling.ts';
import { layOut } from './finishfix-grid.ts';
import { timberStairs } from './finishfix-home.ts';
import { moveTris, planar, type Move, type Tri } from './finishfix-mesh.ts';
import { CLADDING, OAK, SHIFT, boardsAllowed, cladSlatWalls } from './finishfix-wood.ts';

export interface Repaired { runs: number; slats: number; brick: number; grids: number; floors: number; panels: number; vents: number; stairs: number }

export const repairs = (o: BuildOpts, generated: boolean) => boardsAllowed(o, generated && shared('finishfix'));

export function repairShell(M: Mesher, o: BuildOpts, on: boolean): Repaired { const g = repairShellSteps(M, o, on); for (;;) { const s = g.next(); if (s.done) return s.value; } }
export function* repairShellSteps(M: Mesher, o: BuildOpts, on: boolean): Generator<void, Repaired> {
  const out: Repaired = { runs: 0, slats: 0, brick: 0, grids: 0, floors: 0, panels: 0, vents: 0, stairs: 0 };
  const { plan, surf, ctx, layout, trim } = o;
  if (!shared('finishfix')) return out;
  matteCeilings(M, surf, ctx, layout.buildingId);
  calmGrain(on);
  if (!on) return out;
  const inside = (t: Tri) => {
    const i = plan.roomAt(t.x + t.nx * 0.25, t.z + t.nz * 0.25), r = plan.rooms[i];
    return !!r && r.kind !== 'reserved' && !r.src.home;
  };
  for (const [k, b] of [...M.bufs]) { yield;
    if (!b.idx.length) continue;
    if (/^lib:wood_slat(:tint)?$/.test(k)) {
      const tint = k.endsWith(':tint') ? undefined : rgb(OAK);
      out.slats += moveTris(M, k, (t): Move | undefined => {
        if (t.ny > 0.3) return undefined;
        const { nx, ny, nz } = t;
        return { to: CLADDING, tint, uv: (x, y, z) => planar(x, y, z, nx, ny, nz) };
      });
    } else if (k === 'wood') {
      const to: Move = { to: CLADDING, uv: (x, _y, z) => [SHIFT + z, x] };
      out.slats += moveTris(M, k, (t) => {
        if (t.ny > -0.99) return undefined;
        const r = plan.rooms[plan.roomAt(t.x, t.z)];
        return r && r.kind !== 'reserved' && !r.src.home && Math.abs(t.y - r.h) < 0.003 ? to : undefined;
      });
    } else if (k === 'brick' && takesBrick(surf)) {
      const to: Move = { to: INDOOR_BRICK };
      out.brick += moveTris(M, k, (t) => (inside(t) ? to : undefined));
    } else calm(k, () => surf.get(k) as THREE.MeshStandardNodeMaterial);
  }
  yield;
  if (plan.rooms.length) Object.assign(out, layOut(M, plan));
  yield;
  out.stairs = timberStairs(M, plan, o.stairs, trim);
  yield;
  out.runs = cladSlatWalls(M, trim, (id) => ctx.assets?.get(id));
  return out;
}
