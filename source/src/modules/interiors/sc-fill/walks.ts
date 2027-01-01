
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { fittedOf, markFitted } from '../climb/beside-plan.ts';
import { across } from '../climb/closedoff-edit.ts';
import { mendWalks } from '../climb/walkstair-draw.ts';
import { crowdedBy, disagreeing } from '../climb/walkstair-fit.ts';
import { laidOn, markWells, misses, standOf, wellFor, wellOfStair, wellsOn, type Well } from '../climb/walkstair-plan.ts';
import { beyond, walksOf, type WalkStair } from '../climb/walkstair-spec.ts';
import { accept, refusal, refuse } from '../climb/walkstair-why.ts';
import { partOf } from '../gen/apartments.ts';
import { edgeDist, Frame2, inPoly, inRect, overlaps, polyArea, rArea, rPoly, rectOf, type Rect } from '../geom.ts';
import type { HeroHop, HeroSpec } from '../hero-spec.ts';
import { isCirculation, normKind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Partition } from '../partition.ts';
import { frameFor, Plan, type PRoom } from '../plan.ts';
import { guard, shapedOf, type Shaped } from './shape.ts';
import { genLevel, type Fill } from './spec.ts';

type Drawn = NonNullable<Shaped['drawn']>;
type Seam = { a: XZ; b: XZ; len: number };

const EDGE = 0.12, SLIVER = 0.8, REACH = 4;
const LEAST = 3;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const solid = (r: InteriorRoom) => r.kind !== 'void' && !!r.polygon?.[0]?.length;
const isStair = (r: InteriorRoom) => normKind(r.kind) === 'stairs';

export function walkedTo(P: Plan, k: HeroHop): XZ | undefined {
  const w = wellFor(P.floor, k);
  return w && P.frame.toLocal(...standOf(w));
}
export const isWalkHall = (P: Plan, r: PRoom | undefined) => !!r && wellsOn(P.floor).some((w) => w.hall === r.src.id);

function seams(A: Polygon, B: Polygon): Seam[] {
  const out: Seam[] = [];
  for (const r of A) for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], L = gap(p, q);
    if (L < 0.5) continue;
    const dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L;
    for (const s of B) for (let j = 0; j < s.length; j++) {
      const u = s[j], v = s[(j + 1) % s.length];
      const off = (o: XZ) => Math.abs((o[0] - p[0]) * -dz + (o[1] - p[1]) * dx), t = (o: XZ) => (o[0] - p[0]) * dx + (o[1] - p[1]) * dz;
      if (off(u) > 0.08 || off(v) > 0.08) continue;
      const t0 = Math.max(0, Math.min(t(u), t(v))), t1 = Math.min(L, Math.max(t(u), t(v)));
      if (t1 - t0 >= 0.5) out.push({ a: [p[0] + dx * t0, p[1] + dz * t0], b: [p[0] + dx * t1, p[1] + dz * t1], len: t1 - t0 });
    }
  }
  return out;
}
const along = (s: Seam, t: number): XZ => [s.a[0] + ((s.b[0] - s.a[0]) * t) / s.len, s.a[1] + ((s.b[1] - s.a[1]) * t) / s.len];

function cut(p: Polygon, r: Rect) {
  const Q = new Partition(p, [r.x0, r.x1], [r.z0, r.z1]), m = Q.merge(Q.pieces.map((q) => (inRect(r, q.cx, q.cz) ? 1 : 0)));
  const sum = (l: Polygon[]) => l.reduce((s, q) => s + polyArea(q), 0);
  const rest = (m.get(0) ?? []).sort((a, b) => polyArea(b) - polyArea(a));
  const inner = m.get(1) ?? [];
  return { rest, inner, taken: sum(inner) };
}

function beside(rooms: InteriorRoom[], at: XZ): string[] {
  return rooms.filter((r) => solid(r) && edgeDist(r.polygon, at[0], at[1]) < 0.25).sort((a, b) => edgeDist(a.polygon, at[0], at[1]) - edgeDist(b.polygon, at[0], at[1])).slice(0, 2).map((r) => r.id);
}

