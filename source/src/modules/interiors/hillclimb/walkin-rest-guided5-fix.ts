
import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { addWells } from '../climb/sidegrade.ts';
import { cutOf, fitWell } from '../climb/sidegrade-fit.ts';
import { bevelsOf, keepBevels, keepWells, pinExits, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { withShopDoors } from '../climb/shopdoors.ts';
import { groundOf, moveFloors, seatedOf, sillOf, type Seated } from '../ewperf/cause-seat.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Ready, Staged } from '../ewperf/inwalk-hold.ts';
import { LEVEL, SILL } from '../ewperf/raised-steps.ts';
import { isCirculation } from '../kinds.ts';
import { groundFloor, type Exit, type Plan } from '../plan.ts';
import { groundSamples } from '../prepare.ts';
import { joins, tightWell, tightWells } from './walkin-rest-guided5-fit.ts';
import { SITES, type Known, type Site } from './walkin-rest-guided5-table.ts';
import { overWell, walkable } from './walkin-rest-guided5-way.ts';
import { layWells } from './walkin-rest-run.ts';
import type { Layout, RestFix, Staging, Unfitted } from './walkin-rest.ts';

type Floor = { R: Ready; f: InteriorFloor; st: Staged; door: Entrance };
interface Walker { O: unknown; held?: { R?: Ready; f?: InteriorFloor; door?: Entrance } | null; pair(h: Floor): Doorway[] }
type Marked = InteriorFloor & { seated?: Seated };

const NONE = { n: 0, riser: 0, tread: 0 };
const UNFIT = new Set(['reserved', 'elevator', 'pool', 'stage']);
const PRIVATE = new Set(['dorm', 'bedroom', 'apartment', 'living', 'storage', 'mechanical', 'kitchen', 'kitchen_pro', 'locker']);
const TRUST = 0.15;
const FURTHEST = 1;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const knownAt = (site: Site, e: Entrance | undefined): Known | undefined => (e?.at ? site.doors.find((k) => gap(k.at, e.at) < 0.2) : undefined);

function outside(s: Staging, d: Doorway, k: Known | undefined) {
  const q = sillOf(s.ctx, s.R.b, d.door, d.e), read = q.drawn ? q.y : d.out.y;
  return k && Math.abs(k.out - read) > 0.005 && Math.abs(k.out - read) < TRUST ? k.out : read;
}

function moveTo(l: Layout, site: Site) {
  const { ctx, b, L, base } = l, g = groundFloor(L);
  if (site.floor !== undefined && g && !g.basement) {
    const by = site.floor - (base + g.y);
    if (Math.abs(by) > 0.005 && Math.abs(by) < FURTHEST) moveFloors(ctx, b, L, l.generated, by);
  }
  if (site.below === undefined) return;
  for (const f of L.floors as Marked[]) {
    if (!f.basement) continue;
    const by = site.below - (base + f.y);
    if (Math.abs(by) < 0.005 || Math.abs(by) > FURTHEST) continue;
    const ground = groundOf(ctx);
    let top = -Infinity;
    for (const [x, z] of groundSamples(f.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]).map((r) => r.polygon))) top = Math.max(top, ground(x, z));
    f.y += by;
    f.seated = { by: (seatedOf(f)?.by ?? 0) + by, top, low: site.below < top + 0.5 };
  }
}

function doorways(s: Staging, site: Site): Doorway[] {
  const W = (globalThis as { __inwalk?: Walker }).__inwalk;
  if (!W || W.O !== s.O) return s.doors();
  const h = W.held;
  const ents = withShopDoors(s.R.b.id, s.R.ents).filter((e) => e?.at && s.O.floorBehind(s.R, e) === s.f);
  const first = (h?.R === s.R && h.f === s.f && h.door) || ents[0];
  if (!first) return [];
  const ask = (door: Entrance) => { try { return W.pair({ R: s.R, f: s.f, st: s.st, door }); } catch { return []; } };
  const out = ask(first).slice();
  for (const e of ents) {
    if (!knownAt(site, e) || out.some((d) => gap(d.door.at, e.at) < 0.05)) continue;
    const d = ask(e).find((q) => gap(q.door.at, e.at) < 0.05);
    if (d && !out.some((q) => q.exit === d.exit)) out.push(d);
  }
  return out;
}

const mine = new WeakSet<Well>();

function* stepsFor(plan: Plan, x: Exit, drop: number, width: number, stairs: Staged['stairs'], avoid: XZ[], others: readonly Well[], no: (why: string) => void): Generator<Well> {
  const r = plan.rooms[x.door.a];
  if (!r || !r.reached || UNFIT.has(r.kind) || r.faces || r.src.home) { no(`room is ${r?.kind}`); return; }
  const w = fitWell(plan, x, drop, stairs, avoid, others, (legs, top) => joins(plan, legs, top, others, avoid, x), width);
  if (typeof w === 'string') no(w); else yield w;
  yield* tightWells(plan, x, drop, stairs, avoid, others, width);
}

