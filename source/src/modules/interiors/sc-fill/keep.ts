
import type { Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorLayout, InteriorRoom } from '../api.ts';
import { across, cutOf } from '../climb/closedoff-edit.ts';
import { forgetMeant, landingDoors } from '../climb/walkstair-doors.ts';
import { mendWalks } from '../climb/walkstair-draw.ts';
import { freeWells, keepWalks, laidOn, misses, onWalk, shutWells, wellFor, wellsOn } from '../climb/walkstair-plan.ts';
import { refuse } from '../climb/walkstair-why.ts';
import { partOf } from '../gen/apartments.ts';
import { clamp, inPoly, inRect, rectOf, segDist } from '../geom.ts';
import type { HeroHop } from '../hero-spec.ts';
import type { Door, PLink, Plan, PRoom, Wall } from '../plan.ts';
import { tidiedOf } from '../v2/doors-plan.ts';
import type { Floor, Laid, Pass, Site } from '../v2/pass.ts';
import { PASSES } from '../v2/passes.ts';
import { cutWindow, dropWindows, isOuter, outside, roomOf } from '../v2/windows-wall.ts';
import { noteBaths } from './baths.ts';
import { blockCuts, cutsOf, face, unhang } from './close.ts';
import { backDoors, cameFrom, findDoor, setBackDoors, type BackDoor } from './doors.ts';
import { nameHomes } from './names.ts';
import { knowHomes, seatHomes } from './homes.ts';
import { fillOn } from './look.ts';
import type { More } from './more-spec.ts';
import { guard, labelOf, shapedOf, stemOf, type Shaped } from './shape.ts';
import { isWalkHall, walkedTo, walkOnly } from './walks.ts';
import { holdWidths } from './widths.ts';

interface Asked { more: More; ways: HeroHop[]; climbs: (k: HeroHop) => boolean; warn: (m: string) => void }
const asked = new WeakMap<InteriorLayout, Asked>();
const landings = new WeakMap<Plan, Map<HeroHop, { at: XZ; yaw: number }>>();
export const keptLanding = (P: Plan, k: HeroHop) => landings.get(P)?.get(k);
export const isShaped = (P: Plan) => !!shapedOf(P.floor);
const cores = new WeakMap<Plan, Map<HeroHop, PLink>>();
export const keptCore = (P: Plan, k: HeroHop) => cores.get(P)?.get(k);

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cellAt = (P: Plan, p: XZ) => P.grid.idx(p[0], p[1]);
const local = (P: Plan, p: XZ) => P.frame.toLocal(p[0], p[1]);

export function askMore(L: InteriorLayout, id: string, more: More, ways: HeroHop[], climbs: (k: HeroHop) => boolean) {
  const said = new Set<string>();
  asked.set(L, { more, ways, climbs, warn: (m) => { if (!said.has(m)) { said.add(m); console.warn(`[interiors] fill ${id}: ${m}`); } } });
}

const CODE = /[A-Z]?\d{2,4}[A-Z]?/;
function renumber(r: InteriorRoom, n: string) {
  const old = r.number ? String(r.number) : CODE.exec(r.name ?? '')?.[0];
  if (old && old !== n && r.name?.includes(old)) r.name = r.name.replace(old, n);
  r.number = n;
}
function numberRooms(P: Plan, A: Asked) {
  if (!A.more.numbers.size) return;
  for (const r of P.rooms) {
    const part = partOf(r), own = A.more.numbers.get(r.src.id), n = own ?? (part && A.more.numbers.get(part.unit.id));
    if (!n) continue;
    const old = r.src.number;
    renumber(r.src, n);
    if (!part || part.use === 'shared' || own) r.label = labelOf(r.src, r.kind);
    else if (old && r.label.includes(old)) r.label = r.label.replace(old, n);
  }
}

function wallUp(P: Plan, doors: Door[]) {
  const cuts = doors.flatMap((d) => cutsOf(P, d));
  blockCuts(P, cuts);
  unhang(P, doors, cuts);
}
const startIn = (P: Plan, p: XZ, ok: (i: number) => boolean, max = 6) => {
  const i = P.roomAt(p[0], p[1]);
  const k = i >= 0 && ok(i) ? P.nearest(p[0], p[1], max, (c) => P.free(c) && P.cellRoom[c] === i) : -1;
  return k >= 0 ? k : P.nearest(p[0], p[1], max, (c) => P.free(c) && ok(P.cellRoom[c]));
};
function walkFrom(P: Plan, starts: number[]) {
  const list: number[] = [];
  let reach: Uint8Array = new Uint8Array(P.grid.n);
  for (const k of starts) if (k >= 0 && !reach[k]) { list.push(k); reach = P.flood(list); }
  if (!list.length) return false;
  [P.root, ...P.wings] = list;
  P.reach = reach;
  const got = new Set<number>();
  for (let k = 0; k < reach.length; k++) if (reach[k]) got.add(P.cellRoom[k]);
  for (const r of P.rooms) {
    r.reached = got.has(r.i);
    if (r.reached && !reach[cellAt(P, r.spot)]) r.spot = P.spotNear(r.spot[0], r.spot[1], r.i, 40) ?? r.spot;
  }
  return true;
}
const waysTo = (P: Plan, A: Asked) => A.ways.filter((k) => k.to.level === P.floor.level);
const arriveAt = (P: Plan, k: HeroHop) => walkedTo(P, k) ?? local(P, k.to.at);

