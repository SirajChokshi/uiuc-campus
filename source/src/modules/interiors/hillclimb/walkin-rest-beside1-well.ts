
import type { XZ } from '../../../core/data.ts';
import { BODY, Shell } from '../climb/clear-b-body.ts';
import { RISER, TREAD, cutOf, siteOf, wellFrom } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Well } from '../climb/sidegrade-well.ts';
import { itemRect, stairRect, type Stair } from '../furnish.ts';
import { inPoly, overlaps, type Rect } from '../geom.ts';
import { isVehicle } from '../indoor-cars.ts';
import type { Exit, Plan } from '../plan.ts';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const SETBACK = 0.6;
const FIXED = /pillar|column|pool|ice_surface|dasher|track_surface|stage|court|bleacher|altar|organ|escalator|fountain|reception/;
const NEVER = new Set(['reserved', 'stairs', 'elevator', 'pool', 'stage']);

export function straightWell(plan: Plan, exit: Exit, drop: number, width: number, stairs: Stair[], others: readonly Well[]): Well | null {
  const door = exit.door, room = plan.rooms[door.a], cut = cutOf(exit), h = Math.abs(drop);
  if (!cut || !room || NEVER.has(room.kind) || room.src.home || h > GUARDED) return null;
  if (drop < 0 && Math.min(cut.y1, room.h - 0.06 + drop) < 1.95) return null;
  const S = siteOf(plan, exit, drop, stairs, [], others, width);
  if (!S) return null;
  const d = S.d, ix = DX[d], iz = DZ[d], ax = Math.abs(iz), az = Math.abs(ix);
  const at = (r: number, o: number): XZ => [door.at[0] + ix * r + ax * o, door.at[1] + iz * r + az * o];
  const rect = (r0: number, r1: number, o0: number, o1: number): Rect => {
    const [p, q] = [at(r0, o0), at(r1, o1)];
    return { x0: Math.min(p[0], q[0]), z0: Math.min(p[1], q[1]), x1: Math.max(p[0], q[0]), z1: Math.max(p[1], q[1]) };
  };
  const inside = (r: number, o: number) => inPoly(room.poly, ...at(r, o));
  let start = 0.02;
  while (!inside(start, 0)) if ((start += 0.04) > SETBACK) return null;
  const shell = new Shell(plan), wide = Math.min(width, door.w), half = wide / 2;
  const built = plan.items.filter((it) => Math.hypot(it.x - door.at[0], it.z - door.at[1]) < 6 + Math.max(it.w, it.d) && (isVehicle(it) || FIXED.test(`${it.kind} ${it.src ?? ''}`)));
  const fixed = [...stairs.map((q) => stairRect(q, 0.2)), ...others.flatMap((w) => w.legs), ...built.map(itemRect)];
  const n = Math.max(1, Math.ceil(h / RISER - 1e-6)), run = (n - 1) * TREAD;
  for (const land of [0.8, 0.6, 0.4]) for (const shift of [0, 0.1, -0.1, 0.2, -0.2]) {
    const len = Math.max(land, start + 0.3) + run, o0 = shift - half, o1 = shift + half;
    let ok = !fixed.some((r) => overlaps(r, rect(0, len + 0.4, o0, o1)));
    for (let r = start + 0.05; ok && r <= len + 0.05; r += 0.1) for (const o of [o0 + 0.08, shift, o1 - 0.08]) if (!inside(Math.min(r, len), o)) { ok = false; break; }
    for (let r = 0.65; ok && r <= len + 0.5; r += 0.15) ok = shell.room(...at(r, 0), 1) >= BODY + 0.05;
    const top = at(len + 0.6, shift);
    if (!ok || plan.roomAt(...top) < 0 || plan.roomAt(...at(len + 0.45, 0)) < 0) continue;
    if (plan.doors.some((q) => q !== door && (q.a === room.i || q.b === room.i) && q.kind !== 'open' && overlaps(rect(0, len, o0, o1), { x0: q.at[0] - 0.5, z0: q.at[1] - 0.5, x1: q.at[0] + 0.5, z1: q.at[1] + 0.5 }))) continue;
    return wellFrom(plan, exit, drop, [{ r: rect(0, len - run, o0, o1), d, n: 0 }, { r: rect(len - run, len, o0, o1), d, n }], top, TREAD);
  }
  return null;
}
