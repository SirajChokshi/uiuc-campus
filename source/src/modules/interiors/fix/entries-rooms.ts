
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { isWayIn } from '../gen/exitseat.ts';
import { fitExits } from '../gen/exitseat-fit.ts';
import { trimmable } from '../gen/overhang.ts';
import { Grid, area, cleanPoly, edgeDist, inPoly, inRect, inRing, inset, maxRect, overlaps, polyArea, rArea, rCenter, rd, rectOf, rw, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Partition } from '../partition.ts';
import { Plan, entryFloor, frameFor, groundFloor, type Exit, type PRoom } from '../plan.ts';

const WORKS = /warehouse|workshop|garage|auto|storage|util|agri|farm|barn|greenhouse|industrial|parking|kiosk|stadium|arena|tower|fieldhouse/;
const BACK = new Set<Kind>(['storage', 'mechanical']);
const PRIVATE = new Set<Kind>(['apartment', 'dorm', 'bedroom']);
const SHOPS = new Set<Kind>(['shop', 'counter', 'cafe', 'restaurant', 'dining', 'bar', 'salon', 'bank', 'ballroom']);
const PLAIN = /^((one|two|three|four|five|six|\d)[- ]?(bed|bedroom|br)s? )?(apartment|flat|unit|studio)( unit)?$/i;
const DEEP = 9;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));
const mm = (v: number) => Math.round(v * 1000) / 1000;
const plain = (r: InteriorRoom) => !r.verified && !r.unit && !r.home && !r.furniture?.length && !r.space;
const loose = (r: InteriorRoom) => plain(r) && !r.tenant && !r.number && (!r.name || PLAIN.test(r.name.trim()));
const hall = (r: PRoom) => isCirculation(r.kind) && !r.src.unit && !r.src.home && !r.src.tenant;
const across = (w: { left: number; right: number }, i: number) => (w.left === i ? w.right : w.left);
const tidy = (list: Polygon[] | undefined) => (list ?? []).map((q) => cleanPoly(q, 0.02)).filter((q): q is Polygon => !!q).sort((a, b) => polyArea(b) - polyArea(a));

function split(p: Polygon, q: Rect) {
  const P = new Partition(p, [q.x0, q.x1], [q.z0, q.z1]);
  const m = P.merge(P.pieces.map((c) => (inRect(q, c.cx, c.cz) ? 1 : 0)));
  return { inside: tidy(m.get(1)), outside: tidy(m.get(0)) };
}

function without(p: Polygon, q: Rect, keep: Polygon[]) {
  const P = new Partition(p, [q.x0, q.x1], [q.z0, q.z1]);
  return tidy(P.merge(P.pieces.map((c) => (keep.some((k) => inPoly(k, c.cx, c.cz)) ? -1 : 0))).get(0));
}

