import type { Road, XZ } from '../../../../../core/data.ts';
import { yawFromDir, type RoadHit } from '../../../../../core/geo.ts';
import { dist, Path, type CoursePoint } from '../../../graph.ts';
import { off, type Roads, type Stop } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import { kit } from '../../../plan.ts';
import { doublesBack } from '../../../play-popin/onward.ts';
import { isCarRoad } from '../../../sites.ts';
import type { Cargo, PlanCtx } from '../api.ts';
import { dropoff, pickup, route, seek, wayBetween } from '../kit.ts';

export interface Gate { at: XZ; yaw: number; width: number; s: number }
export interface Branch { path: Path; from: number; to: number; gate: Gate; width: number; turns: number;   lanes: number[] }
export interface Fork { short: Branch; long: Branch; split: XZ;   lead: number }

const STEP = 8;
const street = (r: Road) => isCarRoad(r) && r.kind !== 'service';

export function roadAt(roads: Roads, p: XZ, dx: number, dz: number): RoadHit | undefined {
  let best: RoadHit | undefined, bk = Infinity;
  for (const h of roads.sites.geo.roadsNear(p[0], p[1], 12, isCarRoad)) {
    const along = Math.abs(h.dx * dx + h.dz * dz);
    if (along < 0.8) continue;
    const k = h.dist + (h.road.kind === 'service' ? 6 : 0);
    if (k < bk) { bk = k; best = h; }
  }
  return best;
}

function hairpin(p: Path, from = 12, to = p.length - 12) {
  for (let s = from; s < to; s += 5) {
    const a = p.sample(s - 9), b = p.sample(s + 9);
    if (a.dx * b.dx + a.dz * b.dz < -0.6) return true;
  }
  return false;
}

function turnsIn(p: Path, from: number, to: number) {
  let n = 0;
  for (let s = from + 10; s < to - 10; s += 6) if (kit.bendAt(p, s, 10) > 0.6) { n++; s += 24; }
  return n;
}

function through(c: PlanCtx, a: XZ, via: XZ, b: XZ): Path | null {
  const one = route(c, a, via), two = route(c, via, b);
  if (!one || !two) return null;
  const pts: CoursePoint[] = [...one.points];
  for (const q of two.points) if (dist(q.at, pts[pts.length - 1].at) > 2) pts.push(q);
  const p = new Path(pts);
  return hairpin(p, Math.max(12, one.length - 40), Math.min(p.length - 12, one.length + 40)) ? null : p;
}

function apart(p: Path, q: Path) {
  let from = -1, to = -1, free = 0, most = 0;
  for (let s = 0; s <= p.length; s += STEP) {
    const d = q.project(p.sample(s).at).d;
    if (d > 14) { if (from < 0) from = s; to = s; free += STEP; most = Math.max(most, d); }
  }
  return { from, to, free, most };
}

function branch(roads: Roads, p: Path, from: number, to: number, other: Path): Branch | null {
  let g = -1;
  for (let s = Math.max(from + 10, 24); s < Math.min(to - 50, from + 90); s += 4) {
    if (other.project(p.sample(s).at).d < 22 || kit.bendAt(p, s, 8) > 0.25) continue;
    g = s; break;
  }
  if (g < 0) return null;
  const q = p.sample(g), hit = roadAt(roads, q.at, q.dx, q.dz);
  let w = 0, n = 0;
  for (let s = from; s <= to; s += 24) {
    const r = p.sample(s), h = roadAt(roads, r.at, r.dx, r.dz);
    if (!h) continue;
    w += h.road.width; n++;
  }
  const lanes: number[] = [];
  for (let s = 0; s <= p.length + 12; s += 12) {
    const r = p.sample(s), h = roadAt(roads, r.at, r.dx, r.dz);
    lanes.push(h && !h.road.oneway && h.road.width >= 7 ? Math.min(2.2, h.road.width / 5) : 0);
  }
  return { path: p, from, to, width: n ? w / n : 8, turns: turnsIn(p, from, to), lanes,
    gate: { at: hit && hit.dist < 6 ? [hit.x, hit.z] : q.at, yaw: yawFromDir(q.dx, q.dz), width: clamp(hit?.road.width ?? 8, 7, 12), s: g } };
}

export interface ForkOpts {   least?: number; most?: number;   wide?: boolean;   roomy?: (b: Branch) => boolean;   into?: Path | null }

