
import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { bevelEntries, sinking } from '../climb/sidegrade.ts';
import { pinExits } from '../climb/sidegrade-well.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import { moveFloors, seatedOf, type Seated } from '../ewperf/cause-seat.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import { LEVEL, SILL } from '../ewperf/raised-steps.ts';
import { sendEntries } from '../fix/entries-exits.ts';
import { LEAST_PITCH } from '../gen/fit-stack-mark.ts';
import { clearHeight, groundFloor, type Exit } from '../plan.ts';
import type { Leg } from './walkin-fit-way.ts';
import type { Layout, RestFix, Staging } from './walkin-rest.ts';
import { SITES, sillAt, type Site } from './walkin-rest-shell3-table.ts';
import { carryOver, mendSill } from './walkin-rest-shell3-way.ts';

const NONE = { n: 0, riser: 0, tread: 0 };
const PITCH = 2.8, CLEAR = 2.6;
const MOST = 2.5;

type Marked = InteriorFloor & { seated?: Seated };
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function sendUp(site: Site, L: InteriorLayout, ents: Entrance[]) {
  const g = groundFloor(L), up = L.floors[L.floors.indexOf(g) + 1];
  if (site.upper === undefined || !up) return;
  const exits = (up.openings ?? []).filter((o) => o?.kind === 'exit' && o.at);
  const moves = ents.flatMap((e) => {
    const sill = e?.at && sillAt(site, e.at);
    if (!sill?.up) return [];
    const o = exits.slice().sort((a, b) => gap(a.at, e.at) - gap(b.at, e.at))[0];
    if (!o || gap(o.at, e.at) >= 5) return [];
    return [{ e, floor: up, at: e.at }];
  });
  sendEntries(L, g, moves);
}

export function redraw(site: Site, f: InteriorFloor) {
  for (const { room, from, to } of site.redraw ?? []) {
    const r = f.rooms.find((q) => q.id === room), ring = r?.polygon?.[0];
    if (!r || !ring) continue;
    const n = ring.length;
    for (let i = 0; i < n; i++) for (const back of [false, true]) {
      const seq = back ? from.slice().reverse() : from;
      if (!seq.every((p, k) => gap(ring[(i + k) % n], p) < 0.05)) continue;
      const rest = Array.from({ length: n - from.length }, (_, k) => ring[(i + from.length + k) % n]);
      r.polygon = [[...(back ? to.slice().reverse() : to).map((p): XZ => [p[0], p[1]]), ...rest], ...r.polygon.slice(1)];
      i = n; break;
    }
  }
}

export function seatSite(site: Site, { ctx, b, L, generated, base }: Pick<Layout, 'ctx' | 'b' | 'L' | 'generated' | 'base'>) {
  if (!L.floors?.length || seatedOf(L.floors[0])) return;
  const g = groundFloor(L) as Marked, gi = L.floors.indexOf(g), by = site.floor - (base + g.y);
  if (g.basement || Math.abs(by) > MOST) return;
  const was = L.floors.map((f) => f.y), clear = L.floors.map((_, i) => clearHeight(L, i, generated));
  moveFloors(ctx, b, L, generated, by);
  const F = L.floors as Marked[];
  const put = (i: number, y: number) => { F[i].y = y; if (F[i].seated) F[i].seated = { ...F[i].seated!, by: y - was[i] }; };
  if (site.upper !== undefined && F[gi + 1] && site.upper - site.floor >= LEAST_PITCH) {
    put(gi + 1, site.upper - base);
    g.height = F[gi + 1].y - g.y;
  }
  if (site.close && by > 0) {
    const S = F.map((_, i) => i).filter((i) => i >= gi && !F[i].basement);
    const tall = S.map((i, k) => (k + 1 < S.length ? was[S[k + 1]] - was[i] : clear[i]));
    const give = tall.map((t, k) => Math.max(0, t - (k + 1 < S.length ? PITCH : CLEAR))), all = give.reduce((m, v) => m + v, 0);
    const k = all > 0 ? Math.min(1, by / all) : 0;
    let y = g.y;
    S.forEach((i, j) => {
      const t = tall[j] - give[j] * k;
      put(i, y);
      F[i].height = t;
      y += t;
    });
  }
}

