
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { inPoly, inRect, inset, polyArea, rArea, rPoly, rd, rectOf, rw, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import { Plan, frameFor, type Door, type PRoom, type Wall } from '../plan.ts';

const GUESTS = new Set<Kind>(['restaurant', 'cafe', 'bar', 'dining', 'lounge', 'ballroom', 'counter', 'shop']);
const BACK = new Set<Kind>(['restroom', 'storage', 'mechanical', 'stairs']);
const STAFF = /\b(staff|employee|employees|crew|private|kitchen|chef|workers?)\b/i;
const FOREIGN = /vacant|unidentified|unconfirmed|former|rear commercial/i;
const HALL = 1.8, DOOR = 1.4;

const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const beside = (p: Plan, i: number) => p.rooms[i].doors.filter((d) => d.b >= 0).map((d) => p.rooms[across(d, i)]);
const words = (r: PRoom) => `${r.src.name ?? ''} ${r.src.use ?? ''}`;
const guest = (r: PRoom) => (GUESTS.has(r.kind) || isCirculation(r.kind)) && !r.src.unit && !FOREIGN.test(words(r));
const kitchen = (r: PRoom) => r.kind === 'kitchen_pro';

export interface Stranded { rooms: PRoom[]; via: PRoom[]; kitchens: PRoom[]; front: Set<number>;   spare: boolean }

export function stranded(p: Plan): Stranded[] {
  const out: Stranded[] = [], done = new Set<number>();
  for (const r of p.rooms) {
    if (r.kind !== 'restroom' || !r.reached || done.has(r.i) || STAFF.test(words(r))) continue;
    const via = new Set([r.i]), ks = new Set<number>();
    let free = false;
    for (const i of via) for (const o of beside(p, i)) {
      if (kitchen(o)) ks.add(o.i);
      else if (BACK.has(o.kind)) via.add(o.i);
      else free = true;
    }
    for (const i of via) done.add(i);
    if (free || !ks.size) continue;
    for (const i of ks) for (const o of beside(p, i)) if (kitchen(o)) ks.add(o.i);
    const front = new Set<number>();
    for (const i of ks) for (const o of beside(p, i)) {
      if (guest(o)) front.add(o.i);
      else if (o.kind === 'stairs' || o.kind === 'storage') for (const q of beside(p, o.i)) if (guest(q)) front.add(q.i);
    }
    for (const i of front) for (const o of beside(p, i)) if (guest(o) && (!o.src.tenant || !p.rooms[i].src.tenant || o.src.tenant === p.rooms[i].src.tenant)) front.add(o.i);
    if (!front.size) continue;
    const spare = [...front].some((i) => beside(p, i).some((o) => o.kind === 'restroom'));
    const rooms = [...via].map((i) => p.rooms[i]), twin = out.find((o) => o.kitchens.some((k) => ks.has(k.i)));
    if (twin) { twin.via.push(...rooms); twin.rooms.push(...rooms.filter((q) => q.kind === 'restroom')); continue; }
    out.push({ rooms: rooms.filter((q) => q.kind === 'restroom'), via: rooms, kitchens: [...ks].map((i) => p.rooms[i]), front, spare });
  }
  return out;
}

const shared = (p: Plan, a: number, ok: (i: number) => boolean) => p.walls.filter((w) => !w.gap && w.left >= 0 && w.right >= 0 && (w.left === a || w.right === a) && ok(w.left === a ? w.right : w.left));
const other = (w: Wall, a: number) => (w.left === a ? w.right : w.left);
const at = (w: Wall, t: number, off = 0): XZ => [w.a[0] + w.dx * t - w.dz * off, w.a[1] + w.dz * t + w.dx * off];
function spot(w: Wall): number | null {
  for (const f of [0.5, 0.3, 0.7, 0.2, 0.8]) {
    const t = Math.min(w.len - DOOR / 2 - 0.15, Math.max(DOOR / 2 + 0.15, w.len * f));
    if (w.len >= DOOR + 0.3 && !w.cuts.some((c) => c.t0 < t + DOOR / 2 + 0.3 && c.t1 > t - DOOR / 2 - 0.3)) return t;
  }
  return null;
}

 
function leg([x, z]: XZ, dx: number, dz: number, len: number): Rect {
  const h = HALL / 2;
  return dx ? { x0: Math.min(x, x + dx * len), x1: Math.max(x, x + dx * len), z0: z - h, z1: z + h } : { x0: x - h, x1: x + h, z0: Math.min(z, z + dz * len), z1: Math.max(z, z + dz * len) };
}
const square = (w: Wall) => Math.abs(w.dx) < 0.02 || Math.abs(w.dz) < 0.02;
const inward = (w: Wall, i: number): XZ => { const s = w.left === i ? 1 : -1; return [Math.round(-w.dz * s), Math.round(w.dx * s)]; };
function depth(poly: Polygon, [x, z]: XZ, dx: number, dz: number) {
  let best = Infinity;
  for (const g of poly) for (let i = 0; i < g.length; i++) {
    const a = g[i], b = g[(i + 1) % g.length], ax = dx ? 0 : 1, o = 1 - ax, c = dx ? z : x, s = dx ? x : z, d = dx || dz;
    if ((a[o] > c) === (b[o] > c)) continue;
    const t = (a[ax] + ((b[ax] - a[ax]) * (c - a[o])) / (b[o] - a[o]) - s) * d;
    if (t > 0.05 && t < best) best = t;
  }
  return best;
}
function within(poly: Polygon, r: Rect) {
  const q = inset(r, 0.12);
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) if (!inPoly(poly, q.x0 + (rw(q) * i) / 8, q.z0 + (rd(q) * j) / 8)) return false;
  return true;
}

