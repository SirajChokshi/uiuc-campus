import { allowedVariants } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import { dist, type Path, type RoadGraph } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import { rateExam } from '../../packs/roadtrips/exam.ts';
import { findControls, findTurns, isStreet, Route, short, shuffled, type Control, type Controls, type Rng } from '../../packs/roadtrips/routes.ts';
import { kit } from '../../plan.ts';
import { rngFrom, type Sites } from '../../sites.ts';
import { bayAt } from './bay.ts';
import type { DilemmaId, Errand } from './cast.ts';

const endOf = (p: Path) => p.points[p.points.length - 1].at;

export function moreRoutes(sites: Sites, g: RoadGraph, first: Route, count: number, big: boolean, world?: Controls): Route[] {
  if (g.empty) return [];
  const start = first.path.points[0].at, a = first.path.sample(1), tree = g.tree(g.nearest(start), big ? 1300 : 1000, undefined, 90);
  const lo = big ? 600 : 380, hi = big ? 950 : 800, rng = rngFrom('roadtrips.exam.more');
  const ends = shuffled([...tree.len].filter(([, l]) => l > lo && l < hi + 150), rng);
  const ways: { path: Path; k: number }[] = [];
  for (const [e] of ends.slice(0, 160)) {
    const raw = g.toPath(tree.pathTo(e));
    if (raw.length < lo || kit.cutBacktracks(raw).length < raw.length - 1) continue;
    const on = raw.project(start, 0, 80);
    if (on.d > 6) continue;
    const q = raw.sample(on.s + 1);
    if (q.dx * a.dx + q.dz * a.dz < 0.9) continue;
    let path = kit.trim(raw, on.s, raw.length - 15);
    const turns = findTurns(path);
    if (turns.length < 2 || turns[0].s < 60) continue;
    if (turns.some((t) => { const u = path.sample(t.s - 22), v = path.sample(t.s + 22); return u.dx * v.dx + u.dz * v.dz < -0.6; })) continue;
    const keep = turns.filter((t) => t.s < hi - 80), last = keep[keep.length - 1];
    if (!last) continue;
    const to = Math.min(path.length, Math.max(lo, last.s + 90));
    if (turns.some((t) => Math.abs(t.s - to) < 45) || to < lo * 0.9) continue;
    if (to < path.length - 5) path = kit.trim(path, 0, to);
    if ([first.path, ...ways.map((w) => w.path)].some((o) => dist(endOf(o), endOf(path)) < 150)) continue;
    const marks = [0, ...findTurns(path).map((t) => t.s), path.length], gap = Math.max(...marks.slice(1).map((m, i) => m - marks[i]));
    ways.push({ path, k: -Math.abs(marks.length - 5) - Math.max(0, gap - 300) / 100 });
  }
  const rated = ways.sort((m, n) => m.k - n.k).slice(0, count + 5).map(({ path }) => {
    const r = new Route(sites, path);
    if (world?.control) r.controls = findControls(sites, r, world);
    return { r, k: rateExam(r) };
  }).sort((m, n) => n.k - m.k);
  const out: Route[] = [];
  for (const { r } of rated) {
    const mid = r.path.sample(r.length * 0.6).at;
    if ([first, ...out].some((o) => o.path.project(mid).d < 60)) continue;
    out.push(r);
    if (out.length >= count) break;
  }
  return out;
}

const GRIM = /jewish|christian|catholic|lutheran|methodist|baptist|presbyter|wesley|islamic|muslim|hindu|interfaith|koinonia|newman|chabad|hillel|faith|ministr|parish|worship|church|chapel|temple|mosque|hospital|clinic|mckinley|funeral|police|child|counsel|jail|court|veteran|shelter|crisis|recovery|foundation|sorority|fraternity|alpha|beta|delta|gamma|kappa|sigma|omega|theta|lambda|triangle|acacia|farmhouse/i;
const tidyName = (n: string | undefined): n is string => !!n && n.length > 3 && n.length < 34 && !UNSUITABLE.test(n) && !SOLEMN.test(n) && !GRIM.test(n);

export function placeFor(sites: Sites, r: Route, e: Errand, pick = 0): string {
  const end = endOf(r.path), one = <T,>(l: T[]) => l[pick % Math.min(3, l.length)];
  if (e.shops) {
    const shops = sites.shopsAround(end, 0, 400, new Set(e.shops)).filter((s) => tidyName(s.business.name));
    if (shops.length) return one(shops).business.name;
  }
  const near = (kinds: RegExp, max: number) => sites.buildingsAround(end, 0, max, kinds, 8, (b) => tidyName(b.name)).filter((s) => tidyName(s.name)).sort((m, n) => dist(m.at, end) - dist(n.at, end));
  const own = near(e.kinds, 260);
  if (own.length) return one(own).name;
  const known = sites.landmarks.filter((s) => s.known && !s.grounds && tidyName(s.name) && dist(s.at, end) < 300).sort((m, n) => dist(m.at, end) - dist(n.at, end));
  const any = known.length ? known : near(/./, 200);
  return any.length ? one(any).name : short(r.at(r.length).name ?? sites.streetAt(end) ?? 'the finish');
}

