import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorOpening, InteriorRoom } from '../api.ts';
import { Grid, area, cleanPoly, edgeDist, inPoly, inRect, inset, maxRect, nearestEdge, overlaps, polyArea, rArea, rPoly, rd, rectOf, rw, type Rect } from '../geom.ts';
import type { Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import type { Door, PRoom, Plan } from '../plan.ts';
import { across, gap, other } from './closedoff-edit.ts';
import { BACK, fixed, groups, isHall, type Floor } from './closedoff-who.ts';

const STEP = 0.5, FAR = 18;
const ROOMY = { w: 2, least: 30, keep: 16, share: 0.6, broad: 3.2, meet: 1.8, waits: false };
const SNUG = { w: 1.8, least: 22, keep: 12, share: 0.55, broad: 2.6, meet: 1.6, waits: true };
let fit = ROOMY, W = ROOMY.w;
const isPassage = (id: string) => id.endsWith('-way');
const CUT: Partial<Record<Kind, number>> = { storage: 1, open_office: 1.2, office: 1.3, meeting: 1.5, lounge: 1.6, kitchen: 2, kitchen_pro: 2, clinic: 1.8, classroom: 2, lab: 2.2, computer_lab: 2, workshop: 2, cafe: 2.4, restaurant: 2.4, dining: 2.4, bar: 2.6, shop: 2.4, salon: 2.4, restroom: 3 };

interface Leg { o: XZ; n: XZ }
interface Route { rects: Rect[]; end: XZ; from: number; to: number; cost: number; side?: boolean }
interface Carved { rooms: Map<number, Polygon>; pass: Polygon; cost: number }

const pt = (l: Leg, s: number, t = 0): XZ => [l.o[0] + l.n[0] * s - l.n[1] * t, l.o[1] + l.n[1] * s + l.n[0] * t];
const rect = (l: Leg, s0: number, s1: number) => rectOf([pt(l, s0, -W / 2), pt(l, s1, W / 2)]);

function price(P: Plan, F: Floor, r: PRoom) {
  const s = r.src as InteriorRoom & { curated?: unknown };
  if (fixed(r) || s.unit || s.kind === 'loading_dock' || s.furniture?.length || s.curated || (s.space && !s.spaceOf && !s.space.shared) || r.look?.set || r.area < fit.least) return 0;
  if (P.links.some((l) => l.room === r.i)) return 0;
  const c = CUT[r.kind] ?? 0;
  return c && c + (F.of[r.i] >= 0 ? 0.4 : 0);
}

function breadth(m: Polygon) {
  const b = rectOf(m[0]);
  if (m.length === 1 && m[0].length === 4 && polyArea(m) > rArea(b) * 0.98) return Math.min(rw(b), rd(b));
  const g = new Grid(b, Math.max(0.25, Math.sqrt(rArea(b) / 4000)), 0), mask = new Uint8Array(g.n);
  g.fill(m, (k) => (mask[k] = 1));
  const q = maxRect(mask, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}

function shared(a: Polygon, b: Polygon, least = fit.meet): { at: XZ; len: number } | null {
  let best: { at: XZ; len: number } | null = null, most = least;
  for (const ring of b) for (let i = 0; i < ring.length; i++) {
    const u = ring[i], v = ring[(i + 1) % ring.length], len = gap(u, v);
    if (len < most) continue;
    let run = -1;
    const n = Math.ceil(len / 0.2), at = (t: number): XZ => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
    for (let k = 0; k <= n + 1; k++) {
      const on = k <= n && edgeDist(a, ...at((k + 0.5) / (n + 1))) < 0.1;
      if (on && run < 0) run = k;
      if (!on && run >= 0) {
        const l = ((k - run) / (n + 1)) * len;
        if (l >= most) { most = l; best = { at: at((run + k) / 2 / (n + 1)), len: l }; }
        run = -1;
      }
    }
  }
  return best;
}

function union(parts: Polygon[]): Polygon | null {
  if (parts.length === 1) return parts[0];
  const all = parts.flatMap((m) => m[0]), Q = new Partition(rPoly(rectOf(all)), all.map((q) => q[0]), all.map((q) => q[1]));
  const got = Q.merge(Q.pieces.map((c) => (parts.some((m) => inPoly(m, c.cx, c.cz)) ? 1 : -1))).get(1) ?? [];
  return got.length === 1 ? cleanPoly(got[0], 0.01) : null;
}

function carve(P: Plan, F: Floor, w: Route, near: PRoom[], most: number, pocket: number[]): Carved | null {
  const rects = w.rects.map((q) => ({ ...q }));
  if (!w.side) {
    const last = rects[rects.length - 1], e = nearestEdge(P.rooms[w.to].poly, w.end[0], w.end[1]);
    const alongX = Math.abs(e.nx) > 0.9, alongZ = Math.abs(e.nz) > 0.9;
    if (!alongX && !alongZ) return null;
    const k = alongX ? (e.nx > 0 ? 'x1' : 'x0') : e.nz > 0 ? 'z1' : 'z0', v = alongX ? e.x : e.z;
    if (Math.abs(last[k] - v) > 0.8) return null;
    last[k] = v;
  }
  if (rects.some((q) => rw(q) < 0.5 || rd(q) < 0.5)) return null;
  const rooms = new Map<number, Polygon>(), took: Polygon[] = [];
  let cost = w.cost;
  for (const q of near) {
    if (!rects.some((s) => overlaps(inset(s, 0.05), q.box))) continue;
    const Q = new Partition(q.poly, rects.flatMap((s) => [s.x0, s.x1]), rects.flatMap((s) => [s.z0, s.z1]));
    const lab = Q.pieces.map((c) => (rects.some((s) => inRect(s, c.cx, c.cz)) ? 1 : 0));
    const cut = Q.pieces.reduce((s, c, k) => s + (lab[k] ? c.area : 0), 0);
    if (cut < 0.05) continue;
    if (!price(P, F, q)) { if (cut > 0.4) return null; continue; }
    const left = (Q.merge(lab).get(0) ?? []).map((m) => ({ m, a: polyArea(m) })).sort((m, n) => n.a - m.a);
    const keep = left[0];
    if (!keep || left.slice(1).some((o) => o.a > 3) || keep.a < Math.max(fit.keep, q.area * fit.share) || breadth(keep.m) < Math.min(fit.broad, breadth(q.poly) * 0.8)) return null;
    if (q.doors.some((d) => d.b < 0 && (edgeDist(keep.m, ...d.at) > 0.3 || rects.some((s) => inRect(s, d.at[0], d.at[1], d.w / 2 + 0.4))))) return null;
    const got = Q.merge(Q.pieces.map((c, k) => (!lab[k] && inPoly(keep.m, c.cx, c.cz) ? 0 : 1)));
    took.push(...(got.get(1) ?? []));
    rooms.set(q.i, keep.m);
    if (keep.a < q.area * 0.75) cost += 4;
    for (const d of q.doors) {
      if (d.b < 0) continue;
      const o = P.rooms[across(d, q.i)];
      if (pocket.includes(o.i) || F.of[o.i] < 0 || !rects.some((s) => inRect(s, d.at[0], d.at[1], d.w / 2))) continue;
      if (o.walls.some((v) => v.len >= 1.9 && other(v, o.i) >= 0 && isHall(F, P.rooms[other(v, o.i)]))) cost += 8; else return null;
    }
  }
  if (!took.length || rooms.size > 2) return null;
  const pass = union(took);
  if (!pass || polyArea(pass) > most) return null;
  if (!shared(P.rooms[w.from].poly, pass) || !shared(P.rooms[w.to].poly, pass)) return null;
  const part = parties(P, F, pocket), box = inset(rectOf(pass[0]), -0.2);
  if (pocket.some((i) => part(i) !== part(w.from) && opens(P.rooms[i]) && overlaps(P.rooms[i].box, box) && shared(P.rooms[i].poly, pass))) cost -= 8;
  return { rooms, pass, cost };
}

function search(P: Plan, F: Floor, pocket: number[], gone: Door, goal: (i: number) => boolean, most: number) {
  const able = pocket.map((i) => P.rooms[i]).filter((r) => !fixed(r) && !/restroom|bathroom|storage|mechanical/.test(r.kind)).sort((p, q) => q.area - p.area);
  const lead = able.filter((r) => r.doors.includes(gone));
  const starts = [...lead, ...able.filter((r) => !lead.includes(r))].slice(0, 3);
  if (!starts.length) return [];
  const win = inset(rectOf(starts.flatMap((r) => r.poly[0])), -FAR), g = new Grid(win, 0.25, 0), occ = new Int32Array(g.n).fill(-1);
  const near = P.rooms.filter((q) => overlaps(q.box, win)).sort((m, n) => n.area - m.area);
  if (!near.some((q) => goal(q.i))) return [];
  for (const q of near) g.fill(q.poly, (k) => (occ[k] = q.i));
  const at = ([x, z]: XZ) => { const k = g.idx(x, z); return k < 0 ? -1 : occ[k]; };
  const cost = new Map(near.map((q) => [q.i, pocket.includes(q.i) ? 0 : price(P, F, q)]));
  const routes: Route[] = [];
  const push = (w: Route) => { routes.push(w); routes.sort((m, n) => m.cost - n.cost); if (routes.length > 24) routes.length = 24; };
  const march = (l: Leg, max: number, base: number, seen: Set<number>, each: (s: number, c: number) => void, end: (s: number, c: number, to: number) => void) => {
    let c = base;
    for (let s = 0; s <= max; s += STEP) {
      if (routes.length > 4 && c > routes[0].cost * 1.5 + 6) return;
      let v = 0, hits = 0, to = -1;
      const n = seen.size;
      for (const t of [-W / 2 + 0.2, 0, W / 2 - 0.2]) {
        const i = at(pt(l, s + STEP / 2, t));
        if (i >= 0 && goal(i)) { hits++; to = i; continue; }
        const k = cost.get(i) ?? 0;
        if (!k) return;
        seen.add(i); v = Math.max(v, k);
      }
      if (hits === 3) { if (s > 0) end(s, c, to); return; }
      if (hits || seen.size > 2) return;
      const mid = at(pt(l, s + STEP / 2)), hug = at(pt(l, s + STEP / 2, W / 2 + 0.6)) !== mid || at(pt(l, s + STEP / 2, -W / 2 - 0.6)) !== mid;
      c += (v + (hug ? 0 : 1.5)) * STEP + (n && seen.size > n ? 6 : 0);
      each(s + STEP, c);
    }
  };
  for (const r of starts) {
    const ring = r.poly[0], sg = area(ring) > 0 ? 1 : -1;
    for (let e = 0; e < ring.length; e++) {
      const a = ring[e], b = ring[(e + 1) % ring.length], len = gap(a, b);
      if (len < W) continue;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      if (Math.min(Math.abs(dx), Math.abs(dz)) > 0.03) continue;
      const n: XZ = Math.abs(dx) > 0.5 ? [0, -Math.sign(dx) * sg] : [Math.sign(dz) * sg, 0];
      const spots = new Set([W / 2, len - W / 2, len / 2]);
      for (let t = W / 2 + 2; t < len - W / 2 - 1; t += 2) spots.add(t);
      for (const t of spots) {
        const l: Leg = { o: [a[0] + dx * t, a[1] + dz * t], n }, seen = new Set<number>();
        let joined = false;
        march(l, FAR, 0, seen, (s, c) => {
          if (s < W) return;
          if (!joined) for (const side of [1, -1]) {
            const to = at(pt(l, s - 0.2, side * (W / 2 + 0.3)));
            if (to >= 0 && goal(to) && at(pt(l, s - W + 0.1, side * (W / 2 + 0.3))) === to) { joined = true; push({ rects: [rect(l, 0, s)], end: pt(l, s), from: r.i, to, cost: c + 1, side: true }); }
          }
          if (s !== W && (s * 2) % 4 !== 0) return;
          for (const side of [1, -1]) {
            const m: Leg = { o: pt(l, s - W / 2, (side * W) / 2), n: [-n[1] * side, n[0] * side] };
            march(m, FAR - s, c + 4, new Set(seen), () => {}, (u, d, to) => push({ rects: [rect(l, 0, s), rect(m, 0, u)], end: pt(m, u), from: r.i, to, cost: d }));
          }
        }, (s, c, to) => push({ rects: [rect(l, 0, s)], end: pt(l, s), from: r.i, to, cost: c }));
      }
    }
  }
  const part = parties(P, F, pocket);
  const out: { w: Route; c: Carved }[] = [], several = new Set(pocket.filter((i) => opens(P.rooms[i])).map(part)).size > 1;
  for (const w of routes.slice(0, 12)) {
    if (out.length && w.cost > out[0].c.cost + (several ? 12 : 6)) break;
    const c = carve(P, F, w, near, most, pocket);
    if (c) { out.push({ w, c }); out.sort((m, n) => m.c.cost - n.c.cost); }
  }
  return out.slice(0, 3);
}

const opens = (r: PRoom) => !fixed(r) && !BACK.has(r.kind);

function parties(P: Plan, F: Floor, pocket: number[]) {
  const inside = new Set(pocket);
  return groups(P, (i) => inside.has(i), (d) => F.of[d.a] !== F.of[d.b]);
}

export interface Laid { id: string; from: string; to: string }

export function layPassage(P: Plan, F: Floor, pocket: number[], outer: Set<number>, gone: Door): Laid | null {
  try {
    for (const q of [ROOMY, SNUG]) {
      fit = q; W = q.w;
      const goal = (i: number) => outer.has(i) && isHall(F, P.rooms[i]) && P.rooms[i].reached && (q.waits || P.rooms[i].src.kind !== 'waiting_room');
      for (const got of search(P, F, pocket, gone, goal, 40)) { const laid = write(P, F, pocket, gone, got); if (laid) return laid; }
    }
    return null;
  } finally { fit = ROOMY; W = ROOMY.w; }
}

function write(P: Plan, F: Floor, pocket: number[], gone: Door, { w, c }: { w: Route; c: Carved }): Laid | null {
  const f = P.floor, R = P.rooms;
  const world = (q: XZ) => P.frame.toWorld(q[0], q[1]), local = (q: XZ) => P.frame.toLocal(q[0], q[1]);
  const from = R[w.from].src, to = R[w.to].src;
  const twin = isPassage(to.id) ? R[w.to] : R.find((o) => isPassage(o.src.id) && o.reached && overlaps(inset(o.box, -0.2), rectOf(c.pass[0])) && shared(o.poly, c.pass));
  const whole = twin ? union([twin.poly, c.pass]) : null;
  const id = whole ? twin!.src.id : `${from.id}-way`;
  if (!whole && f.rooms.some((r) => r.id === id)) return null;
  const src: InteriorRoom = whole ? { ...twin!.src, polygon: P.frame.polyToWorld(whole) } : { id, kind: 'corridor', polygon: P.frame.polyToWorld(c.pass) };
  for (const k of ['floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial', 'finish'] as const) if (to[k]) src[k] = to[k];
  const ids = new Map([...c.rooms].map(([i, m]) => [R[i].src.id, m]));
  const touches = (m: Polygon, q: XZ) => inPoly(m, q[0], q[1]) || edgeDist(m, q[0], q[1]) < 0.4;
  const joins = (o: InteriorOpening, d: Door) => {
    const A = R[d.a].src.id, B = R[d.b].src.id;
    return o.between?.length === 2 ? o.between.includes(A) && o.between.includes(B) : gap(local(o.at), d.at) < 1;
  };
  const open = (at: XZ, a: string, b: string, kind: 'door' | 'open', width: number): InteriorOpening => ({ at: world(at), yaw: 0, width, kind, between: [a, b] });
  const served = new Set<string>();
  const doors: InteriorOpening[] = (f.openings ?? []).flatMap((o) => {
    if (!o?.at || o.kind === 'exit' || o.kind === 'window') return [o];
    if (joins(o, gone)) return [];
    const q = local(o.at);
    if (!touches(c.pass, q)) return [o];
    if (o.between?.length !== 2) return [];
    const pair = o.between.map((k) => (ids.has(k) && !touches(ids.get(k)!, q) ? id : k));
    if (pair[0] === pair[1] || (pair.includes(from.id) && pair.includes(id))) return [];
    if (pair.includes(id)) {
      const k = pair.find((x) => x !== id)!, r = R.find((x) => x.src.id === k);
      if (!r || pocket.includes(r.i) || F.of[r.i] >= 0) return [];
    }
    for (const k of pair) if (ids.has(k)) served.add(k);
    return [{ ...o, between: pair }];
  });
  const a = shared(R[w.from].poly, c.pass)!, z = shared(R[w.to].poly, c.pass)!;
  doors.push(open(a.at, from.id, id, 'door', 1.5));
  if (!(whole && twin!.i === w.to)) doors.push(open(z.at, id, to.id, 'open', Math.min(z.len, 2.4)));
  const part = parties(P, F, pocket), given = new Set([part(w.from)]);
  for (const i of pocket.slice().sort((m, n) => R[n].area - R[m].area)) {
    if (given.has(part(i)) || !opens(R[i])) continue;
    const spot = shared(R[i].poly, c.pass);
    if (spot) { given.add(part(i)); doors.push(open(spot.at, R[i].src.id, id, 'door', 1.5)); }
  }
  for (const [i, m] of c.rooms) {
    const r = R[i];
    let kept = served.has(r.src.id);
    for (const d of r.doors) {
      if (d === gone || d.b < 0 || d.kind === 'window') continue;
      const o = R[across(d, i)];
      if (pocket.includes(o.i) || touches(c.pass, d.at) || !touches(m, d.at)) continue;
      kept = true;
      if (!doors.some((q) => q.kind !== 'exit' && q.kind !== 'window' && joins(q, d))) doors.push(open(d.at, r.src.id, o.src.id, d.kind === 'open' ? 'open' : 'door', d.w));
    }
    const spot = shared(m, c.pass);
    if (!kept || (spot && F.of[i] < 0 && !r.doors.some((d) => d.b >= 0 && isHall(F, R[across(d, i)])))) {
      if (!spot) return null;
      doors.push(open(spot.at, r.src.id, id, 'door', 1.5));
    }
  }
  const rooms = f.rooms.map((s) => { const m = ids.get(s.id); return whole && s.id === id ? src : m ? { ...s, polygon: P.frame.polyToWorld(m) } : s; });
  f.rooms = whole ? rooms : [...rooms, src];
  f.openings = doors;
  const beyond = whole && twin!.i === w.to ? twin!.doors.map((d) => (d.b < 0 ? undefined : R[across(d, w.to)])).find((o) => o && isHall(F, o)) : undefined;
  return { id, from: from.id, to: beyond?.src.id ?? to.id };
}
