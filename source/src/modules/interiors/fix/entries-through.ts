
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { isWayIn, rayOf } from '../gen/exitseat.ts';
import { fitExits } from '../gen/exitseat-fit.ts';
import { trimmable } from '../gen/overhang.ts';
import { Grid, clamp, cleanPoly, edgeDist, inPoly, inRect, maxRect, polyArea, rArea, rectOf, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Partition } from '../partition.ts';
import { Plan, entryFloor, frameFor, groundFloor, isBackstage, type Exit, type PRoom } from '../plan.ts';

const BACK = new Set<Kind>(['restroom', 'bathroom', 'storage', 'mechanical', 'kitchen', 'kitchen_pro', 'laundry']);
const ASIDE = new Set<Kind>(['office', 'open_office', 'meeting']);
const GENERIC = /^(rest ?rooms?|bathrooms?|toilets?|storage|store ?room|stock ?room|kitchen|laundry( room)?|office|mechanical( room)?)$/i;
const DEEP = 4.5, HALF = 1.2;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));
const mm = (v: number) => Math.round(v * 1000) / 1000;
const slug = (s: string | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const plain = (r: InteriorRoom) => !r.verified && !r.unit && !r.home && !r.number && !r.furniture?.length && !r.space;
const tidy = (list: Polygon[] | undefined) => (list ?? []).map((q) => cleanPoly(q, 0.02)).filter((q): q is Polygon => !!q).sort((a, b) => polyArea(b) - polyArea(a));

function breadth(p: Polygon) {
  const box = rectOf(p[0]), g = new Grid(box, Math.max(0.2, Math.sqrt(rArea(box) / 6000)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}

function yields(r: InteriorRoom, k: Kind, e: Entrance, L: InteriorLayout) {
  if (!plain(r) || r.kind === 'void') return false;
  if (BACK.has(k)) return !r.tenant && (!r.name || GENERIC.test(r.name.trim()));
  const own = !r.tenant || slug(r.tenant) === slug(L.name);
  return !!e.main && ASIDE.has(k) && own && (!r.name || GENERIC.test(r.name.trim()) || slug(r.name) === slug(L.name));
}

function suspect(L: InteriorLayout, f: InteriorFloor, e: Entrance) {
  if (!isWayIn(e) || !Number.isFinite(e.yaw)) return false;
  const ix = Math.sin(e.yaw), iz = Math.cos(e.yaw), near = f.rooms.filter((r) => r.kind !== 'void' && off(r.polygon, e.at) < DEEP + 3);
  const at = (t: number) => near.find((q) => inPoly(q.polygon, e.at[0] + ix * t, e.at[1] + iz * t));
  let t = 0.25, b = at(t);
  while (!b && t < 2.5) b = at((t += 0.25));
  if (!b) return false;
  const k = normKind(b.kind, L.kind);
  if (!yields(b, k, e, L)) return false;
  const stop = t + DEEP + 0.3;
  let to: InteriorRoom | undefined = b;
  while (to === b && t < stop) to = at((t += 0.25));
  if (!to || to === b) return false;
  const q = normKind(to.kind, L.kind);
  return isCirculation(q) || (BACK.has(k) && !isBackstage(q));
}

interface Draft { rooms: InteriorRoom[]; openings: InteriorOpening[]; to: string }

function draft(L: InteriorLayout, P: Plan, e: Entrance, x: Exit, ents: Entrance[]): Draft | null {
  const F = P.frame, ray = rayOf(F, e);
  const ax: number = Math.abs(ray.n[0]) > 0.97 ? 0 : Math.abs(ray.n[1]) > 0.97 ? 1 : -1;
  if (ax < 0) return null;
  const sg = Math.sign(ray.n[ax]), bx: number = 1 - ax, o = ray.at;
  const pt = (s: number, t: number): XZ => { const p: XZ = [o[0], o[1]]; p[ax] += sg * t; p[bx] += s; return p; };
  const side = (v: XZ) => v[bx] - o[bx], deep = (v: XZ) => sg * (v[ax] - o[ax]);
  const room = (s: number, t: number): PRoom | undefined => P.rooms[P.roomAt(...pt(s, t))];
  const to = P.rooms[P.roomAt(...(x.land ?? x.spot))] ?? P.rooms[x.door.a], d = x.door;
  const face = d.n[ax] * sg;
  if (!x.land && face > 0.9 && Math.abs(side(d.at)) < 1.2) return null;
  if (gap(d.at, o) > 10 || isBackstage(to.kind) || to.src.unit || to.src.home || to.faces || to.area < 12 || to.kind === 'garage') return null;
  let t0 = -1;
  while (t0 < 2 && !room(0, t0)) t0 += 0.1;
  const b = room(0, t0 + 0.3);
  if (!b || b === to || !yields(b.src, b.kind, e, L) || b.poly.length > 1 || to.poly.length > 1) return null;
  if (!BACK.has(b.kind) && !isCirculation(to.kind)) return null;
  let t1 = t0 + 0.3;
  while (t1 < t0 + DEEP && room(0, t1) === b) t1 += 0.1;
  if (room(0, t1 + 0.3) !== to || room(0, t1 + 1.2) !== to) return null;
  const snap = (v: number, of: number[], r = 0.2) => of.filter((c) => Math.abs(c - v) < r).sort((m, n) => Math.abs(m - v) - Math.abs(n - v))[0] ?? v;
  const front = snap(t0, b.poly[0].map(deep)), end = snap(t1, b.poly[0].map(deep));

  let s0 = -HALF, s1 = HALF;
  if (isCirculation(to.kind)) {
    const reach = (dir: number) => { let s = 0; while (Math.abs(s) < 3 && room(s + dir * 0.1, end + 0.6) === to) s += dir * 0.1; return snap(s, to.poly[0].map(side)); };
    const h0 = reach(-1), h1 = reach(1);
    if (h1 - h0 >= 1.7 && h1 - h0 <= 3.2 && h0 <= 0.3 && h1 >= -0.3 && Math.abs(h0 + h1) < 2.4) [s0, s1] = [h0, h1];
  }
  const edge = (dir: number) => { let s = 0; while (Math.abs(s) < 6 && room(s + dir * 0.1, (front + end) / 2) === b) s += dir * 0.1; return snap(s, b.poly[0].map(side)); };
  const e0 = edge(-1), e1 = edge(1);
  if (s0 - e0 < 1.6) s0 = Math.min(s0, e0 - 0.3);
  if (e1 - s1 < 1.6) s1 = Math.max(s1, e1 + 0.3);
  const cut: Rect = rectOf([pt(s0, front - 0.5), pt(s1, end + 0.3)]);
  if (P.links.some((l) => l.room === b.i && inRect(cut, l.at[0], l.at[1], 0.5))) return null;
  if (b.doors.some((q) => q.kind === 'exit' && q !== d)) return null;

  const both = new Partition([...to.poly, ...b.poly], [cut.x0, cut.x1], [cut.z0, cut.z1]);
  const inB = both.pieces.map((c) => inPoly(b.poly, c.cx, c.cz));
  const label = both.pieces.map((c, i) => (inB[i] && !inRect(cut, c.cx, c.cz) ? 0 : 1));
  const least = BACK.has(b.kind) ? 4 : 12;
  const rest = tidy(both.merge(label).get(0)).filter((q) => polyArea(q) >= least && breadth(q) >= 1.6);
  if (!rest.length && !['storage', 'mechanical'].includes(b.kind)) return null;
  if (rest.length > 2) return null;
  const keep = BACK.has(b.kind) ? rest.slice(0, 1) : rest;
  const grown = tidy(both.merge(both.pieces.map((c, i) => (label[i] === 0 && keep.some((q) => inPoly(q, c.cx, c.cz)) ? -1 : 1))).get(1));
  if (grown.length !== 1 || grown[0].length > 1) return null;
  const way = grown[0];
  if (polyArea(way) - to.area > 45) return null;

  const world = (p: XZ): XZ => { const w = F.toWorld(p[0], p[1]); return [mm(w[0]), mm(w[1])]; };
  const loc = (p: XZ) => F.toLocal(p[0], p[1]);
  const poly = (p: Polygon) => p.map((r) => r.map(world));
  const ids = keep.map((_, i) => (i ? `${b.src.id}b` : b.src.id));
  if (P.floor.rooms.some((r) => r.id === ids[1])) return null;
  const rooms = P.floor.rooms.flatMap((r): InteriorRoom[] => r === to.src ? [{ ...r, polygon: poly(way) }] : r !== b.src ? [r] : keep.map((q, i) => ({ ...r, id: ids[i], polygon: poly(q) })));
  const mid = clamp(0, Math.max(s0, e0) + 0.8, Math.max(Math.max(s0, e0) + 0.8, Math.min(s1, e1) - 0.8));
  const at = pt(mid, front), width = clamp(Math.min(d.w, Math.min(s1, e1) - Math.max(s0, e0) - 0.2), 1.3, 2.4);
  const openings: InteriorOpening[] = [];
  for (const op of P.floor.openings ?? []) {
    const p = loc(op.at);
    if (op.kind === 'exit') {
      const mine = ents.every((q) => q === e || gap(q.at, op.at) > gap(e.at, op.at));
      if (mine && (gap(p, d.at) < 4 || off(b.poly, p) < 1)) continue;
      openings.push(op); continue;
    }
    if (op.kind !== 'window' && (op.between ? op.between.includes(b.src.id) : edgeDist(b.poly, ...p) < 0.5)) {
      const i = keep.findIndex((q) => edgeDist(q, ...p) < 0.4);
      if (i < 0) continue;
      openings.push(i && op.between ? { ...op, between: op.between.map((k) => (k === b.src.id ? ids[i] : k)) } : op);
      continue;
    }
    openings.push(op);
  }
  openings.push({ at: world(at), yaw: mm(e.yaw), width: mm(width), kind: 'exit' });
  keep.forEach((q, i) => {
    if (openings.some((op) => op.between?.includes(ids[i]) && op.between.includes(to.src.id))) return;
    const door = meeting(q, way);
    if (door) openings.push({ at: world(door.at), yaw: mm(door.yaw + F.angle), width: 1.2, kind: 'door', between: [to.src.id, ids[i]] });
  });
  return { rooms, openings, to: to.src.id };
}

function meeting(a: Polygon, b: Polygon) {
  let best: { at: XZ; len: number; yaw: number } | null = null;
  const ring = a[0];
  for (let i = 0; i < ring.length; i++) {
    const u = ring[i], v = ring[(i + 1) % ring.length], len = gap(u, v), n = Math.floor(len / 0.2);
    if (n < 7) continue;
    const dx = (v[0] - u[0]) / len, dz = (v[1] - u[1]) / len;
    let run = 0;
    for (let k = 0; k <= n; k++) {
      const t = ((k + 0.5) / n) * len, x = u[0] + dx * t, z = u[1] + dz * t;
      if (k < n && (inPoly(b, x + dz * 0.3, z - dx * 0.3) || inPoly(b, x - dz * 0.3, z + dx * 0.3))) { run++; continue; }
      const l = (run / n) * len, m = ((k - run / 2) / n) * len;
      if (l >= 1.5 && l > (best?.len ?? 0)) best = { at: [u[0] + dx * m, u[1] + dz * m], len: l, yaw: yawFromDir(-dz, dx) };
      run = 0;
    }
  }
  return best;
}

export function openWaysIn(b: Building, L: InteriorLayout, ents: Entrance[], into: (p: Plan, e: Entrance) => Exit | undefined) {
  try {
    if (L.provenance?.status !== 'inferred' || !trimmable(L, b)) return;
    const f = groundFloor(L), i = L.floors.indexOf(f);
    if (!f || f.basement || f.under?.length || f.rooms.length > 120) return;
    const doors = ents.filter((e) => suspect(L, f, e) && entryFloor(L, ents, e, b.entrances) === f);
    if (!doors.length) return;
    const probe = (g: InteriorFloor) => {
      const M = { ...L, floors: L.floors.map((q) => (q === f ? g : q)) };
      fitExits(b, M, ents, false, false, () => []);
      return new Plan(M, i, b, frameFor(g, footprintOf(b)), ents, false);
    };
    const lands = (P: Plan, x: Exit | undefined) => x && (P.rooms[P.roomAt(...(x.land ?? x.spot))] ?? P.rooms[x.door.a]).src.id;
    const lost = (P: Plan) => P.rooms.filter((r) => !r.reached).length;
    let P = probe({ ...f });
    for (const e of doors.slice(0, 3)) {
      const x = into(P, e), D = x && draft(L, P, e, x, ents);
      if (!D) continue;
      const Q = probe({ ...f, rooms: D.rooms, openings: D.openings }), y = into(Q, e);
      if (!y || y.land || Q.rooms[y.door.a].src.id !== D.to || gap(Q.frame.toWorld(...y.door.at), e.at) > 2.5) continue;
      if (lost(Q) > lost(P) || Q.links.length < P.links.length) continue;
      if (ents.some((o) => o !== e && entryFloor(L, ents, o, b.entrances) === f && lands(P, into(P, o)) !== lands(Q, into(Q, o)))) continue;
      f.rooms = D.rooms; f.openings = D.openings; P = Q;
    }
  } catch (err) { console.warn(`[interiors] could not open the way into ${b.id}`, err); }
}
