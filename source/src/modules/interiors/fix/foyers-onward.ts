
import type { Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { yawForward } from '../../../core/geo.ts';
import { clamp, edgeDist, inPoly, inset, overlaps, polyArea, rPoly, rd, rectOf, rw, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import type { Door, Exit, PRoom, Plan } from '../plan.ts';
import { findWay } from './cores-reach.ts';
import { innerOf, sharedEdges, split, union, type Shared } from './foyers-geom.ts';

type Into = (p: Plan, e: Entrance) => Exit | undefined;
type Edit = { rooms: InteriorRoom[]; openings: InteriorOpening[] };

const HOMES = /apartment|dorm|residence|mixed|hotel/;
const CROSS = new Set<Kind>(['lounge', 'living', 'library', 'open_office', 'gallery', 'ballroom', 'dining', 'bar', 'cafe', 'game_room', 'stairs', 'elevator']);
const PRICE: Partial<Record<Kind, number>> = { storage: 0.8, mechanical: 1, office: 1.3, meeting: 1.3, mailroom: 1.4, laundry: 1.5, apartment: 1.6, dorm: 1.8, bedroom: 1.8, lounge: 1.8, library: 1.8, fitness: 1.8, open_office: 1.8, kitchen: 2.2, restroom: 2.4, bathroom: 2.4, garage: 2.4 };
const SPARE = new Set<Kind>(['storage', 'mechanical', 'office', 'meeting']);
const WET = new Set<Kind>(['restroom', 'bathroom']);
const FACED = new Set<Kind>(['restroom', 'bathroom', 'storage', 'mechanical', 'apartment', 'dorm', 'bedroom', 'laundry', 'locker', 'kitchen', 'kitchen_pro']);
const SHALLOW = 2.4, DEEP = 4.5;

const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const next = (p: Plan, r: PRoom) => r.doors.filter((d) => d.b >= 0).map((d) => p.rooms[across(d, r.i)]);
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mm = (v: number) => Math.round(v * 1000) / 1000;
const hall = (r: PRoom | undefined) => !!r && isCirculation(r.kind) && !r.src.unit && !r.src.home;
const free = (r: InteriorRoom) => !r.verified && !r.unit && !r.home && !r.tenant && !r.furniture?.length && !r.space?.stair && !r.space?.tenant && (r.space?.spanLevels ?? 1) <= 1;
const breadth = (p: Polygon) => { const r = innerOf(p, 1500); return Math.min(rw(r), rd(r)); };
const inner = (o: InteriorOpening) => !!o?.at && o.kind !== 'exit' && o.kind !== 'window';
const longest = (a: Polygon, b: Polygon): Shared | undefined => (overlaps(inset(rectOf(a[0]), -0.4), rectOf(b[0])) ? sharedEdges(a, b, (x, z) => inPoly(b, x, z)).sort((m, n) => n.len - m.len)[0] : undefined);

export function leadOn(L: InteriorLayout, i: number, e: Entrance, doors: Entrance[], into: Into, build: () => Plan) {
  const f = L.floors[i], kind = String(L.kind ?? '');
  if (f.basement || f.under?.length || f.rooms.length < 4 || f.rooms.length > 160) return;
  const shallow = mayFace(f, e, kind), cut = HOMES.test(kind) && mayBeCut(L, i, kind);
  if (!shallow && !cut) return;
  const was = { rooms: f.rooms, openings: f.openings };
  try {
    let P = build();
    const attempt = (edits: Iterable<Edit>, ok: (Q: Plan) => boolean) => {
      const before = { rooms: f.rooms, openings: f.openings };
      let n = 0;
      for (const ed of edits) {
        Object.assign(f, ed);
        const Q = build();
        if (sound(P, Q, doors, into) && ok(Q)) { P = Q; return; }
        Object.assign(f, before);
        if (++n >= 3) return;
      }
    };
    if (cut) {
      const C = cutOff(P, into(P, e));
      if (C) attempt(joins(f, P, C), (Q) => { const x = into(Q, e); return !!x && hall(Q.rooms[x.door.a]) && !cutOff(Q, x); });
    }
    const F = facing(P, into(P, e));
    if (F) attempt(deepen(f, P, F), (Q) => { const x = into(Q, e); return !!x && !facing(Q, x) && ahead(Q, x).depth > F.depth + 0.4; });
  } catch (err) { Object.assign(f, was); console.warn(`[interiors] could not mend the way in to ${L.buildingId}`, err); }
}

function sound(P: Plan, Q: Plan, doors: Entrance[], into: Into) {
  const lost = (p: Plan) => p.rooms.reduce((s, r) => s + (r.reached ? 0 : r.area), 0);
  if (lost(Q) > lost(P) + 4 || Q.links.length < P.links.length) return false;
  return doors.every((e) => {
    const a = into(P, e), b = into(Q, e);
    return !a || (!!b && gap(P.frame.toWorld(...a.door.at), Q.frame.toWorld(...b.door.at)) < 1.5 && (!hall(P.rooms[a.door.a]) || hall(Q.rooms[b.door.a])));
  });
}

function mayFace(f: InteriorFloor, e: Entrance, kind: string) {
  const [fx, fz] = yawForward(Number(e.yaw) || 0), near = f.rooms.filter((r) => r?.polygon && r.kind !== 'void' && edgeDist(r.polygon, e.at[0], e.at[1]) < 14)
    .map((r) => ({ r, k: normKind(r.kind, kind), a: polyArea(r.polygon) })).sort((m, n) => m.a - n.a);
  if (!near.some((q) => FACED.has(q.k) && free(q.r))) return false;
  const starts: XZ[] = [0, -1.5, 1.5].map((o): XZ => [e.at[0] + fz * o, e.at[1] - fx * o]);
  for (const o of f.openings ?? []) if (o?.kind === 'exit' && o.at && gap(o.at, e.at) < 8) starts.push(o.at);
  return starts.some((at) => {
    let run = 0, miss = 0;
    for (let s = -1; s < 8; s += 0.25) {
      const q = near.find((q) => inPoly(q.r.polygon, at[0] - fx * s, at[1] - fz * s));
      if (!q) { if (run && (miss += 0.25) > 0.5) return false; continue; }
      if (isCirculation(q.k)) { run += 0.25; if (run > SHALLOW + 0.5) return false; continue; }
      if (run) return FACED.has(q.k) && free(q.r);
      if (s > 1) return false;
    }
    return false;
  });
}

function mayBeCut(L: InteriorLayout, i: number, kind: string) {
  const f = L.floors[i], links = [...(L.floors[i + 1] ? f.links ?? [] : []), ...(L.floors[i - 1]?.links ?? [])].filter((l) => l?.at && l.kind !== 'ramp');
  if (!links.length) return false;
  const K = new Map<string, Kind>(), R = new Map<string, InteriorRoom>();
  for (const r of f.rooms) if (r?.polygon && r.kind !== 'void') { K.set(r.id, normKind(r.kind, kind)); R.set(r.id, r); }
  const pass = (id: string) => { const k = K.get(id), r = R.get(id); return !!k && !!r && !r.unit && (isCirculation(k) || (CROSS.has(k) && !r.tenant)); };
  const adj = new Map<string, string[]>();
  for (const o of f.openings ?? []) if (o?.between?.length === 2 && inner(o)) { const [a, b] = o.between; (adj.get(a) ?? adj.set(a, []).get(a)!).push(b); (adj.get(b) ?? adj.set(b, []).get(b)!).push(a); }
  const cores = [...R].filter(([id, r]) => (K.get(id) === 'stairs' || K.get(id) === 'elevator' || pass(id)) && links.some((l) => inPoly(r.polygon, l.at[0], l.at[1]))).map(([id]) => id);
  if (!cores.length) return false;
  const seen = new Set(cores);
  for (const id of seen) for (const o of adj.get(id) ?? []) if (pass(o)) seen.add(o);
  return [...K].some(([id, k]) => (k === 'lobby' || k === 'concourse') && !seen.has(id) && !R.get(id)!.tenant && !R.get(id)!.unit);
}

const crossable = (r: PRoom) => !r.src.unit && !r.src.home && (isCirculation(r.kind) || (CROSS.has(r.kind) && !r.src.tenant));
function flood(p: Plan, from: number[]) {
  const seen = new Set(from);
  for (const i of seen) for (const o of next(p, p.rooms[i])) if (crossable(o)) seen.add(o.i);
  return seen;
}
interface Cut { here: Set<number>; there: Set<number> }
function cutOff(p: Plan, x: Exit | undefined): Cut | null {
  const r = x && p.rooms[x.door.a];
  if (!r || !hall(r) || r.src.tenant) return null;
  const cores = p.links.filter((l) => l.kind !== 'ramp' && p.rooms[l.room] && crossable(p.rooms[l.room])).map((l) => l.room);
  const here = flood(p, [r.i]);
  if (!cores.length || cores.some((c) => here.has(c))) return null;
  const there = flood(p, cores);
  return [...there].some((i) => hall(p.rooms[i]) && !p.rooms[i].src.tenant && p.rooms[i].area >= 15) ? { here, there } : null;
}

const world = (p: Plan, q: XZ): XZ => { const w = p.frame.toWorld(q[0], q[1]); return [mm(w[0]), mm(w[1])]; };
const shape = (p: Plan, m: Polygon): Polygon => m.map((r) => r.map((q) => world(p, q)));
const opening = (p: Plan, at: XZ, a: string, b: string, kind: 'door' | 'open', width: number): InteriorOpening => ({ at: world(p, at), yaw: 0, width: mm(width), kind, between: [a, b] });

function* joins(f: InteriorFloor, p: Plan, { here, there }: Cut): Generator<Edit> {
  const R = p.rooms, from = (i: number) => here.has(i) && (hall(R[i]) || (free(R[i].src) && R[i].doors.some((d) => d.kind === 'open' && d.b >= 0 && here.has(across(d, i)) && hall(R[across(d, i)])))), to = (i: number) => there.has(i) && hall(R[i]) && !R[i].src.tenant;
  const direct = p.walls.filter((w) => w.left >= 0 && w.right >= 0 && w.len >= 1.4 && (w.gap ?? 0) <= 0.7 && ((from(w.left) && to(w.right)) || (from(w.right) && to(w.left)))).sort((m, n) => n.len - m.len)[0];
  if (direct) yield { rooms: f.rooms, openings: [...(f.openings ?? []), opening(p, [(direct.a[0] + direct.b[0]) / 2, (direct.a[1] + direct.b[1]) / 2], R[direct.left].src.id, R[direct.right].src.id, 'open', Math.min(direct.len, 3))] };
  const cost = R.map((r) => (here.has(r.i) || there.has(r.i) || !free(r.src) || r.faces || r.src.kind === 'pool' || /pool/i.test(r.src.name ?? '') || p.links.some((l) => l.room === r.i) ? 0 : PRICE[r.kind] ?? 0));
  const start = rectOf([...here].filter(from).flatMap((i) => R[i].poly[0]));
  for (const [wide, bend] of [[2.25, 5], [2.25, 14], [1.75, 5]]) {
    const way = findWay(p, start, cost, from, to, wide, bend);
    const ed = way && carve(f, p, way.rects, cost, from, to);
    if (ed) yield ed;
  }
}

function carve(f: InteriorFloor, p: Plan, rects: Rect[], cost: number[], from: (i: number) => boolean, to: (i: number) => boolean): Edit | null {
  const cut = rects.map(rPoly), took: Polygon[] = [], now = new Map<string, Polygon | null>(), moved = new Map<string, InteriorRoom>();
  for (const r of p.rooms) {
    if (!rects.some((s) => overlaps(inset(s, 0.05), r.box))) continue;
    const { inside, outside } = split(r.poly, cut), a = inside.reduce((s, m) => s + polyArea(m), 0);
    if (a < 0.05) continue;
    if (!cost[r.i]) { if (a > 0.6) return null; continue; }
    const keep = outside.find((m) => polyArea(m) >= Math.max(8, r.area * 0.4) && breadth(m) >= 2.4) ?? null;
    if (!keep && !SPARE.has(r.kind) && !(r.kind === 'mailroom' && r.area <= 30)) return null;
    now.set(r.src.id, keep);
    const spare = !keep && r.kind === 'mailroom' ? storeroom(p, r, (q) => !rects.some((s) => overlaps(s, q.box))) : undefined;
    if (spare) moved.set(spare.src.id, { ...r.src, id: spare.src.id, polygon: spare.src.polygon });
    took.push(...inside, ...outside.filter((m) => m !== keep));
  }
  const u = union(took), pass = u[0];
  if (!pass || u.slice(1).some((m) => polyArea(m) > 1) || polyArea(pass) > 90) return null;
  const end = (ok: (i: number) => boolean) => p.rooms.filter((r) => ok(r.i)).map((r) => ({ r, e: longest(pass, r.poly) })).filter((q) => (q.e?.len ?? 0) >= 1.3).sort((m, n) => n.e!.len - m.e!.len)[0];
  const A = end(from), B = end(to);
  if (!A || !B) return null;
  const whole = free(B.r.src) && !B.r.faces ? union([B.r.poly, pass]) : [];
  const into = whole.length === 1 && polyArea(whole[0]) > B.r.area + polyArea(pass) - 1 ? B.r : null;
  const id = into ? into.src.id : `${f.level}.onward`, src: InteriorRoom[] = into ? [] : [{ id, kind: 'corridor', polygon: shape(p, pass) }];
  if (into) now.set(id, whole[0]);
  else for (const k of ['floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial', 'finish'] as const) if (B.r.src[k]) src[0][k] = B.r.src[k];
  const on = (m: Polygon | null | undefined, q: XZ) => !!m && (inPoly(m, q[0], q[1]) || edgeDist(m, q[0], q[1]) < 0.3);
  const openings: InteriorOpening[] = [];
  for (const o of f.openings ?? []) {
    if (!inner(o) || o.between?.length !== 2) { openings.push(o); continue; }
    const q = p.frame.toLocal(o.at[0], o.at[1]), pair = o.between.map((k) => (k === id || !now.has(k) || on(now.get(k), q) ? k : on(pass, q) ? id : null));
    if (!pair[0] || !pair[1] || pair[0] === pair[1]) continue;
    if (pair.includes(id) && pair.some((k) => k === A.r.src.id || k === B.r.src.id) && o.between.some((k) => now.has(k) && k !== id)) continue;
    openings.push({ ...o, between: pair as string[] });
  }
  for (const { r, e } of into ? [A] : [A, B]) openings.push(opening(p, e!.mid, id, r.src.id, 'open', Math.min(e!.len, 3)));
  const halls = new Set([id, ...p.rooms.filter(hall).map((r) => r.src.id)]);
  for (const [k, m] of now) {
    if (!m || k === id || openings.some((o) => o.between?.includes(k) && o.between.some((b) => halls.has(b)))) continue;
    const e = longest(m, pass);
    if (e && e.len >= 1.3) openings.push(opening(p, e.mid, k, id, 'door', 1.3));
  }
  return { rooms: [...f.rooms.flatMap((s) => { const m = now.get(s.id); return m === undefined ? [moved.get(s.id) ?? s] : m ? [{ ...s, polygon: shape(p, m) }] : []; }), ...src], openings };
}

 
function ahead(p: Plan, x: Exit) {
  const { at, n, a } = x.door, pt = (s: number): XZ => [at[0] + n[0] * s, at[1] + n[1] * s];
  let s = 0.3;
  while (s < 8 && p.roomAt(...pt(s)) === a) s += 0.1;
  let o: PRoom | undefined;
  for (let t = s; t < s + 0.6 && !o; t += 0.1) o = p.rooms[p.roomAt(...pt(t))];
  return { depth: s, o, at: pt(s) };
}
interface Face { x: Exit; host: PRoom; o: PRoom; depth: number; door?: Door }
function facing(p: Plan, x: Exit | undefined): Face | null {
  if (!x || x.land) return null;
  const host = p.rooms[x.door.a], n = x.door.n;
  if (!hall(host) || !free(host.src) || Math.min(Math.abs(n[0]), Math.abs(n[1])) > 0.03) return null;
  const { depth, o, at } = ahead(p, x);
  if (depth > SHALLOW || !o || o === host || !FACED.has(o.kind) || !free(o.src) || o.faces || p.links.some((l) => l.room === o.i) || o.doors.some((d) => d.kind === 'exit')) return null;
  const door = o.doors.find((d) => d.b >= 0 && across(d, o.i) === host.i && gap(d.at, at) < d.w / 2 + 0.6);
  return door || depth < 1.8 ? { x, host, o, depth, door } : null;
}

function fold(f: InteriorFloor, p: Plan, F: Face, add: Polygon[], keep: Polygon | null, swap?: PRoom): Edit | null {
  const { host, o } = F, u = union([host.poly, ...add]);
  if (u.length !== 1 || polyArea(u[0]) < host.area + add.reduce((s, m) => s + polyArea(m), 0) - 1) return null;
  const id = host.src.id, old = o.src.id;
  const on = (q: XZ) => !!keep && (inPoly(keep, q[0], q[1]) || edgeDist(keep, q[0], q[1]) < 0.3);
  const openings: InteriorOpening[] = [];
  const seen = new Set<string>();
  const put = (op: InteriorOpening) => { const k = [...op.between!].sort().join('|'); if (!seen.has(k)) { seen.add(k); openings.push(op); } };
  for (const op of f.openings ?? []) {
    if (!inner(op) || !op.between?.includes(old)) { openings.push(op); continue; }
    const pair = op.between.map((k) => (k === old && !on(p.frame.toLocal(op.at[0], op.at[1])) ? id : k));
    if (pair[0] !== pair[1]) put({ ...op, between: pair });
  }
  for (const d of o.doors) {
    if (d.b < 0) continue;
    const q = p.rooms[across(d, o.i)], k = on(d.at) ? old : id;
    if (q.src.id !== k) put(opening(p, d.at, k, q.src.id, d.kind === 'open' ? 'open' : 'door', d.w));
  }
  if (keep && !openings.some((op) => op.between?.includes(old) && op.between.includes(id))) {
    const e = sharedEdges(keep, u[0], (x, z) => inPoly(u[0], x, z)).filter((e) => e.len >= 1.4).sort((m, n) => side(F, n) - side(F, m))[0];
    if (!e) return null;
    put(opening(p, e.mid, old, id, 'door', 1.3));
  }
  const rooms = f.rooms.flatMap((s): InteriorRoom[] => {
    if (s.id === id) return [{ ...s, polygon: shape(p, u[0]) }];
    if (swap && s.id === swap.src.id) return [{ ...o.src, id: s.id, polygon: s.polygon }];
    return s.id !== old ? [s] : keep ? [{ ...s, polygon: shape(p, keep) }] : [];
  });
  return { rooms, openings };
}
const side = (F: Face, e: Shared) => Math.abs((e.mid[0] - F.x.door.at[0]) * F.x.door.n[1] - (e.mid[1] - F.x.door.at[1]) * F.x.door.n[0]) + e.len * 0.1;

const storeroom = (p: Plan, o: PRoom, ok: (r: PRoom) => boolean = () => true) => p.rooms.filter((r) => r.kind === 'storage' && !r.src.name && !r.src.number && free(r.src) && !r.src.space && r.area >= Math.max(6, o.area * 0.6) && r.area <= o.area * 2.5 && ok(r) && breadth(r.poly) >= 2.2
  && r.doors.length === 1 && r.doors[0].b >= 0 && hall(p.rooms[across(r.doors[0], r.i)]) && !p.links.some((l) => l.room === r.i)).sort((m, k) => gap(m.spot, o.spot) - gap(k.spot, o.spot))[0];

function* deepen(f: InteriorFloor, p: Plan, F: Face): Generator<Edit> {
  const { o, x, depth } = F, { at, n } = x.door;
  const st = ([px, pz]: XZ): XZ => [(px - at[0]) * n[1] - (pz - at[1]) * n[0], (px - at[0]) * n[0] + (pz - at[1]) * n[1]];
  const pt = (s: number, t: number): XZ => [at[0] + n[1] * s + n[0] * t, at[1] - n[0] * s + n[1] * t];
  const S = o.poly[0].map(st), s0 = Math.min(...S.map((q) => q[0])), s1 = Math.max(...S.map((q) => q[0])), t1 = Math.max(...S.map((q) => q[1]));
  const alike = p.rooms.filter((r) => r.kind === o.kind).length, back = o.kind === 'storage' || o.kind === 'mechanical';
  const whole = o.area <= 45 && !o.src.number;
  if (whole && !back) {
    const swap = storeroom(p, o);
    const ed = swap && fold(f, p, F, [o.poly], null, swap);
    if (ed) yield ed;
  }
  const half = clamp(x.door.w / 2 + 0.8, 1.8, 2.6);
  const a = -half - s0 < 2.4 ? s0 - 0.5 : -half, b = s1 - half < 2.4 ? s1 + 0.5 : half;
  for (const deep of [DEEP, DEEP - 1]) {
    const end = t1 - deep < 2.4 ? t1 + 0.5 : deep;
    if (end - depth < 1) continue;
    const { inside, outside } = split(o.poly, [rPoly(rectOf([pt(a, -1), pt(b, end)]))]);
    const keep = outside[0];
    if (!inside.length || !keep || polyArea(keep) < Math.max(WET.has(o.kind) ? 5 : 10, o.area * 0.5) || breadth(keep) < 2.2) continue;
    const ed = fold(f, p, F, [...inside, ...outside.slice(1)], keep);
    if (ed) yield ed;
  }
  if (whole && (back || (alike >= 2 && !o.src.name))) {
    const ed = fold(f, p, F, [o.poly], null);
    if (ed) yield ed;
  }
}
