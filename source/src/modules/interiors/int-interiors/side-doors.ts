
import { levelOff } from '../hillclimb/walkin-dh-seat2-hook.ts';
import type { AssetEntry } from '../../../core/assets.ts';
import type { Business, Entrance, XZ } from '../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { routingOf, type Route } from '../door-routes.ts';
import { isService } from '../far-doors.ts';
import { edgeDist, inPoly, inRect, nearestEdge } from '../geom.ts';
import { droppedSide, fixedPairs, fixedSide, guessLevel, riseCost, sideLevel } from '../hillclimb/walkin-dh-pair.ts';
import { ahead, boundDoors, fittingOf, fold, isOwnDoor } from '../hero-site.ts';
import { gap, roomIn, type HeroExit, type HeroLevel, type HeroRoom, type HeroSpec, type Place } from '../hero-spec.ts';
import { nameSideDoors, tenantOf } from './side-names.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pts = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(fin);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

const LOOSE = 15;
const RISE = 3.5;
const STOREY = 2.4;
const DEEP = 8, ASIDE = 3.5;
const SHARE = 0.33;
const MOST = 11;

const PASSAGE = /^(corridor|hall|hallway|lobby|vestibule|atrium|concourse|foyer|entry|prefunction|passage|gallery|exhibit|lounge|study_lounge|dining|dining_hall|food_court|reading_room|library|ballroom|event_hall|bank_hall|platform_hall|game_room)$/;

const FILLER = new Set(['the', 'of', 'and', 'at', 'to', 'door', 'doors', 'entrance', 'entrances', 'entry', 'main', 'side', 'north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest', 'st', 'street', 'ave', 'avenue', 'dr', 'drive', 'rd', 'road', 'illinois', 'center', 'centre', 'hall', 'building', 'lobby', 'accessible', 'public', 'university', 'terrace', 'patio', 'courtyard', 'court', 'wing']);
const clean = (s: string | undefined) => (s ?? '').replace(/\([^)]*\)/g, ' ');
const words = (s: string | undefined) => fold(clean(s)).split(' ').filter((w) => w.length > 2 && !FILLER.has(w));
function sameName(a: string | undefined, b: string | undefined) {
  const m = fold(clean(a)), n = fold(clean(b));
  if (!m || !n) return false;
  if (m === n) return true;
  const p = words(a), q = new Set(words(b));
  return p.length > 0 && p.some((w) => q.has(w));
}

interface Side { spec: HeroSpec; x: HeroExit; l: HeroLevel; r: HeroRoom; want: XZ; known: Place; used: boolean; crowded: boolean }
const sides = new WeakMap<Place, Side>();
const bySpec = new WeakMap<HeroSpec, Side[]>();

function exitRecords(e: AssetEntry): Obj[] {
  const s = obj(e.extra?.interior), given = (Array.isArray(s.exits) ? s.exits : []).map(obj).filter((x) => pts(x.at, 2) || pts(x.at, 3));
  return [...given.filter((x) => x.main === true), ...given.filter((x) => x.main !== true)];
}

const off = (r: HeroRoom, at: XZ) => (inRect(r.box, ...at) && inPoly(r.room.polygon, ...at) ? 0 : edgeDist(r.room.polygon, ...at));
const rise = (r: HeroRoom, y: number) => Math.min(Math.abs(r.y - y), Math.abs(r.spot.y - y));