function keepOnly(P: Plan, A: Asked, ids: Set<string>) {
  const named = (r: PRoom) => {
    const u = partOf(r)?.unit.id ?? stemOf(r.src.id);
    return ids.has(r.src.id) ? r.src.id : ids.has(u) ? u : r.src.unit && ids.has(r.src.unit) ? r.src.unit : undefined;
  };
  const keep = new Set<number>(), found = new Set<string>();
  for (const r of P.rooms) { const id = named(r); if (id) { keep.add(r.i); found.add(id); } }
  for (const id of ids) if (!found.has(id)) A.warn(`only: room ${id} is not on floor ${P.floor.level} as built`);
  if (!keep.size) { A.warn(`only: nothing to keep on floor ${P.floor.level}, so it stays whole`); return; }
  walkOnly(P, keep, new Set(fillOn(P.floor)?.rooms.filter((c) => c.close).map((c) => c.id)), A.warn);
  forgetMeant(P);
  const edge = P.doors.filter((d) => d.b >= 0 && keep.has(d.a) !== keep.has(d.b));
  const loose = edge.filter((d) => !cutOf(d));
  for (const d of loose) A.warn(`only: the opening between ${P.rooms[d.a].src.id} and ${P.rooms[d.b].src.id} cannot be walled up`);
  const doors = edge.filter((d) => cutOf(d));
  const shut = tidiedOf(P)?.shut;
  for (const d of doors) {
    const i = keep.has(d.a) ? d.b : d.a, o = P.rooms[across(d, i)];
    if (shut && d.kind === 'door' && !d.gap) shut.push(face(d, i, o, P.rooms[i]));
  }
  const exits = P.exits.filter((e) => keep.has(e.door.a)).map((e) => e.door);
  wallUp(P, [...doors, ...exits.filter((d) => cutOf(d))]);
  P.exits = [];
  const G = P.grid, R = P.cellRoom, seam: number[] = [];
  for (let k = 0; k < R.length; k++) {
    if (R[k] < 0 || keep.has(R[k])) continue;
    if (!P.block[k] && [k - 1, k + 1, k - G.w, k + G.w].some((q) => q >= 0 && q < R.length && keep.has(R[q]) && !P.block[q])) seam.push(k);
    P.block[k] = 1; P.lanes.delete(k);
  }
  if (seam.length) A.warn(`only: kept rooms on floor ${P.floor.level} open onto others without a doorway`);
  const ok = (i: number) => keep.has(i), starts: number[] = [];
  for (const k of waysTo(P, A)) {
    const p = arriveAt(P, k), i = P.roomAt(p[0], p[1]);
    if (!ok(i) && k.exact && !A.climbs(k)) A.warn(`only: way ${k.id} arrives outside the kept rooms on floor ${P.floor.level}`);
    starts.push(startIn(P, p, ok, 60));
  }
  P.links = P.links.filter((l) => keep.has(l.room) && keep.has(R[cellAt(P, l.spot)]));
  for (const l of P.links) starts.push(startIn(P, l.spot, ok));
  const alone = [...keep].filter((i) => P.rooms[i].reached);
  walkFrom(P, starts);
  const stray = alone.filter((i) => !P.rooms[i].reached);
  if (stray.length) {
    for (const i of stray) if (!starts.some((s) => s >= 0 && R[s] === i)) { const s = startIn(P, P.rooms[i].spot, (q) => q === i); if (s >= 0) starts.push(s); }
    walkFrom(P, starts);
    A.warn(`only: no way arrives in ${[...new Set(stray.map((i) => named(P.rooms[i])))].join(', ')} on floor ${P.floor.level}`);
  }
  for (const i of keep) if (!P.rooms[i].reached) A.warn(`only: room ${P.rooms[i].src.id} has no floor to stand on`);
}



