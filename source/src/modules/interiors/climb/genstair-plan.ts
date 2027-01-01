
import type { Polygon, XZ } from '../../../core/data.ts';
import { around } from '../fix/cores-climb.ts';
import { rampLink } from '../fix/garages-deck.ts';
import { wellOf } from '../fix/onward-pavilions.ts';
import type { InteriorLayout } from '../api.ts';
import type { Stair } from '../furnish.ts';
import { outdoors } from '../gen/shellfit-ceilings.ts';
import { inRect, overlaps, rectOf, type Frame2, type Rect } from '../geom.ts';
import type { PLink, PRoom, Plan } from '../plan.ts';
import { heldAt, keptClear, keptSig, listedAt, listedUp, replaced, stillListed } from './genstair-dropped.ts';
import { LID_BLOCKED, lidBlocks, lidBlocksAt, lidCuts, lidHead, lidOf, lidSig } from './genstair-lid.ts';
import { carried, fitStair, highFootprint, holdsStair, lowFootprint, stackable, type End } from './genstair-fit.ts';
import type { Form, Shape } from './genstair-shape.ts';
import { coredOf } from './staircore-plan.ts';
import { stripsOf } from './tall-plan.ts';
import { isCapWay as capDoor, noteStairEnds } from './walkstair-doors.ts';
import { doorsOf, laidOn, misses, slabHoles } from './walkstair-plan.ts';
import { accept, refusals, refuse } from './walkstair-why.ts';

export interface Joint { id: string; i: number; frame: Frame2; s: Shape; lid: number; top: number; low: XZ; high: XZ; lowRoom: string; highRoom: string; listed: XZ | null }
export interface Run { j: Joint; s: Shape; up: boolean; link: PLink; room: number; holes: Rect[]; solid: Rect[] }
interface Laid { runs: Run[]; links: Map<PLink, { up?: Run; down?: Run }>; usual: Stair[] }

export interface Source {
  L: InteriorLayout;
  plain(i: number, frame: Frame2): Plan;
  key?: string;
  frame: Frame2;
  barred(i: number, k: number, at: XZ): string;
  shared?: boolean;
  authored(i: number, at: XZ, beside?: boolean): boolean;
  ways?(i: number): Polygon[];
  waysBeside?(i: number): Polygon[];
}

const FORMS: readonly Form[] = ['switchback', 'three', 'straight', 'turn', 'round'];
const NO_STAIR = new Set(['elevator', 'reserved', 'restroom', 'bathroom']);

interface Book { kept?: string; each?: string[]; sig: string; joints: (Joint | string)[][]; at: XZ[][]; plans: Map<number, Plan> }
const books = new WeakMap<InteriorLayout, Book>();
const laid = new WeakMap<Plan, Laid>();

export const stairId = (L: InteriorLayout, i: number, at: XZ) => `gen:${L.floors[i].level}:${at[0].toFixed(1)},${at[1].toFixed(1)}`;
const sigOf = (L: InteriorLayout) => L.floors.map((f) => `${f.y.toFixed(2)}${lidSig(f)}`).join();
const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function bookOf(L: InteriorLayout, key = '') {
  const sig = sigOf(L) + key, had = books.get(L);
  if (had?.sig === sig) return had;
  const b: Book = { sig, joints: [], at: [], plans: new Map() };
  books.set(L, b);
  return b;
}

const stairLink = (l: PLink) => l.kind === 'stairs';
export function twinOf(p: Plan, at: XZ, dir: 'up' | 'down'): PLink | undefined {
  const q = p.frame.toLocal(at[0], at[1]);
  let best: PLink | undefined, bd = 3;
  for (const l of p.links) {
    if (!stairLink(l) || !l[dir]) continue;
    const d = dist(l.at, q);
    if (d < bd) { bd = d; best = l; }
  }
  return best;
}

const atrium = (r: PRoom) => /atrium/i.test(`${r.src.kind ?? ''} ${r.src.name ?? ''}`);