interface Hall { legs: Rect[]; area: number; cost: number; from: number; to: number; a: XZ; b: XZ; served: { r: PRoom; at: XZ }[] }

function split(poly: Polygon, legs: Rect[]): { hall: Polygon; rest: Polygon } | null {
  const P = new Partition(poly, legs.flatMap((r) => [r.x0, r.x1]), legs.flatMap((r) => [r.z0, r.z1]));
  const label = P.pieces.map((q) => (legs.some((r) => inRect(r, q.cx, q.cz)) ? 1 : 0));
  const seen = new Set<number>(), parts: number[][] = [];
  P.pieces.forEach((_, i) => {
    if (label[i] || seen.has(i)) return;
    const part = [i]; seen.add(i);
    for (const k of part) for (const n of P.pieces[k].nb) if (!label[n.p] && !seen.has(n.p)) { seen.add(n.p); part.push(n.p); }
    parts.push(part);
  });
  const size = (l: number[]) => l.reduce((s, k) => s + P.pieces[k].area, 0);
  parts.sort((m, n) => size(n) - size(m));
  for (const part of parts.slice(1)) { if (size(part) > 3) return null; for (const k of part) label[k] = 1; }
  const m = P.merge(label), hall = m.get(1), rest = m.get(0);
  return hall?.length === 1 && rest?.length === 1 ? { hall: hall[0], rest: rest[0] } : null;
}

