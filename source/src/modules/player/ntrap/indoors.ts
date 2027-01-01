import { sunk } from '../sunk-floor.ts';
import { boundsOf, inPolygon, yawForward } from '../../../core/geo.ts';
import { below } from '../../interiors/hillclimb/walkin-dh-ground-body.ts';
import { GROUP, groups, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../body.ts';

const CELL = 0.3;
const RISE = 0.36;
const REACH = 6;
const ROOMY = 6;
const DRIFT = 1.2;
const LOW = 0.45, HIGH = 1.65, R = 0.2;
const ID = { x: 0, y: 0, z: 0, w: 1 };
const FLAGS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

interface Cell extends V3 { i: number; j: number; d: number }

function walkable(ctx: Ctx, body: Body, from: V3, enough: number) {
  const { world, ground } = ctx.physics;
  const pred = (c: RAPIER.Collider) => (!c.parent() || c.parent()!.isFixed()) && !(body.underground && (c === ground || (c.collisionGroups() >>> 16 === GROUP.ground && (below(ctx.physics) || sunk(ctx.physics)))));
  const shape = new RAPIER.Capsule((HIGH - LOW) / 2 - R, R), mid = (LOW + HIGH) / 2;
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const cells: Cell[] = [{ x: from.x, y: from.y, z: from.z, i: 0, j: 0, d: 0 }];
  const seen = new Set([0]);
  let open = false;
  for (let k = 0; k < cells.length; k++) {
    if (cells.length >= enough) { open = true; break; }
    const a = cells[k];
    for (const [di, dj] of SIDES) {
      const i = a.i + di, j = a.j + dj, key = i * 1000 + j;
      if (seen.has(key)) continue;
      const x = from.x + i * CELL, z = from.z + j * CELL, d = Math.hypot(i, j) * CELL;
      if (world.castShape({ x: a.x, y: a.y + mid, z: a.z }, ID, { x: di, y: 0, z: dj }, shape, 0, CELL, true, FLAGS, MASK, body.collider, undefined, pred)) continue;
      ray.origin.x = x; ray.origin.y = a.y + RISE; ray.origin.z = z;
      const hit = world.castRay(ray, RISE * 2, true, FLAGS, MASK, body.collider, undefined, pred);
      if (!hit || hit.timeOfImpact <= 0) continue;
      const y = a.y + RISE - hit.timeOfImpact;
      if (Math.abs(y - a.y) > 0.02 && world.intersectionWithShape({ x, y: y + mid, z }, ID, shape, FLAGS, MASK, body.collider, undefined, pred)) continue;
      if (d > REACH) { open = true; continue; }
      seen.add(key);
      cells.push({ x, y, z, i, j, d });
    }
  }
  return { cells, open: open || cells.length * CELL * CELL >= ROOMY };
}

export function roomSpot(ctx: Ctx, body: Body, from: V3, presses: number, yaw: number): V3 | undefined {
  const S = ctx.services, A = S.interiors?.authoredSurvey;
  if (!A?.inside || S.homes?.current || body.ghost) return undefined;
  const level = S.interiors.inside?.level;
  const rooms = A.rooms.filter((r) => r.level === level && r.room.polygon?.[0]?.length > 2).map((r) => ({ ...r, box: boundsOf(r.room.polygon[0]) }));
  const inRoom = (x: number, z: number) => rooms.some(({ box: b, room }) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inPolygon(room.polygon, x, z));
  const held = inRoom(from.x, from.z);
  const stand = (x: number, y: number, z: number): V3 | null => {
    const f = body.floorAt(x, y + 0.4, z, 0.8);
    return f && body.free(x, f.y, z) ? { x, y: f.y, z } : null;
  };

  const min = Math.min(1 + presses * 1.2, 3.4);
  const { cells, open } = presses < 3 ? walkable(ctx, body, { x: from.x, y: body.floorAt(from.x, from.y + 0.3, from.z, 2.5)?.y ?? from.y, z: from.z }, Math.ceil((Math.PI * (min + 1) ** 2) / (CELL * CELL))) : { cells: [], open: false };
  if (open && presses < 3) {
    const [fx, fz] = yawForward(yaw);
    const cost = (c: Cell) => c.d + (1 - ((c.x - from.x) * fx + (c.z - from.z) * fz) / c.d) * 0.8 + Math.abs(c.y - from.y) * 3;
    const picks = cells.filter((c) => c.d >= min && Math.abs(c.y - from.y) <= DRIFT).map((c) => ({ c, k: cost(c) })).sort((p, q) => p.k - q.k);
    for (const { c } of picks) {
      if (held && !inRoom(c.x, c.z)) continue;
      const s = stand(c.x, c.y, c.z);
      if (s) return s;
    }
  }

  const far = (p: { at: readonly [number, number]; y: number }) => Math.hypot(p.at[0] - from.x, p.at[1] - from.z) + Math.abs(p.y - from.y) * 4;
  const known = rooms.map((r) => r.spot).filter((p) => far(p) > 0.5).sort((p, q) => far(p) - far(q)).slice(0, 6);
  for (const p of [...known, A.entry]) {
    if (far(p) <= 0.5) continue;
    const s = stand(p.at[0], p.y, p.at[1]) ?? body.findSpot(p.at[0], p.y, p.at[1], { max: 2, up: 0.4, down: 0.6 });
    if (s) return s;
  }
  return undefined;
}