function unfit(p: Plan, r: PRoom | undefined): string {
  if (!r) return 'fit: the stair has no room';
  if (NO_STAIR.has(r.kind)) return `fit: the stair lands in a ${r.kind}`;
  if (wellOf(p, r)) return 'closed: the pavilion stair serves this room';
  if (!r.reached) return 'unreached: the stair room cannot be reached';
  if (outdoors(r.src)) return 'closed: the stair room is outdoors';
  if (lidOf(p, r) < 2.3) return `height: the room is only ${lidOf(p, r).toFixed(1)} m high`;
  return '';
}

function plainOf(b: Book, S: Source, i: number) {
  let p = b.plans.get(i);
  if (!p) b.plans.set(i, (p = S.plain(i, S.frame)));
  return p;
}

const wider = (r: Rect, e: number): Rect => ({ x0: r.x0 - e, z0: r.z0 - e, x1: r.x1 + e, z1: r.z1 + e });
const walkWays = (p: Plan, cap = 1.2) => laidOn(p).flatMap((l) => (capDoor(p, l.w.id) ? [l.box, cap < l.w.landing ? rectOf([[0, -1], [0, 1], [1, 1], [1, -1]].map(([a, s]) => [l.at[0] + l.n[0] * cap * a - l.n[1] * s * l.w.width / 2, l.at[1] + l.n[1] * cap * a + l.n[0] * s * l.w.width / 2] as XZ)) : l.landBox] : [wider(l.box, 0.6), wider(l.landBox, 1), ...doorsOf(p, l.w).map((d) => wider(rectOf([d.at]), 1.2))]));
const capSpot = (p: Plan, r: Rect) => (coredOf(p.floor)?.doors ?? []).some((d) => {
  if (!d.stair) return false;
  const [x, z] = p.frame.toLocal(...d.stand);
  return Math.abs((r.x0 + r.x1) / 2 - x) < 0.05 && Math.abs((r.z0 + r.z1) / 2 - z) < 0.05;
});
const avoidOf = (p: Plan, cap?: number) => [...walkWays(p, cap), ...slabHoles(p, false), ...slabHoles(p, true), ...lidCuts(p), ...keptClear(p).filter((r) => cap === undefined || !capSpot(p, r))];

