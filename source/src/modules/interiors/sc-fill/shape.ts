import type { Building, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { markFitted } from '../climb/beside-plan.ts';
import { standOf, wellOfStair } from '../climb/walkstair-plan.ts';
import { keepFloor } from '../climb/walkstair-seat.ts';
import { walkOf } from '../climb/walkstair-spec.ts';
import { freeFlats } from '../fix/access-flats.ts';
import { layHalls } from '../fix/access-rooms.ts';
import { openShared } from '../fix/access-shared.ts';
import { layWays } from '../fix/access-ways.ts';
import { openCores } from '../fix/cores-landing.ts';
import { clamp, cleanPoly, edgeDist, inPoly, polyArea, rectOf } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { KINDS, normKind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { frameFor, groundFloor, type Plan } from '../plan.ts';
import type { Drawn, Mirror } from './more-spec.ts';
import { genLevel, type Fill } from './spec.ts';

type Link = NonNullable<InteriorFloor['links']>[number];
export interface Shaped {
  drawn?: { links: Link[]; doors: InteriorOpening[];   sized: InteriorOpening[]; windows: InteriorOpening[]; exits: boolean;   was: Polygon[] };
  only?: Set<string>;
}
const shaped = new WeakMap<InteriorFloor, Shaped>();
export const beforeDraw: { see?: (f: InteriorFloor, rooms: InteriorRoom[], hero: string) => void } = {};
export const shapedOf = (f: InteriorFloor | undefined) => (f ? shaped.get(f) : undefined);
type Marked = InteriorFloor & { curated?: boolean; route?: unknown };
export const guard = (f: InteriorFloor, on: boolean) => { if (on) (f as Marked).curated = true; else delete (f as Marked).curated; };

const warn = (spec: HeroSpec, m: string) => console.warn(`[interiors] fill ${spec.id}: ${m}`);

export function mirrorFloors(L: InteriorLayout, b: Building, m: Mirror) {
  const box = rectOf(footprintOf(b)[0]), i = m.axis === 'x' ? 0 : 1, twice = i ? box.z0 + box.z1 : box.x0 + box.x1;
  const at = (p: XZ): XZ => (i ? [p[0], twice - p[1]] : [twice - p[0], p[1]]);
  const yaw = (a: number) => (!Number.isFinite(a) ? a : i ? Math.PI - a : -a);
  const poly = (p: Polygon): Polygon => p.map((r) => r.map(at).reverse());
  const hit = (f: InteriorFloor | undefined) => !!f && (!m.floors || m.floors.includes(f.level));
  const holds = (f: InteriorFloor, p: XZ) => f.rooms.some((r) => r.kind !== 'void' && r.polygon?.[0] && inPoly(r.polygon, p[0], p[1]));
  const before = L.floors.map((f) => f.links);
  for (const f of L.floors) {
    if (!hit(f)) continue;
    if (f.outline) f.outline = poly(f.outline);
    for (const r of f.rooms) {
      r.polygon = poly(r.polygon);
      if (r.furniture) r.furniture = r.furniture.map((q) => ({ ...q, at: at(q.at), ...(q.yaw !== undefined && { yaw: yaw(q.yaw) }) }));
    }
    f.openings = (f.openings ?? []).map((o) => ({ ...o, at: at(o.at), yaw: yaw(o.yaw) }));
    if (f.links) f.links = f.links.map((l) => ({ ...l, at: at(l.at), yaw: yaw(l.yaw) }));
  }
  if (m.floors) L.floors.forEach((f, k) => {
    const up = L.floors[k + 1], was = before[k];
    if (!up || !was?.length || hit(f) === hit(up)) return;
    f.links = was.map((l) => {
      const o = { ...l, at: at(l.at), yaw: yaw(l.yaw) };
      return holds(f, o.at) && holds(up, o.at) ? o : holds(f, l.at) && holds(up, l.at) ? l : hit(f) ? o : l;
    });
  });
}

function settleOnce(L: InteriorLayout, i: number, b: Building) {
  const f = L.floors[i], F = frameFor(f, footprintOf(b)), { rooms, openings, links } = f, none = (): Plan => { throw new Error('drawn floor'); };
  f.rooms = []; f.openings = [];
  try {
    openCores(L, i, none); layHalls(L, i, F); freeFlats(L, i, F); openShared(L, i, F); layWays(L, i, F, none);
  } finally { f.rooms = rooms; f.openings = openings; f.links = links; }
}

function finisher(L: InteriorLayout, f: InteriorFloor | undefined) {
  const tally = new Map<string, Map<string, number>>();
  for (const g of f ? [f, ...L.floors.filter((q) => q !== f)] : L.floors) for (const r of g.rooms) {
    if (!r.finish || !L.finishes?.[r.finish]) continue;
    const k = normKind(r.kind, L.kind), t = tally.get(k) ?? tally.set(k, new Map()).get(k)!;
    t.set(r.finish, (t.get(r.finish) ?? 0) + (g === f ? 10 : 1));
  }
  return (kind: string) => [...(tally.get(normKind(kind, L.kind)) ?? [])].sort((p, q) => q[1] - p[1])[0]?.[0];
}

function draw(L: InteriorLayout, b: Building, spec: HeroSpec, fill: Fill, d: Drawn) {
  const [ox, oy, oz] = spec.origin, base = Number.isFinite(b.baseY) ? b.baseY : 0, W = (p: XZ): XZ => [p[0] + ox, p[1] + oz];
  const rooms: InteriorRoom[] = [];
  let f = L.floors.find((q) => q.level === d.level) as Marked | undefined;
  const finish = finisher(L, f);
  for (const r of d.rooms) {
    const polygon = cleanPoly(r.polygon.map((g) => g.map(W)), 0.01);
    if (!polygon) { warn(spec, `room ${r.id} of the plan for floor ${d.level} has no area`); continue; }
    const fin = finish(r.kind);
    rooms.push({ ...r, polygon, ...(fin && { finish: fin }) });
  }
  if (!rooms.length) return;
  const held = spec.levels.filter((l) => genLevel(fill, l.level) === d.level);
  const y = d.y !== undefined ? oy + d.y - base : f?.y ?? (held[0] ? held[0].y - base : undefined);
  if (!f) {
    const below = L.floors.findLast((q) => q.level < d.level), above = L.floors.find((q) => q.level > d.level);
    const at = y ?? (below ? below.y + Math.max(3, below.height + 0.3) * (d.level - below.level) : above ? above.y - 3.2 * (above.level - d.level) : 0);
    f = { level: d.level, y: at, height: 2.8, rooms: [], openings: [], ...(below?.outline && { outline: below.outline }) };
    if (d.level < 0) { f.basement = true; f.y = groundFloor(L)?.y ?? at; }
    L.floors.push(f); L.floors.sort((p, q) => p.level - q.level);
  }
  const was = f.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]?.length > 2).map((r) => r.polygon);
  beforeDraw.see?.(f, f.rooms, spec.id);
  const openings: InteriorOpening[] = d.openings.map(({ sized: _, ...o }) => ({ ...o, at: W(o.at), yaw: 0 }));
  const links: Link[] = d.links.map((l) => ({ ...l, at: W(l.at) }));
  f.rooms = rooms; f.openings = openings; f.links = links;
  delete f.route; delete f.under;
  if (y !== undefined && !f.basement) f.y = y;
  if (d.height !== undefined || d.y !== undefined || !f.stack) {
    f.height = clamp(d.height ?? f.height, 2.5, 14);
    f.stack = { lid: Math.max(f.stack?.lid ?? 0, f.y + f.height), fitted: true };
  }
  const i = L.floors.indexOf(f);
  guard(f, true);
  settleOnce(L, i, b);
  const ways = spec.hops.filter((k) => k.leave && k.to.level === d.level);
  if (d.y !== undefined && !f.basement) keepFloor(f);
  const starts = ways.map((k) => { const w = walkOf(k); return within(rooms, w ? standOf(wellOfStair(w, spec.id)) : k.to.at); });
  if (!starts.length) starts.push(...(links.length ? links.map((l) => within(rooms, l.at)) : [middle(rooms[0].polygon)]));
  markFitted(f, { held: held.flatMap((l) => l.rooms.map((r) => r.room.polygon)), starts, exits: openings.filter((o) => o.kind === 'exit').map((o) => o.at), landings: starts });
  shaped.set(f, { drawn: { links, doors: openings.filter((o) => o.kind === 'door' || o.kind === 'open'), sized: openings.filter((o, k) => d.openings[k].sized && (o.kind === 'door' || o.kind === 'open')), windows: openings.filter((o) => o.kind === 'window'), exits: openings.some((o) => o.kind === 'exit'), was } });
}

