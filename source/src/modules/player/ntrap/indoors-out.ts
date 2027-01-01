import { sunk } from '../sunk-floor.ts';
import { GROUP, groups, RAPIER, type V3 } from '../../../core/physics.ts';
import { below } from '../../interiors/hillclimb/walkin-dh-ground-body.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../body.ts';

const CELL = 0.3, RISE = 0.42, LOW = 0.45, HIGH = 1.65, R = 0.22;
const BUDGET = 2500;
const ID = { x: 0, y: 0, z: 0, w: 1 };
const FLAGS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

interface Cell extends V3 { i: number; j: number; k: number }

function cutOff(ctx: Ctx, body: Body, from: V3, goals: V3[]): ((p: V3) => boolean) | null {
  const { world, ground } = ctx.physics;
  const pred = (c: RAPIER.Collider) => (!c.parent() || c.parent()!.isFixed()) && !(body.underground && (c === ground || (c.collisionGroups() >>> 16 === GROUP.ground && (below(ctx.physics) || sunk(ctx.physics)))));
  const shape = new RAPIER.Capsule((HIGH - LOW) / 2 - R, R), mid = (LOW + HIGH) / 2;
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const near = goals.map((g) => ({ g, d: Math.hypot(g.x - from.x, g.z - from.z) + Math.abs(g.y - from.y) * 3 })).sort((a, b) => a.d - b.d).slice(0, 8).map((q) => q.g);
  const guess = (x: number, y: number, z: number) => { let m = Infinity; for (const g of near) m = Math.min(m, Math.hypot(g.x - x, g.z - z) + Math.abs(g.y - y) * 3); return m; };
  const key = (i: number, j: number) => i * 8192 + j;
  const seen = new Map<number, number>([[0, from.y]]);
  const heap: Cell[] = [{ x: from.x, y: from.y, z: from.z, i: 0, j: 0, k: 0 }];
  const push = (c: Cell) => { let k = heap.push(c) - 1; while (k > 0) { const u = (k - 1) >> 1; if (heap[u].k <= c.k) break; heap[k] = heap[u]; k = u; } heap[k] = c; };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1].k < heap[c].k) c++;
        if (heap[c].k >= last.k) break;
        heap[k] = heap[c]; k = c;
      }
      heap[k] = last;
    }
    return top;
  };
  while (heap.length) {
    if (seen.size >= BUDGET) return null;
    const a = pop();
    for (const g of goals) {
      if (Math.abs(g.x - a.x) >= 1 || Math.abs(g.z - a.z) >= 1 || Math.abs(g.y - a.y) >= 1.2) continue;
      const dx = g.x - a.x, dz = g.z - a.z, d = Math.hypot(dx, dz);
      if (d < 0.45 || !world.castRay(new RAPIER.Ray({ x: a.x, y: a.y + 1.1, z: a.z }, { x: dx / d, y: 0, z: dz / d }), d - 0.4, true, FLAGS, MASK, body.collider, undefined, pred)) return null;
    }
    for (const [di, dj] of SIDES) {
      const i = a.i + di, j = a.j + dj, k = key(i, j);
      if (seen.has(k)) continue;
      const x = from.x + i * CELL, z = from.z + j * CELL;
      if (world.castShape({ x: a.x, y: a.y + mid, z: a.z }, ID, { x: di, y: 0, z: dj }, shape, 0, CELL, true, FLAGS, MASK, body.collider, undefined, pred)) continue;
      ray.origin.x = x; ray.origin.y = a.y + RISE; ray.origin.z = z;
      const hit = world.castRay(ray, RISE * 2 + 0.6, true, FLAGS, MASK, body.collider, undefined, pred);
      if (!hit || hit.timeOfImpact <= 0) continue;
      const y = a.y + RISE - hit.timeOfImpact;
      if (Math.abs(y - a.y) > 0.02 && world.intersectionWithShape({ x, y: y + mid, z }, ID, shape, FLAGS, MASK, body.collider, undefined, pred)) continue;
      seen.set(k, y);
      push({ x, y, z, i, j, k: guess(x, y, z) });
    }
  }
  return (p) => {
    const i = Math.round((p.x - from.x) / CELL), j = Math.round((p.z - from.z) / CELL);
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const y = seen.get(key(i + u, j + v)); if (y !== undefined && Math.abs(y - p.y) < 0.6) return true; }
    return false;
  };
}

export function escapeIndoors(ctx: Ctx, body: Body, p: V3): V3 | null {
  const S = ctx.services, I = S.interiors;
  if (!I?.inside || S.homes?.current || body.ghost) return null;
  const from = { x: p.x, y: body.floorAt(p.x, p.y + 0.3, p.z, 2.5)?.y ?? p.y, z: p.z };
  const far = (q: V3) => Math.hypot(q.x - from.x, q.z - from.z) + Math.abs(q.y - from.y) * 4;
  const stand = (q: V3): V3 | null => {
    const f = body.floorAt(q.x, q.y + 0.4, q.z, 0.8);
    return f && body.free(q.x, f.y, q.z) ? { x: q.x, y: f.y, z: q.z } : body.findSpot(q.x, q.y, q.z, { max: 1.5, up: 0.4, down: 0.6 });
  };
  const goals: V3[] = [], spares: V3[] = [];
  const floor = I.floor, A = I.authoredSurvey;
  if (A?.inside) {
    const at = (q: { at: readonly [number, number]; y: number }): V3 => ({ x: q.at[0], y: q.y, z: q.at[1] });
    goals.push(at(A.entry));
    for (const w of A.ways) goals.push(at(w));
    const level = I.inside.level;
    for (const r of A.rooms) if (r.level === level) spares.push(at(r.spot));
  } else if (floor?.survey?.ways.length) {
    for (const w of floor.survey.ways) goals.push({ x: w.land[0], y: floor.floorY, z: w.land[1] });
  } else return null;

  const inside = cutOff(ctx, body, from, goals);
  if (!inside) return null;
  if (!A?.inside) {
    const f = I.freeSpot();
    if (f) spares.push({ x: f.at[0], y: f.y, z: f.at[1] });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, g = I.freeSpot([from.x + Math.cos(a) * 4, from.z + Math.sin(a) * 4]);
      if (g) spares.push({ x: g.at[0], y: g.y, z: g.at[1] });
    }
  }
  let checks = 0;
  for (const q of spares.filter((q) => !inside(q)).sort((m, n) => far(m) - far(n))) {
    if (++checks > 4) break;
    const s = stand(q);
    if (s && !inside(s) && !cutOff(ctx, body, s, goals)) return s;
  }
  for (const q of goals.filter((q) => !inside(q)).sort((m, n) => far(m) - far(n)).slice(0, 6)) {
    const s = stand(q);
    if (s) return s;
  }
  return null;
}
