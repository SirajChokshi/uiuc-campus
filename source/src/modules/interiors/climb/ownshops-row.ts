
import type { Building, Business, Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { Frame2, edgeDist, inPoly, nearestEdge, overlaps, polyArea, rd, rectOf, rw } from '../geom.ts';
import { isCirculation, tenantKind, type Kind } from '../kinds.ts';
import { footprintOf, generate } from '../layout.ts';
import { Partition } from '../partition.ts';
import { Plan, frameFor, groundFloor, isBackstage } from '../plan.ts';
import { normalise } from '../prepare.ts';
import { exitOf } from './ownshops-cut.ts';
import { givenUp, markGivenUp } from './ownshops-held.ts';

export interface Divided { L: InteriorLayout; given: Polygon[] }

export function divideRow(b: Building, full: InteriorLayout, taken: Polygon[], rest: Business[], ents: Entrance[], copied: (r: InteriorRoom) => boolean): Divided | null {
  const g = groundFloor(full);
  if (!taken.length || !ents.length || g.rooms.some((r) => !r.unit && isCirculation(r.kind as Kind))) return null;
  const world = footprintOf(b), all = polyArea(world);
  if (all >= 1500 || world.length > 1) return null;
  const F = Frame2.of(world[0]), poly = F.polyToLocal(world), bb = rectOf(poly[0]);
  const held = rectOf(taken.flatMap((p) => F.polyToLocal(p)[0]));
  const doors = ents.map((e) => F.toLocal(e.at[0], e.at[1]));
  const venues = rest.filter((t) => tenantKind(t) && Array.isArray(t.at) && Math.round(Number(t.level) || 0) === 0);
  if (!venues.length) return null;

  let best: { ax: 0 | 1; at: number; sg: number; area: number } | undefined;
  for (const ax of [0, 1] as const) for (const sg of [1, -1]) {
    const lo = ax ? bb.z0 : bb.x0, hi = ax ? bb.z1 : bb.x1, at = sg > 0 ? (ax ? held.z1 : held.x1) : ax ? held.z0 : held.x0;
    const wide = sg > 0 ? hi - at : at - lo, deep = ax ? rw(bb) : rd(bb);
    if (wide < Math.max(4.6, venues.length * 4.5) || deep < 6 || (hi - lo) - wide < 3) continue;
    if (!doors.every((d) => (d[ax] - at) * sg > 1)) continue;
    if (wide * deep > (best?.area ?? 0)) best = { ax, at, sg, area: wide * deep };
  }
  if (!best) return null;
  const { ax, at, sg } = best;
  const Q = new Partition(poly, ax ? [] : [at], ax ? [at] : []);
  const parts = Q.merge(Q.pieces.map((c) => (((ax ? c.cz : c.cx) - at) * sg > 0 ? 0 : 1)));
  const mine = parts.get(0), theirs = parts.get(1);
  if (mine?.length !== 1 || !theirs?.length) return null;
  const strip = F.polyToWorld(mine[0]);

  const rooms = g.rooms.map((r) => ({ r, p: F.polyToLocal(r.polygon), copy: copied(r) })), real = taken.map((p) => F.polyToLocal(p));
  const step = Math.max(0.5, Math.sqrt(all / 1500)), s2 = step * step;
  let intrudes = 0, spills = 0;
  for (let x = bb.x0 + step / 2; x < bb.x1; x += step) for (let z = bb.z0 + step / 2; z < bb.z1; z += step) {
    const q = rooms.find((o) => inPoly(o.p, x, z));
    if (!q) continue;
    if (q.copy) { if (((ax ? z : x) - at) * sg > 0) spills += s2; }
    else if (q.r.tenant && real.some((p) => inPoly(p, x, z))) intrudes += s2;
  }
  const free = polyArea(mine[0]);
  if (intrudes < Math.max(8, free * 0.08) && spills < Math.max(25, free * 0.3)) return null;

  const inside = (p: XZ): XZ => {
    const q = F.toLocal(p[0], p[1]);
    if ((q[ax] - at) * sg < 1.5) q[ax] = at + sg * 1.5;
    return F.toWorld(q[0], q[1]);
  };
  const tenants = rest.map((t) => (Array.isArray(t.at) ? { ...t, at: inside(t.at) } : t));
  const size = (M: InteriorFloor, t: Business) => M.rooms.reduce((sum, r) => sum + (r.tenant === t.id ? polyArea(r.polygon) : 0), 0);
  const sound = (L: InteriorLayout) => {
    const h = groundFloor(L);
    if (L.kind !== full.kind || L.floors.length !== full.floors.length || venues.some((t) => size(g, t) && size(h, t) < Math.min(size(g, t) * 0.6, 50))) return false;
    const M = normalise(structuredClone(L), 0);
    if (!M) return false;
    for (let i = 0; i < Math.min(2, M.floors.length); i++) {
      const P = new Plan(M, i, b, frameFor(M.floors[i], world), ents, true);
      if (P.rooms.some((r) => !r.reached) || (M.floors.length > 1 && !P.links.length)) return false;
      if (i === 0 && (!P.exits.length || P.exits.some((x) => isBackstage(P.rooms[x.door.a].kind)))) return false;
    }
    return true;
  };
  const given = theirs.map((p) => F.polyToWorld(p));

  const L = generate({ building: { ...b, polygon: strip }, tenants, homes: [], entrances: ents }) as InteriorLayout;
  return sound(L) ? { L, given } : null;
}

export function trimRooms(f: InteriorFloor, taken: Polygon[], frame: Frame2): Polygon[] {
  const real = taken.map((p) => frame.polyToLocal(p)), pts = real.flatMap((p) => p[0]);
  if (!pts.length) return [];
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), given: Polygon[] = [];
  const moves = new Map<string, { from: Polygon; to: Polygon }>();
  const rooms = f.rooms.map((r) => {
    if (r.kind === 'void' || r.kind === 'stairs' || r.kind === 'elevator' || r.kind === 'garage' || r.home) return r;
    const p = frame.polyToLocal(r.polygon), box = rectOf(p[0]);
    const near = real.filter((q) => overlaps(rectOf(q[0]), box));
    if (!near.length) return r;
    const Q = new Partition(p, xs, zs), inside = Q.pieces.map((c) => near.some((q) => inPoly(q, c.cx, c.cz)));
    const lost = Q.pieces.reduce((s, c, i) => s + (inside[i] ? c.area : 0), 0), all = polyArea(p);
    if (lost < 3 || lost < all * 0.05) return r;
    const hit = rectOf(Q.pieces.flatMap((c, i) => (inside[i] ? [[c.cx, c.cz] as XZ] : [])));
    const edges = near.map((q) => rectOf(q[0]));
    let best: { keep: Polygon; off: Polygon[]; a: number } | undefined;
    for (const e of [rectOf(edges.flatMap((q) => [[q.x0, q.z0], [q.x1, q.z1]] as XZ[])), ...edges]) for (const [ax, at, sg] of [[0, e.x0, -1], [0, e.x1, 1], [1, e.z0, -1], [1, e.z1, 1]] as const) {
      if (at <= (ax ? box.z0 : box.x0) + 0.3 || at >= (ax ? box.z1 : box.x1) - 0.3) continue;
      if (((ax ? (hit.z0 + hit.z1) / 2 : (hit.x0 + hit.x1) / 2) - at) * sg > 0) continue;
      const S = new Partition(p, ax ? xs : [...xs, at], ax ? [...zs, at] : zs);
      const lab = S.pieces.map((c) => (((ax ? c.cz : c.cx) - at) * sg > 0 ? 0 : 1));
      const left = S.pieces.reduce((s, c, i) => s + (!lab[i] && near.some((q) => inPoly(q, c.cx, c.cz)) ? c.area : 0), 0);
      if (left > Math.max(2, lost * 0.15)) continue;
      const m = S.merge(lab), keep = (m.get(0) ?? []).sort((u, v) => polyArea(v) - polyArea(u))[0];
      if (!keep) continue;
      const a = polyArea(keep), k = rectOf(keep[0]), hall = isCirculation(r.kind as Kind);
      if (a < all * 0.5 || a < (hall ? 4 : 12) || Math.min(rw(k), rd(k)) < (hall ? 1.8 : 3.2)) continue;
      if (a > (best?.a ?? 0)) best = { keep, off: m.get(1) ?? [], a };
    }
    if (!best) return r;
    const to = frame.polyToWorld(best.keep);
    moves.set(r.id, { from: r.polygon, to });
    given.push(...best.off.map((q) => frame.polyToWorld(q)));
    return { ...r, polygon: to };
  });
  if (!given.length) return given;
  f.openings = f.openings.map((o) => {
    for (const { from, to } of moves.values()) {
      if (edgeDist(from, o.at[0], o.at[1]) > 0.5 || inPoly(to, o.at[0], o.at[1]) || edgeDist(to, o.at[0], o.at[1]) < 0.5) continue;
      const e = nearestEdge(to, o.at[0], o.at[1]);
      return { ...o, at: [e.x, e.z] as XZ };
    }
    return o;
  });
  f.rooms = rooms;
  return given;
}