function carve(f: InteriorFloor, D: Drawn, w: Well, warn: (m: string) => void): boolean {
  const F = new Frame2(w.at[0], w.at[1], Math.atan2(w.n[0], w.n[1]));
  const L = (p: XZ) => F.toLocal(p[0], p[1]), W = (p: XZ) => F.toWorld(p[0], p[1]);
  const well = rectOf(w.well.map(L)), half = w.width / 2;
  const box: Rect = { x0: Math.min(well.x0, -half) - EDGE, x1: Math.max(well.x1, half) + EDGE, z0: well.z0 - EDGE, z1: w.landing };
  const was = f.rooms.map((r) => ({ r, p: F.polyToLocal(r.polygon) })), drawn = was.filter((q) => solid(q.r));
  const at = (x: number, z: number) => drawn.find((q) => inPoly(q.p, x, z));
  const kept = wellsOn(f).map((q) => q.hall);

  let reach = 0;
  const inside = !!at(0, Math.min(1, w.landing / 2)) || !!at(0, w.landing - 0.3);
  while (!inside && reach <= REACH && ![-0.3, 0, 0.3].some((s) => at(s, box.z1 + reach + 0.05)) && !at(box.x0 - 0.1, box.z1 * 0.6) && !at(box.x1 + 0.1, box.z1 * 0.6)) reach += 0.1;
  if (reach > REACH) return false;
  box.z1 += reach;
  const land = at(0, Math.min(1, w.landing / 2)) ?? at(0, w.landing - 0.3) ?? at(0, box.z1 + 0.1) ?? at(box.x0 - 0.1, box.z1 * 0.6) ?? at(box.x1 + 0.1, box.z1 * 0.6);
  if (!land) return false;

  const near = drawn.filter((q) => overlaps(rectOf(q.p[0]), box)).flatMap((q) => q.p[0]);
  const snap = (v: number, dir: number, list: number[], most = SLIVER) => {
    const hit = list.filter((e) => (e - v) * dir >= -EDGE && (e - v) * dir < most).sort((a, b) => (a - b) * dir)[0];
    return hit ?? v;
  };
  const xs = near.map((q) => q[0]), zs = near.map((q) => q[1]);
  box.x0 = snap(box.x0, -1, xs); box.x1 = snap(box.x1, 1, xs); box.z0 = snap(box.z0, -1, zs);
  const end = zs.filter((e) => e > box.z1 - 0.15 && e < box.z1 + SLIVER).sort((a, b) => Math.abs(a - box.z1) - Math.abs(b - box.z1))[0];
  if (end !== undefined) box.z1 = end;

  const own = drawn.find((q) => isStair(q.r) && cut(q.p, box).taken > 0.5 * rArea(box));
  if (own) {
    const o = rectOf(own.p[0]);
    if (polyArea(own.p) > 0.95 * rArea(o) && rArea(o) < 2.5 * rArea(box)) {
      box.x0 = Math.min(box.x0, o.x0); box.x1 = Math.max(box.x1, o.x1); box.z0 = Math.min(box.z0, o.z0); box.z1 = Math.max(box.z1, o.z1);
    }
  }
  const around = drawn.find((q) => q.p.length === 1 && cut(q.p, box).rest.some((p) => p.length > 1));
  if (around) {
    let z = box.z0;
    while (z > box.z0 - 3 && inPoly(around.p, (box.x0 + box.x1) / 2, z - 0.05)) z -= 0.05;
    const back = zs.filter((e) => Math.abs(e - z) < 0.1)[0];
    if (back !== undefined) box.z0 = back;
  }
  const hall = rPoly(box);
  if (drawn.some((q) => kept.includes(q.r.id) && cut(q.p, box).taken > 0.05)) return false;

  const ids = new Set(f.rooms.map((r) => r.id));
  let id = own?.r.id ?? `walk-${w.id}`;
  if (!own) while (ids.has(id)) id += '_';
  const rooms: InteriorRoom[] = [], from = new Map<string, string>(), opened = new Set<string>(), carved = new Set<string>(), gone = new Set<string>();
  for (const { r, p } of was) {
    if (r === own?.r) { gone.add(r.id); continue; }
    const { rest, taken } = overlaps(rectOf(p[0]), box) ? cut(p, box) : { rest: [p], taken: 0 };
    if (taken < 0.01) { rooms.push(r); from.set(r.id, r.id); continue; }
    const left = rest.flatMap((q) => (q.length > 1 && p.length === 1 ? [cut(q, { x0: box.x0, x1: box.x1, z0: -1e3, z1: box.z0 }).rest, cut(q, { x0: box.x0, x1: box.x1, z0: -1e3, z1: box.z0 }).inner].flat() : [q]))
      .sort((a, b) => polyArea(b) - polyArea(a)).filter((q) => polyArea(q) > 1.2);
    if (!left.length) { gone.add(r.id); if (solid(r) && !isStair(r)) warn(`plan: the stair ${w.id} takes all of room ${r.id} on floor ${f.level}`); continue; }
    carved.add(r.id);
    left.forEach((q, i) => {
      const nid = i ? `${r.id}-${i + 1}` : r.id;
      const room: InteriorRoom = { ...r, id: nid, polygon: F.polyToWorld(q) };
      if (solid(r) && isStair(r)) room.kind = 'corridor';
      if (r.furniture) room.furniture = r.furniture.filter((o) => inPoly(room.polygon, o.at[0], o.at[1]));
      rooms.push(room); from.set(nid, r.id);
      if (solid(r) && cut(p, { ...box, z0: 0 }).taken > 0.1) opened.add(nid);
    });
  }
  const like = own?.r ?? land.r;
  const room: InteriorRoom = { id, kind: 'corridor', name: own?.r.name || 'Stair landing', polygon: F.polyToWorld(hall), ...(like.finish && { finish: like.finish }) };
  rooms.push(room);
  w.hall = id;

  const local = rooms.filter(solid).map((r) => ({ r, p: F.polyToLocal(r.polygon) }));
  const onWell = (p: XZ) => p[0] > box.x0 - 0.3 && p[0] < box.x1 + 0.3 && p[1] > box.z0 - 0.3 && p[1] < 0.15;
  const of = (orig: string) => local.filter((q) => from.get(q.r.id) === orig || (gone.has(orig) && q.r.id === id));
  const pairs = new Map(f.openings.filter((o) => o.kind === 'door' || o.kind === 'open').map((o) => [o, o.between?.length === 2 ? o.between : beside(f.rooms, o.at)]));

  const moved = new Map<InteriorOpening, InteriorOpening | null>();
  for (const [o, [a, b]] of pairs) {
    if (!a || !b) continue;
    const p = L(o.at), wide = Math.min(o.width || 1.2, 1.4);
    const on = (x: string) => of(x).find((q) => edgeDist(q.p, p[0], p[1]) < 0.25);
    if ((gone.has(a) && opened.has(b)) || (gone.has(b) && opened.has(a)) || (onWell(p) && p[1] > -0.3 && (opened.has(a) || opened.has(b)) && was.some((q) => isStair(q.r) && (q.r.id === a || q.r.id === b)))) { moved.set(o, null); continue; }
    const A = on(a), B = on(b);
    const touched = A?.r.id !== a || B?.r.id !== b;
    if (!touched && !onWell(p)) continue;
    if (A && B && A !== B && !onWell(p)) { moved.set(o, { ...o, between: [A.r.id, B.r.id] }); continue; }
    let best: { at: XZ; a: string; b: string; d: number } | undefined;
    const look = (as: typeof local, bs: typeof local, extra: number) => {
      for (const x of as) for (const y of bs) {
        if (x === y) continue;
        for (const s of seams(x.p, y.p)) for (let t = wide / 2 + 0.1; t <= s.len - wide / 2 - 0.1; t += 0.1) {
          if ([-1, 0, 1].some((e) => onWell(along(s, t + (e * wide) / 2)))) continue;
          const q = along(s, t), d = gap(q, p) + extra;
          if (!best || d < best.d) best = { at: q, a: x.r.id, b: y.r.id, d };
        }
      }
    };
    look(of(a), of(b), 0);
    const h = local.filter((q) => q.r.id === id);
    if (!best && opened.has(a)) look(h, of(b), 1);
    if (!best && opened.has(b)) look(of(a), h, 1);
    if (!best && (opened.has(a) || opened.has(b))) look(h, [...of(a), ...of(b)].filter((q) => !opened.has(q.r.id)), 1);
    if (!best && (carved.has(a) || carved.has(b))) look(h, [...of(a), ...of(b)], 2);
    if (best) moved.set(o, { ...o, at: W(best.at), between: [best.a, best.b] });
    else if (carved.has(a) && carved.has(b)) moved.set(o, null);
    else { moved.set(o, null); warn(`plan: the stair ${w.id} leaves no wall for the doorway between ${a} and ${b} on floor ${f.level}`); }
  }
  const remap = (list: InteriorOpening[]) => list.flatMap((o) => { const m = moved.has(o) ? moved.get(o) : o; return m ? [m] : []; });
  const added: InteriorOpening[] = [];
  const landSeams = (p: Polygon) => seams(hall, p).map((s) => {
    const lo = Math.min(s.a[1], s.b[1]), hi = Math.max(s.a[1], s.b[1]);
    if (hi < 0.1) return null;
    if (lo >= 0.1) return s;
    const t = (0.1 - lo) / (hi - lo), m = along(s, s.a[1] < s.b[1] ? t * s.len : (1 - t) * s.len);
    const [a, b] = s.a[1] < s.b[1] ? [m, s.b] : [s.a, m];
    return { a, b, len: gap(a, b) };
  }).filter((s): s is Seam => !!s && s.len >= 0.9).sort((a, b) => b.len - a.len);
  for (const q of local) {
    if (!opened.has(q.r.id)) continue;
    const s = landSeams(q.p)[0];
    if (s) added.push({ at: W(along(s, s.len / 2)), yaw: 0, width: s.len, height: f.height, kind: 'open', between: [id, q.r.id] });
  }
  const doors = remap(D.doors);
  if (!added.length && !doors.some((o) => o.between?.includes(id) && L(o.at)[1] > 0.3)) {
    const cost = (r: InteriorRoom) => (isCirculation(normKind(r.kind)) ? 0 : /bath|restroom|elevator|stairs|storage/.test(r.kind) ? 6 : 3);
    const pick = local.filter((q) => q.r.id !== id && !kept.includes(q.r.id)).map((q) => ({ q, s: landSeams(q.p)[0] })).filter((e) => e.s)
      .sort((a, b) => cost(a.q.r) - cost(b.q.r) + Math.min(3, b.s.len) - Math.min(3, a.s.len))[0];
    if (!pick) return false;
    added.push({ at: W(along(pick.s, pick.s.len / 2)), yaw: 0, width: Math.min(1.4, pick.s.len), kind: isCirculation(normKind(pick.q.r.kind)) ? 'open' : 'door', between: [id, pick.q.r.id] });
  }
  f.rooms = rooms;
  f.openings = [...remap(f.openings), ...added];
  D.doors = [...doors, ...added];
  D.sized = remap(D.sized);
  D.windows = D.windows.map((o) => {
    if (!o.between?.length) return o;
    const p = L(o.at), to = o.between.map((x) => of(x).sort((a, b) => edgeDist(a.p, p[0], p[1]) - edgeDist(b.p, p[0], p[1]))[0]?.r.id ?? x);
    return { ...o, between: onWell(p) || (inRect(box, p[0], p[1], 0.2) && edgeDist(hall, p[0], p[1]) < 0.25 && !to.some((x) => { const q = local.find((e) => e.r.id === x); return !!q && edgeDist(q.p, p[0], p[1]) < 0.25; })) ? [id] : to };
  });
  D.links = D.links.filter((l) => !inRect(box, ...L(l.at), l.kind === 'elevator' ? 0 : 0.5));
  f.links = D.links.slice();
  return true;
}