function roomBehind(spec: HeroSpec, d: Entrance, y: number, ok: (r: HeroRoom) => boolean = () => true) {
  const probe = ahead(d.at, d.yaw, -2.5);
  let best: { l: HeroLevel; r: HeroRoom; want: XZ; c: number } | undefined;
  for (const l of spec.levels) {
    if (!inRect(l.box, ...d.at, DEEP) || l.low > y + STOREY || l.y + l.h < y - STOREY) continue;
    const level = l.rooms.filter((r) => rise(r, y) < STOREY && ok(r));
    if (!level.length) continue;
    let hit: HeroRoom | null = null, depth = Infinity, at: XZ = probe;
    for (let k = 0.5; k <= DEEP && !hit; k += 0.5) {
      at = ahead(d.at, d.yaw, -k);
      const r = roomIn(l, ...at, y);
      if (r && rise(r, y) < STOREY && ok(r)) { hit = r; depth = k; }
    }
    let r = hit, aside = 0;
    if (!r || depth > 4.5) {
      const near = level.filter((q) => inRect(q.box, ...probe, ASIDE)).map((q) => ({ q, k: off(q, probe) })).filter((q) => q.k <= ASIDE).sort((m, n) => m.k - n.k)[0];
      if (near && (!r || near.k + 2.5 < depth)) {
        r = near.q; aside = near.k;
        const e = nearestEdge(r.room.polygon, ...probe);
        at = [e.x, e.z];
      }
    }
    if (!r || !PASSAGE.test(r.room.kind) || r.area < 6) continue;
    const straight = r === hit && !aside;
    if (!straight || depth > 4.5) {
      if (spec.hops.some((h) => h.leave && h.id !== 'onward' && h.to.level === l.level && gap(h.to.at, probe) < 4)) continue;
      let all = 0, built = 0;
      for (let i = -10; i <= 10; i += 2) for (let j = 1; j <= 13; j += 2) {
        const p = ahead(d.at, d.yaw, -j, i);
        if (!inPoly(spec.b.polygon, ...p)) continue;
        all++;
        const q = roomIn(l, ...p, y);
        if (q && rise(q, y) < STOREY) built++;
      }
      if (built < SHARE * Math.max(all, 1)) continue;
    }
    const k = Math.min(1, 1.5 / (gap(at, r.spot.at) || 1));
    const want: XZ = [at[0] + (r.spot.at[0] - at[0]) * k, at[1] + (r.spot.at[1] - at[1]) * k];
    const c = gap(want, d.at) + rise(r, y);
    if (!best || c < best.c) best = { l, r, want, c };
  }
  return best;
}

const knownOn = (spec: HeroSpec, l: HeroLevel, r: HeroRoom): Place[] =>
  [r.spot, ...[...spec.exits.map((x) => x.inside), spec.spawn, ...spec.hops.filter((h) => h.leave).map((h) => h.at)].filter((p) => p.level === l.level && roomIn(l, ...p.at, p.y) === r)];

