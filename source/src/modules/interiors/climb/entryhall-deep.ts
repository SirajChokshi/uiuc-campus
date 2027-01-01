
import type { Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorOpening, InteriorRoom } from '../api.ts';
import { rayOf } from '../gen/exitseat.ts';
import { clamp, edgeDist, inPoly, inRect, polyArea, rectOf, segDist } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Door, Exit, PRoom, Plan } from '../plan.ts';
import { along, breadth, carve, gap, join, off, seams } from './entryhall-shape.ts';

export const DEEP = 7.2;
const mm = (v: number) => Math.round(v * 1000) / 1000;
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const hall = (r: PRoom) => isCirculation(r.kind) && !r.src.unit && !r.src.home && !r.src.tenant;
const plain = (r: InteriorRoom) => !r.tenant && !r.unit && !r.home && !r.verified && !r.space && !r.furniture?.length;

export function sight(P: Plan, x: Exit) {
  const [nx, nz] = x.door.n;
  for (let d = 0.4; d < 12; d += 0.4) {
    const k = P.grid.idx(x.spot[0] + nx * d, x.spot[1] + nz * d);
    if (k < 0 || P.cellRoom[k] < 0 || P.block[k] === 1) return d;
  }
  return 12;
}

export const shallow = (P: Plan, x: Exit) => !x.land && hall(P.rooms[x.door.a]) && sight(P, x) < 4;

const spare = (r: PRoom) => !r.faces && (r.kind === 'garage' ? r.area >= 250 && !r.src.tenant && !r.src.verified && !r.src.furniture?.length && (r.src.space?.spanLevels ?? 1) <= 1 : plain(r.src) && r.kind === 'storage' && !r.src.name && !r.src.number && !r.src.use && !/stock/i.test(r.src.kind));

