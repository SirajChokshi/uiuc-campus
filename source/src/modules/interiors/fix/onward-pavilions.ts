
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { loadInterior } from '../../../core/load.ts';
import type { Ctx } from '../../../core/types.ts';
import { readingFacade, surroundings, type FacadeWindow } from '../../buildings/windows.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { CATALOG, type ItemDef } from '../catalog.ts';
import type { FurnishOpts, Item, Npc, Stair } from '../furnish.ts';
import { clamp, inRect, inset, overlaps, rPoly, rectOf, rw, rd, segDist, type Rect } from '../geom.ts';
import type { Door, Exit, PLink, PRoom, Plan, Wall } from '../plan.ts';

export const PLAN = 'relation-12218271', WEST = 'osm:way/137475336', EAST = 'osm:way/137475334';

const SITES = [
  { id: WEST, key: 'west', name: 'West Pavilion', front: -1, link: [-28.6, 316] as XZ, lift: true, bays: [[296.76, 299.76], [299.89, 302.89], [303.02, 306.02], [312.41, 315.41], [315.54, 318.54]] },
  { id: EAST, key: 'east', name: 'East Pavilion', front: 1, link: [31.4, 314] as XZ, lift: false, bays: [[297.75, 300.75], [300.95, 303.95], [304.15, 307.15], [310.55, 313.55], [313.75, 316.75]] },
];
type Site = (typeof SITES)[number];

export const WELL = { w: 3.4, run: 6.3, land: 1.2, drop: 3.06, steps: 18, on: 2.4 };
export const HEAD = 2.3;
const HEIGHT = 4;

interface Glass { at: XZ; n: XZ; w: number }
export interface Hall {
  key: string; room: string; box: Rect; W: number;   fore: number; aft: number;
  at: (u: number, v: number) => XZ; dir: (du: number, dv: number) => XZ; glass: Glass[]; lift: boolean;
}
interface Shared { halls: Hall[]; below: string; directory: { floor: string; rows: string[] }[] }
const shared = new WeakMap<InteriorFloor, Shared>();
const below = new WeakMap<InteriorFloor, XZ>();

export interface Placed {
  hall: Hall; r: PRoom; at: (u: number, v: number) => XZ; dir: (du: number, dv: number) => XZ;
  mid: number; stair: Stair; lift?: { link: PLink; at: XZ; n: XZ }; board: { at: XZ; n: XZ };
}
const placed = new WeakMap<Plan, Placed[]>();
export const hallsIn = (plan: Plan) => placed.get(plan) ?? [];
export const sharedOf = (plan: Plan) => shared.get(plan.floor);
export const wellOf = (plan: Plan, r: PRoom) => hallsIn(plan).find((h) => h.r === r);

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const baseOf = (b: Building) => (Number.isFinite(b.baseY) ? b.baseY : 0);


function hallFor(s: Site, b: Building, doors: Entrance[], glass: Glass[] | null): Hall | null {
  const box = inset(rectOf(b.polygon[0]), 0.35), W = rw(box), D = rd(box);
  if (W < 9.5 || D < 19 || !doors.length) return null;
  if (doors.some((e) => Math.min(Math.abs(e.at[0] - box.x0), Math.abs(e.at[0] - box.x1)) > 2.5)) return null;
  const zs = doors.map((e) => e.at[1]), z = (Math.min(...zs) + Math.max(...zs)) / 2;
  if (Math.max(...zs) - Math.min(...zs) > 2.5) return null;
  const sv = z - box.z0 >= box.z1 - z ? -1 : 1, fore = sv < 0 ? z - box.z0 : box.z1 - z, aft = D - fore;
  if (fore < HEAD + WELL.run + WELL.land + 1.4 || aft < 6) return null;
  const x0 = s.front < 0 ? box.x0 : box.x1, su = -s.front;
  return {
    key: s.key, room: `pavilion-${s.key}`, box, W, fore, aft, lift: s.lift,
    at: (u, v) => [x0 + su * u, z + sv * v], dir: (du, dv) => [su * du, sv * dv],
    glass: glass ?? s.bays.map(([a, c]) => ({ at: [x0, (a + c) / 2], n: [s.front, 0], w: c - a })),
  };
}

