
import type { Entrance, XZ } from '../../../core/data.ts';
import { fitWell } from '../climb/sidegrade-fit.ts';
import { pinExits, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { sillOf, sillsOf } from '../ewperf/cause-seat.ts';
import { SILL } from '../ewperf/raised-steps.ts';
import { followSteps } from '../ewperf/raised-steps-way.ts';
import { inRect, inset, type Rect } from '../geom.ts';
import type { Exit, Plan } from '../plan.ts';
import { clearLink, clearPassage } from './walkin-rest-room3-doors.ts';
import { clearAcross, fitTight } from './walkin-rest-room3-fit.ts';
import { layWells } from './walkin-rest-run.ts';
import type { Floor, RestFix, Staging } from './walkin-rest.ts';

interface Rule {
  seat?: number;
  clear?: XZ[];
  stairs?: boolean;
  land?: number;
  link?: XZ[];
  guided?: boolean;
}

export const RULES: Record<string, Rule> = {
  'osm:way/1094958177': { seat: 1.3 },
  'osm:way/1375441339': { seat: 13.19, clear: [[297.9, 1461.5]], stairs: true, land: 0.6 },
  'osm:way/138520012': {},
  'osm:way/1553404881': { clear: [[-1282.5, 2039.5]] },
  'osm:way/259492706': { clear: [[-248.6, -535.2], [-237.9, -546.5], [-207.6, -547.0]] },
  'osm:way/275865030': { seat: 6.3 },
  'osm:way/284332681': { link: [[-401.3, -1110.2]], guided: true },
  'osm:way/387284213': { seat: 3.01 },
  'osm:way/513183604': {},
  'osm:way/650908957': {},
};

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const stairsOf = new WeakMap<Plan, { stairs: Staging['st']['stairs']; land?: number }>();
const mine = new WeakSet<Well>();

function sills(f: Floor) {
  return (sillsOf(f.R.L) ?? []).map((s) => ({ s, exit: f.O.exitFor(f.plan, s.e) as Exit | undefined }));
}

function joiner(plan: Plan) {
  const g = plan.grid;
  return (legs: Rect[], top: XZ) => {
    const cells: number[] = [];
    for (const l of [...legs, ...wellsOf(plan).flatMap((w) => w.legs)]) { const r = inset(l, -0.3); g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) cells.push(k); }); }
    const was = cells.map((k) => plan.block[k]);
    for (const k of cells) plan.block[k] = 1;
    const start = plan.nearest(top[0], top[1], 1.2, (k) => plan.free(k) && !!plan.reach[k]);
    let ok = start >= 0;
    if (ok) {
      const got = plan.flood([start, ...plan.starts().filter((k) => plan.free(k))]);
      let lost = 0;
      for (let k = 0; k < g.n; k++) if (plan.reach[k] && !plan.block[k] && !got[k]) lost++;
      ok = lost * g.cell * g.cell < 6;
    }
    for (let i = cells.length - 1; i >= 0; i--) plan.block[cells[i]] = was[i];
    return ok;
  };
}

function guided(s: Staging) {
  const known = sillsOf(s.R.L) ?? [], avoid = [...s.st.ways.filter((w) => !w.exit).map((w) => w.spot), ...s.st.keep];
  const doors = s.doors(), pins: [Entrance, Exit][] = [];
  for (const e of s.R.ents) { const x = e?.at && s.O.exitFor(s.plan, e); if (x) pins.push([e, x]); }
  for (const d of doors) pins.push([d.door, d.exit]);
  const todo = doors.filter((d) => !s.laid.has(d.exit) && !wellOf(s.plan, d.exit));
  if (!todo.length) return;
  pinExits(s.plan, pins);
  for (const d of todo) {
    const outY = (known.find((k) => gap(k.e.at, d.door.at) < 0.05) ?? sillOf(s.ctx, s.R.b, d.door, d.e)).y, drop = s.y - outY;
    if (Math.abs(drop) <= SILL) continue;
    const joins = joiner(s.plan), others = wellsOf(s.plan);
    let w = fitWell(s.plan, d.exit, drop, s.st.stairs, avoid, others, joins, d.width);
    if (typeof w === 'string') w = fitTight(s.plan, d.exit, drop, d.width, { stairs: s.st.stairs, avoid, others, joins }) ?? w;
    if (typeof w === 'string') { s.laid.set(d.exit, { outY, inY: s.y, steps: { n: 0, riser: 0, tread: 0 }, kind: 'none', why: w }); continue; }
    mine.add(w);
    clearAcross(s.plan, w);
    layWells(s, [w]);
  }
}

const fix: RestFix = {
  only: Object.keys(RULES),
  seat(c) {
    const y = RULES[c.b.id]?.seat;
    return y === undefined ? undefined : Math.min(Math.max(y, c.lo), Math.max(c.hi, c.want));
  },
  plan(f) {
    const rule = RULES[f.R.b.id];
    if ((!rule?.clear && !rule?.link) || f.f.level !== 0) return;
    for (const { s, exit } of sills(f)) {
      const h = Math.abs(f.y - s.y);
      if (!exit || h <= SILL) continue;
      const len = (Math.ceil(h / 0.19 - 1e-6) - 1) * 0.28, is = (l?: XZ[]) => !!l?.some((p) => gap(p, s.e.at) < 0.5);
      if (is(rule.clear)) clearPassage(f.plan, exit, 0.6 + len + 0.4, 1.5, rule.stairs);
      if (is(rule.link)) clearLink(f.plan, exit, 1.2 + len);
    }
  },
  before(s) { stairsOf.set(s.plan, { stairs: s.st.stairs, land: RULES[s.R.b.id]?.land }); },
  well(u) {
    if (u.why === 'no headroom' || u.why === 'not on an outer wall') return null;
    const w = fitTight(u.plan, u.exit, u.drop, u.width, { ...stairsOf.get(u.plan), avoid: u.avoid, others: u.others, joins: u.joins });
    if (w) mine.add(w);
    return w;
  },
  after(s) {
    for (const w of wellsOf(s.plan)) if (mine.has(w)) clearAcross(s.plan, w);
    if (RULES[s.R.b.id]?.guided && s.f.level === 0) guided(s);
  },
  fitted(d, st) {
    const w = wellOf(st.plan, d.exit);
    if (!w || !mine.has(w) || d.way.guide || d.way.floor || d.way.levels?.in) return;
    const sill = d.in.y - w.drop, out = d.out;
    if (out.y > sill - 0.25 || out.y < sill - 0.6) return;
    d.out = { ...out, y: sill };
    const probe = { floorAt: () => null, free: () => true };
    followSteps(d, st.plan, probe);
    d.out = out;
  },
};
export default fix;