function findHall(p: Plan, K: PRoom, S: Stranded): (Hall & { hall: Polygon; rest: Polygon }) | null {
  const mine = new Set(S.rooms.map((r) => r.i));
  const starts = shared(p, K.i, (i) => mine.has(i)).filter((w) => square(w) && w.len >= HALL - 0.3);
  const ends = shared(p, K.i, (i) => S.front.has(i)).filter((w) => square(w) && w.len >= HALL);
  const keep = [...K.doors.filter((d) => d.kind === 'exit').map((d) => d.at), ...p.links.filter((l) => l.room === K.i).map((l) => l.at)];
  const found: Hall[] = [];
  const offer = (legs: Rect[], from: number, to: number, a: XZ, b: XZ) => {
    const area = legs.reduce((s, r) => s + rArea(r), 0) - (legs.length - 1) * HALL * HALL;
    if (area > K.area * 0.4 || !legs.every((r) => within(K.poly, r)) || keep.some(([x, z]) => legs.some((r) => inRect(r, x, z, 1.2)))) return;
    let hug = 0;
    for (const r of legs) for (const [x, z] of [[r.x0 - 0.4, (r.z0 + r.z1) / 2], [r.x1 + 0.4, (r.z0 + r.z1) / 2], [(r.x0 + r.x1) / 2, r.z0 - 0.4], [(r.x0 + r.x1) / 2, r.z1 + 0.4]]) if (!inPoly(K.poly, x, z)) hug++;
    const served: Hall['served'] = [];
    for (const r of S.rooms) {
      if (r.i === from) { served.push({ r, at: a }); continue; }
      for (const w of shared(p, K.i, (i) => i === r.i)) {
        const [nx, nz] = inward(w, K.i);
        for (let t = 0.8; t <= w.len - 0.8; t += 0.2) if ([-0.6, 0.6].every((o) => legs.some((l) => inRect(l, ...at(w, t + o, 0)))) && legs.some((l) => inRect(l, at(w, t)[0] + nx * 0.5, at(w, t)[1] + nz * 0.5))) { served.push({ r, at: at(w, t) }); break; }
        if (served.some((s) => s.r === r)) break;
      }
    }
    const front = p.rooms[to].kind === 'counter' ? 6 : 0;
    found.push({ legs, area, from, to, a, b, served, cost: area + (legs.length - 1) * 8 - hug * 3 + front + (S.rooms.length - served.length) * 60 });
  };
  const endAt = (q: XZ) => ends.find((w) => { const t = (q[0] - w.a[0]) * w.dx + (q[1] - w.a[1]) * w.dz, d = Math.abs(-(q[0] - w.a[0]) * w.dz + (q[1] - w.a[1]) * w.dx); return d < 0.2 && t > 0.7 && t < w.len - 0.7; });
  for (const w of starts) {
    const [dx, dz] = inward(w, K.i), from = other(w, K.i), h = Math.min(HALL, w.len) / 2;
    const offs = w.len <= HALL + 0.1 ? [w.len / 2] : [h, w.len - h, w.len / 2];
    const sides = [...new Set(K.poly[0].map((v) => v[dx ? 1 : 0]))].flatMap((v) => [v + HALL / 2, v - HALL / 2]);
    const heads = offs.map((t) => at(w, t));
    for (const v of sides) {
      const a: XZ = dx ? [w.a[0], v] : [v, w.a[1]], t = (a[0] - w.a[0]) * w.dx + (a[1] - w.a[1]) * w.dz;
      if (t > 0.6 && t < w.len - 0.6 && !heads.some((q) => Math.hypot(q[0] - a[0], q[1] - a[1]) < 0.05)) heads.push(a);
    }
    for (const a of heads) {
      const len = depth(K.poly, a, dx, dz);
      if (!Number.isFinite(len)) continue;
      const b: XZ = [a[0] + dx * len, a[1] + dz * len], e = endAt(b);
      if (e) offer([leg(a, dx, dz, len)], from, other(e, K.i), a, b);
      for (const f of ends) {
        const [fx, fz] = inward(f, K.i);
        if (!!fx === !!dx) continue;
        for (const u of [HALL / 2, f.len - HALL / 2, f.len / 2]) {
          const g = at(f, u), run = (g[0] - a[0]) * dx + (g[1] - a[1]) * dz;
          if (run < HALL / 2 - 0.01 || run > len - HALL / 2 + 0.01) continue;
          const m: XZ = [a[0] + dx * run, a[1] + dz * run], far = (g[0] - m[0]) * -fx + (g[1] - m[1]) * -fz;
          if (far < HALL) continue;
          offer([leg(a, dx, dz, run + HALL / 2), leg([m[0] + fx * HALL / 2, m[1] + fz * HALL / 2], -fx, -fz, far + HALL / 2)], from, other(f, K.i), a, g);
        }
      }
    }
  }
  found.sort((m, n) => m.cost - n.cost);
  for (const H of found.slice(0, 12)) {
    const cut = split(K.poly, H.legs);
    if (cut) return { ...H, ...cut };
  }
  return null;
}

 
function unite(list: Polygon[]): Polygon | null {
  if (list.length === 1) return list[0];
  const pts = list.flat(2), P = new Partition(rPoly(rectOf(pts)), pts.map((q) => q[0]), pts.map((q) => q[1]));
  const m = P.merge(P.pieces.map((q) => (list.some((g) => inPoly(g, q.cx, q.cz)) ? 0 : -1))).get(0);
  return m?.length === 1 && m[0].length === 1 ? m[0] : null;
}
interface Move { rest: Polygon; cells: { r: PRoom; poly: Polygon; at: XZ }[]; to: number; rects: Rect[] }
function moveUp(p: Plan, K: PRoom, S: Stranded): Move | null {
  if (K.poly.length > 1 || S.rooms.length > 2 || S.rooms.some((r) => r.poly.length > 1 || r.doors.some((d) => d.kind === 'exit'))) return null;
  const whole = unite([K.poly, ...S.rooms.map((r) => r.poly)]);
  if (!whole) return null;
  const n = S.rooms.length, want = Math.min(14, Math.max(7, S.rooms.reduce((s, r) => s + r.area, 0) / n));
  const keep = [...K.doors.filter((d) => d.kind === 'exit').map((d) => d.at), ...p.links.filter((l) => l.room === K.i).map((l) => l.at)];
  let best: (Move & { cost: number }) | null = null;
  for (const w of shared(p, K.i, (i) => S.front.has(i))) {
    if (!square(w)) continue;
    const [dx, dz] = inward(w, K.i), wide = n > 1 ? 2.6 : 3.2, deep = Math.max(2.6, Math.round((want / wide) * 4) / 4), span = wide * n;
    if (w.len < span + 3) continue;
    for (const t0 of [0, w.len - span]) {
      const cell = (k: number): Rect => { const a = at(w, t0 + k * wide), b = at(w, t0 + (k + 1) * wide); return rectOf([a, [b[0] + dx * deep, b[1] + dz * deep]]); };
      const rects = S.rooms.map((_, k) => cell(k));
      if (!rects.every((r) => within(K.poly, r)) || keep.some(([x, z]) => rects.some((r) => inRect(r, x, z, 1.5)))) continue;
      const edge = at(w, t0 ? w.len + 0.3 : -0.3);
      if (inPoly(whole, edge[0] + dx, edge[1] + dz)) continue;
      const cost = (p.rooms[other(w, K.i)].kind === 'counter' ? 10 : 0) + K.doors.filter((d) => rects.some((r) => inRect(r, d.at[0], d.at[1], 1))).length;
      if (best && cost >= best.cost) continue;
      const cut = split(whole, rects);
      if (!cut) continue;
      best = { cost, rest: cut.rest, rects, to: other(w, K.i), cells: S.rooms.map((r, k) => ({ r, poly: rPoly(rects[k]), at: at(w, t0 + (k + 0.5) * wide) })) };
    }
  }
  return best;
}