const between = (o: InteriorOpening, a: string, b: string) => !!o.between?.includes(a) && o.between.includes(b);

function openBelow(f: InteriorFloor) {
  const room = (id: string, kind: string) => f.rooms.find((r) => r.id === id && r.kind === kind);
  const door = (a: string, b: string, o: Partial<InteriorOpening>) => {
    const had = f.openings.find((q) => between(q, a, b));
    if (had) Object.assign(had, o); else if (o.at) f.openings.push({ yaw: 0, width: 1.4, kind: 'door', between: [a, b], ...o, at: o.at });
  };
  const hall = (r: InteriorRoom, name: string) => { Object.assign(r, { kind: 'lobby', name, finish: 'lobby' }); delete r.capacity; delete r.use; };
  const west = room('-1.16', 'stairwell'), entry = room('-1.8', 'lobby'), nook = room('-1.26', 'office'), lift = room('-1.18', 'elevator');
  if (west && entry) { west.name = 'Open stair'; door(entry.id, west.id, { at: [-28.6, 314] }); }
  if (nook && lift && entry) {
    hall(nook, 'Elevator lobby');
    door(lift.id, nook.id, { at: [-25.6, 305], width: 1.4 });
  }
  const east = room('-1.17', 'stairwell'), side = room('-1.43', 'conference_room'), gallery = room('-1.3', 'event_hall');
  if (east && side && gallery) {
    below.set(f, [...SITES[1].link]);
    hall(side, 'East lobby');
    east.name = 'Open stair';
    f.openings = f.openings.filter((q) => !q.between?.includes(east.id));
    door(side.id, east.id, { at: [31.4, 312] });
    door(side.id, gallery.id, { at: [26.9, 309.5], width: 5, kind: 'open', height: 3.2 });
    door('-1.29', gallery.id, { at: [24.9, 317], width: 3.4, kind: 'open', height: 3 });
    if (room('-1.14', 'restroom')) door(side.id, '-1.14', { at: [31.9, 307] });
  }
}

const DIRECTORY: Shared['directory'] = [
  { floor: 'Upper Level', rows: ['Special Collections Reading Room', 'Exhibit Area', 'Reference Desk', 'Gallery & Event Space', 'Instruction Rooms'] },
  { floor: 'Lower Level', rows: ['Rare Book & Manuscript Library', 'University Archives', 'Illinois History & Lincoln Collection'] },
];

export function joinPavilions(L: InteriorLayout, here: Building, of: (id: string) => { b: Building; doors: Entrance[]; glass?: Glass[] | null } | undefined, floorY: number): Entrance[] | null {
  const top = L.floors[L.floors.length - 1], low = L.floors[L.floors.length - 2];
  if (L.id !== PLAN || !low || top.level !== 0 || low.level !== -1) return null;
  const halls: Hall[] = [], ents: Entrance[] = [];
  for (const s of SITES) {
    const q = of(s.id), h = q && hallFor(s, q.b, q.doors, q.glass ?? null);
    if (!q || !h) return null;
    halls.push(h);
    for (const e of q.doors.slice().sort((m, n) => +!!n.main - +!!m.main)) ents.push(s.id === here.id ? e : { ...e, main: false });
  }
  ents.sort((m, n) => +!!n.main - +!!m.main);
  top.rooms = halls.map((h, i) => ({ id: h.room, name: SITES[i].name, kind: 'lobby', polygon: rPoly(h.box), finish: 'lobby' }));
  top.openings = halls.flatMap((h) => ents.filter((e) => inRect(h.box, e.at[0], e.at[1], 3)).map((e): InteriorOpening => ({
    at: [clamp(e.at[0], h.box.x0, h.box.x1), e.at[1]], yaw: e.yaw, width: 2.2, height: 2.6, kind: 'exit',
  })));
  top.height = HEIGHT; delete top.outline; top.links = [];
  const lift = low.links?.find((l) => l.kind === 'elevator');
  low.links = SITES.map((s) => ({ kind: 'stairs' as const, at: [...s.link] as XZ, yaw: -1.57 }));
  if (lift) low.links.push(lift); else for (const h of halls) h.lift = false;
  openBelow(low);
  const other = here.id === WEST ? EAST : WEST, y = floorY - baseOf(here);
  for (const f of L.floors) { f.y = y; f.under = [...new Set([...(f.under ?? []), other])]; }
  L.buildingId = here.id;
  shared.set(top, { halls, below: low.name ?? 'Upper Level', directory: DIRECTORY });
  return ents;
}

