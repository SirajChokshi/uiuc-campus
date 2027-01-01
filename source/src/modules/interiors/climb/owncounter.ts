

import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { boundsOf } from '../../../core/geo.ts';
import { closed, owns, type Choice } from '../../indoorlife/anchors.ts';
import type { Anchor, AnchorPlace } from '../../indoorlife/api.ts';
import type { Hall } from '../../indoorlife/rooms.ts';
import type { FloorInfo, InteriorFloor, InteriorLayout } from '../api.ts';
import { arrival } from '../gen/stairs.ts';
import type { Exit, PLink, Plan } from '../plan.ts';

interface Ready { b: Building; L: InteriorLayout; units?: unknown[] }
interface Shown { R: Ready; plan: Plan; info: FloorInfo; ways?: { exit?: Exit }[]; homes?: unknown[] }
interface Pair { b: Building; e: Entrance }
interface Host {
  live?: Shown | null;
  homesIn?: Map<string, unknown>;
  doors?: { query(x: number, z: number, r: number): Iterable<Pair> };
  walled?: { closed(b: Building, e: Entrance): boolean };
  site?: { offers(t: Pair): boolean; laidOut?(t: Pair): boolean; beside?(id: string, e: Entrance): unknown };
  entrances?(b: Building): Entrance[];
  passage?(b: Building, e: Entrance): unknown;
  floorBehind?(R: Ready, e: Entrance): InteriorFloor;
  exitFor?(P: Plan, e?: Entrance): Exit | undefined;
}

const OWN = 150;
const UNIT = 6;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const isXZ = (p: unknown): p is XZ => Array.isArray(p) && Number.isFinite(p[0] + p[1]);

const WORKING = /service|loading|garage|emergency|^exit|dock|freight|staff|utility|maintenance/i;
const WORKING_NAME = /\b(service|loading|docks?|deliver(y|ies)|emergency|exits?|egress|back ?stage|utility|maintenance|freight|staff|trash|refuse|dumpster|kitchen door|fire (door|escape))\b/i;
const isWorking = (e: Entrance) => WORKING.test(e.kind ?? '') || e.door === 'overhead' || (e.kind !== 'storefront' && WORKING_NAME.test(e.name ?? ''));

interface Climb { at: XZ; kind: PLink['kind']; up: boolean; down: boolean; part: number; lands: number }
interface WayIn { e: Entrance; part: number }

const stretchAt = (hall: Hall, p: XZ) => hall.W.partAt(p) || hall.W.partNear(p, 6);

