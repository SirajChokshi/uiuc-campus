import type { XZ } from '../../../core/data.ts';
import { along } from '../climb/clear-b-body.ts';
import { inward, stairFlights, stairRect } from '../furnish.ts';
import { isCirculation } from '../kinds.ts';
import type { Door, Exit, Plan } from '../plan.ts';
import { fitsOn, moveDoor, pushBack, rejoin } from './walkin-rest-guided4-doors.ts';

const key = (e: { at: XZ }) => `${e.at[0].toFixed(1)},${e.at[1].toFixed(1)}`;
const frame = (x: Exit) => {
  const { at, n } = x.door;
  return {
    a: (p: XZ) => (p[0] - at[0]) * n[0] + (p[1] - at[1]) * n[1],
    s: (p: XZ) => (p[0] - at[0]) * -n[1] + (p[1] - at[1]) * n[0],
    at: (a: number, s: number): XZ => [at[0] + n[0] * a - n[1] * s, at[1] + n[1] * a + n[0] * s],
  };
};
const other = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const inner = (plan: Plan, x: Exit) => plan.rooms[x.door.a].doors.filter((d) => d.b >= 0 && d !== x.door);

function clearSides(plan: Plan, x: Exit, within: number, w: number) {
  const F = frame(x), stairs = stairFlights(plan).map((s) => stairRect(s, 0.25));
  let any = false;
  for (const d of inner(plan, x)) {
    const n = inward(d, x.door.a), a = F.a(d.at);
    if (d.kind !== 'door' || a > within || a < 0 || Math.abs(F.s(d.at)) > 3 || Math.abs(n[0] * x.door.n[0] + n[1] * x.door.n[1]) > 0.3) continue;
    if (pushBack(plan, d, x.door.at, w, stairs)) any = true;
  }
  return any;
}

function rehouse(plan: Plan, x: Exit, kind: string) {
  const here = x.door.a;
  for (const d of inner(plan, x)) {
    const r = plan.rooms[other(d, here)];
    if (r.kind !== kind || d.a !== r.i || r.doors.length !== 1) continue;
    const walls = r.walls.filter((W) => { const o = W.left === r.i ? W.right : W.left; return o >= 0 && o !== here && isCirculation(plan.rooms[o].kind) && plan.rooms[o].reached && !W.gap; }).sort((m, n) => n.len - m.len);
    for (const W of walls) {
      const w = Math.min(d.w, W.len - 0.4);
      if (w >= 1 && fitsOn(W, W.len / 2, w) && moveDoor(plan, d, W, W.len / 2, w)) return true;
    }
  }
  return false;
}

function slide(plan: Plan, x: Exit, by: number, w = x.door.w) {
  const F = frame(x), d = x.door, to = F.at(0, by);
  if (!moveDoor(plan, d, d.wall, along(d.wall, to), w)) return false;
  x.spot = [x.spot[0] - d.n[1] * by, x.spot[1] + d.n[0] * by];
  const k = plan.nearest(x.spot[0], x.spot[1], 2);
  if (k >= 0) x.spot = plan.pt(k);
  return true;
}

const RECIPES: Record<string, Record<string, (plan: Plan, x: Exit) => boolean>> = {
  'osm:way/142439012': {
    '546.0,355.6': (p, x) => rehouse(p, x, 'restroom'),
    '565.0,327.2': (p, x) => clearSides(p, x, 2.5, 1.0),
    '565.8,422.0': (p, x) => clearSides(p, x, 3, 1.1),
  },
  'osm:way/138484236': { '-230.8,57.9': (p, x) => slide(p, x, -0.1, 1.3) },
  'osm:way/142439010': {
    '403.5,-411.5': (p, x) => slide(p, x, -1.2),
  },
};

export function makeRoom(id: string, plan: Plan) {
  const list = RECIPES[id];
  if (!list) return;
  let any = false;
  for (const x of plan.exits) { const f = list[key(x.out)]; if (f && f(plan, x)) any = true; }
  if (any) rejoin(plan);
}