const reserved = new WeakSet<InteriorFloor>();
export function holdDrawnWalks(L: InteriorLayout, spec: HeroSpec, fill: Fill, inward: (k: HeroHop) => unknown) {
  const stairs = walksOf(spec).filter((w) => fill.floors.includes(w.hop.to.level) && !inward(w.hop));
  for (const f of L.floors) {
    if (!shapedOf(f)?.drawn || wellsOn(f).length) continue;
    const wells = stairs.filter((w) => w.hop.to.level === f.level).map((w) => wellOfStair(w, spec.id));
    if (!wells.length) continue;
    const h = f.height;
    markWells(f, wells);
    f.height = h;
    reserved.add(f);
  }
}

export function walkDrawn(L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, spec: HeroSpec, fill: Fill, inward: (k: HeroHop) => unknown) {
  const base = Number.isFinite(b.baseY) ? b.baseY : 0, warn = (m: string) => console.warn(`[interiors] fill ${spec.id}: ${m}`);
  const stairs = walksOf(spec).filter((w) => fill.floors.includes(w.hop.to.level) && !inward(w.hop));
  const odd = disagreeing<WalkStair>(stairs, (w) => w.hop.to.level, (w) => w.y);
  const no = (id: string, why: string) => refuse(spec.id, id, why);
  for (const f of L.floors) {
    if (reserved.delete(f)) markWells(f, []);
    const D = shapedOf(f)?.drawn, fit = fittedOf(f), here = stairs.filter((w) => w.hop.to.level === f.level);
    if (!D || !fit || !here.length || wellsOn(f).length) continue;
    const held = spec.levels.filter((l) => genLevel(fill, l.level) === f.level).flatMap((l) => l.rooms);
    const was = { rooms: f.rooms, openings: f.openings, links: f.links, height: f.height, D: { ...D } };
    const undo = () => { f.height = was.height; f.rooms = was.rooms; f.openings = was.openings; f.links = was.links; Object.assign(D, was.D); markWells(f, []); markFitted(f, fit); };
    try {
      const wells: Well[] = [];
      for (const s of here) {
        if (odd.has(s)) { no(s.hop.id, `height: another stair meets drawn floor ${f.level} at a different height`); continue; }
        if (Math.abs(base + f.y - s.y) >= 0.05) { if (!refusal(spec.id, s.hop.id)) no(s.hop.id, `height: drawn floor ${f.level} could not be set to the height of the stair`); continue; }
        const crowd = crowdedBy(s, held);
        if (crowd) { no(s.hop.id, `fit: walk: authored room ${crowd.room.id} takes the well or landing on drawn floor ${f.level}`); continue; }
        const w: Well & { least?: number; over?: number } = { ...wellOfStair(s, spec.id), least: LEAST };
        const over = Math.min(...spec.levels.map((l) => l.y - s.y).filter((d) => d >= 2.3));
        if (!s.up && Number.isFinite(over)) w.over = over;
        if (!carve(f, D, w, warn)) { no(s.hop.id, `fit: walk: no drawn room is within reach of the landing on floor ${f.level}`); continue; }
        const y = fill.more?.plan.find((d) => d.level === f.level)?.y;
        if (y !== undefined && Math.abs(spec.origin[1] + y - s.y) > 0.05) warn(`plan: floor ${f.level} is drawn at y ${y} and stands at ${(s.y - spec.origin[1]).toFixed(2)}, where stair ${s.hop.id} ends`);
        wells.push(w);
        markWells(f, wells.slice());
      }
      if (!wells.length) { undo(); continue; }
      const low: Polygon[] = [], high: Polygon[] = [];
      for (const l of spec.levels) for (const r of l.rooms) {
        const a = Math.min(r.y, r.spot.y) - base, c = r.y + Math.max(2, r.h) - base;
        if (a < f.y - 0.05 && c > f.y - 1 && c > f.y + 0.3) low.push(r.room.polygon);
        if (a < f.y + f.height + 0.5 && c > f.y + f.height && a < f.y + f.height - 0.3) high.push(r.room.polygon);
      }
      const ways = spec.hops.filter((k) => k.leave && k.to.level === f.level);
      const starts = fit.starts.map((p, i) => { const w = wells.find((q) => ways[i]?.id === q.id); return w ? standOf(w) : p; });
      markWells(f, wells, low, high);
      markFitted(f, { ...fit, starts, landings: starts });
      guard(f, true);
      const P = new Plan(L, L.floors.indexOf(f), b, frameFor(f, footprintOf(b)), ents, generated);
      mendWalks(P);
      const miss = wells.map((w) => misses(P, w)).find(Boolean);
      if (!miss) { for (const w of wells) accept(spec.id, w.id); continue; }
      for (const w of wells) no(w.id, `fit: walk: ${misses(P, w) ?? miss} on drawn floor ${f.level}`);
      undo();
    } catch (err) {
      console.warn(`[interiors] fill ${spec.id}: could not lay the stair on floor ${f.level}`, err);
      for (const s of here) no(s.hop.id, `fit: error: the stair could not be laid on drawn floor ${f.level}`);
      undo();
    }
  }
}