function snapshot(s: Staging) {
  const { plan } = s, npcs = s.st.laid?.npcs, items = plan.items, block = plan.block.slice(), reach = plan.reach, folk = npcs?.slice() ?? [], wells = [...wellsOf(plan)];
  const exits = plan.exits.map((e) => ({ e, spot: e.spot, land: e.land, look: e.look })), spots = plan.rooms.map((r) => r.spot);
  return () => {
    keepWells(plan, wells);
    plan.items = items; plan.block.set(block); plan.reach = reach;
    npcs?.splice(0, npcs.length, ...folk);
    for (const { e, spot, land, look } of exits) { e.spot = spot; if (land) e.land = land; if (look) e.look = look; }
    plan.rooms.forEach((r, i) => { r.spot = spots[i]; });
  };
}

const moved = (s: Staging, site: Site) => site.floor !== undefined || (site.below !== undefined && !!s.f.basement);

function* lay(s: Staging, site: Site): Generator<void, void> {
  const { plan, y, st } = s;
  if (s.R.units.length || st.homes.length || s.f.under?.length) return;
  const doors = doorways(s, site);
  yield;
  const todo: { d: Doorway; out: number }[] = [];
  for (const d of doors) {
    if (wellOf(plan, d.exit) || todo.some((t) => t.d.exit === d.exit)) continue;
    const k = knownAt(site, d.door), had = s.laid.get(d.exit), out = outside(s, d, k), rise = y - out, a = Math.abs(rise);
    if (a <= SILL) {
      if (!had || (k && had.kind !== 'steps')) {
        s.laid.set(d.exit, { outY: out, inY: y, steps: NONE, kind: a <= LEVEL ? 'level' : 'sill' });
        const cut = cutOf(d.exit);
        if (!had && cut && rise < -LEVEL) keepBevels(plan, [...bevelsOf(plan), { exit: d.exit, cut, up: -rise }]);
      }
      continue;
    }
    if (!k && !(moved(s, site) && !had)) continue;
    todo.push({ d, out });
  }
  if (!todo.length) return;

  const pins: [Entrance, Exit][] = [];
  for (const e of [...withShopDoors(s.R.b.id, s.R.ents), ...doors.map((d) => d.door)]) {
    const x = e?.at && s.O.exitFor(plan, e);
    if (x) pins.push([e, x]);
  }
  pinExits(plan, pins);

  const avoid = [...st.ways.filter((w) => !w.exit).map((w) => w.spot), ...st.keep];
  const opts = { stairs: st.stairs, ways: st.ways, keep: st.keep, npcs: st.laid?.npcs };
  todo.sort((p, q) => +!!q.d.door.main - +!!p.d.door.main || Math.abs(y - q.out) - Math.abs(y - p.out));
  for (const { d, out } of todo) {
    const x = d.exit, r = plan.rooms[x.door.a], on = x.land && plan.rooms[plan.cellRoom[plan.grid.idx(x.land[0], x.land[1])]];
    const past = !!on && on !== r && isCirculation(on.kind) && (PRIVATE.has(r.kind) || !!r.src.unit);
    let why = 'no room inside', best: Well | null = null, score = 0;
    for (const w of stepsFor(plan, x, y - out, d.width, st.stairs, avoid, wellsOf(plan), (q) => { why = q; })) {
      yield;
      if (past) w.lands = false;
      const undo = snapshot(s);
      addWells(plan, [w], opts);
      const fits = walkable(plan, w, st.stairs, -d.out.nx, -d.out.nz);
      const now = fits > score ? doorways(s, site) : [];
      const kept = fits > score && doors.every((q) => now.some((n) => n.exit === q.exit));
      undo();
      if (!kept) { why = fits ? 'would shut a door' : 'no way over the steps'; continue; }
      best = w; score = fits;
      if (score > 1) break;
    }
    if (best) { mine.add(best); layWells(s, [best]); }
    else s.laid.set(x, { outY: out, inY: y, steps: NONE, kind: 'none', why });
    yield;
  }
}

function well(u: Unfitted): Well | null {
  const r = u.plan.rooms[u.exit.door.a], on = stairsOf.get(u.plan);
  if (!on) return null;
  const { stairs, site } = on;
  if (site.floor === undefined && ![u.exit.out, ...(u.exit.also ?? [])].some((e) => knownAt(site, e))) return null;
  if (!r || u.why === 'way to another building' || UNFIT.has(r.kind) || r.faces || r.src.home) return null;
  const w = u.why.startsWith('room is') ? fitWell(u.plan, u.exit, u.drop, stairs, u.avoid, u.others, u.joins, u.width) : u.why;
  return typeof w === 'string' ? tightWell(u.plan, u.exit, u.drop, stairs, u.avoid, u.others, u.width) : w;
}
const stairsOf = new WeakMap<Plan, { stairs: Staged['stairs']; site: Site }>();

const fix: RestFix = {
  only: Object.keys(SITES),
  seat(c) { const f = SITES[c.b.id]?.floor; return f !== undefined && Math.abs(f - c.want) < FURTHEST ? f : undefined; },
  ready(l) { const site = SITES[l.b.id]; if (site) moveTo(l, site); },
  before(s) { const site = SITES[s.R.b.id]; if (site) stairsOf.set(s.plan, { stairs: s.st.stairs, site }); },
  well,
  after(s) { const site = SITES[s.R.b.id]; if (site) return lay(s, site); },
  fitted(d, st) {
    const w = wellOf(st.plan, d.exit);
    if (w && mine.has(w) && d.way.guide) overWell(d, st.plan, w, st.y, st.stairs);
  },
};
export default fix;