function* lay(site: Site, s: Staging): Generator<void, void> {
  const { plan, y, st, R, O } = s, drops = new Map<Exit, number>(), ups = new Map<Exit, number>(), widths = new Map<Exit, number>();
  const doors = s.doors(), before = new Map(doors.map((d) => [d.e, d.exit]));
  const note = (x: Exit, e: Entrance, width?: number) => {
    const sill = e?.at && sillAt(site, e.at);
    if (!sill || s.laid.has(x) || st.ways.some((w) => w.exit === x)) return;
    const rise = y - sill.y, a = Math.abs(rise), kind = a <= LEVEL ? 'level' : a <= SILL ? 'sill' : 'none';
    s.laid.set(x, { outY: sill.y, inY: y, steps: NONE, kind });
    widths.set(x, width ?? Math.max(0.9, Math.min(sill.w, x.door.w)));
    if (kind === 'sill') ups.set(x, -rise); else if (kind === 'none') drops.set(x, rise);
  };
  for (const d of doors) note(d.exit, d.door, d.width);
  const pins: [Entrance, Exit][] = [];
  for (const e of R.ents) {
    if (!e?.at || O.floorBehind(R, e) !== s.f) continue;
    const x = O.exitFor(plan, e);
    if (!x) continue;
    pins.push([e, x]);
    if (!before.has(e) && gap(x.out.at, e.at) < 0.5) note(x, e);
  }
  bevelEntries(plan, ups);
  if (!drops.size) return;
  pinExits(plan, pins);
  const keeps = () => { const now = new Map(s.doors().map((d) => [d.e, d.exit])); return [...before].every(([e, x]) => now.get(e) === x); };
  const left = new Map<Exit, string>();
  const wells = yield* sinking(plan, drops, { stairs: st.stairs, ways: st.ways, keep: st.keep, npcs: st.laid?.npcs, widths, keeps }, left);
  for (const w of wells) {
    const L = s.laid.get(w.exit)!;
    L.kind = 'steps'; L.steps = { n: w.n, riser: w.rise, tread: w.tread, width: w.width };
    tellDoorHeight(w.exit, { outY: L.outY, inY: L.inY, steps: L.steps });
  }
  for (const [x, why] of left) s.laid.get(x)!.why = why;
}

interface Fitter { outer(d: Doorway, g: unknown): Leg | null }
const mended = new WeakSet<object>();
function watch(W: { fitter?: Fitter } | undefined) {
  const F = W?.fitter;
  if (!F || mended.has(F) || typeof F.outer !== 'function') return;
  mended.add(F);
  const outer = F.outer;
  F.outer = function (d, g) {
    const leg = outer.call(this, d, g), site = leg && SITES[d.b.id], sill = site && sillAt(site, d.e.at);
    if (leg && sill?.mend) mendSill(leg, sill.y);
    return leg;
  };
}

const fix: RestFix = {
  only: Object.keys(SITES),
  layout(l) {
    const site = SITES[l.b.id];
    if (!site || l.generated || !l.L.floors?.length) return;
    redraw(site, groundFloor(l.L));
    sendUp(site, l.L, l.ents);
  },
  ready(l) {
    const site = SITES[l.b.id];
    if (!site || l.generated) return;
    seatSite(site, l);
    sendUp(site, l.L, l.ents);
  },
  after(s) { const site = SITES[s.R.b.id]; if (site && !s.st.homes.length && !s.R.units.length) return lay(site, s); },
  paired(h) { if (SITES[h.R.b.id]?.doors.some((d) => d.mend)) watch((globalThis as { __inwalk?: { fitter?: Fitter } }).__inwalk); },
  fitted(d, st) { carryOver(d, st.plan, st.y); },
};
export default fix;
