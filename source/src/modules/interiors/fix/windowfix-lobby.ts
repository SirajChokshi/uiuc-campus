
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { isWayIn, seatedExit } from '../gen/exitseat.ts';
import { fitExits } from '../gen/exitseat-fit.ts';
import { trimmable } from '../gen/overhang.ts';
import { cleanPoly, edgeDist, inPoly, inRect, polyArea, rCenter, rectOf, type Rect } from '../geom.ts';
import { isCirculation, normKind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Partition } from '../partition.ts';
import { Plan, entryFloor, exitGap, frameFor, groundFloor, type Exit, type PRoom } from '../plan.ts';
import { HALL } from './windowfix-garage.ts';

const HALF = 1.6, LANDING = 3, FAR = 30;
const DRIVE = /garage|parking|drive|ramp|loading/i;

interface Box { s0: number; s1: number; t0: number; t1: number }
interface Way { boxes: Box[]; to?: PRoom; cost: number }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mm = (v: number) => Math.round(v * 1000) / 1000;
const tidy = (l: Polygon[] | undefined) => (l ?? []).map((q) => cleanPoly(q, 0.02)).filter((q): q is Polygon => !!q).sort((a, b) => polyArea(b) - polyArea(a));
const core = (r: PRoom) => r.kind === 'stairs' || r.kind === 'elevator';
const hall = (r: PRoom) => isCirculation(r.kind) && !r.src.unit && !r.src.tenant;
const box = (a: number, b: number, c: number, d: number): Box => ({ s0: Math.min(a, b), s1: Math.max(a, b), t0: Math.min(c, d), t1: Math.max(c, d) });
const size = (b: Box) => (b.s1 - b.s0) * (b.t1 - b.t0);