const facades = new Map<string, Glass[] | null>();
async function glassOf(ctx: Ctx, b: Building): Promise<Glass[] | null> {
  if (facades.has(b.id)) return facades.get(b.id)!;
  let out: Glass[] | null = null;
  try {
    if (ctx.data.terrain && !ctx.services.landmarks?.get?.(b.id)) {
      const steps = readingFacade(surroundings(b, ctx.geo, ctx.data.businesses ?? []), ctx.data.terrain);
      let s = steps.next(), t = performance.now();
      for (; !s.done; s = steps.next()) if (performance.now() - t > 6) { await new Promise((r) => setTimeout(r, 0)); t = performance.now(); }
      out = s.value?.filter((w: FacadeWindow) => w.kind !== 'deck' && w.y0 < baseOf(b) + 2).map((w) => ({ at: [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2] as XZ, n: w.n, w: gap(w.a, w.b) })) ?? null;
    }
  } catch (err) { console.warn(`[interiors] could not read the facade of ${b.id}`, err); }
  facades.set(b.id, out);
  return out;
}

interface Ready { b: Building; L: InteriorLayout; generated: boolean; ents: Entrance[]; units: unknown[]; grade: Map<number, number> }
export interface Host {
  ctx: Ctx; doors: (b: Building) => Entrance[]; free: (id: string) => boolean;
  lift: (b: Building, L: InteriorLayout) => number; normalise: (L: InteriorLayout, lift: number) => InteriorLayout | null;
  adopt?: (L: InteriorLayout, b: Building, doors: Entrance[]) => InteriorLayout;
}

export async function sharePavilions<T extends Ready>(R: T, H: Host): Promise<T> {
  const { b } = R;
  if ((b.id !== WEST && b.id !== EAST) || R.units.length || (b.id === EAST && !R.generated) || (b.id === WEST && R.generated)) return R;
  const pair = SITES.map((s) => H.ctx.geo.buildings.get(s.id));
  if (!pair.every((o) => o?.polygon?.[0]?.length && H.free(o.id))) return R;
  try {
    const grade = new Map(R.grade);
    let L: InteriorLayout | null = R.L;
    if (R.generated) {
      const raw = (await loadInterior(PLAN, H.ctx.config.params.get('data') ?? 'data')) as InteriorLayout;
      grade.clear();
      for (const f of raw.floors ?? []) if (Number.isFinite(f.y)) grade.set(f.level, f.y);
      L = H.normalise(raw, 0);
      if (!L) return R;
      L.id ??= PLAN;
      if (H.adopt) { L.buildingId = WEST; L.provenance ??= { status: 'inferred', sources: [PLAN] }; L = H.adopt(L, pair[0]!, H.doors(pair[0]!)); }
    }
    const got = new Map<string, { b: Building; doors: Entrance[]; glass: Glass[] | null }>();
    let y = -Infinity;
    for (const o of pair as Building[]) {
      got.set(o.id, { b: o, doors: o.id === b.id ? R.ents : H.doors(o), glass: await glassOf(H.ctx, o) });
      y = Math.max(y, baseOf(o) + H.lift(o, { ...L, floors: [{ level: 0, y: 0, height: HEIGHT, openings: [], rooms: [{ id: 'x', kind: 'lobby', polygon: o.polygon }] }] }));
    }
    const ents = joinPavilions(L, b, (id) => got.get(id), y);
    return ents ? { ...R, L, generated: false, ents, grade } : R;
  } catch (err) { console.warn('[interiors] could not join the library pavilions', err); return R; }
}