export function trimLayout(L: InteriorLayout, b: Building, ents: Entrance[], taken: (level: number) => Polygon[]) {
  L.floors.forEach((f, i) => {
    const over = taken(f.level), g = givenUp(f);
    if (!over.length || !g) return;
    const frame = frameFor(f, footprintOf(b)), was = { rooms: f.rooms, openings: f.openings };
    const off = trimRooms(f, over, frame);
    if (!off.length) return;
    markGivenUp(f, { ...g, floor: [...g.floor, ...off] });
    const B = new Plan(L, i, b, frame, ents, true), now = { rooms: f.rooms, openings: f.openings };
    Object.assign(f, was); markGivenUp(f, g);
    const A = new Plan(L, i, b, frame, ents, true);
    const lost = (P: Plan) => P.rooms.reduce((s, r) => s + (r.reached ? 0 : r.area), 0);
    const into = (P: Plan, e: Entrance) => { const x = exitOf(P, e); return x && P.rooms[x.door.a].src.id; };
    if (lost(B) > lost(A) + 4 || B.links.length < A.links.length || (A.exits.length && !B.exits.length) || (f === groundFloor(L) && ents.some((e) => into(A, e) !== into(B, e)))) return;
    Object.assign(f, now); markGivenUp(f, { ...g, floor: [...g.floor, ...off] });
  });
}