export function across(r: Route, s: number, off: number): XZ {
  const q = r.path.sample(s);
  return [q.at[0] - q.dz * off, q.at[1] + q.dx * off];
}
export function offsetOf(r: Route, s: number, p: XZ) {
  const q = r.path.sample(s);
  return (p[1] - q.at[1]) * q.dx - (p[0] - q.at[0]) * q.dz;
}

export function kerbside(sites: Sites, r: Route, s: number): XZ | null {
  const c = r.path.sample(s).at, w = r.at(s).width / 2;
  for (const e of [1.8, 2.8, 4, 5.5]) {
    const p = across(r, s, w + e);
    if (!sites.blocked(p, 0.7) && !sites.onRoadway(p) && !sites.fenced(c, p)) return p;
  }
  return null;
}

export function sideLane(r: Route, s: number): number | null {
  const st = r.at(s), half = st.width / 2 - 1.1;
  const left = st.offset - 3.4;
  if (left >= -half) return left;
  if (st.oneway && st.offset + 3.2 <= half) return st.offset + 3.2;
  return st.offset + half >= 2.9 ? -half : null;
}

export interface Spot { id: DilemmaId; s: number;   end: number; kerb: XZ | null; side: number; control?: Control;   bay?: number; lead?: number }

const SPAN: Record<DilemmaId, number> = { help: 10, jam: 30, chase: 130, honk: 10, papers: 50, sneak: 10 };

function straight(r: Route, a: number, b: number) {
  const u = r.path.sample(a), v = r.path.sample(b);
  return u.dx * v.dx + u.dz * v.dz > 0.97;
}
function crossing(sites: Sites, r: Route, s: number) {
  const q = r.path.sample(s);
  return sites.geo.roadsNear(q.at[0], q.at[1], 14, isStreet).some((h) => Math.abs(h.dx * q.dx + h.dz * q.dz) < 0.8);
}

export function spotAt(sites: Sites, r: Route, id: DilemmaId, s: number): Spot | null {
  const span = SPAN[id], end = s + span;
  if (s < (id === 'sneak' ? 120 : 100) || end > r.length - 60) return null;
  if (id === 'sneak') {
    const c = r.controls.find((k) => k.kind === 'stop' && Math.abs(k.line - s) < 3);
    return c ? { id, s: c.line, end: c.line + 10, kerb: null, side: 0, control: c } : null;
  }
  const before = id === 'jam' ? 35 : id === 'chase' ? 10 : 20;
  if (r.turns.some((t) => t.s > s - before && t.s < end + 20)) return null;
  if (r.controls.some((c) => (id !== 'chase' || c.kind === 'signal') && c.line > s - (id === 'chase' ? 40 : 28) && c.line < end + (id === 'chase' ? 60 : 22))) return null;
  if (id === 'chase') { const bay = bayAt(sites, r, s + 30); return bay ? { id, s, end, kerb: kerbside(sites, r, s), side: 0, bay } : null; }
  if (!straight(r, s - before, end)) return null;
  for (let d = s - 10; d <= end; d += 10) if (crossing(sites, r, d)) return null;
  const kerb = kerbside(sites, r, s);
  if (id === 'jam' || id === 'papers') {
    const side = sideLane(r, s), far = sideLane(r, end);
    if (side === null || far === null || Math.abs(side - far) > 1.5) return null;
    return { id, s, end, kerb, side };
  }
  return kerb ? { id, s, end, kerb, side: 0 } : null;
}

function candidates(r: Route, id: DilemmaId, want: number) {
  const all = id === 'sneak' ? r.controls.filter((c) => c.kind === 'stop').map((c) => c.line) : Array.from({ length: Math.max(0, Math.floor((r.length - 160) / 10)) }, (_, i) => 90 + i * 10);
  return all.sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
}

function spread(sites: Sites, r: Route, ids: readonly DilemmaId[], count: number, room: number): Spot[] {
  const out: Spot[] = [];
  const clear = (a: number, b: number) => out.every((o) => a > o.end + room || o.s > b + room);
  for (const id of ids) {
    if (out.length >= count) break;
    const want = 120 + ((r.length - 240) * (out.length + 0.4)) / count;
    for (const s of candidates(r, id, want)) {
      if (!clear(s, s + SPAN[id])) continue;
      const p = spotAt(sites, r, id, s);
      if (p) { out.push(p); break; }
    }
  }
  return out.sort((a, b) => a.s - b.s);
}

export function layOut(sites: Sites, r: Route, ids: readonly DilemmaId[], count: number): Spot[] {
  ids = allowedVariants('roadtrips-exam', ids);
  if (!count) return [];
  let best: Spot[] = [];
  for (const room of [90, 60]) for (let k = 0; k < Math.min(ids.length, 4); k++) {
    const rest = ids.slice(1), order = [ids[0], ...rest.slice(k), ...rest.slice(0, k)];
    const got = spread(sites, r, order, count, room);
    if (got.length > best.length) best = got;
    if (best.length >= count) return best;
  }
  return best;
}