function glaze(plan: Plan, r: PRoom, g: Glass) {
  const p = plan.frame.toLocal(...g.at), q = plan.frame.toLocal(g.at[0] + g.n[0], g.at[1] + g.n[1]), out: XZ = [q[0] - p[0], q[1] - p[1]];
  let best: { w: Wall; t: number; d: number } | null = null;
  for (const w of r.walls) {
    if (w.left >= 0 === w.right >= 0) continue;
    const sg = w.left >= 0 ? 1 : -1;
    if ((-w.dz * sg) * out[0] + (w.dx * sg) * out[1] > -0.9) continue;
    const s = segDist(p[0], p[1], w.a, w.b);
    if (s.d < 2 && (!best || s.d < best.d)) best = { w, t: s.t * w.len, d: s.d };
  }
  if (!best) return;
  const { w, t } = best;
  let t0 = Math.max(0.5, t - g.w / 2 + 0.08), t1 = Math.min(w.len - 0.5, t + g.w / 2 - 0.08);
  for (const c of w.cuts) {
    const m = c.kind === 'window' ? 0.12 : 0.35;
    if (c.t1 + m <= t0 || c.t0 - m >= t1) continue;
    if ((c.t0 + c.t1) / 2 < t) t0 = Math.max(t0, c.t1 + m); else t1 = Math.min(t1, c.t0 - m);
  }
  if (t1 - t0 < 1.2) return;
  const y0 = 0.3, y1 = Math.min(2.9, plan.height - 0.5), sg = w.left >= 0 ? 1 : -1, m = (t0 + t1) / 2;
  w.cuts.push({ t0, t1, y0, y1, kind: 'window' });
  const d: Door = { at: [w.a[0] + w.dx * m, w.a[1] + w.dz * m], n: [-w.dz * sg, w.dx * sg], w: t1 - t0, h: y1 - y0, kind: 'window', a: r.i, b: -1, wall: w, gap: 0 };
  plan.windows.push(d); r.windows.push(d);
}

export const BOARD = { w: 1.5, d: 0.3, h: 2.2 };

export function fitPavilions(plan: Plan) {
  const S = shared.get(plan.floor);
  if (!S) return;
  const F = plan.frame, list: Placed[] = [];
  for (const hall of S.halls) {
    const r = plan.rooms.find((q) => q.src.id === hall.room);
    const link = r && plan.links.find((l) => l.kind === 'stairs' && l.room === r.i);
    if (!r || !link) continue;
    const at = (u: number, v: number) => F.toLocal(...hall.at(u, v));
    const dir = (du: number, dv: number): XZ => { const a = at(0, 0), c = at(du, dv); return [c[0] - a[0], c[1] - a[1]]; };
    r.look = { floor: 'terrazzo', fc: 0xc9bfae, wall: 'painted_plaster', wc: 0xe6dfd2, ceiling: 'coffered_plaster', cc: 0xdcd6ca, trim: 0x4a3526, frame: 0x34363a, wainscot: 0, lamp: 'recessed' };
    for (const g of hall.glass) glaze(plan, r, g);
    const mid = hall.W / 2, down = dir(0, 1);
    link.n = dir(-0.8, -0.6);
    const stair: Stair = { link, o: at(mid, HEAD), yaw: yawFromDir(...down), w: WELL.w, run: WELL.run + WELL.land, rise: 1.2, back: 0, half: 0, at: at(mid, HEAD - 0.8) };
    const bu = mid + WELL.w / 2 + 1.5, bv = HEAD + 0.9, bn = dir(-0.8, -0.6);
    const P: Placed = { hall, r, at, dir, mid, stair, board: { at: at(bu, bv), n: bn } };
    const lift = hall.lift ? plan.links.find((l) => l.kind === 'elevator' && l.room === r.i) : undefined;
    if (lift) {
      const v = -3.4, n = dir(-1, 0);
      P.lift = { link: lift, at: at(hall.W, v), n };
      lift.n = n; lift.spot = at(hall.W - 1, v);
    }
    const [bx, bz] = P.board.at;
    plan.grid.forRect({ x0: bx - 0.8, x1: bx + 0.8, z0: bz - 0.8, z1: bz + 0.8 }, (k) => {
      const dx = plan.grid.cx(k) - bx, dz = plan.grid.cz(k) - bz;
      if (Math.abs(dx * bn[0] + dz * bn[1]) < 0.4 && Math.abs(dx * bn[1] - dz * bn[0]) < 0.95) plan.block[k] = 1;
    });
    list.push(P);
  }
  placed.set(plan, list);
}