function partDrawn(P: Plan, A: Asked, given: { at: XZ; between?: string[] }[]) {
  const id = (i: number) => partOf(P.rooms[i])?.unit.id ?? P.rooms[i].src.id, unit = (i: number) => partOf(P.rooms[i])?.unit.unit ?? (partOf(P.rooms[i]) ? id(i) : P.rooms[i].src.unit);
  const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const inner = P.doors.filter((d) => d.b >= 0), asked = new Set(given.filter((o) => o.between?.length === 2).map((o) => pair(o.between![0], o.between![1])));
  const bare = given.filter((o) => o.between?.length !== 2).map((o) => local(P, o.at));
  const own = (d: Door) => id(d.a) === id(d.b) || asked.has(pair(id(d.a), id(d.b))) || bare.some((p) => gap(p, d.at) < 2);
  const up = P.rooms.map((r) => r.i), top = (i: number): number => (up[i] === i ? i : (up[i] = top(up[i])));
  const join = (d: Door) => { up[top(d.a)] = top(d.b); };
  const extra = inner.filter((d) => !own(d));
  if (!extra.length) return;
  inner.filter(own).forEach(join);
  const entered = new Set<number>();
  for (const k of waysTo(P, A)) { const c = startIn(P, arriveAt(P, k), () => true, 8); if (c >= 0) entered.add(P.cellRoom[c]); }
  for (const l of shapedOf(P.floor)!.drawn!.links) { const c = startIn(P, local(P, l.at), () => true, 4); if (c >= 0) entered.add(P.cellRoom[c]); }
  const served = (i: number) => [...entered].some((e) => top(e) === top(i));
  const units = (i: number) => new Set(P.rooms.filter((r) => top(r.i) === top(i)).map((r) => unit(r.i)).filter(Boolean));
  const clash = (d: Door) => { const a = units(d.a), b = units(d.b); return a.size > 0 && b.size > 0 && ![...a].some((u) => b.has(u)); };
  const kept = new Set<Door>();
  for (const l of laidOn(P)) {
    const off = landingDoors(P, l);
    if (l.w.level || off.some((d) => own(d))) continue;
    const d = off.find((q) => extra.includes(q));
    if (d) { join(d); kept.add(d); }
  }
  for (const d of extra) {
    const h = isWalkHall(P, P.rooms[d.a]) ? d.a : isWalkHall(P, P.rooms[d.b]) ? d.b : -1;
    if (h < 0 || P.rooms.some((r) => r.i !== h && top(r.i) === top(h))) continue;
    join(d); kept.add(d);
  }
  for (const strict of [true, false]) for (let more = true; more;) {
    more = false;
    for (const d of extra) {
      if (kept.has(d) || top(d.a) === top(d.b) || (served(d.a) && served(d.b)) || (strict && clash(d))) continue;
      if (!served(d.a) && !served(d.b) && !(unit(d.a) && unit(d.a) === unit(d.b)) && entered.size) continue;
      join(d); kept.add(d); more = true;
    }
  }
  wallUp(P, extra.filter((d) => !kept.has(d) && cutOf(d)));
}

function holdDrawn(L: InteriorLayout, P: Plan, A: Asked, D: NonNullable<Shaped['drawn']>) {
  shutWells(P);
  partDrawn(P, A, D.doors);
  forgetMeant(P);
  safe('widths', () => holdWidths(P, D.sized));
  if (!D.exits) { wallUp(P, P.exits.map((e) => e.door).filter((d) => cutOf(d))); P.exits = []; }
  const up = !!L.floors[P.index + 1], down = !!L.floors[P.index - 1];
  P.links = D.links.flatMap((l): PLink[] => {
    const at = local(P, l.at), k = startIn(P, at, () => true, 4);
    if (k < 0) { A.warn(`plan: the ${l.kind} on floor ${P.floor.level} stands in no room`); return []; }
    const had = P.links.find((q) => q.kind === l.kind && gap(q.at, at) < 3), y = l.yaw - P.frame.angle;
    return [had ? { ...had, up, down } : { kind: l.kind, at, spot: P.pt(k), n: [-Math.sin(y), -Math.cos(y)], up, down, room: P.cellRoom[k] }];
  });
  freeWells(P);
  P.links = P.links.filter((l) => !onWalk(P, l.at[0], l.at[1]) && !onWalk(P, l.spot[0], l.spot[1]));
  const starts = [...waysTo(P, A).map((k) => startIn(P, arriveAt(P, k), () => true, 8)), ...P.links.map((l) => startIn(P, l.spot, () => true))];
  if (starts.some((k) => k >= 0)) walkFrom(P, starts);
  P.links = P.links.filter((l) => P.rooms[l.room]?.reached);
  const lost = P.rooms.filter((r) => !r.reached).map((r) => r.src.id);
  if (lost.length) A.warn(`plan: no way reaches ${lost.join(', ')} on floor ${P.floor.level}`);
  if (!D.windows.length && D.was.length) {
    const was: { p: Polygon; b: ReturnType<typeof rectOf> }[] = D.was.map((p) => ({ p, b: rectOf(p[0]) }));
    const deep = (d: Door) => [2, 4].every((t) => { const [x, z] = P.frame.toWorld(d.at[0] - d.n[0] * t, d.at[1] - d.n[1] * t); return was.some((q) => inRect(q.b, x, z) && inPoly(q.p, x, z)); });
    for (const r of P.rooms) dropWindows(P, r, outside(r).filter(deep));
  }
  if (!D.windows.length) for (const r of P.rooms) if (isWalkHall(P, r)) dropWindows(P, r, outside(r));
  glaze(P, A, D.windows);
}