function doorsOnto(H: Host, R: Ready, level: number): Entrance[] {
  const b = R.b, ring = b.polygon?.[0];
  if (!ring?.length || !H.doors || !H.entrances || !H.site) return [];
  const box = boundsOf(ring), ents = H.entrances(b), out: Entrance[] = [];
  const r = Math.max(box.maxX - box.minX, box.maxZ - box.minZ) / 2 + 40;
  for (const t of new Set(H.doors.query((box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2, r))) {
    if (t.b?.id !== b.id || !isXZ(t.e?.at) || out.includes(t.e)) continue;
    if (!ents.some((q) => q === t.e || gap(q.at, t.e.at) < 0.3)) continue;
    if (H.passage?.(b, t.e) || !H.site.offers(t) || H.walled?.closed(b, t.e)) continue;
    if (H.site.beside?.(b.id, t.e) || H.site.laidOut?.(t) === false) continue;
    if (H.floorBehind!(R, t.e)?.level === level) out.push(t.e);
  }
  return out;
}

interface Seen { level: number; rooms: Map<string, number[]>; doors: WayIn[]; climbs: Climb[] }
interface Visit { R: Ready; floors: Map<number, Seen>; hall?: WeakRef<Hall>; here?: Seen }

function look(H: Host, S: Shown, hall: Hall): Seen {
  const P = S.plan, W = hall.W, level = S.info.level, room = hall.survey.grid.room;
  const on = (p: XZ) => stretchAt(hall, P.frame.toWorld(p[0], p[1]));
  const by = new Map<number, number[]>();
  for (let k = 0; k < W.part.length; k++) {
    const t = W.part[k], r = room[k];
    if (!t || r < 0) continue;
    const l = by.get(r);
    if (!l) by.set(r, [t]); else if (l[l.length - 1] !== t && !l.includes(t)) l.push(t);
  }
  const rooms = new Map<string, number[]>();
  for (const [r, l] of by) if (hall.places[r] && hall.survey.reached(r)) rooms.set(hall.places[r].info.room.id, l);
  const doors: WayIn[] = [];
  for (const e of doorsOnto(H, S.R, level)) {
    const x = H.exitFor!(P, e);
    if (!x || S.ways?.some((w) => w.exit === x)) continue;
    const part = on(x.land ?? x.spot);
    if (part) doors.push({ e, part });
  }
  const climbs = P.links.filter((k) => k.up || k.down).map((k) => ({ at: P.frame.toWorld(k.at[0], k.at[1]), kind: k.kind, up: k.up, down: k.down, part: on(k.spot), lands: on(arrival(P, k).at) }));
  return { level, rooms, doors, climbs };
}

const visits = new WeakMap<object, Visit>();

function seen(floor: FloorInfo, hall: Hall, H: Host | undefined) {
  const S = H?.live;
  if (!H || !S?.plan || S.info !== floor || !S.R?.b || !hall.W || !H.exitFor || !H.floorBehind) return undefined;
  if (S.R.units?.length || S.homes?.length || H.homesIn?.has(S.R.b.id)) return undefined;
  let V = visits.get(H);
  if (V?.R !== S.R) visits.set(H, (V = { R: S.R, floors: new Map() }));
  if (V.hall?.deref() !== hall) {
    V.here = look(H, S, hall); V.hall = new WeakRef(hall);
    V.floors.set(floor.level, V.here);
  }
  return { V, here: V.here! };
}

function across(k: Climb, there: Seen) {
  const c = (m: Climb) => gap(m.at, k.at) + (m.kind === k.kind ? 0 : 8);
  return there.climbs.reduce<Climb | undefined>((m, n) => (!m || c(n) < c(m) ? n : m), undefined);
}

function mayClimb(V: Visit, from: Seen, part: number, goal: number, goals?: Set<number>) {
  const order = V.R.L.floors.map((f) => f.level), end = order.indexOf(goal), there = V.floors.get(goal);
  const opens = (k: Climb, d: number) => (d > 0 ? k.up : k.down);
  const done = new Set<string>(), todo: [Seen, number][] = [[from, part]];
  while (todo.length) {
    const [F, p] = todo.pop()!, key = `${F.level}/${p}`, i = order.indexOf(F.level);
    if (done.has(key)) continue;
    done.add(key);
    if (F.level === goal && (!goals || goals.has(p))) return true;
    for (const k of F.climbs) {
      if (k.part && k.part !== p) continue;
      for (const d of [1, -1]) {
        if (!opens(k, d) || i + d < 0 || i + d >= order.length) continue;
        for (let j = i + d; j >= 0 && j < order.length; j += d) {
          const next = V.floors.get(order[j]);
          if (j === end && !goals) return true;
          if (next) {
            const m = across(k, next);
            if (!m?.part) return true;
            todo.push([next, m.part]);
            if (m.lands && m.lands !== m.part) todo.push([next, m.lands]);
          } else if (!goals || !there) {
            if (k.kind !== 'elevator') return true;
          } else if (there.climbs.some((m) => (!m.part || goals.has(m.part) || goals.has(m.lands)) && (j > end ? m.up : m.down))) {
            return true;
          }
          if (k.kind !== 'elevator') break;
        }
      }
    }
  }
  return false;
}

export function keptApart(a: Anchor, list: Choice[], floor: FloorInfo, hall: Hall, part: number, services: { interiors?: object }): AnchorPlace | null {
  if (a.type !== 'shop' || !part || !list.length || list[0].score >= OWN) return null;
  try {
    const got = seen(floor, hall, services.interiors as Host | undefined);
    if (!got || hall.W.partArea(part) < UNIT) return null;
    const { V, here } = got, kindOf = (c: Choice) => hall.survey.kindOf(c.room);
    const own = list.filter((c) => c.score < OWN);
    const mine = own.filter((c) => owns(c.room, a.id, a.name) >= 2 && !closed(c.room, kindOf(c)));
    if (!mine.length) return null;
    if (own.some((c) => c.level === here.level && here.rooms.get(c.room.id)?.includes(part))) return null;
    const named = (e: Entrance) => !!e.name && owns({ id: '', kind: '', name: e.name, polygon: [] }, a.id, a.name) >= 1;
    const served = mine.find((c) => {
      const F = V.floors.get(c.level), on = F?.rooms.get(c.room.id);
      return !!on && F!.doors.some((d) => on.includes(d.part) && (!isWorking(d.e) || named(d.e)));
    });
    if (!served) return null;
    const goals = new Map<number, Set<number>>();
    for (const c of own) {
      const s = goals.get(c.level) ?? new Set<number>();
      for (const p of V.floors.get(c.level)?.rooms.get(c.room.id) ?? []) s.add(p);
      goals.set(c.level, s);
    }
    for (const [l, s] of goals) if (V.floors.has(l) ? s.size && mayClimb(V, here, part, l, s) : mayClimb(V, here, part, l)) return null;
    return { level: here.level, floor: '', roomId: '', room: '', near: served.room.polygon?.[0]?.[0] ?? a.at, absent: true };
  } catch (err) {
    console.warn('[interiors] could not tell whose counter this is', err);
    return null;
  }
}
