import type { Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { noEntry } from '../fix/walls-smooth.ts';
import type { InteriorFloor } from '../api.ts';
import { tieStairway, tiedExit } from '../climb/hallentry-pin.ts';
import { clamp, edgeDist, segDist, type Frame2 } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Door, Exit, PRoom, Plan, Wall } from '../plan.ts';
import { pinFoyers, pinnedExit } from '../fix/foyers-pin.ts';

export const MATCH = 5;
const FALLBACK = 7.5, ADRIFT = 10;
const SHARE = 30;
const SLIP = 0.2, SQUARE = 0.9855;
const INWARD = 1.6, OUTWARD = 1;
const LEAST = 1.1;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const sameDoor = (a: Entrance, b: Entrance) => a === b || gap(a.at, b.at) < 0.05;
export const isWayIn = (e: Entrance) => (!e.kind || e.kind === 'storefront') && e.door !== 'overhead';

const COMMONS = new Set<Kind>(['library', 'lounge', 'gallery', 'dining', 'stands', 'garage']);
export const isOpenWay = (r: PRoom) => !r.src.unit && !r.src.home && (isCirculation(r.kind) || (COMMONS.has(r.kind) && !r.src.tenant && r.area >= (r.kind === 'lounge' ? 50 : 100)));
const hall = (r: PRoom) => isCirculation(r.kind) && !r.src.unit && !r.src.home;

const SHUT = new Set<Kind>(['restroom', 'bathroom', 'elevator', 'stairs', 'reserved']);
const SERVICE = new Set<Kind>(['storage', 'mechanical', 'kitchen_pro', 'kitchen', 'locker']);
const PRIVATE = new Set<Kind>(['dorm', 'bedroom', 'apartment']);
const SHARED = new Set<Kind>(['lounge', 'library', 'gallery', 'dining', 'ballroom', 'mailroom', 'shop', 'cafe', 'restaurant', 'bar', 'bank', 'counter', 'salon']);
const WORKS = /warehouse|workshop|garage|auto|storage|util|agri|farm|barn|greenhouse|industrial|parking/;

export interface Seats {
  doors: Entrance[];
  kept: Entrance[];
  owners: Map<string, string>;
  kind: string;
  whole: boolean;
  was?: Map<Entrance, XZ>;
}
const recorded = new WeakMap<InteriorFloor, Seats>();
export const recordSeats = (f: InteriorFloor, s: Seats) => { recorded.set(f, s); };
export const seatsOf = (f: InteriorFloor) => recorded.get(f);
const apart = new Set<string>(), spotKey = (e: Entrance) => `${e.at[0].toFixed(1)},${e.at[1].toFixed(1)}`;
export const keepApart = (doors: readonly Entrance[]) => { for (const e of doors) if (e.kind === 'garage') apart.add(spotKey(e)); };
const isApart = (e: Entrance) => apart.size > 0 && e.kind === 'garage' && apart.has(spotKey(e));

export interface Ray { at: XZ;   n: XZ }
export function rayOf(F: Frame2, e: Entrance): Ray {
  const [x, z] = yawForward((Number(e.yaw) || 0) - F.angle);
  return { at: F.toLocal(e.at[0], e.at[1]), n: [-x, -z] };
}
export function meet(ray: Ray, a: XZ, b: XZ, n: XZ): { t: number; d: number } | null {
  const face = n[0] * ray.n[0] + n[1] * ray.n[1];
  if (face < SQUARE) return null;
  const d = ((a[0] - ray.at[0]) * n[0] + (a[1] - ray.at[1]) * n[1]) / face;
  if (d > INWARD || d < -OUTWARD) return null;
  const len = gap(a, b) || 1, t = ((ray.at[0] + ray.n[0] * d - a[0]) * (b[0] - a[0]) + (ray.at[1] + ray.n[1] * d - a[1]) * (b[1] - a[1])) / len;
  return t < -SLIP || t > len + SLIP ? null : { t, d };
}

export function fitOn(len: number, t: number, want: number, taken: [number, number][] = [], slip = SLIP): { t: number; w: number } | null {
  const edge = len >= want + 0.24 ? 0.12 : 0.05;
  let lo = edge, hi = len - edge;
  for (const [a, b] of taken) { if (b <= t) lo = Math.max(lo, b); else if (a >= t) hi = Math.min(hi, a); else return null; }
  const least = Math.min(LEAST, len - 0.1);
  if (hi - lo < least) return null;
  const c = clamp(t, lo + least / 2, hi - least / 2);
  if (Math.abs(c - t) > slip) return null;
  const roomy = Math.min(want, hi - lo, 1.4), s = clamp(c, lo + roomy / 2, hi - roomy / 2), m = Math.abs(s - t) <= slip ? s : c;
  return { t: m, w: Math.min(want, 2 * Math.min(m - lo, hi - m)) };
}