function shared(a: Polygon, b: Polygon) {
  let best: { at: XZ; len: number; yaw: number } | null = null;
  for (const ring of a) for (let i = 0; i < ring.length; i++) {
    const u = ring[i], v = ring[(i + 1) % ring.length], len = gap(u, v), n = Math.floor(len / 0.2);
    if (n < 5) continue;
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

const exitOf = (P: Plan, e: Entrance): Exit | undefined => seatedExit(P, e) ?? P.exits.slice().sort((a, b) => exitGap(a, e) - exitGap(b, e))[0];

export function leadPastGarage(b: Building, L: InteriorLayout, ents: Entrance[]) {
  try {
    const main = ents.find((e) => e.main) ?? ents[0];
    if (!main || main.kind || !isWayIn(main) || DRIVE.test(main.name ?? '') || L.provenance?.status !== 'inferred') return;
    const f = groundFloor(L);
    if (!f || f.basement || f.under?.length) return;
    if (!f.rooms.some((r) => normKind(r.kind, L.kind) === 'garage' && (inPoly(r.polygon, ...main.at) || edgeDist(r.polygon, ...main.at) < 6))) return;
    if (!trimmable(L, b) || /parking|garage|industrial|warehouse/.test(`${b.kind} ${L.kind ?? ''}`) || entryFloor(L, ents, main, b.entrances) !== f) return;
    const i = L.floors.indexOf(f);
    const probe = (g: InteriorFloor) => {
      const M = { ...L, floors: L.floors.map((q) => (q === f ? g : q)) };
      fitExits(b, M, ents, false, false, () => []);
      return new Plan(M, i, b, frameFor(g, footprintOf(b)), ents, false);
    };
    const P = probe({ ...f }), x = exitOf(P, main);
    if (!x || x.land) return;
    const G = P.rooms[x.door.a];
    if (G.kind !== 'garage' || G.src.verified || G.src.furniture?.length || G.src.space || G.src.tenant || G.area < 80) return;
    const lost = (R: Plan) => R.rooms.filter((r) => !r.reached).length;
    for (const g of candidates(L, P, x, G, ents)) {
      let Q: Plan;
      try { Q = probe(g); } catch { continue; }
      const y = exitOf(Q, main);
      if (!y || !isCirculation(Q.rooms[y.door.a].kind) || Q.exits.some((e) => e !== y && e.out === main && Q.rooms[e.door.a].kind === 'garage') || lost(Q) > lost(P) || Q.links.length < P.links.length) continue;
      f.rooms = g.rooms; f.openings = g.openings;
      return;
    }
  } catch (err) { console.warn(`[interiors] could not lay out the entrance of ${b.id}`, err); }
}

function* candidates(L: InteriorLayout, P: Plan, x: Exit, G: PRoom, ents: Entrance[]): Generator<InteriorFloor> {
  const F = P.frame, o = x.door.at, n = x.door.n, alongX = Math.abs(n[0]) > 0.98;
  if (!alongX && Math.abs(n[1]) < 0.98) return;
  const sg = Math.sign(alongX ? n[0] : n[1]);
  const pt = (s: number, t: number): XZ => (alongX ? [o[0] + sg * t, o[1] + s] : [o[0] + s, o[1] + sg * t]);
  const S = (v: XZ) => (alongX ? v[1] - o[1] : v[0] - o[0]), T = (v: XZ) => sg * (alongX ? v[0] - o[0] : v[1] - o[1]);
  const rect = (b: Box): Rect => rectOf([pt(b.s0, b.t0), pt(b.s1, b.t1)]);
  const floor: Polygon = [G.poly[0], ...G.poly.slice(1).filter((h) => P.roomAt(...rCenter(rectOf(h))) >= 0)];
  const mine = (s: number, t: number) => inPoly(floor, ...pt(s, t));
  const world = (p: XZ): XZ => { const w = F.toWorld(p[0], p[1]); return [mm(w[0]), mm(w[1])]; };
  const poly = (p: Polygon): Polygon => p.map((r) => r.map(world));

  const reach = (dir: number) => { let k = 0; while (k < 6 && mine(dir * (k + 0.1), 1)) k += 0.1; return k; };
  const lo = reach(-1), hi = reach(1);
  let s0 = -HALF, s1 = HALF;
  if (lo < HALF) s1 += HALF - lo;
  if (hi < HALF) s0 -= HALF - hi;
  if (lo < HALF + 2.5) s0 = -lo - 0.6;
  if (hi < HALF + 2.5) s1 = hi + 0.6;
  const run = (t: number) => box(s0, s1, -1, t);
  const clearRun = (b: Box) => {
    let all = 0, ok = 0;
    for (let s = b.s0 + 0.3; s < b.s1; s += 0.6) for (let t = Math.max(0.3, b.t0 + 0.3); t < b.t1; t += 0.6) { all++; if (mine(s, t)) ok++; }
    return all ? ok / all : 0;
  };

  const ways: Way[] = [];
  const offer = (boxes: Box[], to: PRoom | undefined, bonus: number) => {
    if (boxes.some((b) => b.t1 > FAR + LANDING || b.t0 < -1.01)) return;
    const cost = boxes.reduce((a, b) => a + size(b), 0) + (boxes.length - 1) * 12 - bonus;
    ways.push({ boxes, to, cost });
  };
  const join = (land: Box, to: PRoom | undefined, bonus: number) => {
    const over = Math.min(s1, land.s1) - Math.max(s0, land.s0);
    const whole = box(Math.min(s0, land.s0), Math.max(s1, land.s1), land.t0, land.t1);
    if (over >= 1.2 || (whole.s1 - whole.s0 <= 7 && land.t1 - land.t0 <= 8)) {
      if (whole.s1 - whole.s0 <= 7) offer([box(whole.s0, whole.s1, -1, land.t1)], to, bonus + 10);
      offer([run(land.t1), whole], to, bonus);
      return;
    }
    const dir = land.s0 > 0 ? 1 : -1, near = dir > 0 ? s0 : s1, far = dir > 0 ? land.s1 : land.s0;
    const c0 = land.t0, c1 = land.t1 - land.t0 <= 9 ? land.t1 : c0 + 2 * HALF;
    offer([run(c1), box(near, far, c0, c1), land], to, bonus);
    const sc = (land.s0 + land.s1) / 2, a0 = Math.max(land.s0, sc - HALF), a1 = Math.min(land.s1, a0 + 2 * HALF);
    if (land.t0 > 2 * HALF) offer([run(2 * HALF), box(near, dir > 0 ? a1 : a0, -1, 2 * HALF), box(a0, a1, 0, land.t1), land], to, bonus - 80);
  };

  const others = P.rooms.filter((r) => r !== G && r.reached && (hall(r) || core(r)) && edgeDist(r.poly, ...o) < FAR);
  const span = (pts: XZ[]) => box(Math.min(...pts.map(S)), Math.max(...pts.map(S)), Math.min(...pts.map(T)), Math.max(...pts.map(T)));
  for (const r of others) {
    const a = span(r.poly[0]);
    if (hall(r) && a.t0 < 1.5 && a.t1 > 2.5) {
      if (a.s0 >= 0.5 && a.s0 < 6) offer([box(-HALF, a.s0, -1, Math.min(a.t1, 6))], r, 60);
      if (a.s1 <= -0.5 && a.s1 > -6) offer([box(a.s1, HALF, -1, Math.min(a.t1, 6))], r, 60);
    }
    const bonus = hall(r) ? 40 : r.kind === 'elevator' ? 8 : 0;
    const mid = (a.s0 + a.s1) / 2, w = Math.min(3, (a.s1 - a.s0) / 2);
    const faces = [box(mid - w, mid + w, a.t0 - LANDING, a.t0), box(a.s0 - LANDING, a.s0, a.t0, Math.min(a.t1, a.t0 + 5)), box(a.s1, a.s1 + LANDING, a.t0, Math.min(a.t1, a.t0 + 5))];
    if (core(r)) faces.push(box(mid - w, mid + w, a.t1, a.t1 + LANDING));
    for (const q of faces) {
      const face = { ...q, t0: Math.max(-1, q.t0) };
      if (face.t1 - face.t0 < 2 || clearRun(face) < 0.6) continue;
      if (core(r) && face.t1 === a.t0) for (const k of others) {
        if (k === r || !core(k)) continue;
        const ks = k.poly[0].map(S), kt = Math.min(...k.poly[0].map(T));
        if (Math.abs(kt - a.t0) < 1.5 && Math.max(Math.min(...ks) - a.s1, a.s0 - Math.max(...ks)) < 4) {
          const both = box(Math.min(a.s0, ...ks), Math.max(a.s1, ...ks), Math.min(a.t0, kt) - LANDING, Math.max(a.t0, kt));
          join(both, r, bonus + 60);
        }
      }
      join(face, r, bonus);
    }
  }
  const loose = P.links.filter((l) => l.room === G.i && gap(l.at, o) < FAR);
  for (const l of loose) {
    const group = loose.filter((k) => gap(k.at, l.at) < 8), a = span(group.map((k) => k.at));
    join(box(a.s0 - 2, a.s1 + 2, Math.max(-1, a.t0 - 2.5), Math.max(a.t1 + 2.5, a.t0 + 2.5)), undefined, group.length > 1 ? 40 : 0);
  }
  ways.sort((p, q) => p.cost - q.cost);

  const id = `${G.src.id}${HALL}`, f = P.floor;
  const like = P.rooms.find((r) => hall(r) && r.src.finish)?.src.finish ?? ['lobby', 'corridor', 'public', 'common'].find((k) => L.finishes?.[k]);
  const doorsOut = ents.filter((e) => e !== x.out && gap(e.at, x.out.at) > 1).map((e) => ({ e, at: F.toLocal(...e.at) }));
  let tried = 0;
  for (const way of ways) {
    if (tried >= 6) return;
    if (way.boxes.some((b) => clearRun(b) < 0.55)) continue;
    const R = way.boxes.map(rect);
    const cut = new Partition(floor, R.flatMap((r) => [r.x0, r.x1]), R.flatMap((r) => [r.z0, r.z1]));
    const label = cut.pieces.map((c) => (R.some((r) => inRect(r, c.cx, c.cz)) ? 1 : 0));
    let parts = cut.merge(label);
    const slivers = tidy(parts.get(0)).filter((q) => polyArea(q) < 25);
    if (slivers.length) parts = cut.merge(cut.pieces.map((c, k) => (label[k] || slivers.some((q) => inPoly(q, c.cx, c.cz)) ? 1 : 0)));
    const inside = tidy(parts.get(1)), rest = tidy(parts.get(0));
    if (inside.length !== 1 || inside[0].length > 1 || !rest.length || rest.length > 2) continue;
    const H = inside[0];
    if (polyArea(H) > Math.max(60, G.area * 0.4) || edgeDist(H, ...o) > 0.5) continue;
    if (doorsOut.some(({ e, at }) => !isWayIn(e) && edgeDist(H, ...at) < Math.min(2.5, (e.width ?? 3) / 2 + 0.3) && edgeDist(floor, ...at) < 1.5 && gap(e.at, x.out.at) > 3.5)) continue;

    const rooms: InteriorRoom[] = f.rooms.filter((r) => r.id !== G.src.id);
    const left = rest.map((q, k) => ({ q, id: k ? `${G.src.id}-${k + 1}` : G.src.id }));
    for (const { q, id: k } of left) rooms.push({ ...G.src, id: k, polygon: poly(q) });
    rooms.push({ id, name: 'Lobby', kind: 'lobby', polygon: poly(H), ...(like ? { finish: like } : {}) });
    const openings: InteriorOpening[] = [];
    const door = (a: string, b: string, s: { at: XZ; yaw: number }, width = 1.2, kind: 'door' | 'open' = 'door') =>
      openings.push({ at: world(s.at), yaw: mm(s.yaw + F.angle), width: mm(width), kind, between: [a, b] });
    const joined = new Set<string>();
    for (const r of P.rooms) {
      if (r === G || !(hall(r) || core(r))) continue;
      const s = shared(H, r.poly);
      if (!s || s.len < 1.6) continue;
      joined.add(r.src.id);
      if (hall(r)) door(id, r.src.id, s, Math.min(s.len, 4), 'open'); else door(id, r.src.id, s);
    }
    if (way.to && !joined.has(way.to.src.id)) continue;
    let ok = true;
    for (const { q, id: k } of left) {
      const s = shared(H, q);
      if (!s || s.len < 1.8) { ok = false; break; }
      door(id, k, s);
    }
    if (!ok) continue;
    for (const op of f.openings ?? []) {
      if (!op?.at) { openings.push(op); continue; }
      const at = F.toLocal(...op.at);
      if (op.kind === 'exit') {
        const stray = gap(op.at, x.out.at) < 12 && !doorsOut.some(({ e }) => gap(e.at, op.at) < gap(op.at, x.out.at));
        if (!stray && edgeDist(H, ...at) > 1 && !inPoly(H, ...at)) openings.push(op);
        continue;
      }
      const pair = op.between;
      if (!pair?.includes(G.src.id)) { if (pair || edgeDist(H, ...at) > 0.5) openings.push(op); continue; }
      const other = pair.find((k) => k !== G.src.id)!;
      if (joined.has(other)) continue;
      const home = left.find(({ q }) => edgeDist(q, ...at) < 0.6);
      if (home) openings.push({ ...op, between: [home.id, other] });
      else if (edgeDist(H, ...at) < 0.6) openings.push({ ...op, between: [id, other] });
    }
    openings.push({ at: world(o), yaw: mm(yawFromDir(-n[0], -n[1]) + F.angle), width: mm(Math.min(x.door.w, 2.2)), kind: 'exit' });
    tried++;
    yield { ...f, rooms, openings };
  }
}
