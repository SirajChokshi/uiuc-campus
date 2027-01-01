import { stepAside } from './nprompt/aside.ts';
import type { XZ } from '../../core/data.ts';
import { centroid } from '../../core/geo.ts';
import { counterKeptOut, partedFloor } from '../interiors/climb/ownshops-held.ts';
import type { FloorSurvey, InteriorLayout, InteriorRoom, RoomInfo } from '../interiors/api.ts';
import { choices, closed, spotFor, type Choice } from './anchors.ts';
import type { Anchor, AnchorPlace } from './api.ts';
import { beside, dist, yawTo, type Walks } from './grid.ts';
import { onItsFloor } from './nprompt/floor.ts';
import type { Hall } from './rooms.ts';

type Way = FloorSurvey['ways'][number];
type Spot = NonNullable<AnchorPlace['spot']>;

export function stamp(L: InteriorLayout) {
  let h = 0;
  const mix = (v: number) => { h = (Math.imul(h, 31) + (Math.round(v * 10) | 0)) | 0; };
  for (const f of Array.isArray(L?.floors) ? L.floors : []) {
    if (!f) continue;
    mix(f.level);
    for (const r of Array.isArray(f.rooms) ? f.rooms : []) {
      if (!r) continue;
      const ring = r.polygon?.[0] ?? [];
      mix(ring.length); mix((r.kind?.length ?? 0) * 7 + (r.name?.length ?? 0) * 3 + (r.tenant?.length ?? 0));
      for (const p of ring.length ? [ring[0], ring[ring.length >> 1]] : []) { mix(p[0]); mix(p[1]); }
    }
  }
  return h;
}

export class Stay {
  readonly layout: InteriorLayout;
  readonly stamp: number;
  private lists = new Map<string, Choice[]>();
  private shut = new Set<string>();
  private missed = new Map<string, Set<number>>();
  lift?: number;

  constructor(layout: InteriorLayout) { this.layout = layout; this.stamp = stamp(layout); }
  same(L: InteriorLayout) { return L === this.layout && stamp(L) === this.stamp; }

  choices(a: Anchor, kindOf: (r: InteriorRoom) => string, level?: number, live?: RoomInfo[]) {
    if (counterKeptOut(this.layout, a)) return [];
    const key = `${a.type}:${a.id}`, had = this.lists.get(key);
    if (had) return had;
    let L = this.layout;
    const floors = Array.isArray(L.floors) ? L.floors : [], f = floors.find((q) => q?.level === level);
    if (level !== undefined && live?.length) {
      const known = new Set((Array.isArray(f?.rooms) ? f.rooms : []).map((r) => r?.id)), more = live.map((r) => r.room).filter((r) => r && !known.has(r.id));
      if (!f) L = { ...L, floors: [...floors, { level, y: 0, height: 3, openings: [], rooms: more }] };
      else if (more.length) L = { ...L, floors: floors.map((q) => (q === f ? { ...q, rooms: [...(Array.isArray(q.rooms) ? q.rooms : []), ...more] } : q)) };
    }
    const found = choices(a, L, kindOf), list = a.type === 'shop' ? onItsFloor(found, Number.isFinite(a.level) ? a.level! : 0) : found;
    this.lists.set(key, list);
    return list;
  }
  forget() { this.shut.clear(); this.missed.clear(); }

