
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { stairFlights, stairRect, type Stair } from '../furnish.ts';
import { rayOf, sameDoor, seatedExit } from '../gen/exitseat.ts';
import { clamp, edgeDist, inPoly, inRect, segDist } from '../geom.ts';
import { isCirculation, normKind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, entryFloor, exitGap, frameFor, groundFloor, isBackstage, type Exit, type PRoom, type Wall } from '../plan.ts';
import { doorY } from '../threshold.ts';
import { Site, candidates, opening, write, written } from './hallentry-lay.ts';
import { holdsOf, setHolds, type Hold } from './hallentry-pin.ts';
import { gap, off, onSeam, outOf, seam } from './hallentry-shape.ts';
import { hostOf, isCore, isHall, isHome, isShared, landed, namedShared, ownDoors, spread, type Host } from './hallentry-who.ts';

type Pick = (P: Plan, e: Entrance) => Exit | undefined;
export interface Options {
  pick?: Pick;
  known?: { has(id: string): boolean; set(id: string, r: never): unknown; delete(id: string): unknown };
  passages?: () => { b: Building; host: Building; door: Entrance }[];
  near?: (x: number, z: number, r: number) => Iterable<Building>;
}
export interface Mended { door: Entrance; how: 'beside' | 'hall' | 'doorway' | 'shared'; room: string }
const mended = new WeakMap<InteriorFloor, Mended[]>();
export const mendedOn = (f: InteriorFloor) => mended.get(f) ?? [];

function usual(P: Plan, door: Entrance): Exit | undefined {
  const tied = seatedExit(P, door);
  if (tied) return tied;
  const far = P.exits.length > 0 && P.exits.every((q) => exitGap(q, door) > 15);
  const rank = (q: Exit) => {
    const k = P.rooms[q.door.a].kind, works = !!door.kind && door.kind !== 'storefront';
    return (far ? gap(door.at, P.frame.toWorld(q.door.at[0], q.door.at[1])) + (isCirculation(k) ? -6 : isBackstage(k) && !works ? 10 : 0) : exitGap(q, door)) + ((doorY(door) ?? 0) === (doorY(q.out) ?? 0) ? 0 : 5);
  };
  return P.exits.reduce<Exit | undefined>((m, q) => (!m || rank(q) < rank(m) ? q : m), undefined);
}

function doubtful(f: InteriorFloor, e: Entrance, kind: string, host: Host) {
  let home = Infinity, hall = Infinity;
  for (const r of f.rooms) {
    if (r.kind === 'void' || !r.polygon?.[0]) continue;
    const k = normKind(r.kind, kind), mine = isHome(r, k, host, kind), way = !mine && isCirculation(k);
    if (!mine && !way) continue;
    const d = off(r.polygon, e.at);
    if (mine) home = Math.min(home, d); else hall = Math.min(hall, d);
  }
  if (home < 10 && home < hall + 2.5) return true;
  return host === 'flats' && hall < 6 && f.rooms.some((r) => r.kind === 'vestibule') && !f.rooms.some((r) => r.kind === 'corridor');
}

export function hallEntries(L: InteriorLayout, b: Building, ents: Entrance[], skip: boolean, o: Options = {}): InteriorLayout {
  if (skip || !ents.length) return L;
  const known = o.known as Map<string, unknown> | undefined;
  let lent = false;
  try {
    const host = hostOf(L, b);
    if (!host) return L;
    if (known && !known.has(b.id)) { known.set(b.id, { b, L, ents, generated: false, units: [] }); lent = true; }
    const kind = String(L.kind ?? ''), floorOf = (e: Entrance) => entryFloor(L, ents, e, b.entrances);
    const per = new Map<InteriorFloor, Entrance[]>();
    for (const e of ents) { const f = floorOf(e); per.set(f, [...(per.get(f) ?? []), e]); }
    const lead = ents.find((e) => e.main && isShared(e)) ?? ents.find(isShared);
    for (const [f, doors] of per) {
      if ((f === groundFloor(L) && f.basement) || f.under?.length || f.rooms.length < 3 || (f as { curated?: unknown }).curated) continue;
      const shared = doors.filter(isShared).sort((m, n) => +(n === lead) - +(m === lead));
      if (!shared.length || (host === 'flats' && ownDoors(L, f, shared))) continue;
      const todo = shared.filter((e) => doubtful(f, e, kind, host));
      if (!todo.length) continue;
      const ways = (o.passages?.() ?? []).filter((q) => q.b.id === b.id || q.host.id === b.id).map((q) => q.door);
      const i = L.floors.indexOf(f), F = frameFor(f, footprintOf(b)), y = (Number.isFinite(b.baseY) ? b.baseY : 0) + f.y;
      const open = (x: number, z: number) => !o.near || ![...o.near(x, z, 0)].some((q) => q !== b && q.kind !== 'canopy' && q.baseY + q.height > y + 1 && inPoly(q.polygon, x, z));
      const pick: Pick = (P, e) => o.pick?.(P, e) ?? usual(P, e);
      const floors = ents.map(floorOf);
      mendFloor({ L, f, host, doors, todo: todo.filter((e) => !ways.some((d) => gap(d.at, e.at) < 10)), lead, pick, make: () => new Plan(L, i, b, F, ents, false, open), steady: () => ents.every((e, k) => floorOf(e) === floors[k]) });
    }
  } catch (err) { console.warn(`[interiors] could not lay entrance halls in ${b.id}`, err); }
  finally { if (lent) known!.delete(b.id); }
  return L;
}

