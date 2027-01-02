import type { Interior, Polygon, XZ } from '../../../core/data.ts';
import { boundsOf, wrapAngle, yawForward } from '../../../core/geo.ts';
import type { HomeSpot } from '../../homes/api.ts';
import { boardAt, homeStops, stopsFrom } from '../../homes/int-homes/elevator/stops.ts';
import { dist, isXZ } from '../util.ts';
import { settleLabel, type Built } from './hero.ts';
import { across, addWay, pruneWindows, quad, around, blank, Grid, makeRoom, nearPoly, union, type FloorPlan, type Storey } from './plan.ts';
import { fin, list, num, obj, str } from './solid.ts';
import { strip, trace, type Geometry, type Seed, type Solid, type Zone } from './trace.ts';
import { nameWays } from './ways.ts';

type P3 = [number, number, number];
function point(v: unknown): P3 | null {
  if (Array.isArray(v)) return v.length === 3 && v.every(fin) ? [v[0], v[1], v[2]] : v.length === 2 && v.every(fin) ? [v[0], 0, v[1]] : null;
  const o = obj(v);
  if (fin(o.x) && fin(o.z)) return [o.x, num(o.y, 0), o.z];
  for (const k of ['at', 'pos', 'position', 'center', 'stand', 'use', 'point']) if (o[k] !== undefined) { const p = point(o[k]); if (p) return p; }
  return null;
}

const ACTS: Record<string, [string, string, string]> = {
  sleep: ['Bed', 'moon', '#7fa8e8'], wardrobe: ['Wardrobe', 'hanger', '#c39be0'], desk: ['Desk', 'desk', '#d9b36c'],
  travel: ['Travel board', 'bolt', '#e8a56b'], cook: ['Stove', 'food', '#e08a4f'], fridge: ['Fridge', 'cup', '#e08a4f'],
  coffee: ['Coffee', 'cup', '#c9956b'], tv: ['TV', 'screen', '#7fb3c8'], music: ['Music', 'music', '#d98cc0'], workout: ['Workout', 'trophy', '#e3a64a'],
};
function amenities(p: FloorPlan, spots: HomeSpot[], me: XZ, keep: (s: HomeSpot) => boolean) {
  const here = spots.filter(keep).sort((a, b) => dist([a.x, a.z], me) - dist([b.x, b.z], me));
  for (const act of Object.keys(ACTS)) {
    const s = here.find((q) => q.kind === act), [name, icon, color] = ACTS[act];
    if (!s) continue;
    const at: XZ = [s.x, s.z];
    if (color === '#e08a4f' && p.spots.some((q) => q.color === color)) continue;
    if (p.ways.some((w) => dist(w.at, at) < 1)) continue;
    p.spots.push({ at, name, icon, color, detail: s.label });
  }
}

const ROLE: Record<string, Solid['role']> = { wall: 'wall', solid: 'wall', column: 'wall', pillar: 'wall', furniture: 'furniture', counter: 'furniture', rail: 'furniture', railing: 'furniture', floor: 'floor', ceiling: 'none', hedge: 'none', camera: 'none', roof: 'none' };

export interface HomeSource {
  meta: unknown; layout: Interior;
  geometry: () => Geometry;
  spots: () => HomeSpot[];
  atHome?: boolean;
  name: (level: number) => string;
}

export const usableEstate = (meta: unknown) => { const x = obj(meta); return !!point(obj(x.placement).position) && list(x.floors).length > 0; };

