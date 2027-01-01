
import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { fitWell } from '../climb/sidegrade-fit.ts';
import { pinExits, wellOf, wellsOf} from '../climb/sidegrade-well.ts';
import { sillOf } from '../ewperf/cause-seat.ts';
import type { Stair } from '../furnish.ts';
import { clearHeight, groundFloor, type Exit, type Plan } from '../plan.ts';
import { layWells } from './walkin-rest-run.ts';
import { fitSteps, trimFlight } from './walkin-rest-stairs1-fit.ts';
import type { RestFix, Staging } from './walkin-rest.ts';

interface Tune {
  doors: XZ[];
  ceil?: number;
  shift?: number;
  deepen?: { corners: XZ[]; by: XZ };
  trim?: { back: number; slim: number };
}

export const TUNES: Record<string, Tune> = {
  'osm:way/643258181': { ceil: 2.7, doors: [[408.0, 1748.7], [489.6, 1744.9], [459.4, 1757.1]], deepen: { corners: [[406.3, 1747.4], [409.3, 1747.4]], by: [0, -1.5] } },
  'osm:way/137480091': { ceil: 2.7, doors: [[376.8, 646.5], [328.5, 571.1]] },
  'osm:way/286198563': { ceil: 2.7, doors: [[-1057.8, -938.4]] },
  'osm:way/245487806': { doors: [[-756.7, 337.7], [-751.2, 330.4]], trim: { back: 1.2, slim: 0 } },
  'osm:way/245487804': { doors: [[-743.9, 356.1]] },
  'osm:way/245487803': { doors: [[-748.2, 355.9]] },
  'osm:way/151319461': { doors: [[1370.9, 1500.8]], trim: { back: 0, slim: 0.3 } },
  'osm:way/151319471': { doors: [[1300.4, 1356.8]] },
  'osm:way/126358885': { shift: 0.056, doors: [[1127.4, 1652.1]] },
};

const LEAST = 0.09;
const SLAB = 0.2;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const serves = (e: Exit, p: XZ, r = 0.3) => [e.out, ...(e.also ?? [])].some((o) => o?.at && gap(o.at, p) < r);

export function raiseCeiling(L: InteriorLayout, generated: boolean, ceil: number) {
  const f = groundFloor(L), i = L.floors.indexOf(f);
  if (i < 0 || clearHeight(L, i, generated) >= ceil || (f.stack && f.y + ceil > f.stack.lid)) return;
  const up = L.floors.slice(i + 1).filter((q) => !q.basement && q.y > f.y);
  const by = up.length ? Math.max(0, f.y + ceil + SLAB - up[0].y) : 0;
  if (up.some((q) => q.stack && q.y + by + clearHeight(L, L.floors.indexOf(q), generated) > q.stack.lid)) return;
  for (const q of up) q.y += by;
  f.height = ceil;
  if (f.stack) f.stack = { ...f.stack, fitted: true };
}

export function moveCorners(f: InteriorFloor, corners: XZ[], by: XZ) {
  const hit = (p: XZ) => corners.some((c) => gap(c, p) < 0.2);
  for (const r of f.rooms) if (r.polygon?.some((ring) => ring.some(hit))) r.polygon = r.polygon.map((ring) => ring.map((p): XZ => (hit(p) ? [p[0] + by[0], p[1] + by[1]] : p)));
}

interface Held { t: Tune; stairs: Stair[] }
const held = new WeakMap<Plan, Held>();

function* fit(s: Staging, t: Tune): Generator<void, void> {
  const { plan, y, st } = s, pins: [Entrance, Exit][] = [];
  const todo: { exit: Exit; outY: number; width: number; guided: boolean }[] = [];
  for (const [exit, l] of s.laid) if (l.kind !== 'steps' && t.doors.some((p) => serves(exit, p))) todo.push({ exit, outY: l.outY, width: Math.min(exit.door.w, 1.8), guided: false });
  const doors = s.doors();
  for (const d of doors) {
    if (!t.doors.some((p) => gap(p, d.door.at) < 0.3)) continue;
    const q = todo.find((k) => k.exit === d.exit);
    if (q) q.width = d.width;
    else if (!wellOf(plan, d.exit)) todo.push({ exit: d.exit, outY: sillOf(s.ctx, d.b, d.door, d.e).y, width: d.width, guided: !!d.way.guide });
  }
  for (const e of [...s.R.ents, ...doors.map((d) => d.door)]) { const x = e?.at && s.O.exitFor(plan, e); if (x) pins.push([e, x]); }
  for (const q of todo) {
    const drop = y - q.outY;
    if (Math.abs(drop) < LEAST || wellOf(plan, q.exit)) continue;
    const others = wellsOf(plan), usual = q.guided ? fitWell(plan, q.exit, drop, st.stairs, [...st.keep], others, () => true, q.width) : null;
    const w = usual && typeof usual !== 'string' ? usual : fitSteps({ plan, exit: q.exit, drop, width: q.width, stairs: st.stairs, others });
    if (!w) continue;
    pinExits(plan, pins);
    layWells(s, [w]);
    yield;
  }
}

const fix: RestFix = {
  only: Object.keys(TUNES),
  seat: (c) => { const by = TUNES[c.b.id]?.shift; return by ? c.want + by : undefined; },
  ready: ({ b, L, generated }) => {
    const t = TUNES[b.id];
    if (!t || !L.floors?.length) return;
    if (t.ceil) raiseCeiling(L, generated, t.ceil);
    if (t.deepen) moveCorners(groundFloor(L), t.deepen.corners, t.deepen.by);
  },
  before: ({ R, plan, st }) => {
    const t = TUNES[R.b.id];
    if (!t || !plan.exits.some((e) => t.doors.some((p) => serves(e, p, 8)))) return;
    held.set(plan, { t, stairs: st.stairs });
    const e = t.trim && plan.exits.find((x) => serves(x, t.doors[0]));
    const q = e && st.stairs.find((k) => k.link.room === e.door.a);
    if (q) trimFlight(plan, q, t.trim!.back, t.trim!.slim);
  },
  well: (u) => {
    const h = held.get(u.plan);
    return h && h.t.doors.some((p) => serves(u.exit, p)) ? fitSteps({ plan: u.plan, exit: u.exit, drop: u.drop, width: u.width, stairs: h.stairs, others: u.others }) : null;
  },
  after: (s) => { const h = held.get(s.plan); if (h) return fit(s, h.t); },
};
export default fix;