function glaze(P: Plan, A: Asked, windows: { at: XZ; width: number; height?: number; between?: string[] }[]) {
  if (!windows.length) return;
  for (const r of P.rooms) dropWindows(P, r, outside(r));
  const outer = P.walls.filter(isOuter);
  for (const o of windows) {
    const p = local(P, o.at), mine = o.between?.length ? outer.filter((w) => o.between!.includes(P.rooms[roomOf(w)].src.id) || o.between!.includes(partOf(P.rooms[roomOf(w)])?.unit.id ?? '')) : outer;
    let best: Wall | undefined, low = 3, t = 0;
    for (const w of mine.length ? mine : outer) { const s = segDist(p[0], p[1], w.a, w.b), c = s.d + (w.len < 0.8 ? 1 : 0); if (c < low) { low = c; best = w; t = s.t * w.len; } }
    if (!best) { A.warn(`plan: a window on floor ${P.floor.level} at ${o.at.map((v) => v.toFixed(1)).join(', ')} is on no outside wall`); continue; }
    const half = Math.min(o.width, best.len - 0.2) / 2;
    if (half < 0.2) continue;
    t = clamp(t, half + 0.1, best.len - half - 0.1);
    let t0 = t - half, t1 = t + half;
    for (const c of best.cuts) if (c.t0 < t1 && c.t1 > t0) { if ((c.t0 + c.t1) / 2 < t) t0 = Math.max(t0, c.t1 + 0.1); else t1 = Math.min(t1, c.t0 - 0.1); }
    if (t1 - t0 < 0.4) continue;
    const H = P.rooms[roomOf(best)].h, y1 = Math.min(H - 0.3, o.height ? 0.85 + o.height : 3.2), y0 = Math.max(0.3, Math.min(0.85, y1 - 1));
    cutWindow(P, best, t0, t1, y0, y1);
  }
}