interface Job { L: InteriorLayout; f: InteriorFloor; host: Host; doors: Entrance[]; todo: Entrance[]; lead: Entrance | undefined; pick: Pick; make: () => Plan; steady: () => boolean }

const inner = (w: Wall): XZ => (w.left >= 0 ? [-w.dz, w.dx] : [w.dz, -w.dx]);

function hold(P: Plan, door: Entrance, room: string, at: XZ, n: XZ, width: number, moved = false): Hold {
  const w = P.frame.toWorld(at[0], at[1]), t = P.frame.toWorld(at[0] + n[0], at[1] + n[1]);
  return { door, room, at: w, n: [t[0] - w[0], t[1] - w[1]], width, ...(moved ? { moved } : {}) };
}

function mendFloor(J: Job) {
  const { L, f, host, pick } = J;
  let P = J.make();
  const done: Mended[] = [];
  const home = (Q: Plan, r: PRoom) => isHome(r.src, r.kind, host, L.kind);
  for (const e of J.todo) {
    const x = pick(P, e);
    if (!x) continue;
    const r = landed(P, x), front = e === J.lead;
    const now = P, was = { rooms: f.rooms, openings: f.openings }, had = holdsOf(f);
    const others = J.doors.filter((q) => !sameDoor(q, e)).map((q) => ({ q, y: pick(now, q) })).filter((o): o is { q: Entrance; y: Exit } => !!o.y);
    const keep = others.filter((o) => o.y !== x).map((o): XZ => [o.y.door.at[0] + o.y.door.n[0] * 1, o.y.door.at[1] + o.y.door.n[1] * 1]);
    const S = new Site(now, L, host, r, front, keep);
    let missed = false;
    const attempt = (how: Mended['how'], room: string, at: XZ, n: XZ): boolean => {
      missed = false;
      const undo = () => { f.rooms = was.rooms; f.openings = was.openings; setHolds(f, had); return false; };
      try {
        const width = clamp(Math.max(x.door.w, Number(e.width) || 0), 1.5, front ? 2.2 : 1.8);
        const list: Hold[] = [hold(now, e, room, at, n, width, true)];
        for (const { q, y } of others) {
          const before = had?.list.find((h) => sameDoor(h.door, q));
          if (y === x) list.push({ ...list[0], door: q });
          else list.push(before?.moved ? before : hold(now, q, now.rooms[y.door.a].src.id, y.door.at, y.door.n, y.door.w));
        }
        setHolds(f, { list, had: now.exits.map((y) => now.frame.toWorld(y.door.at[0], y.door.at[1])) });
        if (!J.steady()) return undo();
        const Q = J.make();
        if (!sound(J, now, Q, e, x, room, others)) { const y = pick(Q, e); missed = !y || Q.rooms[y.door.a].src.id !== room; return undo(); }
        P = Q; done.push({ door: e, how, room });
        return true;
      } catch (err) { console.warn(`[interiors] entrance hall failed in ${L.buildingId}`, err); return undo(); }
    };

    if (!home(now, r)) {
      if (host !== 'flats' || !isHall(r)) continue;
      const mine = spread(now, [r.i], (i) => S.walk[i]), open = spread(now, [r.i], (i) => !S.home[i]);
      if (now.links.some((l) => open.has(l.room))) continue;
      let best: { a: PRoom; g: PRoom; s: NonNullable<ReturnType<typeof seam>> } | undefined;
      for (const i of mine) for (const g of now.rooms) {
        if (S.goal[g.i] === Infinity || g.kind === 'lounge') continue;
        const s = seam(now.rooms[i].poly, g.poly);
        if (s && s.len >= 1.5 && (!best || s.len > best.s.len)) best = { a: now.rooms[i], g, s };
      }
      if (!best) continue;
      const { a, g, s } = best, wide = isHall(g);
      f.openings = [opening(now.frame, onSeam(s, s.mid), outOf(s, a.poly), wide ? s.len : 1.4, wide ? 'open' : 'door', [a.src.id, g.src.id], wide ? now.height : undefined), ...written(now)];
      attempt('doorway', now.rooms[x.door.a].src.id, x.door.at, x.door.n);
      continue;
    }
    if (host === 'lodging' && !now.rooms.some(isHall)) continue;
    if (!S.goal.some((g) => g < Infinity)) {
      if (front && now.links.length && !others.some((o) => !home(now, landed(now, o.y)))) {
        const ray = rayOf(now.frame, e);
        const c = now.walls.filter((w) => (w.left < 0) !== (w.right < 0) && w.len >= 1.8).map((w) => ({ w, g: now.rooms[Math.max(w.left, w.right)], s: segDist(ray.at[0], ray.at[1], w.a, w.b) }))
          .filter(({ g }) => isHall(g) && g.reached && !S.body.has(g.i) && now.links.some((l) => spread(now, [g.i], (i) => !S.home[i]).has(l.room))).sort((a, b) => a.s.d - b.s.d)[0];
        if (c && c.s.d < 25) { const t = clamp(c.s.t * c.w.len, 0.9, c.w.len - 0.9); attempt('shared', c.g.src.id, [c.w.a[0] + c.w.dx * t, c.w.a[1] + c.w.dz * t], inner(c.w)); }
      }
      continue;
    }

    const ray = rayOf(now.frame, e), off0 = gap(x.door.at, ray.at);
    const beside = (reach: number) => {
      const c: { r: PRoom; at: XZ; n: XZ; cost: number }[] = [];
      for (const y of now.exits) {
        const g = now.rooms[y.door.a], d = gap(y.door.at, ray.at);
        if (y !== x && S.goal[g.i] < Infinity && g.kind !== 'lounge' && d < reach) c.push({ r: g, at: y.door.at, n: y.door.n, cost: d - 1 });
      }
      for (const w of now.walls) {
        if ((w.left < 0) === (w.right < 0) || w.len < 1.5) continue;
        const g = now.rooms[Math.max(w.left, w.right)], n = inner(w), face = n[0] * ray.n[0] + n[1] * ray.n[1];
        if (S.goal[g.i] === Infinity || g.kind === 'lounge' || face < 0.5) continue;
        const s = segDist(ray.at[0], ray.at[1], w.a, w.b), m = Math.min(w.len / 2, 0.95), t = clamp(s.t * w.len, m, w.len - m);
        const at: XZ = [w.a[0] + w.dx * t, w.a[1] + w.dz * t], d = gap(at, ray.at);
        if (d > reach || c.some((q) => q.r === g && gap(q.at, at) < 3)) continue;
        if (![0.6, 1.3].every((k) => [-0.4, 0.4].every((o) => { const i = now.roomAt(at[0] + n[0] * k - n[1] * o, at[1] + n[1] * k + n[0] * o); return i === g.i || (i >= 0 && S.walk[i]); }))) continue;
        const cost = d + (g.kind === 'stairs' ? 1.5 : 0) + (1 - face) * 3;
        c.push({ r: g, at, n, cost });
        if (g.kind === 'stairs' && w.len > 3) for (const u of [m, w.len - m]) if (Math.abs(u - t) > 0.8) c.push({ r: g, at: [w.a[0] + w.dx * u, w.a[1] + w.dz * u], n, cost: cost + 0.5 + Math.abs(u - t) });
      }
      return c.sort((a, b) => a.cost - b.cost).slice(0, 3);
    };
    const close = Math.max(3.5, Math.min(off0 + 1.5, 6));
    if (beside(close).some((c) => attempt('beside', c.r.src.id, c.at, c.n))) continue;
    const list = candidates(S, e, x);
    if (!front && (!list.length || list[0].cost > 45) && beside(7).some((c) => attempt('beside', c.r.src.id, c.at, c.n))) continue;
    let ok = false, builds = 0;
    for (const l of list.slice(0, front ? 5 : 4)) {
      for (const alt of l.to.kind === 'stairs' && !l.grow ? [0, 1, 2, 3] : [0]) {
        if (builds > 9) break;
        const ed = write(S, l, alt);
        if (!ed) continue;
        f.rooms = ed.rooms; f.openings = ed.openings; builds++;
        if ((ok = attempt('hall', ed.id, l.mouth.at, l.mouth.n)) || missed) break;
      }
      if (ok) break;
    }
    if (ok) continue;
    if (front || host === 'lodging' || namedShared(e) || e.door === 'glass') beside(front ? 14 : 10).some((c) => attempt('shared', c.r.src.id, c.at, c.n));
  }
  if (done.length) mended.set(f, done);
}