export function estateSource(src: HomeSource): Built {
  const x = obj(src.meta), pl = obj(x.placement), [ox, oy, oz] = point(pl.position)!, yaw = num(pl.yaw, 0), cs = Math.cos(yaw), sn = Math.sin(yaw);
  const W = (u: number, v: number): XZ => [ox + u * cs + v * sn, oz - u * sn + v * cs];
  const at = (v: unknown): P3 | null => { const o = obj(v), l = point(o.local); if (l) { const [a, b] = W(l[0], l[2]); return [a, l[1] + oy, b]; } return point(o.position); };
  const turn = (v: unknown) => { const o = obj(v); return fin(obj(o.local).yaw) ? o.local.yaw + yaw : num(o.yaw, 0); };
  const floors = list(x.floors).map((f) => ({ level: num(f.level, 0), y: oy + num(f.y, 0), h: num(f.height, 3) })).sort((a, b) => a.y - b.y);
  const under = (y: number) => floors.findLast((f) => y > f.y - 0.5) ?? floors[0];
  const d = obj(x.door), main = at(d), inside = at(d.inside), outside = at(d.outside), spawn = at(x.spawn), unit = at(x.unitDoor);
  const xz = (p: P3): XZ => [p[0], p[2]];
  const doors: { at: XZ; y: number; yaw: number; name: string; main: boolean; width: number; land: XZ; street?: XZ }[] = [];
  if (main) doors.push({ at: xz(main), y: main[1], yaw: turn(d), name: str(d.name), main: true, width: num(obj(d.portal).width, num(d.width, 1.4)), land: inside ? xz(inside) : xz(main), street: outside ? xz(outside) : undefined });
  for (const e of list(x.entrances)) {
    if (e.main === true || e.kind === 'closed' || !isXZ(e.at) || !main) continue;
    const t = num(e.yaw, 0), [fx, fz] = yawForward(t);
    doors.push({ at: [e.at[0], e.at[1]], y: num(e.y, main[1]), yaw: t, name: str(e.name), main: false, width: num(e.width, 1.2), land: [e.at[0] - fx, e.at[1] - fz] });
  }
  const mine = new Set(list(x.rooms).filter((r) => r.inHome === true).map((r) => str(r.id)));
  const homeLevel = spawn ? num(obj(x.spawn).level, under(spawn[1]).level) : NaN;
  const stairs = list(x.stairs).filter((s) => Array.isArray(s.rect) && s.rect.length >= 4 && isXZ(s.start)).map((s) => {
    const [a, b, c, e] = s.rect as number[], end = isXZ(s.end) ? s.end : s.start, t = num(s.yaw, 0) + yaw, [fx, fz] = yawForward(t);
    const path = (Array.isArray(s.path) ? s.path : []).map(point).filter((q: P3 | null): q is P3 => !!q).map((q: P3) => W(q[0], q[2]));
    const A = W(s.start[0], s.start[1]), B = W(end[0], end[1]);
    const past = (p: XZ, q: XZ): XZ => { const l = dist(p, q) || 1; return [p[0] + ((p[0] - q[0]) / l) * 0.5, p[1] + ((p[1] - q[1]) / l) * 0.5]; };
    const own = path.length > 1;
    return { from: num(s.from, 0), to: num(s.to, 0), yaw: t, mid: W((a + c) / 2, (b + e) / 2), poly: [[W(a, b), W(c, b), W(c, e), W(a, e)]] as Polygon,
      foot: own ? past(path[0], path[1]) : ([A[0] - fx * 0.5, A[1] - fz * 0.5] as XZ), head: own ? past(path[path.length - 1], path[path.length - 2]) : ([B[0] - fx * 0.5, B[1] - fz * 0.5] as XZ) };
  });
  const lifts = homeStops(x);
  const floorOf = (l: number) => (src.layout.floors ?? []).find((f) => f?.level === l);
  const storeys: Storey[] = floors.map((f) => ({ level: f.level, name: src.name(f.level), y: f.y, exit: doors.some((q) => under(q.y) === f), rooms: (floorOf(f.level)?.rooms ?? []).map((r) => r.polygon) }));

  const roles = new Map<string, Solid['role']>(), key = (a: number, b: number, c: number) => `${Math.round(a * 20)},${Math.round(b * 20)},${Math.round(c * 20)}`;
  const col = obj(x.collision);
  for (const grp of [obj(col.outside), ...list(col.floors)]) for (const b of list(grp.boxes)) {
    const c = point(b.center), r = ROLE[str(b.kind)];
    if (c && r) { const [a, e] = W(c[0], c[2]); roles.set(key(a, c[1] + oy, e), r); }
  }
  let geo: Geometry | undefined;
  const geometry = () => (geo ??= (() => { const G = src.geometry(); for (const b of G.boxes) b.role = roles.get(key(b.x, b.y, b.z)); return G; })());

  function plan(level: number, me?: Seed): FloorPlan | null {
    const i = floors.findIndex((f) => f.level === level), f = floors[i];
    if (!f) return null;
    const { y } = f, p = blank(level, src.name(level), y), zones: Zone[] = [], seeds: Seed[] = me ? [me] : [], extra: Polygon[] = [];
    for (const r of floorOf(level)?.rooms ?? []) {
      const room = makeRoom({ ...r, tenant: undefined }, r.kind);
      if (mine.has(r.id)) { room.use = 'home'; room.listed = !!room.name && room.area > 6; delete room.num; }
      p.rooms.push(room);
      zones.push({ poly: r.polygon, y, lo: y - 0.3, hi: y + 0.3 });
      seeds.push({ at: room.at, y });
    }
    for (const q of doors) if (under(q.y) === f) {
      seeds.push({ at: q.land, y }); extra.push(strip(q.land, q.at, q.width / 2, 0.2));
      addWay(p.ways, { kind: 'exit', at: q.at, land: q.land, name: 'Exit', said: q.name, main: q.main, yaw: q.yaw, street: q.street });
    }
    for (const s of stairs) {
      if (s.from !== level && s.to !== level) continue;
      const up = s.from === level, land = up ? s.foot : s.head;
      seeds.push({ at: land, y }); extra.push(s.poly);
      if (!p.flights.some((q) => dist(q.poly[0][0], s.poly[0][0]) < 0.3)) p.flights.push({ poly: s.poly, yaw: s.yaw });
      addWay(p.ways, { kind: 'stairs', at: s.mid, land, name: 'Stairs', up, down: !up, to: [up ? s.to : s.from] });
    }
    for (const s of lifts) {
      if (s.level !== level) continue;
      const land = W(...boardAt(s)), to = stopsFrom(lifts, s);
      seeds.push({ at: land, y });
      addWay(p.ways, { kind: 'elevator', at: s.cab ? land : W(...s.at), land, name: 'Elevator', up: to.some((l) => l > level), down: to.some((l) => l < level), to, stops: true });
    }
    if (level === homeLevel && spawn) seeds.push({ at: xz(spawn), y });
    const rise = floors[i + 1] ? Math.min(1.3, (floors[i + 1].y - y) / 2) : 0.6;
    const got = trace(geometry(), { y, lo: y - 0.6, hi: y + rise, zones, seeds, extra, spill: 0.4, yaw, maxCells: 200000 });
    if (got) { p.trace = got.trace; p.grid = got.trace.grid; p.walls = got.walls; p.bounds = got.bounds; }
    else {
      for (const r of p.rooms) for (const ring of r.poly) for (let k = 0; k < ring.length; k++) p.walls.push(...ring[k], ...ring[(k + 1) % ring.length]);
      p.bounds = union([...p.rooms.map((r) => r.box), ...p.ways.map((w) => around(w.at, 1))]);
    }
    p.rooms.forEach((r, n) => settleLabel(p, r, n));
    for (const w of list(x.windows)) {
      const c = num(w.level, 0) === level ? at(w) : null;
      if (c) across(p.windows, xz(c), num(w.yaw, 0) + yaw, num(w.width, 1.2));
    }
    pruneWindows(p);
    nameWays(p, { titles: src.layout.name ? [src.layout.name] : [] });
    spotsHere(p);
    return p;
  }
  const spotsHere = (p: FloorPlan) => {
    const own = p.rooms.filter((r) => r.use === 'home'), f = floors.find((q) => q.level === p.level);
    p.ways = p.ways.filter((w) => w.kind !== 'home');
    const sum = (l: typeof own) => l.reduce((a, r) => a + r.area, 0);
    if (p.level === homeLevel && spawn && f && !src.atHome && sum(own) <= 0.6 * sum(p.rooms)) {
      const door: XZ = unit && Math.abs(unit[1] - f.y) < 1 ? xz(unit) : xz(spawn);
      addWay(p.ways, { kind: 'home', at: door, land: door, name: 'My place' });
    }
    p.spots = [];
    amenities(p, src.spots(), spawn ? xz(spawn) : [0, 0], (s) => under(s.y) === f && own.some((r) => nearPoly(r.poly, r.box, s.x, s.z, 0.6)));
  };
  return { storeys, plan, underground: () => false, joined: [], refresh: spotsHere };
}