export function routeSideDoors(spec: HeroSpec, e: AssetEntry, height: (d: Entrance) => number, tenants: readonly Business[] = [], others: readonly HeroSpec[] = []) {
  const R = routingOf(spec);
  if (!R) return;
  const s = obj(e.extra?.interior), raw = exitRecords(e), B = boundDoors(spec), [ox, oy, oz] = spec.origin;
  const sh = obj(s.portal).shift, [sx, sy, sz] = pts(sh, 3) ? sh : [0, 0, 0];
  const nameOf = (x: HeroExit) => str(raw[spec.exits.indexOf(x)]?.name);
  const street = (x: HeroExit): XZ => [x.at.at[0] - sx, x.at.at[1] - sz];
  const up = (x: HeroExit, d: Entrance) => Math.min(Math.abs(x.at.y - sy - height(d)), Math.abs(x.at.y - spec.lift - levelOff(spec.origin, x.at.level) - sy - height(d)));
  const turn = (x: HeroExit, d: Entrance) => (fin(d.yaw) ? Math.abs(wrapAngle(x.at.yaw - d.yaw)) : 0);
  const fits = (x: HeroExit, r: Route) => { const b = B?.of(x); return (!b || b === r.b) && up(x, r.door) <= RISE && guessLevel(spec, x, r.door, height(r.door)); };
  const theirs = (r: Route) => others.some((o) => { const p = ahead(r.door.at, r.door.yaw, -2.5); return o.levels.some((l) => { const q = roomIn(l, ...p, height(r.door)); return !!q && rise(q, height(r.door)) < STOREY; }); });
  const open = () => R.routes.filter((r) => r.why === 'behind' && r.b === spec.b.id && !isOwnDoor(r.door) && !isService(r.door)
    && (fixedSide(spec, r.door) || (r.door.kind !== 'storefront' && r.door.kind !== 'shop' && !tenantOf(spec, r.door, tenants) && !theirs(r))));
  const lead = (r: Route, x: HeroExit, why: string) => Object.assign(r, { to: 'exit', exit: x, why, off: gap(street(x), r.door.at) });

  const pairs: { x: HeroExit; r: Route; c: number }[] = [];
  spec.exits.forEach((x, i) => {
    if (x.matched || x.serves || fixedPairs(spec).has(x) || !R.routes.some((r) => r.door === x.door)) return;
    const o = Array.isArray(raw[i]?.outside) ? { at: raw[i].outside } : obj(raw[i]?.outside);
    const step: XZ | null = pts(o.at, 2) ? [o.at[0] + ox - sx, o.at[1] + oz - sz] : pts(o.at, 3) ? [o.at[0] + ox - sx, o.at[2] + oz - sz] : null;
    const oy1 = oy + levelOff(spec.origin, x.at.level), stepY = pts(o.at, 3) ? o.at[1] + oy1 - sy : fin(o.y) ? o.y + oy1 - sy : undefined;
    for (const r of open()) {
      if (fixedSide(spec, r.door)) continue;
      const d = r.door, far = gap(street(x), d.at), named = sameName(d.name, nameOf(x));
      const atStep = !!step && gap(step, d.at) <= 3 && (stepY === undefined || Math.abs(stepY - height(d)) <= RISE);
      if (far > LOOSE || !(atStep || (fits(x, r) && (named || turn(x, d) < 0.8)))) continue;
      pairs.push({ x, r, c: far + riseCost(spec, x, d, height(d), up(x, d) * 0.5) - (atStep ? 10 : 0) - (named ? 10 : 0) });
    }
  });
  for (const { x, r } of pairs.sort((m, n) => m.c - n.c)) {
    if (x.matched || r.to === 'exit') continue;
    lead(r, x, 'loose');
    x.door = r.door; x.matched = true;
  }

  const made: Side[] = [];
  let n = 0;
  if (!sx && !sy && !sz) for (const r of open()) {
    const d = r.door, y = height(d), land = (room: HeroRoom, known: Place) => (Math.abs(known.y - room.y) > 0.3 ? known.y : room.y);
    const nearest = (l: HeroLevel, room: HeroRoom, want: XZ) => knownOn(spec, l, room).sort((m, n) => gap(m.at, want) - gap(n.at, want))[0];
    const any = roomBehind(spec, d, y), sound = (q: typeof any) => !!q && gap(q.want, d.at) <= MOST;
    const even = (q: typeof any) => sound(q) && sideLevel(spec, d, y, land(q!.r, nearest(q!.l, q!.r, q!.want)));
    const got = !sound(any) || even(any) ? any : roomBehind(spec, d, y, (q) => sideLevel(spec, d, y, q.y) || sideLevel(spec, d, y, q.spot.y));
    if (!sound(any)) continue;
    const id = `side${n++}`;
    if (!even(got) || droppedSide(spec, id)) continue;
    const { l, r: room, want } = got!, known = nearest(l, room, want);
    const yaw = gap(want, known.at) > 2 ? yawFromDir(known.at[0] - want[0], known.at[1] - want[1]) : wrapAngle((fin(d.yaw) ? d.yaw : 0) + Math.PI);
    const inside: Place = { at: want, y: land(room, known), yaw, level: l.level };
    const x: HeroExit = { id, at: { at: d.at, y: inside.y, yaw: d.yaw, level: l.level }, inside, door: d, matched: true, width: d.width ?? 1.6, main: false };
    const side = { spec, x, l, r: room, want, known, used: false, crowded: false };
    sides.set(inside, side); made.push(side);
    lead(r, x, 'inside');
  }
  if (made.length) bySpec.set(spec, made);

  for (const r of open()) {
    const x = spec.exits.filter((q) => q.matched && gap(q.inside.at, r.door.at) <= MOST + 1 && fits(q, r) && sameName(r.door.name, nameOf(q)))
      .sort((m, n) => gap(m.inside.at, r.door.at) - gap(n.inside.at, r.door.at))[0];
    if (x) lead(r, x, 'named');
  }
  nameSideDoors(spec, R, tenants, height);
}