type Landing = { at: XZ; n: XZ; room: number };
export interface Bench {
  cut(w: Wall, t: number, width: number, kind: 'exit', h?: number, margin?: number): Door | null;
  bound: Map<Door, Entrance[]>;
  through: Map<Door, number>;
  arrivals: Map<Door, Landing>;
  given: Entrance[];
  open(x: number, z: number): boolean;
}

const inward = (w: Wall): XZ => (w.left >= 0 ? [-w.dz, w.dx] : [w.dz, -w.dx]);
const onWall = (w: Wall, t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
const tOf = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);

function bodies(p: Plan) {
  const of = new Int32Array(p.rooms.length).fill(-1), size: number[] = [];
  for (const r of p.rooms) {
    if (of[r.i] >= 0) continue;
    const seen = [r.i], g = size.length;
    of[r.i] = g;
    let a = 0;
    for (const i of seen) {
      a += p.rooms[i].area;
      for (const d of p.rooms[i].doors) if (d.b >= 0 && of[across(d, i)] < 0) { of[across(d, i)] = g; seen.push(across(d, i)); }
    }
    size.push(a);
  }
  return { of: (i: number) => of[i], size: (i: number) => size[of[i]] };
}

function flatten(p: Plan, ray: Ray, len: number): { w: Wall; used: Set<Wall> } | undefined {
  const at = ray.at, off = (w: Wall) => segDist(at[0], at[1], w.a, w.b).d;
  const bits = p.walls.filter((w) => (w.left < 0) !== (w.right < 0) && w.len < 1.6 && !w.cuts.length && gap(w.a, at) < 6);
  let seed: Wall | undefined;
  for (const w of bits) if (off(w) < 2.5 && (!seed || off(w) < off(seed))) seed = w;
  if (!seed) return undefined;
  const side = Math.max(seed.left, seed.right);
  const line = bits.filter((w) => Math.max(w.left, w.right) === side).map((w) => ({ w, a: w.left >= 0 ? w.a : w.b, z: w.left >= 0 ? w.b : w.a }));
  const run = [line.find((s) => s.w === seed)!];
  for (let i = 0; i < 8; i++) { const s = line.find((q) => q.a === run[run.length - 1].z && !run.includes(q)); if (!s) break; run.push(s); }
  for (let i = 0; i < 8; i++) { const s = line.find((q) => q.z === run[0].a && !run.includes(q)); if (!s) break; run.unshift(s); }
  const mid = run.findIndex((s) => s.w === seed);
  let best: { i: number; j: number; cost: number } | undefined;
  for (let i = 0; i <= mid; i++) for (let j = mid; j < run.length; j++) {
    const a = run[i].a, z = run[j].z, L = gap(a, z);
    if (L < 1.8 || L > len + 1.6) continue;
    let bow = 0;
    for (let k = i; k < j; k++) bow = Math.max(bow, segDist(run[k].z[0], run[k].z[1], a, z).d);
    if (bow > 0.6) continue;
    const t = ((at[0] - a[0]) * (z[0] - a[0]) + (at[1] - a[1]) * (z[1] - a[1])) / L, face = ((a[1] - z[1]) * ray.n[0] + (z[0] - a[0]) * ray.n[1]) / L;
    const cost = bow * 2 + Math.abs(t - L / 2) + (1 - face) * 8 + Math.abs(L - len);
    if (!best || cost < best.cost) best = { i, j, cost };
  }
  if (!best) return undefined;
  const a = run[best.i].a, z = run[best.j].z, L = gap(a, z), used = new Set(run.slice(best.i, best.j + 1).map((s) => s.w));
  return { w: { a, b: z, dx: (z[0] - a[0]) / L, dz: (z[1] - a[1]) / L, len: L, left: side, right: -1, cuts: [] }, used };
}

interface Want { e: Entrance; ray: Ray; old: Door; far: number }
interface Spot { w: Wall; t: number; width: number; at: XZ; r: PRoom; cost: number; had?: Door; }
const placed = new WeakMap<Door, Entrance[]>();