function breadth(p: Polygon) {
  const box = rectOf(p[0]), g = new Grid(box, Math.max(0.2, Math.sqrt(rArea(box) / 6000)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}

function shared(a: Polygon, b: Polygon) {
  let best: { at: XZ; len: number; yaw: number } | null = null;
  const box = rectOf(b[0]);
  for (const ring of a) for (let i = 0; i < ring.length; i++) {
    const u = ring[i], v = ring[(i + 1) % ring.length], len = gap(u, v), n = Math.floor(len / 0.2);
    if (n < 3 || !overlaps(inset(rectOf([u, v]), -0.5), box)) continue;
    const dx = (v[0] - u[0]) / len, dz = (v[1] - u[1]) / len;
    let run = 0;
    for (let k = 0; k <= n; k++) {
      const t = ((k + 0.5) / n) * len, x = u[0] + dx * t, z = u[1] + dz * t;
      if (k < n && (inPoly(b, x + dz * 0.3, z - dx * 0.3) || inPoly(b, x - dz * 0.3, z + dx * 0.3))) { run++; continue; }
      const l = (run / n) * len, m = ((k - run / 2) / n) * len;
      if (l > (best?.len ?? 0)) best = { at: [u[0] + dx * m, u[1] + dz * m], len: l, yaw: yawFromDir(-dz, dx) };
      run = 0;
    }
  }
  return best;
}

class Edit {
  P: Plan; F: Frame2; rooms: InteriorRoom[]; openings: InteriorOpening[];
  stair?: { from: XZ; to: XZ };
  constructor(P: Plan) { this.P = P; this.F = P.frame; this.rooms = P.floor.rooms.slice(); this.openings = (P.floor.openings ?? []).slice(); }
  loc(p: XZ) { return this.F.toLocal(p[0], p[1]); }
  world(p: XZ): XZ { const w = this.F.toWorld(p[0], p[1]); return [mm(w[0]), mm(w[1])]; }
  poly(p: Polygon): Polygon { return p.map((r) => r.map((q) => this.world(q))); }
  put(r: InteriorRoom) { const i = this.rooms.findIndex((q) => q.id === r.id); if (i < 0) this.rooms.push(r); else this.rooms[i] = r; }
  door(a: string, b: string, at: XZ, yaw: number, width = 1.2, kind: 'door' | 'open' = 'door') { this.openings.push({ at: this.world(at), yaw: mm(yaw + this.F.angle), width: mm(width), kind, between: [a, b] }); }
  lobby(id: string, p: Polygon, like: PRoom): InteriorRoom {
    const model = (this.P.rooms.find((r) => r.kind === 'lobby' && hall(r) && r.src.finish) ?? like).src, big = polyArea(p) > 30;
    const finish = this.P.floor.rooms.some((r) => r.finish === 'lobby') ? 'lobby' : model.finish;
    return { id, name: big ? 'Lobby' : 'Foyer', kind: big ? 'lobby' : 'vestibule', polygon: this.poly(p), ...(finish ? { finish } : {}) };
  }
  open(id: string, p: Polygon) {
    for (const h of this.P.rooms) {
      if (!hall(h)) continue;
      const s = shared(p, h.poly);
      if (!s || s.len < 1.3) continue;
      this.openings = this.openings.filter((o) => !(o.between?.includes(id) && o.between.includes(h.src.id)));
      this.door(id, h.src.id, s.at, s.yaw, s.len < 5 ? s.len : 5, 'open');
    }
  }
}

function foldStranded(E: Edit, ents: Entrance[]) {
  const { P } = E;
  for (const h of P.rooms) {
    if (h.kind !== 'lobby' || !hall(h) || !plain(h.src) || h.area > 20 || h.doors.length !== 1 || !/foyer|vestibule/i.test(h.src.name ?? '') || ents.some((e) => off(h.src.polygon, e.at) < 8) || P.links.some((l) => l.room === h.i)) continue;
    const d = h.doors[0], host = d.b >= 0 ? P.rooms[d.a === h.i ? d.b : d.a] : undefined;
    if (!host || !PRIVATE.has(host.kind) || !plain(host.src) || host.poly.length > 1 || h.poly.length > 1) continue;
    const now = E.rooms.find((r) => r.id === host.src.id);
    if (!now || now !== host.src) continue;
    const ring = join(host.poly[0], h.poly[0]);
    if (!ring) continue;
    E.put({ ...now, polygon: E.poly([ring]) });
    E.rooms = E.rooms.filter((r) => r.id !== h.src.id);
    E.openings = E.openings.filter((o) => !o.between?.includes(h.src.id) && !(o.kind === 'door' && !o.between && gap(E.loc(o.at), d.at) < 1));
  }
}

function join(a: XZ[], b: XZ[]): XZ[] | null {
  const A = area(a) < 0 ? a.slice().reverse() : a, B = area(b) < 0 ? b.slice().reverse() : b;
  for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) {
    const p = A[i], q = A[(i + 1) % A.length], r = B[j], s = B[(j + 1) % B.length], len = gap(p, q);
    if (len < 0.5) continue;
    const dx = (q[0] - p[0]) / len, dz = (q[1] - p[1]) / len, t = (v: XZ) => (v[0] - p[0]) * dx + (v[1] - p[1]) * dz, side = (v: XZ) => Math.abs((v[0] - p[0]) * dz - (v[1] - p[1]) * dx);
    if (side(r) > 0.05 || side(s) > 0.05 || t(r) < t(s) || Math.min(len, t(r)) - Math.max(0, t(s)) < 0.5) continue;
    const out: XZ[] = [];
    for (let k = 1; k <= A.length; k++) out.push(A[(i + k) % A.length]);
    if (t(s) > 0.05) out.push(s);
    for (let k = 2; k <= B.length; k++) out.push(B[(j + k) % B.length]);
    if (t(r) > len - 0.05) out.push(r);
    const c = cleanPoly([out], 0.05);
    return c && Math.abs(polyArea(c) - Math.abs(area(A)) - Math.abs(area(B))) < 0.5 ? c[0] : null;
  }
  return null;
}

function frontHall(E: Edit, x: Exit): boolean {
  const { P } = E, r = P.rooms[x.door.a], src = r.src, o = x.door.at;
  if (x.land || !loose(src) || !(BACK.has(r.kind) || PRIVATE.has(r.kind)) || r.poly.length > 1) return false;
  const halls = P.rooms.filter((h) => hall(h) && h.reached && off(h.poly, o) < DEEP + 1);
  if (!halls.length || halls.some((h) => /^\d/.test(h.src.name ?? ''))) return false;
  const whole = () => {
    const h = halls.find((q) => (shared(r.poly, q.poly)?.len ?? 0) >= 1.4);
    if (!h) return false;
    E.put(E.lobby(src.id, r.poly, h));
    E.open(src.id, r.poly);
    return true;
  };
  if (BACK.has(r.kind)) return r.area <= 150 && whole();
  if (r.kind === 'apartment' && P.rooms.filter((q) => q.kind === 'apartment').length < 3) return false;
  if (r.area < 40) return whole();

  const n = x.door.n, alongX = Math.abs(n[0]) > 0.98;
  if (!alongX && Math.abs(n[1]) < 0.98) return false;
  const sg = Math.sign(alongX ? n[0] : n[1]);
  const pt = (s: number, t: number): XZ => (alongX ? [o[0] + sg * t, o[1] + s] : [o[0] + s, o[1] + sg * t]);
  const side = (v: XZ) => (alongX ? v[1] - o[1] : v[0] - o[0]), deep = (v: XZ) => sg * (alongX ? v[0] - o[0] : v[1] - o[1]);
  let hit: { h: PRoom; t: number; s: number } | undefined;
  for (let t = 0.5; t <= DEEP && !hit; t += 0.25) for (const s of [0, -0.75, 0.75, -1.5, 1.5]) {
    const q = P.rooms[P.roomAt(...pt(s, t))];
    if (q && halls.includes(q)) { hit = { h: q, t, s }; break; }
  }
  if (!hit) return false;
  const { h, t } = hit;
  const reach = (dir: number) => { let s = hit!.s; while (Math.abs(s - hit!.s) < 4 && inPoly(h.poly, ...pt(s + dir * 0.1, t + 0.4))) s += dir * 0.1; return s; };
  const edges = h.poly[0].filter((v) => Math.abs(deep(v) - t) < 1), near = (v: number, of: number[], d: number) => of.filter((c) => Math.abs(c - v) < d).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0] ?? v;
  const h0 = near(reach(-1), edges.map(side), 0.2), h1 = near(reach(1), edges.map(side), 0.2), end = near(t, edges.map(deep), 0.4);
  let s0 = hit.s - 1.3, s1 = hit.s + 1.3;
  if (h1 - h0 <= 3.6 && h1 - h0 >= 1.6) [s0, s1] = [h0, h1];
  s0 = Math.min(s0, -0.9); s1 = Math.max(s1, 0.9);
  const corners = r.poly[0].map(side);
  const snap = (v: number, dir: number) => corners.filter((c) => (c - v) * dir > -0.05 && (c - v) * dir < 1.5).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0] ?? v;
  s0 = snap(s0, -1); s1 = snap(s1, 1);
  const cut = rectOf([pt(s0, -1), pt(s1, end)]);
  const { inside, outside } = split(r.poly, cut);
  const way = inside.find((q) => off(q, pt(0, 0.6)) < 0.3);
  if (!way || (shared(way, h.poly)?.len ?? 0) < 1.3) return false;
  const rest = outside.filter((q) => polyArea(q) >= 28 && breadth(q) >= 3);
  if (!rest.length) return r.area <= 120 && whole();
  const left = rest.length < outside.length || inside.length > 1 ? without(r.poly, cut, rest) : [way];
  if (left.length !== 1) return false;
  const passage = left[0], id = `${P.floor.level}.entry`;
  if (E.rooms.some((q) => q.id === id)) return false;
  const ids = rest.map((_, i) => (i ? `${src.id}b` : src.id));
  if (rest.length > 2 || E.rooms.some((q) => q.id === ids[1])) return false;
  const parts: [string, Polygon][] = [[id, passage], ...rest.map((q, i): [string, Polygon] => [ids[i], q])];
  rest.forEach((q, i) => E.put({ ...src, id: ids[i], polygon: E.poly(q) }));
  E.put(E.lobby(id, passage, h));
  E.openings = E.openings.map((op) => {
    if (!op.between?.includes(src.id)) return op;
    const at = E.loc(op.at), to = parts.slice().sort((a, b) => edgeDist(a[1], ...at) - edgeDist(b[1], ...at))[0][0];
    return to === src.id ? op : { ...op, between: op.between.map((k) => (k === src.id ? to : k)) };
  });
  E.open(id, passage);
  rest.forEach((q, i) => {
    if (E.openings.some((op) => op.between?.includes(ids[i]) && P.rooms.some((k) => hall(k) && op.between!.includes(k.src.id)))) return;
    const ways: [string, Polygon][] = [...P.rooms.filter(hall).map((k): [string, Polygon] => [k.src.id, k.poly]), [id, passage]];
    for (const [k, poly] of ways) {
      const s = shared(q, poly);
      if (s && s.len >= 1.5) { E.door(k, ids[i], s.at, s.yaw); break; }
    }
  });
  return true;
}

