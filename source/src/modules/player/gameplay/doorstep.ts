
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Body } from '../body.ts';

const STILL = GROUP.ground | GROUP.static | GROUP.prop;
const CARS = GROUP.vehicle;
const SOLID = STILL | CARS;
const CELL = 0.3, REACH = 12, MOST = 320;
const RISE = 0.45;
const LEVELS = [0.45, 0.8, 1.2];
const TIGHT = 1.2, CLOSE = 0.8;
const WALK = 0.6, BEHIND = 4;

interface Leaving { door: XZ; yaw: number; at: XZ }
const leaving = new WeakMap<object, Leaving>();

export function fromDoor<T extends { at: XZ }>(ctx: object, door: { at: XZ; yaw: number }, step: T): T {
  if (ctx && door?.at && Number.isFinite(door.yaw)) leaving.set(ctx, { door: door.at, yaw: door.yaw, at: step.at });
  return step;
}

export function doorstep(ctx: object, body: Body, x: number, y: number, z: number, exact: boolean, shut: (x: number, y: number, z: number) => boolean): V3 | null {
  const l = leaving.get(ctx);
  if (!l || l.at[0] !== x || l.at[1] !== z) return null;
  return besideVehicles(body, l.door, l.yaw, { x, y, z }, exact, shut);
}

export function besideVehicles(body: Body, door: XZ, yaw: number, to: V3, exact: boolean, shut: (x: number, y: number, z: number) => boolean = () => false): V3 | null {
  const [fx, fz] = yawForward(yaw), up = exact ? 0.6 : 1.2, down = exact ? 1.2 : 2.5;
  const ground = (x: number, y: number, z: number) => body.floorAt(x, y + up, z, up + down, STILL);
  const car = (a: V3, b: V3) => LEVELS.some((h) => !body.clearLine({ x: a.x, y: a.y + h, z: a.z }, { x: b.x, y: b.y + h, z: b.z }, CARS));
  const along = (to.x - door[0]) * fx + (to.z - door[1]) * fz;
  const at = (d: number, s: number): XZ => [door[0] + fx * d - fz * s, door[1] + fz * d + fx * s];

  const under = ground(to.x, to.y, to.z);
  if (!under) return null;
  const goal = { x: to.x, y: under.y, z: to.z };
  if (body.free(goal.x, goal.y, goal.z, CARS) && !car({ x: door[0], y: goal.y, z: door[1] }, goal)) return null;

  const fits = (x: number, y: number, z: number) => body.free(x, y, z, SOLID) && !shut(x, y, z);
  const stand = (x: number, y: number, z: number): V3 | null => {
    const f = ground(x, y, z);
    return f && f.ny > 0.65 && fits(x, f.y, z) ? { x, y: f.y, z } : null;
  };

  let start: V3 | null = null;
  search: for (const s of [0, 0.6, -0.6, 1.2, -1.2, 2, -2, 3, -3]) for (let d = 0; d <= Math.max(along, 1.2); d += 0.2) {
    const [x, z] = at(d, s), f = ground(x, goal.y, z);
    if (!f) continue;
    if (!body.free(x, f.y, z, CARS)) { if (body.free(x, f.y, z, STILL)) break; continue; }
    if ((start = stand(x, goal.y, z))) break search;
  }
  if (!start) {
    for (let r = 0.5; r <= 5; r += 0.5) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, q = stand(goal.x + Math.cos(a) * r, goal.y, goal.z + Math.sin(a) * r);
      if (q && body.clearLine({ ...goal, y: goal.y + 1.2 }, { ...q, y: q.y + 1.2 }, GROUP.static)) return q;
    }
    return null;
  }

  const roomy = (p: V3) => [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].every(([a, b]) => body.free(p.x + a, p.y + 0.3, p.z + b, CARS | GROUP.static | GROUP.prop));
  const key = (i: number, j: number) => (i + 64) * 256 + j + 64;
  const seen = new Set([key(0, 0)]), todo: [number, number, V3, number][] = [[0, 0, start, Math.hypot(start.x - door[0], start.z - door[1])]];
  let best: V3 = start, low = Infinity;
  for (let n = 0; n < todo.length && n < MOST; n++) {
    const [i, j, p, walked] = todo[n];
    const out = (p.x - door[0]) * fx + (p.z - door[1]) * fz;
    let cost = Math.hypot(p.x - goal.x, p.z - goal.z) + walked * WALK + (out < 0.7 ? CLOSE : 0);
    if (cost < low && out > -0.1) {
      if (car(start, p)) cost += BEHIND;
      if (cost < low && !roomy(p)) cost += TIGHT;
      if (cost < low) { low = cost; best = p; }
    }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const u = i + a, v = j + b, k = key(u, v);
      if (seen.has(k) || Math.abs(u) > REACH || Math.abs(v) > REACH) continue;
      const x = start.x + (fx * u - fz * v) * CELL, z = start.z + (fz * u + fx * v) * CELL;
      if ((x - door[0]) * fx + (z - door[1]) * fz < -0.4) continue;
      const f = body.floorAt(x, p.y + RISE, z, RISE * 2, STILL);
      if (!f || f.ny <= 0.65 || !fits(x, f.y, z)) continue;
      const q = { x, y: f.y, z };
      if (!body.clearLine({ x: p.x, y: p.y + 1, z: p.z }, { x, y: f.y + 1, z }, SOLID)) continue;
      seen.add(k); todo.push([u, v, q, walked + CELL]);
    }
  }
  return best;
}