function layPair(b: Book, S: Source, i: number) {
  const { L } = S, out: (Joint | string)[] = [], at: XZ[] = [];
  b.joints[i] = out; b.at[i] = at;
  const low = plainOf(b, S, i), rise = L.floors[i + 1].y - L.floors[i].y;
  const below = (i > 0 ? b.joints[i - 1] ?? [] : []).filter((j): j is Joint => typeof j !== 'string');
  const taken: { low: number; high: number }[] = [];
  const frame = low.frame, upper = plainOf(b, S, i + 1);
  for (const l of low.links) {
    if (!stairLink(l) || !l.up) continue;
    const w = frame.toWorld(l.at[0], l.at[1]), id = stairId(L, i, w);
    at.push(w);
    const no = (why: string) => { out.push(why); refuse(L.buildingId, id, why, true); };
    const t = twinOf(upper, w, 'down');
    if (replaced(L, i, w) && (!t || listedAt(L, i, w))) { out.push(''); continue; }
    if (!t) { no(`missing: floor ${L.floors[i + 1].level} has no stair over this one`); continue; }
    if (twinOf(low, frame.toWorld(t.at[0], t.at[1]), 'up') !== l) { no(`missing: floor ${L.floors[i + 1].level} has no stair over this one`); continue; }
    if (rampLink(low, l) || rampLink(upper, t)) { no('closed: a ramp serves this way'); continue; }
    const barred = S.barred(i, i + 1, w) || S.barred(i + 1, i, w);
    if (barred) { no(barred); continue; }
    const r = low.rooms[l.room], q = upper.rooms[t.room], bad = unfit(low, r) || unfit(upper, q) || (S.shared && (atrium(r) || atrium(q)) ? 'authored: the atrium stair is left as it is' : '');
    if (bad) { no(bad); continue; }
    if (lidBlocks(L, i, w, low, r) || lidBlocks(L, i, frame.toWorld(t.at[0], t.at[1]), upper, q)) { no(LID_BLOCKED); continue; }
    if (lidHead(upper, q) < 2.1) { no(`lid: the fitted floor ${L.floors[i + 1].level} leaves only ${lidHead(upper, q).toFixed(1)} m over this stair`); continue; }
    if (taken.some((k) => k.low === r.i || k.high === q.i)) { no('fit: another stair already fills this room'); continue; }
    const under = below.find((j) => j.highRoom === r.src.id), like = under ? carried(under.s, under.frame, frame) : null;
    const here = out.flatMap((j) => (typeof j === 'string' ? [] : [j.s.box]));
    const under2 = below.flatMap((j) => { const s = j === under ? null : carried(j.s, j.frame, frame); return s ? [s.box] : []; });
    const ways = (S.ways?.(i) ?? []).flatMap((w) => stripsOf(frame.polyToLocal(w), 0.3)).map((w) => wider(w, 0.2));
    const capped = coredOf(low.floor)?.doors.some((d) => d.stair && low.roomAt(...frame.toLocal(...d.stand)) === r.i);
    const outside = capped ? around(q.box, stripsOf(r.poly, 0.2).map((k) => ({ x0: Math.max(k.x0, q.box.x0), z0: Math.max(k.z0, q.box.z0), x1: Math.min(k.x1, q.box.x1), z1: Math.min(k.z1, q.box.z1) })).filter((k) => k.x1 > k.x0 && k.z1 > k.z0)) : [];
    const A: End = { p: low, r, avoid: [...avoidOf(low), ...here, ...under2, ...ways], under: like ?? undefined, lid: under?.lid };
    const B: End = { p: upper, r: q, avoid: [...avoidOf(upper), ...here, ...ways, ...outside] };
    const lid = Math.min(lidOf(low, r), rise - 0.15);
    let others: Rect[] | null = null, fit = fitStair(A, B, l.spot, rise, like, FORMS, tallest(S, i, w), onward(b, S, i, upper, t, lid));
    if (capped && 'why' in fit) {
      others = (S.waysBeside?.(i) ?? []).flatMap((w) => stripsOf(frame.polyToLocal(w), 0.3)).map((w) => wider(w, 0.2));
      const from = laidOn(low).filter((c) => capDoor(low, c.w.id) && low.roomAt(c.at[0] + c.n[0] * 0.5, c.at[1] + c.n[1] * 0.5) === r.i).map((c): XZ => [c.at[0] + c.n[0] * 0.5, c.at[1] + c.n[1] * 0.5]);
      for (const cap of [1.2, 0.9, 0.7]) if ('why' in fit) fit = fitStair({ ...A, avoid: [...avoidOf(low, cap), ...here, ...under2, ...others], from }, { ...B, avoid: [...avoidOf(upper), ...here, ...others, ...outside] }, l.spot, rise, like, FORMS, tallest(S, i, w), onward(b, S, i, upper, t, lid));
      if ('why' in fit) fit = fitStair({ ...A, avoid: [...avoidOf(low, 0.7), ...here, ...under2, ...others], tight: true, from }, { ...B, avoid: [...avoidOf(upper), ...here, ...others, ...outside], tight: true }, l.spot, rise, like, FORMS, tallest(S, i, w), onward(b, S, i, upper, t, lid));
    }
    if ('why' in fit) { no(rise < 2.2 && L.floors[i].basement ? `height: a street door or an authored stair holds the basement ${rise.toFixed(1)} m under floor ${L.floors[i + 1].level}` : fit.why); continue; }
    const s = fit.s;
    const spots = (g: Rect) => [[(g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2], [g.x0, g.z0], [g.x1, g.z1], [g.x0, g.z1], [g.x1, g.z0]].map(([x, z]) => frame.toWorld(x, z));
    if (lowFootprint(s).flatMap(spots).some((q) => (others ? S.authored(i, q, true) : S.authored(i, q)) || heldAt(L.floors[i], q)) || highFootprint(s, lid).flatMap(spots).some((q) => heldAt(L.floors[i + 1], q))) { no('authored: the authored interior stands in the way of this stair'); continue; }
    if (lowFootprint(s).some((g) => lidBlocksAt(L, i, low, g))) { no(LID_BLOCKED); continue; }
    taken.push({ low: r.i, high: q.i });
    accept(L.buildingId, id);
    out.push({ id, i, frame, s, lid, top: lidHead(upper, q), low: w, high: frame.toWorld(t.at[0], t.at[1]), lowRoom: r.src.id, highRoom: q.src.id, listed: listedAt(L, i, w) });
  }
}

function tallest(S: Source, i: number, at: XZ) {
  const F = S.L.floors;
  let most = F[i + 1].y - F[i].y;
  for (let k = i + 1; k < i + 4 && k + 1 < F.length; k++) {
    const q = listedAt(S.L, k, at), h = F[k + 1].y - F[k].y;
    if (!q || h > 9 || S.barred(k, k + 1, q)) break;
    most = Math.max(most, h);
  }
  return most;
}

function onward(b: Book, S: Source, i: number, mid: Plan, t: PLink, lid: number) {
  const { L } = S, f = L.floors[i + 2];
  if (!f || !t.up) return undefined;
  const at = mid.frame.toWorld(t.at[0], t.at[1]);
  if (S.barred(i + 1, i + 2, at) || S.barred(i + 2, i + 1, at)) return undefined;
  return (s: Shape) => {
    const top = plainOf(b, S, i + 2), u = twinOf(top, at, 'down'), r = mid.rooms[t.room], q = u && top.rooms[u.room];
    if (!q || unfit(top, q) || lidBlocks(L, i + 1, at, mid, r)) return true;
    const rise = f.y - L.floors[i + 1].y;
    return 's' in fitStair({ p: mid, r, avoid: avoidOf(mid), under: s, lid }, { p: top, r: q, avoid: avoidOf(top) }, t.spot, rise, s, FORMS);
  };
}

function firstOf(L: InteriorLayout, i: number) {
  let k = i;
  while (k > 0 && listedUp(L, k - 1).length) k--;
  return k + Math.floor((i - k) / 8) * 8;
}

const eachOf = (L: InteriorLayout) => keptSig(L).split('|');

export function forgetDropped(S: Pick<Source, 'L' | 'key'>) {
  const b = bookOf(S.L, S.key), now = keptSig(S.L);
  if (b.kept === undefined || b.kept === now) return false;
  const each = eachOf(S.L), moved = (k: number) => b.each?.[k] !== each[k];
  let from = -1;
  for (let i = 0; i < b.joints.length; i++) {
    if (!b.joints[i]) continue;
    const lost = b.joints[i].some((j, k) => typeof j !== 'string' && (!stands(S.L, j) || (j.listed !== null && replaced(S.L, i, b.at[i][k]))));
    if (lost || moved(i) || moved(i - 1) || moved(i + 1) || moved(i + 2)) { from = firstOf(S.L, i); break; }
  }
  if (from < 0) return false;
  for (let i = from; i < b.joints.length; i++) for (const at of b.at[i] ?? []) accept(S.L.buildingId, stairId(S.L, i, at));
  b.joints.length = Math.min(b.joints.length, from);
  b.at.length = Math.min(b.at.length, from);
  b.kept = now;
  b.each = each;
  return true;
}

export function floorsFor(S: Pick<Source, 'L' | 'key'>, i: number): number[] {
  const b = bookOf(S.L, S.key), out = new Set<number>();
  for (let k = firstOf(S.L, Math.max(0, i - 1)); k <= i && k + 1 < S.L.floors.length; k++) if (!b.joints[k]) { out.add(k); out.add(k + 1); if (k + 2 < S.L.floors.length) out.add(k + 2); }
  return [...out];
}

export function jointsUp(S: Source, i: number) {
  const b = bookOf(S.L, S.key);
  for (let k = firstOf(S.L, i); k <= i; k++) if (!b.joints[k]) layPair(b, S, k);
  return { joints: b.joints[i], at: b.at[i] };
}

const asStair = (r: Run): Stair => {
  const d = r.s.legs[0].d, at = endOf(r), st: Stair = { link: r.link, o: at, yaw: Math.atan2(-d[0], -d[1]), w: 0.01, run: 0.01, rise: 0, at, back: 0, half: 0 };
  owned.set(st, r);
  return st;
};
const owned = new WeakMap<Stair, Run>();
export const isJointStair = (s: Stair) => owned.has(s);

export function liveFlights(p: Plan, stairs: Stair[], floors: number): Stair[] {
  const leads = (l: PLink) => (l.up && p.index + 1 < floors) || (l.down && p.index > 0);
  const out: Stair[] = [], links = new Set(p.links);
  let changed = false;
  for (const s of stairs) {
    const r = owned.get(s);
    if (wellOf(p, p.rooms[s.link.room]) || (links.has(s.link) && leads(s.link) && (!r || kept(p, r)))) { out.push(s); continue; }
    changed = true;
    const usual = laid.get(p)?.usual.find((q) => q.link === s.link);
    if (r && usual && links.has(s.link) && leads(s.link) && !runsIn(p, r.room).length && !out.includes(usual)) out.push(usual);
  }
  return changed ? out : stairs;
}

const noteEnds = (p: Plan) => noteStairEnds(p, () => runsOn(p).map((r) => ({ room: r.room, at: endOf(r) })));

export function layJoints(p: Plan, S: Source, stairs: Stair[]): Stair[] {
  const { L } = S, i = p.index, runs: Run[] = [], links: Laid['links'] = new Map();
  const put = (j: Joint, up: boolean) => {
    const at = up ? j.low : j.high, l = twinOf(p, at, up ? 'up' : 'down');
    if (!l || !stands(L, j) || dist(p.frame.toWorld(l.at[0], l.at[1]), at) > 1.5 || rampLink(p, l)) return;
    if (replaced(L, j.i, at) && j.listed) return;
    const r = p.rooms[l.room], s = carried(j.s, j.frame, p.frame), list = jointsUp(S, j.i).joints;
    const no = (why: string) => { list[list.indexOf(j)] = why; refuse(L.buildingId, j.id, why); };
    if (!s) return no('fit: the two floors are laid out at different angles');
    if (!r || !holdsStair(r, up ? lowFootprint(s) : highFootprint(s, j.lid))) return no(`fit: the stair no longer fits its room on floor ${p.floor.level}`);
    const taken = up ? lowFootprint(s) : highFootprint(s, j.lid);
    if (walkWays(p).some((w) => taken.some((q) => overlaps(w, q)))) return no('fit: an authored stair takes this place');
    if (taken.some((q) => S.authored(j.i, p.frame.toWorld((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2)))) return no('authored: the authored interior stands in the way of this stair');
    if (lidBlocks(L, j.i, j.low, p, r) || lowFootprint(s).some((g) => lidBlocksAt(L, j.i, p, g))) return no(LID_BLOCKED);
    if (up && runs.some((o) => !o.up && o.room === r.i && (!stackable(o.s, s) || s.legs.some((l) => inRect(l.r, o.s.head[0], o.s.head[1], 0.2)) || o.holes.some((h) => inRect(h, s.foot[0], s.foot[1], 0.2))))) return no('fit: the stair down takes this place');
    const holes = highFootprint(s, j.lid);
    const run: Run = { j, s, up, link: l, room: r.i, holes, solid: lowFootprint(s) };
    runs.push(run);
    const e = links.get(l) ?? {};
    if (up) e.up = run; else e.down = run;
    links.set(l, e);
    accept(L.buildingId, j.id);
  };
  if (L.floors[i - 1]) for (const j of jointsUp(S, i - 1).joints) if (typeof j !== 'string') put(j, false);
  if (L.floors[i + 1]) for (const j of jointsUp(S, i).joints) if (typeof j !== 'string') put(j, true);
  for (const l of p.links) {
    if (!stairLink(l)) continue;
    for (const up of [true, false]) {
      if (!(up ? l.up : l.down) || links.get(l)?.[up ? 'up' : 'down']) continue;
      const k = up ? i : i - 1, w = p.frame.toWorld(l.at[0], l.at[1]);
      if (!L.floors[k] || !L.floors[k + 1]) continue;
      const { at, joints } = jointsUp(S, k), n = at.findIndex((q) => dist(q, w) < 3);
      if (n < 0 && replaced(L, k, w)) continue;
      if (n < 0) refuse(L.buildingId, stairId(L, k, w), S.barred(i, up ? i + 1 : i - 1, w) || `missing: floor ${L.floors[up ? i + 1 : i - 1].level} has no stair in line with this one`, true);
      else if (typeof joints[n] === 'string' && joints[n]) refuse(L.buildingId, stairId(L, k, at[n]), joints[n] as string, true);
    }
  }
  const b = bookOf(L, S.key);
  b.plans.clear();
  b.kept = keptSig(L);
  b.each = eachOf(L);
  const open = openWalks(p), was = open.length ? { block: p.block.slice(), root: p.root, wings: p.wings.slice(), reach: p.reach } : null;
  for (;;) {
    const rooms = new Set(runs.map((r) => r.room));
    laid.set(p, { runs, links, usual: stairs.filter((s) => rooms.has(s.link.room)) });
    noteEnds(p);
    const out = stairs.filter((s) => !rooms.has(s.link.room) && (!!wellOf(p, p.rooms[s.link.room]) || (p.links.includes(s.link) && (s.link.up || s.link.down))));
    for (const r of runs) {
      const at = endOf(r), k = p.grid.idx(at[0], at[1]);
      out.push(asStair(r));
      if (k < 0 || p.cellRoom[k] !== r.room) continue;
      if (p.cellRoom[p.root] === r.room) { p.block[k] = 0; p.root = k; }
      p.wings = p.wings.map((w) => (p.cellRoom[w] === r.room ? k : w));
      p.block[k] = 0;
    }
    blockStairs(p);
    if (!was || !runs.length) return out;
    p.reach = p.flood(p.starts());
    const shut = open.find((w) => misses(p, w) && (!capDoor(p, w.id) || runs.some((r) => r.room === p.roomAt(...p.frame.toLocal(...w.at)) || r.room === p.roomAt(...p.frame.toLocal(w.at[0] + w.n[0] * 0.8, w.at[1] + w.n[1] * 0.8)))));
    if (!shut) return out;
    const at = p.frame.toLocal(shut.at[0], shut.at[1]), near = runs.slice().sort((u, v) => dist(endOf(u), at) - dist(endOf(v), at))[0];
    const why = 'fit: this stair would cut off the landing of an authored stair', list = jointsUp(S, near.j.i).joints;
    list[list.indexOf(near.j)] = why;
    refuse(L.buildingId, near.j.id, why);
    runs.splice(runs.indexOf(near), 1);
    const e = links.get(near.link);
    if (e) delete e[near.up ? 'up' : 'down'];
    p.block.set(was.block); p.root = was.root; p.wings = was.wings.slice(); p.reach = was.reach;
  }
}

const openWalks = (p: Plan) => laidOn(p).filter((l) => !misses(p, l.w)).map((l) => l.w);

export function blockStairs(p: Plan) {
  const runs = runsOn(p);
  for (const r of runs) for (const q of r.up ? r.solid : r.holes) p.grid.forRect({ x0: q.x0 - 0.2, z0: q.z0 - 0.2, x1: q.x1 + 0.2, z1: q.z1 + 0.2 }, (k) => {
    if (p.cellRoom[k] === r.room && k !== p.root && !p.wings.includes(k) && !runs.some((o) => dist(endOf(o), p.pt(k)) < 0.2)) p.block[k] = 1;
  });
}

const stands = (L: InteriorLayout, j: Joint) => !j.listed || stillListed(L, j.i, j.listed);
const kept = (p: Plan, r: Run) => p.links.includes(r.link) && !!(r.up ? r.link.up : r.link.down);

const NONE: readonly Run[] = [];
export const runsOn = (p: Plan): readonly Run[] => {
  const runs = laid.get(p)?.runs;
  return !runs?.length ? NONE : runs.every((r) => kept(p, r)) ? runs : runs.filter((r) => kept(p, r));
};
export const runsIn = (p: Plan, room: number) => runsOn(p).filter((r) => r.room === room);
export const runTo = (p: Plan, l: PLink, up: boolean) => { const r = laid.get(p)?.links.get(l)?.[up ? 'up' : 'down']; return r && kept(p, r) ? r : undefined; };
export const endOf = (r: Run): XZ => (r.up ? r.s.foot : r.s.head);