export const pavilionStairs = (plan: Plan): Stair[] => hallsIn(plan).map((h) => h.stair);

export function placeLifts(plan: Plan) {
  for (const h of hallsIn(plan)) if (h.lift) h.lift.link.spot = [h.lift.at[0] + h.lift.n[0], h.lift.at[1] + h.lift.n[1]];
}

export function pavilionView(plan: Plan, e: Exit): number | undefined {
  const h = hallsIn(plan).find((q) => q.r.i === e.door.a);
  if (!h) return undefined;
  const to = h.at(h.mid, HEAD + 2.2);
  return yawFromDir(to[0] - e.spot[0], to[1] - e.spot[1]);
}

export function offPavilionStair<T extends { at: XZ; yaw: number }>(plan: Plan, l: PLink, s: T): T {
  const east = below.get(plan.floor);
  return east && gap(plan.frame.toWorld(...l.at), east) < 1 ? { ...s, yaw: yawFromDir(-1, 0) - plan.frame.angle } : s;
}

export function pavilionFloor(plan: Plan, r: PRoom): Polygon {
  const h = wellOf(plan, r);
  if (!h) return r.poly;
  const hole = rectOf([h.at(h.mid - WELL.w / 2, HEAD), h.at(h.mid + WELL.w / 2, HEAD + WELL.run + WELL.land)]);
  return [r.poly[0], rPoly(hole)[0].reverse()];
}


type Resolve = (src: string, o: FurnishOpts, r: PRoom, kind?: string | null, vary?: number) => { kind: string; src: string; def: ItemDef; model?: string };