type Footing = (x: number, y: number, z: number) => number | undefined;

function promptsNear(spec: HeroSpec, l: HeroLevel, at: XZ) {
  const all: [XZ, number, number][] = [
    ...spec.hops.filter((h) => h.at.level === l.level).map((h): [XZ, number, number] => [h.at.at, h.at.y, 2.3]),
    ...(fittingOf(spec)?.links ?? []).filter((k) => k.at.level === l.level).map((k): [XZ, number, number] => [k.at.at, k.at.y, 2.5]),
    ...spec.seats.filter((q) => q.level === l.level).map((q): [XZ, number, number] => [q.at, q.floor, 1.8]),
    ...(spec.marks ?? []).filter((q) => q.level === l.level).map((q): [XZ, number, number] => [q.at, q.y, Math.min(q.radius ?? 2, 3) + 0.3]),
    ...spec.exits.filter((x) => x.inside.level === l.level).map((x): [XZ, number, number] => [x.inside.at, x.inside.y, 1.5]),
  ];
  return all.filter(([q]) => gap(q, at) < 12);
}

export function sideArrival(p: Place | undefined, footing: Footing, ready: boolean): Place | undefined {
  const S = p && sides.get(p);
  if (!p || !S || !ready) return p;
  S.used = true;
  const { l, r, want, known } = S, busy = promptsNear(S.spec, l, want);
  const crowded = (at: XZ) => busy.some(([q, y, k]) => gap(q, at) < k && Math.abs(y - known.y) < 2.5);
  const floor = (at: XZ) => {
    if (roomIn(l, ...at, known.y) !== r || edgeDist(r.room.polygon, ...at) < 0.5) return undefined;
    const y = footing(at[0], known.y, at[1]) ?? footing(at[0], r.y, at[1]);
    return y === undefined || Math.min(Math.abs(y - known.y), Math.abs(y - r.y)) > 0.8 ? undefined : y;
  };
  const tries: XZ[] = [], n = Math.ceil(gap(want, known.at) / 0.5);
  for (let i = 0; i < n; i++) {
    const k = i / n, q: XZ = [want[0] + (known.at[0] - want[0]) * k, want[1] + (known.at[1] - want[1]) * k];
    if (gap(q, S.x.door.at) > MOST + 1) break;
    tries.push(q);
  }
  for (let d = 0.75; d <= 4.5; d += 0.75) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, q: XZ = [want[0] + Math.cos(a) * d, want[1] + Math.sin(a) * d];
    if (gap(q, S.x.door.at) <= MOST + 1) tries.push(q);
  }
  const land = (at: XZ, y: number) => { Object.assign(p, { at, y }); S.crowded = crowded(at); return p; };
  for (const any of [false, true]) {
    const fits = (at: XZ) => any || !crowded(at);
    if (gap(known.at, want) <= 3 && fits(known.at)) return land(known.at, known.y);
    for (const q of tries) {
      const y = fits(q) ? floor(q) : undefined;
      if (y !== undefined) return land(q, y);
    }
  }
  return land(known.at, known.y);
}

export function sideWayOut(spec: HeroSpec, label: string, on: () => boolean, leave: (x: HeroExit) => void) {
  const here = () => bySpec.get(spec)?.find((S) => S.used);
  if (!bySpec.has(spec)) return null;
  return {
    label, reach: false as const,
    get radius() { return here()?.crowded ? 0.9 : 1.6; },
    get priority() { return here()?.crowded ? 1.5 : 0; },
    at: () => { const p = here()?.x.inside ?? spec.spawn; return { x: p.at[0], y: p.y, z: p.at[1] }; },
    enabled: () => !!here() && on(),
    run: () => { const S = here(); if (S) leave(S.x); },
  };
}
export function endSideVisit(spec: HeroSpec) { for (const S of bySpec.get(spec) ?? []) S.used = false; }