function doorsBack(P: Plan, A: Asked, keep: XZ[]) {
  const shut = tidiedOf(P)?.shut, mine = new Map<object, BackDoor>(), lands = new Map<HeroHop, { at: XZ; yaw: number }>();
  const served = new Map<HeroHop, PLink>();
  landings.set(P, lands); cores.set(P, served);
  const taken: XZ[] = [], drawn = !!shapedOf(P.floor)?.drawn, stale: XZ[] = [], before = keep.slice();
  for (const l of laidOn(P)) taken.push(l.at);
  for (const k of waysTo(P, A)) {
    if (wellFor(P.floor, k)) continue;
    const p = local(P, k.to.at), climbs = A.climbs(k);
    let c = startIn(P, p, (i) => P.rooms[i].reached && !isWalkHall(P, P.rooms[i]), 60);
    const part = c >= 0 && shapedOf(P.floor)?.only ? partOf(P.rooms[P.cellRoom[c]]) : undefined;
    if (part && part.use !== 'shared') { const e = partOf(part.main)?.entry?.at ?? part.main.spot, m = startIn(P, e, (i) => i === part.main.i, 8); if (m >= 0) c = m; }
    if (c < 0) continue;
    const at = P.pt(c), body = P.flood([c]);
    const core = climbs ? P.links.filter((l) => (l.kind === 'elevator') === (k.kind === 'elevator') && gap(l.at, p) < 25 && body[cellAt(P, l.spot)]).sort((m, n) => gap(m.at, p) - gap(n.at, p))[0] : undefined;
    if (core) { served.set(k, core); continue; }
    const twin = [...lands.values()].find((q) => gap(q.at, at) < 2.5);
    if (twin) { lands.set(k, twin); continue; }
    const from = cameFrom(at, climbs ? at : local(P, k.at.at), k.to.yaw - P.frame.angle), w = { key: k, at, from, kind: k.kind };
    let d: BackDoor | undefined;
    const near = shut?.filter((q) => gap(q.at, at) < 3.5 && body[cellAt(P, [q.at[0] + q.n[0] * 1.1, q.at[1] + q.n[1] * 1.1])] && !onWalk(P, q.at[0], q.at[1], 1) && !taken.some((t) => gap(t, q.at) < 1.8)).sort((m, n) => gap(m.at, at) - gap(n.at, at))[0];
    if (near) {
      d = { at: [near.at[0] + near.n[0] * 1.1, near.at[1] + near.n[1] * 1.1], yaw: yawFromDir(near.n[0], near.n[1]), door: near };
      if (k.kind === 'elevator' || k.kind === 'stairs') near.behind = { ...near.behind, kind: k.kind } as PRoom;
    } else {
      for (const o of [{ reach: 4, inner: false, out: 1.1 }, { reach: 4, inner: true, out: 1 }, { reach: 8, inner: true, out: 0.8 }, { reach: 8, inner: true, out: 0.7, wide: 0.8 }]) if ((d = findDoor(P, w, taken, o))) break;
      if (d) shut?.push(d.door);
    }
    if (!d) { A.warn(`no wall for a door back through ${k.id} on floor ${P.floor.level}`); lands.set(k, { at, yaw: k.to.yaw - P.frame.angle }); keep.push(at); continue; }
    mine.set(k, d); lands.set(k, d); taken.push(d.door.at);
    if (drawn) {
      stale.push(p, at);
      const c2 = cellAt(P, d.at), room = P.cellRoom[c2], here = (s: number) => s >= 0 && P.cellRoom[s] === room;
      if (c2 >= 0 && P.reach[c2]) { if (here(P.root)) P.root = c2; else P.wings = P.wings.map((s) => (here(s) ? c2 : s)); }
    }
    keep.push(d.at, [d.door.at[0] + d.door.n[0] * 0.5, d.door.at[1] + d.door.n[1] * 0.5]);
  }
  setBackDoors(P, mine);
  if (stale.length) {
    const left = before.filter((q) => !stale.some((s) => gap(s, q) < 1.5) || [...lands.values()].some((l) => gap(l.at, q) < 0.3));
    keep.splice(0, before.length, ...left);
  }
  if (stale.length) keepWalks(P, keep);
}

const safe = (what: string, fn: () => void) => { try { fn(); } catch (err) { console.warn(`[interiors] fill ${what}`, err); } };

const pass: Pass = {
  everywhere: true,
  plan(s: Site, P: Plan) {
    const A = asked.get(s.L);
    if (A) safe('numbers', () => numberRooms(P, A));
    safe('names', () => nameHomes(P));
    if (!A) return;
    const S = shapedOf(P.floor);
    if (S?.only) safe('only', () => keepOnly(P, A, S.only!));
    if (S?.drawn) safe('plan', () => holdDrawn(s.L, P, A, S.drawn!));
    if (S && wellsOn(P.floor).length) safe('stairs', () => {
      mendWalks(P);
      for (const w of wellsOn(P.floor)) { const m = misses(P, w); if (m) refuse(w.hero, w.id, `fit: walk: ${m} on floor ${P.floor.level}`); }
    });
  },
  choose(f: Floor) {
    const A = asked.get(f.L), S = A && shapedOf(f.plan.floor);
    if (!A || !S) return;
    if (S.drawn) {
      guard(f.plan.floor, false);
      if (S.drawn.windows.length) safe('windows', () => glaze(f.plan, A, S.drawn!.windows));
    }
    safe('doors', () => doorsBack(f.plan, A, f.keep));
    if (S.drawn) safe('homes', () => knowHomes(f, backDoors(f.plan)));
  },
  furnish(f: Floor, laid: Laid) {
    if (!asked.has(f.L) || !shapedOf(f.plan.floor)) return;
    const open = (q: { room: number }) => f.plan.rooms[q.room]?.reached !== false, items = laid.items.filter(open);
    if (shapedOf(f.plan.floor)!.drawn) safe('baths', () => noteBaths(f.plan, items));
    return { items, npcs: laid.npcs.filter(open) };
  },
  people(f: Floor) { if (asked.has(f.L) && shapedOf(f.plan.floor)?.drawn) safe('tables', () => seatHomes(f)); },
};

let joined = false;
export function joinMore() {
  if (joined) return;
  joined = true;
  PASSES.push(['sc-fill', pass]);
}