function sides(c: PlanCtx, a: XZ, b: XZ, direct: Path, o: Required<ForkOpts>): XZ[] {
  const g = c.roads.sites.graph('car');
  if (g.empty) return [];
  const L = direct.length, limit = L + o.most + 80, na = g.nearest(a), nb = g.nearest(b);
  const ta = g.tree(na, limit), tb = g.tree(nb, limit);
  const base = tb.len.get(na) ?? L;
  const out: XZ[] = [];
  const offer = (ids: number[]) => {
    if (ids.length < 3 || new Set(ids).size < ids.length) return;
    const guess = g.toPath(ids);
    if (hairpin(guess, 20, guess.length - 20)) return;
    const sep = apart(guess, direct);
    if (sep.free < 130 || sep.free < (sep.to - sep.from) * 0.8) return;
    for (const u of [0.5, 0.35, 0.65]) {
      const mid = guess.sample(sep.from + (sep.to - sep.from) * u), hit = c.roads.sites.geo.nearestRoad(mid.at[0], mid.at[1], 15, street);
      if (!hit) continue;
      const q: XZ = [hit.x, hit.z];
      if (out.every((p) => dist(p, q) > 50)) out.push(q);
      return;
    }
  };
  const seen = new Set<number>();
  for (const n of ta.len.keys()) {
    const p = g.nodes[n].at;
    if (dist(p, a) > 40 && dist(p, b) > 40 && direct.project(p).d < 20) seen.add(n);
  }
  offer(g.tree(na, limit, seen).pathTo(nb));
  const cand: { n: number; k: number }[] = [];
  for (const [n, la] of ta.len) {
    const lb = tb.len.get(n);
    if (lb === undefined || la < 50 || lb < 50) continue;
    const extra = la + lb - base;
    if (extra > o.most) continue;
    const node = g.nodes[n], d = direct.project(node.at).d;
    if (d < 55) continue;
    const k = Math.abs(extra - 90) / 100 + Math.abs(la - lb) / L * 0.6 - Math.min(d, 150) / 300 - (o.wide ? node.width / 10 : 0) + c.rng() * 0.4;
    cand.push({ n, k });
  }
  cand.sort((x, y) => x.k - y.k);
  const tried: XZ[] = [];
  for (const { n } of cand) {
    if (out.length >= 4 || tried.length > 16) break;
    const p = g.nodes[n].at;
    if (tried.some((q) => dist(q, p) < 60)) continue;
    tried.push(p);
    offer([...ta.pathTo(n), ...tb.pathTo(n).reverse().slice(1)]);
  }
  return out;
}

export function fork(c: PlanCtx, a: XZ, b: XZ, opts: ForkOpts = {}): Fork | null {
  const o = { least: 25, most: 220, wide: false, roomy: () => true, into: null, ...opts };
  const direct = route(c, a, b);
  if (!direct || direct.length < 220 || direct.length > 700 || hairpin(direct, 30, direct.length - 30)) return null;
  let best: Fork | null = null, bk = Infinity, found = 0;
  for (const via of sides(c, a, b, direct, o)) {
    const alt = through(c, a, via, b);
    if (!alt) continue;
    const [s, l] = alt.length < direct.length ? [alt, direct] : [direct, alt];
    const extra = l.length - s.length;
    if (extra < o.least || extra > o.most || l.length > s.length * 1.9) continue;
    const A = apart(s, l), B = apart(l, s);
    if (A.free < 120 || B.free < 150 || B.most < 60) continue;
    if (A.free < (A.to - A.from) * 0.8 || B.free < (B.to - B.from) * 0.8) continue;
    const short = branch(c.roads, s, A.from, A.to, l), long = short && branch(c.roads, l, B.from, B.to, s);
    if (!short || !long || short.to - short.gate.s < 90 || l.length > 820 || !o.roomy(short)) continue;
    const back = o.into ? Number(doublesBack(o.into, s)) + Number(doublesBack(o.into, l)) : 0;
    const k = Math.abs(extra - 110) / 120 + A.from / s.length + back * 0.8 + long.turns * 0.12 + (o.wide ? (short.width - long.width) / 3 + (long.turns - short.turns) * 0.15 : 0);
    if (k < bk) { bk = k; best = { short, long, split: s.sample(Math.max(0, A.from - STEP)).at, lead: A.from }; }
    if (++found >= 2) break;
  }
  return best;
}

export interface Hauling { from: Stop; to: Stop; fork: Fork }

export function forked(c: PlanCtx, cargo: Cargo, o: ForkOpts = {}): Hauling | null {
  const lo = clamp(c.near, 250, 300), hi = clamp(c.far, 400, 480);
  let budget = 7, spare: Hauling | null = null;
  const used: XZ[] = [];
  for (let j = 0; j < 2 && budget > 0; j++) {
    const from = j ? pickup(c, cargo.from, { avoid: [...c.avoid, ...used] }) : seek(c.roads, c.from, 60, 170, c.rng, { want: cargo.from, avoid: c.avoid, came: c.came });
    if (!from) break;
    used.push(from.lane);
    const into = dist(c.from, from.center) > 30 ? wayBetween(c.roads, c.from, from.center) : null;
    const tried: XZ[] = [from.lane];
    const fits = (s: Stop) => dist(s.center, from.center) > 190 && tried.every((q) => dist(q, s.center) > 90);
    for (let i = 0; i < 4 && budget > 0; i++) {
      const avoid = [...c.avoid, ...tried];
      const to = i < 3 ? dropoff(c, from, i < 2 ? cargo.to : undefined, { near: lo, far: hi, avoid, accept: fits, came: i < 2 ? c.from : undefined })
        : c.roads.find(from.center, lo, hi, c.rng, { avoid, anchor: c.home, accept: fits });
      if (!to) continue;
      tried.push(to.center); budget--;
      const f = fork(c, from.center, to.center, { ...o, into });
      if (!f) continue;
      const h = { from, to, fork: f };
      if (into && (doublesBack(into, f.short.path) || doublesBack(into, f.long.path))) {
        if (!spare || (doublesBack(into, spare.fork.short.path) && doublesBack(into, spare.fork.long.path))) spare = h;
        if (budget > 3) continue;
        return spare;
      }
      return h;
    }
    if (spare) return spare;
  }
  return spare;
}

export function beside(p: Path, s: number, right: number): XZ {
  const q = p.sample(s);
  return off(q.at, -q.dz, q.dx, right);
}