export function furnishPavilion(plan: Plan, r: PRoom, o: FurnishOpts, resolve: Resolve): { items: Item[]; npcs: Npc[] } | null {
  const h = wellOf(plan, r);
  if (!h) return null;
  const { W, fore, aft } = h.hall, items: Item[] = [], npcs: Npc[] = [], taken: Rect[] = [];
  const rect = (u0: number, v0: number, u1: number, v1: number) => rectOf([h.at(u0, v0), h.at(u1, v1)]);
  const keep: Rect[] = [rect(h.mid - WELL.w / 2 - 0.9, HEAD - 1.2, h.mid + WELL.w / 2 + 0.9, HEAD + WELL.run + WELL.land + 0.6), rect(0, -1.7, W, 1.7)];
  const [bx, bz] = h.board.at;
  keep.push({ x0: bx - 1.2, x1: bx + 1.2, z0: bz - 1.2, z1: bz + 1.2 });
  if (h.lift) keep.push(rect(W - 2.4, -5, W, -1.8));
  for (const p of o.keep ?? []) keep.push({ x0: p[0] - 0.6, x1: p[0] + 0.6, z0: p[1] - 0.6, z1: p[1] + 0.6 });
  const room = inset(r.box, 0.02);
  const pick = (kind: string) => resolve(kind, o, r, CATALOG[kind] ? kind : null, items.length);
  const glazed = (box: Rect) => r.windows.some((d) => {
    const a = rectOf([[d.at[0] - Math.abs(d.n[1]) * d.w / 2, d.at[1] - Math.abs(d.n[0]) * d.w / 2], [d.at[0] + Math.abs(d.n[1]) * d.w / 2 + d.n[0] * 0.9, d.at[1] + Math.abs(d.n[0]) * d.w / 2 + d.n[1] * 0.9]]);
    return overlaps(a, box);
  });
  const put = (kind: string, u: number, v: number, du: number, dv: number, x: { wall?: boolean } = {}) => {
    const got = pick(kind);
    if (!CATALOG[kind] && !got.model) return null;
    const [w, ht, d] = got.def.size, n = h.dir(du, dv), off = x.wall ? d / 2 + 0.05 : 0;
    const [px, pz] = h.at(u + du * off, v + dv * off), yaw = yawFromDir(n[0], n[1]);
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)), hx = (c * w + s * d) / 2, hz = (s * w + c * d) / 2;
    const box = { x0: px - hx, x1: px + hx, z0: pz - hz, z1: pz + hz }, y = got.def.y ?? 0, flat = !!got.def.ghost && ht < 0.1;
    if (box.x0 < room.x0 - 0.03 || box.x1 > room.x1 + 0.03 || box.z0 < room.z0 - 0.03 || box.z1 > room.z1 + 0.03) return null;
    if (!flat) {
      if ((y > 0.5 || ht > 1.25) && glazed(box)) return null;
      if (y < 0.5 && (keep.some((k) => overlaps(k, box)) || taken.some((k) => overlaps(k, box)))) return null;
      if (y < 0.5) taken.push(box);
    }
    const it: Item = { kind: got.kind, src: kind, x: px, z: pz, y, yaw, w, h: ht, d, solid: !got.def.ghost && ht > 0.3 && y < 1, tint: items.length, room: r.i, seat: got.def.seat, model: got.model, parts: got.def.parts };
    items.push(it);
    return it;
  };
  const person = (u: number, v: number, du: number, dv: number, role: Npc['role']) => { const [x, z] = h.at(u, v); npcs.push({ x, z, yaw: yawFromDir(...h.dir(du, dv)), role, room: r.i }); };
  const sit = (it: Item | null) => { if (it) npcs.push({ x: it.x, z: it.z, yaw: it.yaw, role: 'sit', room: r.i }); };

  sit(put('bench', 0.3, HEAD + 1.6, 1, 0, { wall: true }));
  put('bench', 0.3, HEAD + 4.6, 1, 0, { wall: true });
  put('plant', 0.6, fore - 0.6, 1, 0); put('plant', W - 0.6, fore - 0.6, -1, 0);
  for (const v of [HEAD + 3.4, HEAD + 6]) if (put('display_case', W, v, -1, 0, { wall: true })) put('art', W, v, -1, 0, { wall: true });
  for (const it of items) if (it.kind === 'art') it.y = 1.75;

  const du = W - 3.8, dv = -aft + 3;
  if (put('reception', du, dv, 0, 1)) person(du, dv - 1, 0, 1, 'staff');
  for (let u = W - 1.2; u > 4.2; u -= 0.98) put('bookshelf', u, -aft, 0, 1, { wall: true });
  put('book_cart', du - 2.1, dv - 0.2, 0, 1);
  const cu = 2.2, cv = -aft + 2.4;
  put('art', cu, -aft, 0, 1, { wall: true });
  put('rug', cu, cv, 1, 0);
  put('coffee_table', cu, cv, 1, 0);
  sit(put('armchair', cu, cv - 1.25, 0, 1));
  put('armchair', cu, cv + 1.25, 0, -1);
  put('plant', 0.6, -aft + 0.6, 1, 0);
  if (!h.lift) { put('display_case', W, -3.3, -1, 0, { wall: true }); }
  else put('board', W, -6.3, -1, 0, { wall: true });
  return { items, npcs };
}
