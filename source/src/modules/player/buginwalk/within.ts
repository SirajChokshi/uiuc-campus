import { inPolygon } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../body.ts';

type Search = { min?: number; max?: number; up?: number; down?: number };

export function spotWithin(ctx: Ctx, body: Body, x: number, y: number, z: number, o: Search): V3 | null {
  const I = ctx.services.interiors, F = I?.floor;
  if (!I?.inside || !F?.rooms.length || Math.abs(y - F.floorY) > 1) return null;
  const g = F.survey?.grid, c = g ? Math.cos(g.yaw) : 1, s = g ? Math.sin(g.yaw) : 0;
  const cell = (px: number, pz: number) => {
    const dx = px - g!.origin[0], dz = pz - g!.origin[1];
    const i = Math.floor((dx * c - dz * s) / g!.cell), j = Math.floor((dx * s + dz * c) / g!.cell);
    return i >= 0 && j >= 0 && i < g!.w && j < g!.h ? j * g!.w + i : -1;
  };
  const room = (px: number, pz: number) => {
    if (!g) return F.rooms.findIndex((r) => r.room.polygon?.[0] && inPolygon(r.room.polygon, px, pz));
    const k = cell(px, pz);
    return k < 0 ? -1 : g.room[k];
  };
  const open = (px: number, pz: number) => {
    if (!g) return room(px, pz) >= 0;
    const k = cell(px, pz);
    return k >= 0 && g.room[k] >= 0 && !!g.reach[k];
  };
  let home = room(x, z);
  for (let a = 0; home < 0 && a < 8; a++) home = room(x + Math.cos(a * 0.785) * 0.5, z + Math.sin(a * 0.785) * 0.5);
  if (home < 0) return null;

  const floor = F.floorY, near = { ...o, up: Math.min(o.up ?? 0.5, 0.3), down: 0.4 };
  const C = I.clearance, from = { x, y: floor + 1.2, z };
  const same = (px: number, _py: number, pz: number) => open(px, pz) && (room(px, pz) === home || (!!C && !C.crossesWall(from, { x: px, y: from.y, z: pz })));
  const hit = body.findSpot(x, floor, z, { ...near, accept: same }) ?? body.findSpot(x, floor, z, { ...near, accept: (px, _py, pz) => open(px, pz) });
  if (hit) return hit;
  const f = I.freeSpot([x, z]);
  return f ? body.findSpot(f.at[0], floor, f.at[1], { max: 2, up: 0.3, down: 0.4, accept: (px, _py, pz) => open(px, pz) }) : null;
}