const middle = (p: Polygon): XZ => { const q = rectOf(p[0]); return [(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2]; };
function within(rooms: InteriorRoom[], p: XZ): XZ {
  const off = (r: InteriorRoom) => (inPoly(r.polygon, p[0], p[1]) ? 0 : edgeDist(r.polygon, p[0], p[1]));
  const r = rooms.reduce((m, q) => (off(q) < off(m) || (off(q) === off(m) && polyArea(q.polygon) < polyArea(m.polygon)) ? q : m));
  if (off(r) === 0 && edgeDist(r.polygon, p[0], p[1]) > 0.5) return p;
  const q = rectOf(r.polygon[0]);
  let best = p, low = Infinity;
  for (let u = 0; u <= 16; u++) for (let v = 0; v <= 16; v++) {
    const c: XZ = [q.x0 + ((q.x1 - q.x0) * u) / 16, q.z0 + ((q.z1 - q.z0) * v) / 16];
    if (!inPoly(r.polygon, c[0], c[1])) continue;
    const e = edgeDist(r.polygon, c[0], c[1]), cost = Math.hypot(c[0] - p[0], c[1] - p[1]) + (e < 0.6 ? 20 - e * 10 : 0);
    if (cost < low) { low = cost; best = c; }
  }
  return best;
}

export const stemOf = (id: string) => id.replace(/-(bed|bath)\d+_?$/, '');

export function shapeLayout(L: InteriorLayout, b: Building, spec: HeroSpec, fill: Fill) {
  const M = fill.more;
  if (!M || !L?.floors?.length) return;
  if (M.mirror) mirrorFloors(L, b, M.mirror);
  for (const d of M.plan) try { draw(L, b, spec, fill, d); } catch (err) { console.warn(`[interiors] fill ${spec.id}: could not lay the plan for floor ${d.level}`, err); }
  if (!M.only.length) return;
  const open = L.floors.filter((f) => fill.floors.includes(f.level) && !shaped.has(f));
  for (const id of M.only) {
    const has = (f: InteriorFloor) => f.rooms.some((r) => r.id === id || r.id === stemOf(id) || r.unit === id);
    const f = open.find(has) ?? open.find((q) => /^-?\d+(?=[._])/.exec(id)?.[0] === String(q.level));
    if (!f) { warn(spec, `only: no room ${id} on an open floor`); continue; }
    const s = shaped.get(f) ?? { only: new Set<string>() };
    s.only!.add(id); shaped.set(f, s);
  }
}

export const labelOf = (r: InteriorRoom, kind: keyof typeof KINDS) => (r.number && !(r.name ?? '').includes(r.number) ? `${r.number} ${r.name ?? KINDS[kind].label}` : r.name || KINDS[kind].label);