export function walkOnly(P: Plan, keep: Set<number>, closed: ReadonlySet<string>, warn: (m: string) => void) {
  const list = laidOn(P);
  if (!list.length) return;
  for (const l of list) (l.w as Well & { least?: number }).least = LEAST;
  const halls = list.map((l) => P.rooms.find((r) => r.src.id === l.w.hall)?.i ?? P.roomAt(...beyond(l, l.w.landing / 2))).filter((i) => i >= 0);
  if (!halls.length) return;
  const cost = (i: number) => {
    if (keep.has(i)) return 0;
    const r = P.rooms[i], u = partOf(r)?.unit.id;
    if (r.kind === 'reserved' || r.kind === 'elevator') return Infinity;
    if (isCirculation(r.kind)) return 1;
    return (closed.has(r.src.id) || (u && closed.has(u)) ? 30 : 0) + (r.kind === 'stairs' ? 12 : /bath|restroom|storage|mechanical/.test(r.kind) ? 15 : u || r.src.unit ? 10 : 6);
  };
  const joined = new Set(halls);
  for (const i of halls) keep.add(i);
  const spread = () => {
    const q = [...joined];
    for (let n = 0; n < q.length; n++) for (const d of P.rooms[q[n]].doors) {
      const o = across(d, q[n]);
      if (o >= 0 && d.b >= 0 && keep.has(o) && !joined.has(o)) { joined.add(o); q.push(o); }
    }
  };
  spread();
  while ([...keep].some((i) => !joined.has(i))) {
    const dist = new Map<number, number>(), prev = new Map<number, number>(), todo = new Set(joined);
    for (const i of joined) dist.set(i, 0);
    let end = -1;
    while (todo.size) {
      let i = -1, low = Infinity;
      for (const k of todo) if (dist.get(k)! < low) { low = dist.get(k)!; i = k; }
      todo.delete(i);
      if (keep.has(i) && !joined.has(i)) { end = i; break; }
      for (const d of P.rooms[i].doors) {
        const o = d.b >= 0 ? across(d, i) : -1;
        if (o < 0 || joined.has(o)) continue;
        const c = low + cost(o);
        if (c < (dist.get(o) ?? Infinity)) { dist.set(o, c); prev.set(o, i); todo.add(o); }
      }
    }
    if (end < 0) { warn(`only: no way leads from the stair to ${[...keep].filter((i) => !joined.has(i)).map((i) => P.rooms[i].src.id).join(', ')} on floor ${P.floor.level}`); break; }
    for (let i: number | undefined = end; i !== undefined && !joined.has(i); i = prev.get(i)) { keep.add(i); joined.add(i); }
    spread();
  }
  for (const h of halls) {
    const enough = () => [...joined].reduce((s, i) => s + (i === h ? 0 : P.rooms[i].area), 0) > 16;
    for (let n = 0; n < 4 && !enough(); n++) {
      const next = [...joined].flatMap((i) => P.rooms[i].doors.filter((d) => d.b >= 0).map((d) => across(d, i))).filter((o) => !joined.has(o) && isCirculation(P.rooms[o].kind)).sort((a, b) => P.rooms[b].area - P.rooms[a].area)[0];
      if (next === undefined) break;
      keep.add(next); joined.add(next);
    }
  }
}
