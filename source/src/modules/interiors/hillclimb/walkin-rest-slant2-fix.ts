import type { Entrance, XZ } from '../../../core/data.ts';
import { pinExits, pinnedExit, wellOf, wellsOf } from '../climb/sidegrade-well.ts';
import { sillOf, sillsOf, type Sill } from '../ewperf/cause-seat.ts';
import { walkable, type Doorway, type Probe } from '../ewperf/inwalk-door.ts';
import type { Exit } from '../plan.ts';
import { trimTo } from './walkin-rest-slant2-draw.ts';
import { fitMore } from './walkin-rest-slant2-fit.ts';
import { moveDoor } from './walkin-rest-slant2-move.ts';
import { cross } from './walkin-rest-slant2-way.ts';
import { layWells } from './walkin-rest-run.ts';
import type { Choice, Floor, RestFix, Staging } from './walkin-rest.ts';

const ARCADE = 'osm:way/138484221', EDUCATION = 'osm:way/83023683', LATINA = 'osm:way/175621704', TEA = 'osm:way/614483580', IRWIN = 'osm:way/229692444', DIXON = 'osm:way/264901665';

const sillAt = (c: Pick<Choice, 'doors'>, at: XZ) => c.doors.find((d) => Math.hypot(d.e.at[0] - at[0], d.e.at[1] - at[1]) < 1.5)?.y;

export function midway(a: number | undefined, b: number | undefined) {
  return a !== undefined && b !== undefined && Math.abs(a - b) > 0.1 && Math.abs(a - b) <= 0.195 ? (a + b) / 2 : undefined;
}

function seat(c: Choice) {
  if (c.b.id === TEA) return midway(c.lead.y, sillAt(c, [-1380.3, -892]));
  if (c.b.id === ARCADE) return midway(c.lead.y, sillAt(c, [-201, -245.2]));
  if (c.b.id === IRWIN) { const low = Math.min(...c.doors.map((d) => d.y)); return c.lead.y - low > 0.8 && c.lead.y - low < 1.1 ? low + 0.44 : undefined; }
  return undefined;
}

const MOVES: Record<string, [XZ, XZ, number][]> = {
  [LATINA]: [[[-3.6, 12.7], [-4.6, 11.4], 1.3], [[6.53, 11.4], [3.75, 11.4], 1.4], [[3.39, 13.9], [5.2, 13.9], 1.4]],
  [EDUCATION]: [[[8.78, 34.45], [7.65, 32.4], 1.4]],
};

function plan({ R, f, plan: P }: Floor) {
  if (f.level !== 0 || f.basement) return;
  for (const [a, b, w] of MOVES[R.b.id] ?? []) moveDoor(P, a, b, w);
}

const bodies = new WeakMap<object, Probe>();
const same = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;

function pairAll(s: Staging): Doorway[] {
  const W = (globalThis as { __inwalk?: { O: unknown; pair(h: object): Doorway[] } }).__inwalk;
  if (!W || W.O !== s.O) return [];
  const out: Doorway[] = [], shown = s.O.shown;
  try {
    (s.O as { shown: unknown }).shown = new Map();
    for (const e of s.R.ents) {
      if (out.some((d) => same(d.door.at, e.at)) || s.O.floorBehind(s.R, e) !== s.f) continue;
      for (const d of W.pair({ R: s.R, f: s.f, st: s.st, door: e })) if (!out.some((q) => q.exit === d.exit)) out.push(d);
    }
  } catch {   } finally { (s.O as { shown: unknown }).shown = shown; }
  return out;
}

function* after(s: Staging): Generator<void, void> {
  const { plan: P, O, R, f, st, y } = s;
  if (f.basement || f.level < 0 || f.under?.length || !P.exits.length || !s.laid.size) return;
  bodies.set(P, (s.ctx.services.player as unknown as { body: Probe }).body);
  const known = sillsOf(R.L) ?? R.ents.filter((e) => walkable(e)).map((e) => sillOf(s.ctx, R.b, e));
  const open = known.filter((k) => Math.abs(y - k.y) > 0.1 && Math.abs(y - k.y) < 1.6);
  if (!open.some((k) => { const x = O.exitFor(P, k.e); return x && !wellOf(P, x); })) return;
  const doors = pairAll(s);
  if (!doors.length) return;
  const used = new Map<Exit, { k: Sill; width: number }>();
  for (const d of doors) used.set(d.exit, { k: known.find((k) => k.e === d.door || same(k.e.at, d.door.at)) ?? sillOf(s.ctx, R.b, d.door, d.e), width: d.width });
  const pins: [Entrance, Exit][] = R.ents.flatMap((e) => { const x = e?.at && O.exitFor(P, e); return x ? [[e, x] as [Entrance, Exit]] : []; });
  if (pins.length && !pinnedExit(P, pins[0][0])) pinExits(P, pins);
  const idle = new Set(P.exits.filter((e) => !used.has(e)));
  const avoid = [...st.ways.filter((w) => !w.exit).map((w) => w.spot), ...st.keep];
  const todo = [...used].filter(([x, { k }]) => !wellOf(P, x) && Math.abs(y - k.y) > 0.1 && Math.abs(y - k.y) < 1.6).sort((a, b) => Math.abs(y - b[1].k.y) - Math.abs(y - a[1].k.y));
  for (const [x, { k, width }] of todo) {
    yield;
    const w = fitMore(P, x, y - k.y, width, { stairs: st.stairs, avoid, others: wellsOf(P), idle });
    if (!w) continue;
    if (w.slant) w.own = trimTo(w);
    layWells(s, [w]);
  }
}

const fix: RestFix = {
  only: [ARCADE, EDUCATION, LATINA, TEA, IRWIN, DIXON],
  seat, plan, after,
  fitted: (d, st) => cross(d, st.plan, st.y, bodies.get(st.plan)),
};
export default fix;