const moved = new WeakMap<InteriorFloor, { from: XZ; to: XZ }>();

function tuckStair(E: Edit, x: Exit): boolean {
  const { P } = E, r = P.rooms[x.door.a], d = x.door;
  if (!SHOPS.has(r.kind) || r.poly.length < 2 || !plain(r.src) || r.area > 400) return false;
  let w: PRoom | undefined;
  for (let t = 0.3; t < 7; t += 0.25) {
    const q = P.rooms[P.roomAt(d.at[0] + d.n[0] * t, d.at[1] + d.n[1] * t)];
    if (q !== r) { w = q; break; }
  }
  if (!w || w.kind !== 'stairs' || w.src.name || !plain(w.src) || w.area > 25 || !w.walls.every((q) => across(q, w!.i) === r.i)) return false;
  const well = w, c = rCenter(w.box), hole = r.poly.findIndex((g, i) => i > 0 && inRing(g, c[0], c[1]));
  if (hole < 0 || Math.abs(Math.abs(area(r.poly[hole])) - w.area) > 2) return false;
  const l = P.links[0];
  if (P.links.length !== 1 || l.kind !== 'stairs' || !l.up || l.down || !inPoly(w.poly, ...l.at)) return false;
  const full = r.poly.filter((_, i) => i !== hole), ring = full[0];
  const doors = r.doors.filter((q) => q.a !== well.i && q.b !== well.i);
  const others = full.slice(1).map((g) => inset(rectOf(g), -1.5));
  const depth = (p: XZ) => (p[0] - d.at[0]) * d.n[0] + (p[1] - d.at[1]) * d.n[1];
  const tries: { q: Rect; at: XZ; n: XZ; cost: number }[] = [];
  const N = ring.length;
  const run = (i: number, dir: number, ax: number, sg: number, inward: number) => {
    let far = 0, jog = 0;
    for (let k = 1; k < N; k++) {
      const v = ring[i], w = ring[(i + dir * k + N) % N], t = (w[ax] - v[ax]) * sg, s = (w[1 - ax] - v[1 - ax]) * inward;
      if (Math.abs(s) > 0.8 || t < far - 0.05) break;
      far = t; jog = Math.max(jog, s);
    }
    return { far, jog };
  };
  for (let i = 0; i < N; i++) {
    const v = ring[i];
    for (const dir of [1, -1]) {
      const u = ring[(i + dir + N) % N], o = ring[(i - dir + N) % N], lu = gap(u, v), lo = gap(o, v);
      const ax = Math.abs(u[0] - v[0]) > Math.abs(u[1] - v[1]) ? 0 : 1, bx = 1 - ax;
      if (Math.abs(u[bx] - v[bx]) > lu * 0.03 || Math.abs(o[ax] - v[ax]) > lo * 0.03) continue;
      const su = Math.sign(u[ax] - v[ax]), so = Math.sign(o[bx] - v[bx]);
      const A = run(i, dir, ax, su, so), B = run(i, -dir, bx, so, su);
      const at = (s: number, t: number): XZ => { const p: XZ = [v[0], v[1]]; p[ax] += su * s; p[bx] += so * t; return p; };
      for (const [len0, wid0] of [[4.6, 3.2], [4.4, 2.2], [4.4, 1.8]]) {
        const len = len0 + B.jog, wid = wid0 + A.jog;
        if (len > A.far + 0.01 || wid > B.far + 0.01) continue;
        const q = rectOf([v, at(len, wid)]), m = rCenter(q);
        if (depth(m) < Math.max(7, depth(c)) || others.some((k) => overlaps(k, q)) || doors.some((k) => inRect(q, k.at[0], k.at[1], k.w / 2 + 0.4))) continue;
        if (![at(len - 0.1, A.jog + 0.1), at(B.jog + 0.1, wid - 0.1), at(len - 0.1, wid - 0.1), m].every((p) => inPoly(full, ...p))) continue;
        const cut = rectOf([at(-0.9, -0.9), at(len, wid)]);
        const U: XZ = ax ? [0, su] : [su, 0], O: XZ = ax ? [so, 0] : [0, so];
        for (const [door, n] of [[at(len, wid - wid0 / 2), U], [at(len - len0 / 2, wid), O]] as [XZ, XZ][]) {
          if (![0.5, 1.2, 2].every((k) => inPoly(full, door[0] + n[0] * k, door[1] + n[1] * k))) continue;
          tries.push({ q: cut, at: door, n, cost: -depth(m) + (3.2 - wid0) * 3 + (n[0] * d.n[0] + n[1] * d.n[1]) * 1.5 + (n === O ? 1 : 0) });
        }
      }
    }
  }
  tries.sort((m, n) => m.cost - n.cost);
  for (const best of tries.slice(0, 10)) {
    const { inside, outside } = split(full, best.q);
    if (inside.length !== 1 || outside.length !== 1 || polyArea(inside[0]) > 20 || breadth(outside[0]) < 3.5 || !joined(outside[0], [d.at, best.at, ...doors.map((k) => k.at)])) continue;
    E.put({ ...r.src, polygon: E.poly(outside[0]) });
    E.put({ ...w.src, polygon: E.poly(inside[0]) });
    E.openings = E.openings.filter((o) => !o.between?.includes(well.src.id) && !(o.kind === 'door' && !o.between && off(well.poly, E.loc(o.at)) < 0.5));
    E.door(r.src.id, w.src.id, best.at, yawFromDir(best.n[0], best.n[1]));
    E.stair = { from: E.world(l.at), to: E.world(rCenter(rectOf(inside[0][0]))) };
    return true;
  }
  return false;
}