export function deepen(f: InteriorFloor, P: Plan, e: Entrance, x: Exit, ents: Entrance[]): string | null {
  const r = P.rooms[x.door.a], o = x.door.at, n0 = x.door.n, ray = rayOf(P.frame, e);
  if (!shallow(P, x) || !plain(r.src) || Math.max(Math.abs(n0[0]), Math.abs(n0[1])) < 0.995) return null;
  if (n0[0] * ray.n[0] + n0[1] * ray.n[1] < 0.9 || gap(o, ray.at) > 2.5) return null;
  const ax = Math.abs(n0[0]) > 0.5 ? 0 : 1, dir = Math.sign(n0[ax]), n: XZ = ax ? [0, dir] : [dir, 0];
  const pt = (s: number, t: number): XZ => (ax ? [o[0] + s, o[1] + dir * t] : [o[0] + dir * t, o[1] + s]);
  const S = (p: XZ) => p[1 - ax] - o[1 - ax], T = (p: XZ) => dir * (p[ax] - o[ax]);
  const at = (s: number, t: number): PRoom | undefined => P.rooms[P.roomAt(...pt(s, t))];
  let t0 = 0.2;
  while (t0 < 8 && at(0, t0) === r) t0 += 0.1;
  const q = at(0, t0 + 0.4);
  if (!q || q === r || t0 > 4.5) return null;
  const wall = r.walls.find((w) => (w.left === q.i || w.right === q.i) && segDist(...pt(0, t0), w.a, w.b).d < 0.5);
  if (!wall || wall.gap) return null;
  t0 = T(wall.a);

  const F = P.frame;
  const world = (p: XZ): XZ => { const w = F.toWorld(p[0], p[1]); return [mm(w[0]), mm(w[1])]; };
  const loc = (p: XZ) => F.toLocal(p[0], p[1]), poly = (p: Polygon) => p.map((g) => g.map(world));
  const yaw = (v: XZ) => mm(yawFromDir(v[0], v[1]) + F.angle);
  const pair = (op: InteriorOpening, a: string, b: string) => !!op.between?.includes(a) && op.between.includes(b);
  const door = (a: string, b: string, p: XZ, v: XZ, width: number, kind: 'door' | 'open' = 'door'): InteriorOpening => ({ at: world(p), yaw: yaw(v), width: mm(width), kind, between: [a, b] });
  const stale = (op: InteriorOpening) => {
    const p = loc(op.at);
    if (gap(p, o) < 2.5) return true;
    if (gap(p, o) > 25 || ents.some((k) => k !== e && gap(k.at, op.at) <= 6)) return false;
    const old = P.exits.find((k) => k !== x && gap(k.door.at, p) < 1.5);
    if (old) return old.out === e && !old.also?.length && hall(P.rooms[old.door.a]);
    return P.rooms.some((k) => hall(k) && off(k.poly, p) < 1);
  };
  const exits = (ops: InteriorOpening[]) => [
    ...ops.filter((op) => op.kind !== 'exit' || !stale(op)),
    { at: world(o), yaw: yaw(n), width: clamp(Number(e.width) || 2, 1.8, 2.4), kind: 'exit' as const },
  ];

  if (hall(q)) {
    if (!inPoly(q.poly, ...pt(0, Math.max(t0 + 3, DEEP)))) return null;
    const ops = f.openings.filter((op) => !pair(op, r.src.id, q.src.id));
    f.openings = exits([...ops, door(r.src.id, q.src.id, pt(0, t0), n, Math.min(wall.len, 3.6), 'open')]);
    return r.src.id;
  }
  if (!spare(q)) return null;

  const run = (d: number) => { let s = 0; while (Math.abs(s) < 12 && inPoly(q.poly, ...pt(s + d * 0.1, t0 + 0.3)) && inPoly(r.poly, ...pt(s + d * 0.1, t0 - 0.3))) s += d * 0.1; return s; };
  const edge = (v: number) => [...q.poly.flat(), ...r.poly.flat()].map(S).filter((c) => Math.abs(c - v) < 0.15).sort((m, k) => Math.abs(m - v) - Math.abs(k - v))[0] ?? v;
  const ws = [edge(run(-1)), edge(run(1))], cs = q.poly.flat().map(S), ct = q.poly.flat().map(T);
  const snap = (v: number, d: number, of: number[], lim = 1.5) => {
    let best = v, bd = lim;
    for (const c of of) { const k = (c - v) * d; if (k > -0.02 && k < bd) { bd = k; best = c; } }
    return best;
  };
  const others = P.rooms.filter((h) => h !== r && hall(h) && h.reached && edgeDist(h.poly, ...pt(0, t0)) < 14);
  const reach = (h: PRoom) => {
    const seen = new Set([r.i]);
    for (const i of seen) for (const d of P.rooms[i].doors) if (d.b >= 0 && hall(P.rooms[across(d, i)])) seen.add(across(d, i));
    return seen.has(h.i);
  };
  const apart = others.filter((h) => !reach(h));

  let best: { bay: Polygon; rest: Polygon[]; cost: number } | undefined;
  for (const wide of [5, 4.2, 6]) for (const deep of [DEEP + 0.3, DEEP + 1.5]) {
    let s0 = -wide / 2, s1 = wide / 2;
    if (s0 < ws[0]) { s0 = ws[0]; s1 = Math.max(s1, s0 + wide); }
    if (s1 > ws[1]) { s1 = ws[1]; s0 = Math.max(ws[0], Math.min(s0, s1 - wide)); }
    s0 = Math.max(ws[0], snap(s0, -1, cs)); s1 = Math.min(ws[1], snap(s1, 1, cs));
    if (s0 > -0.5 || s1 < 0.5 || s1 - s0 < 3.2) continue;
    const spans: [number, number, number][] = [[s0, s1, snap(deep, 1, ct)]];
    for (const h of apart) for (const v of h.poly[0]) {
      const s = S(v), t = T(v);
      if (t < t0 - 0.1 || t > deep + 2 || Math.abs(s) > 11) continue;
      if (t > t0 + 1.5 && t < deep + 4 && Math.abs(s) < 4) spans.push([s0, s1, t]);
    }
    for (const [a, b, t1] of spans.filter((v, j) => spans.findIndex((w) => Math.abs(w[2] - v[2]) < 0.1) === j).slice(0, 5)) {
      const box = rectOf([pt(a, t0 - 0.3), pt(b, t1)]);
      if (P.links.some((l) => inRect(box, l.at[0], l.at[1], l.room === q.i ? 1.5 : -0.1))) continue;
      const cut = carve(q.poly, [box], pt(0, t0 + 0.6), (k) => polyArea(k) >= 8 && breadth(k) >= 1.8);
      if (!cut || cut.rest.length > 1 || cut.strips.length || cut.way.length > 1) continue;
      const bay = cut.way, area = polyArea(bay);
      if (![-0.4, 0, 0.4].every((s) => inPoly(bay, ...pt(s, Math.min(t1, DEEP) - 0.3)))) continue;
      const left = cut.rest[0] ? polyArea(cut.rest[0]) : 0;
      if (q.kind === 'garage' && (left < q.area * 0.8 || area > 90)) continue;
      if (q.kind === 'storage' && (area > 60 || (left && left < q.area * 0.4))) continue;
      const met = apart.filter((h) => (seams(bay, h.poly)[0]?.len ?? 0) >= 1.6).length;
      const cost = area * 0.3 - met * 30 + Math.abs((a + b) / 2) + cut.folded;
      if (cost < (best?.cost ?? Infinity)) best = { bay, rest: cut.rest, cost };
    }
  }
  if (!best) return null;
  const { bay, rest } = best;
  const whole = r.poly.length === 1 ? join(r.poly[0], bay[0]) : null;
  const id = whole ? r.src.id : `${f.level}-bay`;
  if (!whole && f.rooms.some((k) => k.id === id)) return null;
  const host: Polygon = whole ?? bay;
  const rooms: InteriorRoom[] = [];
  for (const k of f.rooms) {
    if (k === r.src && whole) rooms.push({ ...k, polygon: poly(whole) });
    else if (k === q.src) { if (rest[0]) rooms.push({ ...k, polygon: poly(rest[0]) }); }
    else rooms.push(k);
  }
  if (!whole) {
    const add: InteriorRoom = { id, kind: r.src.kind, polygon: poly(bay) };
    if (r.src.name) add.name = r.src.name;
    for (const key of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (r.src[key]) add[key] = r.src[key];
    rooms.push(add);
  }

  const byId = new Map(P.rooms.map((k) => [k.src.id, k]));
  const ops: InteriorOpening[] = [];
  const joined = (a: string, b: string) => ops.some((op) => pair(op, a, b));
  const link = (a: string, A: Polygon, b: string, B: Polygon, want: XZ, width = 1.2, kind: 'door' | 'open' = 'door') => {
    if (joined(a, b)) return true;
    const s = seams(A, B).filter((k) => k.len >= 1.4).sort((m, k) => segDist(want[0], want[1], m.a, m.b).d - segDist(want[0], want[1], k.a, k.b).d)[0];
    if (!s) return false;
    ops.push(door(a, b, along(s, want, Math.min(width, s.len) / 2 + 0.2), s.n, Math.min(width, s.len), kind));
    return true;
  };
  const mid = pt(0, (t0 + DEEP) / 2);
  for (const h of apart) {
    const s = seams(bay, h.poly)[0];
    if (s && s.len >= 1.6) ops.push(door(id, h.src.id, along(s), s.n, Math.min(s.len, 3), 'open'));
  }
  for (const op of f.openings) {
    if (op.kind === 'exit' || op.kind === 'window' || !op.between?.includes(q.src.id)) { ops.push(op); continue; }
    const other = byId.get(op.between.find((k) => k !== q.src.id)!), p = loc(op.at);
    if (!other) continue;
    if (rest[0] && off(rest[0], p) < 0.6 && off(bay, p) > 1) { ops.push(op); continue; }
    if (rest[0]) link(q.src.id, rest[0], other.src.id, other.poly, p, clamp(Number(op.width) || 1.2, 1.2, 2));
    else if (other !== r) link(id, host, other.src.id, other.poly, p);
  }
  for (const d of q.doors) {
    if (d.b < 0) continue;
    const other = P.rooms[across(d, q.i)];
    if (rest[0]) { if (!joined(q.src.id, other.src.id)) link(q.src.id, rest[0], other.src.id, other.poly, d.at); }
    else if (other !== r) link(id, host, other.src.id, other.poly, d.at);
  }
  if (rest[0] && !joined(id, q.src.id)) {
    const s = seams(bay, rest[0]).filter((k) => k.len >= 1.8).sort((m, k) => +(m.n[0] * n[0] + m.n[1] * n[1] > 0.7) - +(k.n[0] * n[0] + k.n[1] * n[1] > 0.7))[0];
    if (s) ops.push(door(id, q.src.id, along(s, mid, 1.2), s.n, 1.2));
  }
  if (!whole && r.kind !== 'corridor' && r.kind !== 'lobby') link(r.src.id, r.poly, id, bay, pt(0, t0), 4, 'open');
  f.rooms = rooms; f.openings = exits(ops);
  return r.src.id;
}