const opening = (F: Frame2, q: XZ, a: string, b: string, kind: 'door' | 'open' = 'door', width = DOOR): InteriorOpening => ({ at: F.toWorld(q[0], q[1]), yaw: 0, width, kind, between: [a, b] });

function kitchenDoor(p: Plan, K: PRoom, S: Stranded, taken: Rect[], rest: Polygon, hit: (d: Door) => boolean): [XZ, string] | null {
  if (K.doors.some((d) => d.b >= 0 && S.front.has(across(d, K.i)) && !hit(d))) return null;
  for (const w of shared(p, K.i, (o) => S.front.has(o)).sort((m, n) => n.len - m.len)) {
    let best: XZ | null = null, bs = Infinity;
    for (let t = 1; t <= w.len - 1; t += 0.25) {
      const q = at(w, t), [nx, nz] = inward(w, K.i);
      if (taken.some((r) => inRect(r, q[0], q[1], 1.4)) || !inPoly(rest, q[0] + nx, q[1] + nz)) continue;
      if (Math.abs(t - w.len / 2) < bs) { bs = Math.abs(t - w.len / 2); best = q; }
    }
    if (best) return [best, p.rooms[other(w, K.i)].src.id];
  }
  return null;
}

function repair(L: InteriorLayout, i: number, b: Building, ents: Entrance[], skip: Set<string>): InteriorFloor | null {
  const f = L.floors[i], F = frameFor(f, b.polygon), p = new Plan(L, i, b, F, ents, false);
  for (const S of stranded(p)) {
    const key = S.rooms[0].src.id;
    if (skip.has(key)) continue;
    skip.add(key);
    if ([...S.rooms, ...S.kitchens].some((r) => r.src.furniture?.length || r.src.space || r.src.home)) continue;
    const via = new Set(S.via.map((r) => r.i)), ks = new Set(S.kitchens.map((r) => r.i));
    const gone = p.doors.filter((d) => d.b >= 0 && ((via.has(d.a) && ks.has(d.b)) || (via.has(d.b) && ks.has(d.a))));
    const near = (o: InteriorOpening, d: Door, m: number) => { const q = F.toLocal(o.at[0], o.at[1]); return Math.hypot(q[0] - d.at[0], q[1] - d.at[1]) < m; };
    const inside = (o: InteriorOpening) => !!o?.at && o.kind !== 'exit' && o.kind !== 'window';
    let openings = (f.openings ?? []).filter((o) => !inside(o) || !gone.some((d) => near(o, d, 1.2)));
    const pin = (moved: (d: Door) => boolean) => {
      for (const d of p.doors) if (d.b >= 0 && !gone.includes(d) && !moved(d) && !openings.some((o) => inside(o) && near(o, d, 1.2))) openings.push(opening(F, d.at, p.rooms[d.a].src.id, p.rooms[d.b].src.id, d.kind === 'open' ? 'open' : 'door', d.w));
    };
    const rank = (w: Wall, a: number) => Math.min(w.len, 6) - (p.rooms[other(w, a)].kind === 'counter' ? 10 : 0);
    const direct = S.via.filter((r) => r.kind === 'restroom').flatMap((r) => shared(p, r.i, (o) => S.front.has(o)).map((w) => ({ r, w, t: spot(w) }))).filter((c) => c.t !== null).sort((m, n) => rank(n.w, n.r.i) - rank(m.w, m.r.i))[0];
    let next: InteriorFloor | null = null;
    if (direct) {
      pin(() => false);
      openings.push(opening(F, at(direct.w, direct.t!), direct.r.src.id, p.rooms[other(direct.w, direct.r.i)].src.id));
      next = { ...f, openings };
    } else if (!S.spare) for (const K of S.kitchens) {
      const H = findHall(p, K, S);
      if (!H || H.legs.length > 1 || H.served.length < S.rooms.length) {
        const M = moveUp(p, K, S);
        if (M) {
          const moved = new Map(M.cells.map((c) => [c.r.src.id, c.poly])), ids = new Set(M.cells.map((c) => c.r.i));
          const hit = (d: Door) => ids.has(d.a) || ids.has(d.b) || ((d.a === K.i || d.b === K.i) && M.rects.some((r) => inRect(r, d.at[0], d.at[1], 1.3)));
          openings = openings.filter((o) => !inside(o) || !(o.between?.some((q) => moved.has(q)) || p.doors.some((d) => hit(d) && near(o, d, 1.2))));
          pin(hit);
          for (const c of M.cells) openings.push(opening(F, c.at, c.r.src.id, p.rooms[M.to].src.id));
          const k = kitchenDoor(p, K, S, M.rects, M.rest, hit);
          if (k) openings.push(opening(F, k[0], K.src.id, k[1], 'door', 1.5));
          next = { ...f, openings, rooms: f.rooms.map((r) => (r.id === K.src.id ? { ...r, polygon: F.polyToWorld(M.rest) } : moved.has(r.id) ? { ...r, polygon: F.polyToWorld(moved.get(r.id)!) } : r)) };
          break;
        }
      }
      if (!H) continue;
      const id = `${K.src.id}-hall`, kid = K.src.id, hid = p.rooms[H.to].src.id;
      const hit = (d: Door) => (d.a === K.i || d.b === K.i) && H.legs.some((r) => inRect(r, d.at[0], d.at[1], 1.3));
      openings = openings.filter((o) => !inside(o) || !p.doors.some((d) => hit(d) && near(o, d, 1.2)));
      pin(hit);
      for (const d of p.doors) if (d.b >= 0 && hit(d) && !gone.includes(d)) {
        const o = p.rooms[across(d, K.i)];
        if (!S.front.has(o.i)) openings.push(opening(F, d.at, id, o.src.id));
      }
      openings.push(opening(F, H.b, id, hid, 'open', 1.5));
      for (const s of H.served) openings.push(opening(F, s.at, id, s.r.src.id));
      const k = kitchenDoor(p, K, S, H.legs, H.rest, hit);
      if (k) openings.push(opening(F, k[0], kid, k[1], 'door', 1.5));
      const hall: InteriorRoom = { id, kind: 'corridor', name: 'Restroom hall', polygon: F.polyToWorld(H.hall) };
      if (K.src.tenant) hall.tenant = K.src.tenant;
      next = { ...f, openings, rooms: [...f.rooms.map((r) => (r.id === kid ? { ...r, polygon: F.polyToWorld(H.rest) } : r)), hall] };
      break;
    }
    if (!next) continue;
    const trial = { ...L, floors: L.floors.map((g, k) => (k === i ? next! : g)) };
    const q = new Plan(trial, i, b, frameFor(next, b.polygon), ents, false);
    const reached = new Set(q.rooms.filter((r) => r.reached).map((r) => r.src.id));
    if (p.rooms.some((r) => r.reached && !reached.has(r.src.id)) || stranded(q).some((s) => !s.spare && s.rooms.some((r) => S.rooms.some((o) => o.src.id === r.src.id))) || stranded(q).some((s) => s.rooms.some((r) => r.src.id === key))) continue;
    return next;
  }
  return null;
}

export function restroomWays(L: InteriorLayout, b: Building, ents: Entrance[]): InteriorLayout {
  if (L.provenance?.status === 'verified' || /dining_hall|greek|dorm|academic|civic/.test(L.kind ?? '') || !b.polygon?.[0]?.length) return L;
  L.floors.forEach((f, i) => {
    if (!Array.isArray(f?.rooms) || f.rooms.length > 80) return;
    const kinds = new Set(f.rooms.map((r) => normKind(r?.kind, L.kind)));
    if (!kinds.has('kitchen_pro') || !kinds.has('restroom') || f.rooms.some((r) => r.home)) return;
    if (f.rooms.reduce((s, r) => s + (r?.polygon?.[0] ? polyArea(r.polygon) : 0), 0) > 6000) return;
    const skip = new Set<string>();
    try {
      for (let n = 0; n < 4; n++) { const g = repair(L, i, b, ents, skip); if (!g) break; L.floors[i] = g; }
    } catch (err) { console.warn(`[interiors] could not reroute restrooms in ${b.id}`, err); }
  });
  return L;
}