const flights = (P: Plan) => new Map(stairFlights(P).map((s) => [P.rooms[s.link.room].src.id, s]));

function sound(J: Job, P: Plan, Q: Plan, e: Entrance, x: Exit, room: string, others: { q: Entrance; y: Exit }[]) {
  const y = J.pick(Q, e);
  if (!y || Q.rooms[y.door.a].src.id !== room) return false;
  const home = (R: Plan, i: number) => isHome(R.rooms[i].src, R.rooms[i].kind, J.host, J.L.kind);
  const at = landed(Q, y);
  if (home(Q, at.i)) return false;
  const hall = Q.rooms[y.door.a], d = y.door;
  if (hall.kind !== 'stairs' && (gap(d.at, x.door.at) > 0.5 || hall.src.id !== P.rooms[x.door.a].src.id)) {
    const clearAt = (p: XZ, m: number) => { const i = Q.roomAt(p[0], p[1]); return i >= 0 && !home(Q, i) && (edgeDist(Q.rooms[i].poly, p[0], p[1]) >= m || [[m, 0], [-m, 0], [0, m], [0, -m]].every(([a, b]) => { const k = Q.roomAt(p[0] + a, p[1] + b); return k >= 0 && !home(Q, k); })); };
    if (!clearAt(y.spot, 0.35) || ![0.8, 1.2].every((k) => clearAt([d.at[0] + d.n[0] * k, d.at[1] + d.n[1] * k], 0.45))) return false;
  }
  const free = spread(Q, [y.door.a], (i) => !home(Q, i));
  if (!Q.links.some((l) => free.has(l.room)) && Q.links.some((l) => l.room >= 0 && isCore(Q.rooms[l.room]))) return false;
  for (const dir of ['up', 'down'] as const) if (P.links.some((l) => l[dir]) && !Q.links.some((l) => l[dir])) return false;
  if (Q.links.length < P.links.length) return false;
  const now = new Map(Q.rooms.map((r) => [r.src.id, r]));
  for (const r of P.rooms) { const q = now.get(r.src.id); if (r.reached && q && !q.reached) return false; }
  if (Q.rooms.some((r) => !r.reached && !P.rooms.some((o) => o.src.id === r.src.id))) return false;
  for (const o of others) {
    const z = J.pick(Q, o.q);
    if (!z) return false;
    if (o.y === x ? z !== y : gap(z.door.at, o.y.door.at) > 1.5) return false;
  }
  const gaps = (R: Plan) => R.doors.filter((d) => d.b >= 0 && d.kind === 'open' && home(R, d.a) !== home(R, d.b)).length;
  if (gaps(Q) > gaps(P)) return false;
  const A = flights(P), B = flights(Q);
  for (const id of A.keys()) if (!B.has(id)) return false;
  for (const s of B.values()) {
    const r = Q.rooms[s.link.room], old = A.get(r.src.id);
    if (r.i === y.door.a && inRect(stairRect(s, 0.2), y.spot[0], y.spot[1])) return false;
    if (shut(Q, s) > (old ? shut(P, old) : 0)) return false;
  }
  return true;
}

function shut(P: Plan, s: Stair) {
  const r = P.rooms[s.link.room];
  if (r.doors.length < 2) return 0;
  const box = stairRect(s, 0.25), g = P.grid, k0 = g.idx(s.at[0], s.at[1]);
  if (k0 < 0) return 0;
  const ok = (k: number) => k >= 0 && P.cellRoom[k] === r.i && !P.block[k] && !inRect(box, g.cx(k), g.cz(k));
  const seen = new Set([k0]);
  for (const k of seen) for (const o of [k - 1, k + 1, k - g.w, k + g.w]) if (!seen.has(o) && ok(o)) seen.add(o);
  let n = 0;
  for (const d of r.doors) {
    const v: XZ = d.a === r.i ? d.n : [-d.n[0], -d.n[1]];
    if (P.nearest(d.at[0] + v[0] * 0.6, d.at[1] + v[1] * 0.6, 0.7, (k) => seen.has(k)) < 0) n++;
  }
  return n;
}