  find(a: Anchor, level: number, hall: Hall, part: number, from: XZ): AnchorPlace | null {
    if (counterKeptOut(this.layout, a)) return { level, floor: '', roomId: '', room: '', near: a.at ?? from, absent: true };
    const S = hall.survey, W = hall.W, key = `${a.type}:${a.id}`, list = this.choices(a, (r) => S.kindOf(r), level, hall.places.map((p) => p.info));
    const id = (c: Choice) => `${c.level}/${c.room.id}`;
    let missed = false, tried = 0;
    const on = (c: Choice): AnchorPlace | null => {
      const i = hall.index(c.room.id);
      if (i < 0 || !S.reached(i) || (part && !W.holds(i, part)) || tried++ > 12) return null;
      const p = hall.places[i], found = spotFor(a, hall, p, part || undefined), spot = found && stepAside(found, hall);
      if (!spot || (part && W.part[W.idx(spot.at[0], spot.at[1])] !== part)) return null;
      return { level, floor: S.floorName(level), roomId: p.info.room.id, room: p.info.room.name ?? '', near: spot.at, y: spot.y, spot };
    };
    for (const c of list) {
      if (c.level === level) {
        if (c === list[0] && a.type === 'shop' && part && partedFloor(this.layout, level)) { const i = hall.index(c.room.id); if (i >= 0 && S.reached(i) && !W.holds(i, part)) return { level, floor: '', roomId: '', room: '', near: a.at, absent: true }; }
        const hit = on(c);
        if (hit) { this.shut.delete(id(c)); return hit; }
        if (!missed) this.missed.set(key, (this.missed.get(key) ?? new Set()).add(level));
        this.shut.add(id(c)); missed = true;
        continue;
      }
      if (this.shut.has(id(c))) continue;
      if (missed && (c.score > 550 || this.missed.get(key)!.size > 1)) continue;
      if (!leads(this.layout, hall, level, c.level, part).length) continue;
      const up = this.layout.floors.find((f) => f?.level === c.level)?.y, y = this.lift !== undefined && Number.isFinite(up) ? this.lift + up! : undefined;
      return { level: c.level, floor: S.floorName(c.level), roomId: c.room.id, room: c.room.name ?? '', near: centroid(c.room.polygon[0]), ...(y !== undefined && { y }) };
    }
    return byTheDoor(a, level, hall, part, from);
  }
}

export function usable(W: Walks, part: number, w: { at: XZ; land?: XZ; radius: number }) {
  if (!part) return true;
  const near = W.partAt(w.land ?? w.at);
  if (near === part) return true;
  return W.near(w.at, Math.max(1, w.radius - 0.5), (k) => W.part[k] === part) >= 0;
}

export function leads(L: InteriorLayout, hall: Hall, level: number, goal: number, part: number): Way[] {
  const all = Array.isArray(L.floors) ? L.floors : [], i = all.findIndex((f) => f?.level === level), j = all.findIndex((f) => f?.level === goal);
  if (j < 0 || i === j) return [];
  const up = i < 0 ? goal > level : j > i;
  return hall.survey.ways.filter((w) => (up ? w.up : w.down) && usable(hall.W, part, w));
}

export function stretch(hall: Hall, p: XZ) {
  p = hall.survey.level?.out(p) ?? p;
  return hall.W.partAt(p) || hall.W.partNear(p, 6);
}

function landing(hall: Hall, p: XZ, part: number) {
  const W = hall.W, on = (c: number) => (!part || W.part[c] === part) && hall.survey.reached(W.g.room[c]);
  const k0 = W.near(p, 6, on);
  if (k0 < 0) return -1;
  const o = W.at(k0), ways = hall.survey.ways.filter((w) => dist(w.at, o) < 12);
  const k = W.near(o, 5, (c) => on(c) && W.room(c) >= 0.2 && !ways.some((w) => dist(w.at, W.at(c)) < Math.min(w.radius, 2.4) + 0.3) && W.clear(o, W.at(c)));
  return k >= 0 ? k : k0;
}

function byTheDoor(a: Anchor, level: number, hall: Hall, part: number, from: XZ): AnchorPlace | null {
  const S = hall.survey, W = hall.W;
  const ways = S.ways.filter((w) => usable(W, part, w)).sort((m, n) => +(n.kind === 'exit') - +(m.kind === 'exit'));
  let k = ways[0] ? landing(hall, ways[0].land, part) : -1;
  if (k < 0) for (const p of hall.places) {
    if (S.reached(p.i) && !closed(p.info.room, p.info.kind) && (k = W.cellIn(p.i, part)) >= 0) break;
  }
  if (k < 0) k = landing(hall, from, part);
  if (k < 0) return null;
  const at = W.at(k), p = hall.places[W.g.room[k]], door = ways[0]?.at;
  const yaw = door && dist(door, at) > 0.5 ? yawTo(door, at) : p.info.spot.yaw;
  const spot: Spot = { at, y: p.info.floorY, yaw, look: beside(at, yaw, 1), radius: a.type === 'rite' ? 3.2 : 2.8, from: [], fore: S.ways.some((w) => dist(w.at, at) < w.radius + 0.3) };
  return { level, floor: S.floorName(level), roomId: p.info.room.id, room: p.info.room.name ?? '', near: at, y: spot.y, spot, fallback: true };
}
