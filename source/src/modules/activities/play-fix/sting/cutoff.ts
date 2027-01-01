import type { XZ } from '../../../../core/data.ts';
import { dist, type Path } from '../../graph.ts';
import type { Roads } from '../../packs/jobs/roads.ts';
import type { Plan } from '../../plan.ts';
import { anyWay, doublesBack, heading, line, ptsOf, Streets } from '../../play-popin/pursuit/sting/streets.ts';
import { leadAlong } from './lead.ts';

const SHARED = 110;
const LONGEST = 1.9;

export interface WayRound {
  path: Path;
    cut: number;
    shared: number;
}

export function shared(mine: Path, theirs: Path, from: number, cut: number) {
  let m = 0;
  const to = cut - 70;
  if (to <= from) return 0;
  for (let s = 10; s < mine.length; s += 20) if (theirs.project(mine.sample(s).at, from, to).d < 22) m += 20;
  return m;
}

const legal = new WeakMap<Roads, Streets>();
function streets(roads: Roads) {
  let s = legal.get(roads);
  if (!s) legal.set(roads, (s = new Streets(roads, roads.sites.graph('legal'))));
  return s;
}

function route(roads: Roads, a: XZ, b: XZ): XZ[] | null {
  let pts: XZ[] = [];
  if (roads.router) try { pts = roads.router(a, b); } catch { pts = []; }
  if (pts.length > 1) return pts;
  const p = anyWay(roads).way(a, b);
  return p && ptsOf(p);
}

export function guided(roads: Roads, a: XZ, b: XZ): Path | null {
  const pts = route(roads, a, b);
  return pts && line([a, ...pts, b]);
}

export function wayRound(roads: Roads, me: XZ, theirs: Path, from: number, cut: number): WayRound | null {
  const spot = theirs.sample(cut).at, plain = guided(roads, me, spot);
  if (!plain) return null;
  const first: WayRound = { path: plain, cut, shared: shared(plain, theirs, from, cut) };
  if (first.shared <= SHARED) return first;
  if (worthIt(first, cut - from)) return first;
  const most = Math.max(plain.length * 1.35, (cut - from) * LONGEST);
  let best = first;
  const cost = (w: WayRound) => w.path.length + w.shared * 3;
  const offer = (path: Path | null) => {
    if (!path || path.length > most || doublesBack(path)) return;
    const w = { path, cut, shared: shared(path, theirs, from, cut) };
    if (cost(w) < cost(best)) best = w;
  };
  const net = streets(roads), shun = net.nodesOn(theirs, from, cut - 90, 30);
  const around = net.way(me, spot, { shun });
  if (around) {
    let via = around.sample(around.length / 2).at, far = 0;
    for (let f = 0.3; f <= 0.7; f += 0.1) { const q = around.sample(around.length * f).at, d = theirs.project(q).d; if (d > far) { far = d; via = q; } }
    offer(through(roads, me, via, spot));
    if (!worthIt(best, cut - from)) offer(line([me, ...ptsOf(around), spot]));
  }
  const d = heading(me, spot), mid: XZ = [(me[0] + spot[0]) / 2, (me[1] + spot[1]) / 2];
  for (const k of [0.4, 0.7]) for (const side of [1, -1]) {
    if (worthIt(best, cut - from)) return best;
    const off = Math.max(120, dist(me, spot) * k) * side, via = anyWay(roads).snap([mid[0] - d[1] * off, mid[1] + d[0] * off])?.at;
    if (via) offer(through(roads, me, via, spot));
  }
  return best;
}

function through(roads: Roads, a: XZ, via: XZ, b: XZ) {
  const x = route(roads, a, via), y = x && route(roads, via, b);
  return x && y ? line([a, ...x, ...y, b]) : null;
}

export const worthIt = (w: WayRound | null, left: number): boolean => !!w && w.shared <= Math.max(SHARED, w.path.length * 0.3) && w.path.length <= Math.max(left * LONGEST, left + 150);


export function findCutoff(roads: Roads, me: XZ, theirs: Path, from: number, cut: number, k = 1): WayRound | null {
  const w = wayRound(roads, me, theirs, from, cut);
  if (worthIt(w, cut - from)) return w;
  for (const c of [theirs.length - 90 * k, from + (cut - from) * 0.75]) {
    if (c - from < Math.max(200, 250 * k) || Math.abs(c - cut) < 40) continue;
    const o = wayRound(roads, me, theirs, from, c);
    if (worthIt(o, c - from)) return o;
  }
  return null;
}

export class Cutoff {
  way: WayRound | null;
  private roads: Roads; private plan: Plan | undefined; private along = 0; private shown: Path | null = null;

  constructor(roads: Roads, plan: Plan | undefined, me: XZ, theirs: Path, from: number, cut: number, k = 1) {
    this.roads = roads; this.plan = plan;
    this.way = findCutoff(roads, me, theirs, from, cut, k);
  }

  get left() { return this.way ? this.way.path.length - this.along : 0; }

  follows(me: XZ) { return !!this.way && this.way.shared <= Math.max(SHARED, this.way.path.length * 0.3) && this.way.path.project(me, this.along - 40, this.along + 120).d < 25; }

  follow(me: XZ, theirs: Path, from: number, cut: number) {
    if (!this.way) return;
    const on = this.way.path.project(me, Math.max(0, this.along - 40), this.along + 200);
    if (on.d < 30) this.along = on.s;
    else {
      const w = wayRound(this.roads, me, theirs, from, cut);
      if (w) { this.way = w; this.along = 0; }
    }
    if (this.shown !== this.way.path) { this.shown = this.way.path; leadAlong(this.plan, this.way.path); }
  }

  stop() { if (this.shown) { this.shown = null; leadAlong(this.plan, null); } }
}