export function unitPlan(G: Geometry, level: number, name: string, y: number, me: XZ, spots: HomeSpot[]): FloorPlan | null {
  const slab = G.boxes.filter((b) => Math.abs(b.y + b.h / 2 - y) < 0.4 && b.w > 1.5 && b.d > 1.5).sort((a, b) => b.w * b.d - a.w * a.d)[0];
  if (!slab) return null;
  const floorY = slab.y + slab.h / 2, g = new Grid([slab.x, slab.z], slab.yaw, 1, 1, 1);
  const hw = slab.w / 2 - 0.3, hd = slab.d / 2 - 0.3, poly: Polygon = [[g.world(-hw, -hd), g.world(hw, -hd), g.world(hw, hd), g.world(-hw, hd)]];
  const door = spots.find((s) => s.kind === 'door'), du = door ? g.u(door.x, door.z) : 0, boxes: Solid[] = [];
  for (const b of G.boxes) {
    const thin = Math.min(b.w, b.d);
    b.role = b === slab ? 'floor' : b.y - b.h / 2 > floorY + 2 ? 'none' : b.h > 2.2 && (thin < 0.4 || (thin < 0.5 && Math.max(b.w, b.d) > 2.5)) ? 'wall' : 'furniture';
    const u = g.u(b.x, b.z), v = g.v(b.x, b.z);
    if (door && b.role === 'wall' && b.w > b.d && v > hd && Math.abs(u - du) < b.w / 2) {
      for (const [s, e] of [[u - b.w / 2, du - 0.5], [du + 0.5, u + b.w / 2]]) if (e - s > 0.05) { const [x, z] = g.world((s + e) / 2, v); boxes.push({ ...b, x, z, w: e - s }); }
    } else boxes.push(b);
  }
  const got = trace({ v: [], i: [], boxes }, { y: floorY, lo: floorY - 0.5, hi: floorY + 0.5, zones: [{ poly, y: floorY, lo: floorY - 0.3, hi: floorY + 0.3 }], seeds: [{ at: me, y: floorY }], spill: 0, yaw: slab.yaw });
  if (!got) return null;
  const p = blank(level, name, floorY), room = makeRoom({ id: 'unit', kind: 'living', polygon: poly });
  room.use = 'home'; room.name = ''; room.listed = false;
  p.rooms.push(room); p.grid = got.trace.grid; p.bounds = boundsOf(poly[0]);
  const wall = (a: XZ, b: XZ) => p.outer.push(a[0], a[1], b[0], b[1]), [c0, c1, c2, c3] = poly[0];
  wall(c3, c0); wall(c0, c1); wall(c1, c2);
  if (door) { wall(c3, g.world(du - 0.5, hd)); wall(g.world(du + 0.5, hd), c2); } else wall(c2, c3);
  for (const b of boxes) {
    const q = quad([b.x, b.z], b.w, b.d, b.yaw);
    if (b.role === 'furniture' && b.h > 0.35) p.furniture.push(q);
    if (b.role !== 'wall' || Math.abs(g.u(b.x, b.z)) > hw - 0.1 || Math.abs(g.v(b.x, b.z)) > hd - 0.1) continue;
    const mid = (i: number, j: number) => [(q[i][0] + q[j][0]) / 2, (q[i][1] + q[j][1]) / 2];
    p.walls.push(...(b.w > b.d ? [...mid(0, 3), ...mid(1, 2)] : [...mid(0, 1), ...mid(3, 2)]));
  }
  if (door) addWay(p.ways, { kind: 'exit', at: g.world(du, hd), land: [door.x, door.z], name: 'Front door', main: true, yaw: wrapAngle(slab.yaw + Math.PI) });
  amenities(p, spots, me, () => true);
  return p;
}