function joined(p: Polygon, pts: XZ[]) {
  const g = new Grid(rectOf(p[0]), 0.25, 1), open = new Uint8Array(g.n);
  g.fill(p, (k) => { if (edgeDist(p, g.cx(k), g.cz(k)) > 0.45) open[k] = 1; });
  const near = (p0: XZ) => {
    let hit = -1, bd = 1.6;
    g.forRect({ x0: p0[0] - 1.6, z0: p0[1] - 1.6, x1: p0[0] + 1.6, z1: p0[1] + 1.6 }, (k) => { const e = gap(p0, [g.cx(k), g.cz(k)]); if (open[k] && e < bd) { bd = e; hit = k; } });
    return hit;
  };
  const cells = pts.map(near);
  if (cells.includes(-1)) return false;
  const seen = new Uint8Array(g.n), todo = [cells[0]];
  seen[cells[0]] = 1;
  for (const k of todo) for (const j of [k + 1, k - 1, k + g.w, k - g.w]) if (open[j] && !seen[j]) { seen[j] = 1; todo.push(j); }
  return cells.every((k) => seen[k]);
}

export function tuckLinks(p: Plan) {
  const m = moved.get(p.floor);
  if (!m) return;
  const from = p.frame.toLocal(...m.from), to = p.frame.toLocal(...m.to), i = p.roomAt(...to);
  const l = p.links.find((q) => gap(q.at, from) < 0.1), s = i >= 0 && p.rooms[i].reached ? p.spotNear(to[0], to[1], i, 4) : null;
  if (!l || !s) return;
  const d = p.rooms[i].doors.find((q) => q.kind !== 'exit');
  Object.assign(l, { at: to, spot: s, room: i });
  if (d) l.n = d.a === i ? [-d.n[0], -d.n[1]] : [d.n[0], d.n[1]];
}