export function seatExits(p: Plan, bench: () => Bench) {
  const S = recorded.get(p.floor);
  if (S) seat(p, S, bench());
  tieStairway(p, bench);
  if (S) pinFoyers(p, bench, (d) => placed.get(d) ?? [], S.kept);
}

function seat(p: Plan, S: Seats, { bound, through, arrivals, cut, given, open }: Bench) {
  const before = p.doors.filter((d) => d.kind === 'exit');
  if (!S.doors.length || !before.length) return;
  const W = (q: XZ) => p.frame.toWorld(q[0], q[1]), roomOf = (w: Wall) => p.rooms[Math.max(w.left, w.right)];
  const outer = p.walls.filter((w) => (w.left < 0) !== (w.right < 0) && w.len >= 1.25 && roomOf(w).kind !== 'reserved' && !noEntry(p, w));
  const body = bodies(p), total = p.rooms.reduce((s, r) => s + r.area, 0), works = WORKS.test(S.kind), dorm = /dorm|residence/.test(S.kind);
  const world = new Map(before.map((d) => [d, W(d.at)]));
  const closest = <T>(l: T[], f: (q: T) => number) => l.reduce<T | undefined>((m, q) => (m === undefined || f(q) < f(m) ? q : m), undefined);

  if (S.was && S.whole) for (const d of before) {
    const at = world.get(d)!, spot = (q: Entrance) => S.was!.get(q) ?? q.at, e = closest(given, (q) => gap(spot(q), at));
    if (e && gap(spot(e), at) < MATCH) { bound.set(d, [e]); placed.set(d, [e]); }
  }
  const out = new Map(before.map((d) => {
    const tie = bound.get(d);
    if (tie) return [d, tie];
    const at = world.get(d)!, e = closest(given, (q) => gap(q.at, at));
    return [d, e && (gap(e.at, at) < 25 || !open(...W([d.at[0] - d.n[0] * 1.8, d.at[1] - d.n[1] * 1.8]))) ? [e] : [{ at, yaw: 0 }]];
  }));
  const prior = (e: Entrance): Door | undefined => {
    const off = (d: Door) => Math.min(...out.get(d)!.map((q) => gap(q.at, e.at)));
    if (!S.whole) return before.find((d) => bound.get(d)?.some((q) => sameDoor(q, e)));
    if (before.some((d) => off(d) <= 15)) return closest(before, (d) => off(d) + gap(d.at, p.frame.toLocal(e.at[0], e.at[1])) * 0.001);
    return closest(before, (d) => { const k = p.rooms[d.a].kind; return gap(world.get(d)!, e.at) + (isCirculation(k) ? -6 : isWayIn(e) && (SERVICE.has(k) || SHUT.has(k) || k === 'workshop') && k !== 'locker' ? 10 : 0); });
  };

  const wants: Want[] = [], fixed = new Set<Door>();
  for (const e of S.doors) {
    const old = prior(e);
    if (old) wants.push({ e, old, ray: rayOf(p.frame, e), far: gap(world.get(old)!, e.at) });
    else { const near = closest(before, (d) => gap(world.get(d)!, e.at)); if (near && S.whole) fixed.add(near); }
  }
  for (const e of S.kept) {
    const d = before.find((q) => bound.get(q)?.some((o) => sameDoor(o, e))) ?? closest(before, (q) => gap(world.get(q)!, e.at));
    if (d) fixed.add(d);
    for (const q of before) if (gap(world.get(q)!, e.at) < 8 && !open(...W([q.at[0] - q.n[0] * 1.8, q.at[1] - q.n[1] * 1.8]))) fixed.add(q);
  }
  if (apart.size) {
    const shared = wants.filter((q, i) => isApart(q.e) && wants.some((o, j) => j !== i && o.old === q.old && isApart(o.e) && (o.far < q.far || (o.far === q.far && j < i))));
    for (const q of shared) q.far = Math.max(q.far, MATCH + 0.01);
  }
  const unknown = (d: Door) => (bound.get(d) ?? []).filter((o) => !S.doors.some((e) => sameDoor(e, o)));
  for (const d of before) if (unknown(d).some((o) => isWayIn(o) || gap(o.at, world.get(d)!) < MATCH)) fixed.add(d);
  const rank = (q: Want) => (q.e.main ? 2 : 0) + (isWayIn(q.e) ? 1 : 0);
  wants.sort((m, n) => rank(n) - rank(m));

  const wary = (q: Want, r: PRoom): number => {
    const was = p.rooms[q.old.a];
    const same = r === was, mine = S.owners.get(was.src.id);
    if (q.e.kind === 'storefront' && !same && !(mine && mine === S.owners.get(r.src.id))) return Infinity;
    if (same && !through.has(q.old)) return hall(r) ? 0 : isWayIn(q.e) ? 1.5 : 0;
    if (SHUT.has(r.kind) || r.src.kind === 'stage' || r.src.kind === 'pool' || r.src.home || r.faces) return Infinity;
    const owner = S.owners.get(r.src.id), foreign = !!owner && owner !== mine;
    if (body.of(r.i) !== body.of(was.i) && ((q.e.main && body.size(r.i) < body.size(was.i)) || body.size(r.i) < Math.min(40, total * 0.25))) return Infinity;
    if (!isWayIn(q.e)) return PRIVATE.has(r.kind) ? 2 : 0.5;
    if (hall(r)) return foreign ? 2 : 0;
    if (foreign) return 4;
    if (r.src.unit || PRIVATE.has(r.kind)) return dorm || r.kind !== 'apartment' ? 5 : 3;
    if (works) return 1;
    if (SERVICE.has(r.kind)) return r.area > 250 && !q.e.main ? 3 : 5.5;
    if (isOpenWay(r) || SHARED.has(r.kind)) return 1;
    return r.kind === 'workshop' || r.kind === 'garage' || r.kind === 'lecture' || r.kind === 'theater' ? 3 : 2.5;
  };
  const backRoom = (q: Want, r: PRoom) => !works && isWayIn(q.e) && SERVICE.has(r.kind) && r.i !== q.old.a && !SERVICE.has(p.rooms[q.old.a].kind)
    && (r.area < 60 || (!r.src.name && r.area < 150 && (q.e.main || wants.some((o) => o.e.main && gap(o.e.at, q.e.at) < 12))));
  const beyond = (q: Want, r: PRoom, at: XZ): PRoom | undefined => {
    const was = p.rooms[q.old.a], beside = new Set(r.doors.filter((o) => o.b >= 0).map((o) => across(o, r.i)));
    let to: PRoom | undefined, low = Infinity;
    for (const o of p.rooms) {
      if (o === r || body.of(o.i) !== body.of(r.i) || o.area < 10 || o.faces) continue;
      const way = hall(o) && !S.owners.has(o.src.id);
      if (!way && (SERVICE.has(o.kind) || SHUT.has(o.kind) || PRIVATE.has(o.kind) || o.src.unit || o.src.home || !(isOpenWay(o) || (beside.has(o.i) && (o === was || SHARED.has(o.kind)))))) continue;
      if (!way && S.owners.has(o.src.id) && S.owners.get(o.src.id) !== S.owners.get(was.src.id)) continue;
      const g = edgeDist(o.poly, at[0], at[1]), c = g - (way ? 3 : 0);
      if (g < 8 && c < low) { low = c; to = o; }
    }
    return to;
  };
  const sound = (r: PRoom, at: XZ, n: XZ) => {
    for (const d of [0.6, 1.4]) for (const o of [-0.35, 0.35]) {
      const i = p.roomAt(at[0] + n[0] * d - n[1] * o, at[1] + n[1] * d + n[0] * o);
      if (i !== r.i && !(i >= 0 && hall(r) && hall(p.rooms[i]))) return false;
    }
    return p.roomAt(at[0] - n[0] * 1.5, at[1] - n[1] * 1.5) < 0;
  };

  const choose = (held: Set<Door>) => {
    const spots = new Map<Want, Spot>();
    const users = new Map<Door, Want[]>();
    for (const q of wants) if (q.far <= MATCH) users.set(q.old, [...(users.get(q.old) ?? []), q]);
    for (const q of wants) {
      if (users.get(q.old)?.includes(q)) continue;
      const want = q.e.main ? clamp(q.old.w, 1.3, 3) : 1.6;
      const others = [...spots].filter(([, s]) => !s.had);
      const taken = (w: Wall): [number, number][] => [
        ...others.filter(([, s]) => s.w === w).map(([, s]): [number, number] => [s.t - s.width / 2 - 0.1, s.t + s.width / 2 + 0.1]),
        ...[...held, ...users.keys()].filter((d, i, l) => d.wall === w && l.indexOf(d) === i).map((d): [number, number] => [tOf(w, d.at) - d.w / 2 - 0.1, tOf(w, d.at) + d.w / 2 + 0.1]),
      ];
      let best: Spot | undefined;
      const offer = (s: Spot) => {
        if (backRoom(q, s.r) && !beyond(q, s.r, s.at)) { if (q.far <= ADRIFT) return; s.cost += 5; }
        if (!best || s.cost < best.cost) best = s;
      };
      const onWalls = (reach: number) => { for (const w of outer) {
        const g = segDist(q.ray.at[0], q.ray.at[1], w.a, w.b);
        if (g.d > reach) continue;
        const r = roomOf(w), c = wary(q, r);
        if (c === Infinity) continue;
        const n = inward(w), keep = taken(w), m = meet(q.ray, w.a, w.b, n), f = m && fitOn(w.len, m.t, want, keep);
        if (f) {
          const at = onWall(w, f.t);
          if (sound(r, at, n)) { offer({ w, t: f.t, width: f.w, at, r, cost: gap(at, q.ray.at) + c }); continue; }
        }
        const face = n[0] * q.ray.n[0] + n[1] * q.ray.n[1], lim = Math.min(w.len / 2, 0.9), t0 = clamp(g.t * w.len, lim, w.len - lim);
        const outside = open(...W([onWall(w, t0)[0] - n[0] * 1.8, onWall(w, t0)[1] - n[1] * 1.8]));
        for (const t of [t0, w.len / 2, t0 + 1.8, t0 - 1.8]) {
          if (t < 0 || t > w.len) continue;
          const l = fitOn(w.len, t, want, keep, 0.6);
          if (!l) continue;
          const at = onWall(w, l.t), d = gap(at, q.ray.at);
          if (d > reach) continue;
          offer({ w, t: l.t, width: l.w, at, r, cost: d + c + 0.5 + (1 - face) * 1.5 + (sound(r, at, n) ? 0 : 4) + (outside ? 0 : 6) });
        }
      } };
      onWalls(MATCH);
      for (const d of before) {
        const r = p.rooms[d.a], g = gap(d.at, q.ray.at), used = users.get(d);
        if (g > MATCH) continue;
        if (others.some(([, s]) => !s.had && s.w === d.wall && Math.abs(s.t - tOf(d.wall, d.at)) < (s.width + d.w) / 2 + 0.06)) continue;
        const c = wary(q, r), share = used || (held.has(d) && !(d === q.old && !wants.some((o) => o !== q && o.old === d))) ? SHARE : g < 1.8 ? -1 : 0.8;
        if (c < Infinity && !SHUT.has(r.kind)) offer({ w: d.wall, t: tOf(d.wall, d.at), width: d.w, at: d.at, r, had: d, cost: g + c + share });
      }
      for (const [, s] of others) {
        const g = gap(s.at, q.ray.at), c = g <= 2.5 ? wary(q, s.r) : Infinity;
        if (c < Infinity) offer({ ...s, cost: g + c + SHARE });
      }
      if (!best && q.far > ADRIFT) onWalls(FALLBACK);
      if (best) { spots.set(q, best); if (best.had) users.set(best.had, [...(users.get(best.had) ?? []), q]); }
    }
    return spots;
  };
  const standing = (spots: Map<Want, Spot>) => {
    const on = new Set(fixed);
    for (const q of wants) { const s = spots.get(q); if (!s) on.add(q.old); else if (s.had) on.add(s.had); }
    const freed = new Set([...spots.keys()].map((q) => q.old));
    for (const d of before) if (!freed.has(d)) on.add(d);
    const served = new Set([...[...on].map((d) => body.of(d.a)), ...[...spots.values()].map((s) => body.of(s.r.i))]);
    for (const d of freed) if (!served.has(body.of(d.a))) { on.add(d); served.add(body.of(d.a)); }
    return on;
  };

  let spots = choose(fixed);
  const stuck = (p.floor.openings?.some((o) => o?.kind === 'window') ? [] : wants).filter((q) => q.far > MATCH && (spots.get(q)?.cost ?? Infinity) >= SHARE && !outer.some((w) => segDist(q.ray.at[0], q.ray.at[1], w.a, w.b).d < 1.5));
  const flats: { w: Wall; used: Set<Wall> }[] = [];
  for (const q of stuck) {
    const f = flatten(p, q.ray, 2.6);
    if (f && !flats.some((o) => [...f.used].some((w) => o.used.has(w)))) { flats.push(f); outer.push(f.w); }
  }
  if (flats.length) spots = choose(fixed);
  const clash = (held: Set<Door>, s: Spot) => !s.had && [...held].some((d) => d.wall === s.w && Math.abs(tOf(s.w, d.at) - s.t) < (d.w + s.width) / 2 + 0.06);
  for (let i = 0; i < 4; i++) {
    const held = standing(spots);
    if (![...spots.values()].some((s) => clash(held, s))) break;
    spots = i < 3 ? choose(held) : new Map([...spots].filter(([, s]) => !clash(held, s)));
  }
  for (const { w, used } of flats) if ([...spots.values()].some((s) => s.w === w)) p.walls = [...p.walls.filter((o) => !used.has(o)), w];
  const moved = wants.filter((q) => spots.has(q));
  const stays = standing(spots), gone = before.filter((d) => !stays.has(d));
  for (const d of gone) {
    const t = tOf(d.wall, d.at);
    d.wall.cuts = d.wall.cuts.filter((c) => c.kind !== 'exit' || Math.abs((c.t0 + c.t1) / 2 - t) > 0.01);
    p.rooms[d.a].doors = p.rooms[d.a].doors.filter((o) => o !== d);
  }
  for (const d of stays) {
    const l = bound.get(d);
    if (!l) continue;
    const rest = l.filter((o) => !moved.some((q) => sameDoor(q.e, o)));
    if (rest.length) bound.set(d, rest); else bound.delete(d);
  }
  const tie = (d: Door, e: Entrance) => {
    const l = bound.get(d) ?? (stays.has(d) ? (out.get(d) ?? []).filter((o) => given.includes(o) && !moved.some((q) => sameDoor(q.e, o))) : []);
    if (!l.some((o) => sameDoor(o, e))) bound.set(d, e.main ? [e, ...l] : [...l, e]);
    placed.set(d, [...(placed.get(d) ?? []), e]);
  };

  const made = new Map<string, Door>(), swapped = new Map<Door, Door>();
  for (const q of moved) {
    const s = spots.get(q)!, key = `${s.at[0]},${s.at[1]}`, old = q.old;
    let d = s.had ?? made.get(key);
    const fresh = !d;
    if (!d) {
      d = cut(s.w, s.t, s.width, 'exit', old.h, 0.04) ?? undefined;
      if (!d) continue;
      made.set(key, d);
      if (!stays.has(old) && !swapped.has(old)) swapped.set(old, d);
    }
    const past = fresh && backRoom(q, s.r) ? beyond(q, s.r, d.at) : undefined;
    if (fresh) {
      if (backRoom(q, s.r) && past) through.set(d, past.i);
      else if (isWayIn(q.e) && !hall(s.r) && (PRIVATE.has(s.r.kind) || (SERVICE.has(s.r.kind) && !works && s.r.area < 60))) {
        const beside = s.r.doors.filter((o) => o.b >= 0).map((o) => p.rooms[across(o, s.r.i)]).filter((o) => hall(o) && !S.owners.has(o.src.id) && edgeDist(o.poly, d!.at[0], d!.at[1]) < 8);
        const to = closest(beside, (o) => edgeDist(o.poly, d!.at[0], d!.at[1]));
        if (to && (dorm || SERVICE.has(s.r.kind))) through.set(d, to.i);
      }
    }
    tie(d, q.e);
  }
  for (const q of wants) if (!spots.has(q) && moved.length) placed.set(q.old, [...(placed.get(q.old) ?? []), q.e]);
  const fresh = new Set(made.values()), inserted = new Set(swapped.values());
  p.doors = [...p.doors.flatMap((d) => (fresh.has(d) ? [] : d.kind !== 'exit' || stays.has(d) ? [d] : swapped.has(d) ? [swapped.get(d)!] : [])), ...[...fresh].filter((d) => !inserted.has(d))];
  for (const d of gone) { bound.delete(d); through.delete(d); arrivals.delete(d); }
}

export function seatedExit(p: Plan, e: Entrance | undefined): Exit | undefined {
  const mine = tiedExit(p, e); if (mine) return mine;
  if (!e || !recorded.has(p.floor)) return undefined;
  return pinnedExit(p, e) ?? p.exits.find((x) => placed.get(x.door)?.some((o) => sameDoor(o, e)));
}