function doubtful(f: InteriorFloor, e: Entrance, kind: (r: InteriorRoom) => Kind) {
  if (f.rooms.length > 80) return false;
  const odd = (r: InteriorRoom) => (BACK.has(kind(r)) || PRIVATE.has(kind(r))) && loose(r);
  const near = f.rooms.filter((r) => r.kind !== 'void' && off(r.polygon, e.at) < 6), cands = near.filter(odd);
  if (!cands.length) return false;
  const halls = f.rooms.filter((r) => r.kind !== 'void' && isCirculation(kind(r)) && !r.unit && off(r.polygon, e.at) < DEEP + 5);
  if (!halls.length || halls.some((r) => /^\d/.test(r.name ?? ''))) return false;
  const d = Math.min(...cands.map((q) => off(q.polygon, e.at)));
  return d === 0 || !halls.some((r) => off(r.polygon, e.at) < d - 1.5);
}

export function mendFronts(b: Building, L: InteriorLayout, ents: Entrance[], into: (p: Plan, e: Entrance) => Exit | undefined) {
  try {
    if (L.provenance?.status !== 'inferred' || !trimmable(L, b) || WORKS.test(`${b.kind} ${L.kind ?? ''}`)) return;
    const f = groundFloor(L), i = L.floors.indexOf(f), kind = (r: InteriorRoom) => normKind(r.kind, L.kind);
    if (!f || f.basement || f.under?.length) return;
    const main = ents.find((e) => e.main) ?? ents[0];
    const front = !!main && !main.kind && isWayIn(main) && doubtful(f, main, kind) && entryFloor(L, ents, main, b.entrances) === f;
    const up = f.links?.length === 1 ? f.links[0].at : undefined;
    const wells = !!up && !!L.floors[i + 1] && !L.floors[i - 1]?.links?.length && f.rooms.some((r) => !r.name && kind(r) === 'stairs' && inPoly(r.polygon, ...up))
      && f.rooms.some((r) => r.polygon.length > 1 && SHOPS.has(kind(r)) && plain(r) && inRing(r.polygon[0], ...up)) && ents.some((e) => gap(e.at, up) < 14);
    if (!front && !wells) return;
    const probe = (g: InteriorFloor) => {
      const M = { ...L, floors: L.floors.map((q) => (q === f ? g : q)) };
      fitExits(b, M, ents, false, false, () => []);
      return new Plan(M, i, b, frameFor(g, footprintOf(b)), ents, false);
    };
    const P = probe({ ...f }), E = new Edit(P);
    const x = front ? into(P, main) : undefined;
    const led = !!x && frontHall(E, x);
    if (led) foldStranded(E, ents);
    else if (!wells || !P.exits.some((q) => isWayIn(q.out) && ents.includes(q.out) && tuckStair(E, q))) return;
    const g = { ...f, rooms: E.rooms, openings: E.openings };
    if (E.stair) moved.set(g, E.stair);
    const Q = probe(g), y = led ? into(Q, main) : undefined;
    const lost = (R: Plan) => R.rooms.filter((r) => !r.reached).length;
    if (lost(Q) > lost(P) || Q.links.length < P.links.length || (led && (!y || !isCirculation(Q.rooms[y.door.a].kind)))) return;
    if (E.stair && Q.rooms[Q.links[0].room]?.kind !== 'stairs') return;
    f.rooms = E.rooms; f.openings = E.openings;
    if (E.stair) moved.set(f, E.stair);
  } catch (err) { console.warn(`[interiors] could not mend the entrance of ${b.id}`, err); }
}
