

import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { headFor, wantedWidth } from '../gen/ease.ts';
import { isWayIn } from '../gen/exitseat.ts';
import { inset, rectOf, rd, rw, segDist } from '../geom.ts';
import { fittingOf } from '../hero-site.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import { HALF, type Cut, type Door, type Exit, type PRoom, type Plan, type Wall } from '../plan.ts';
import { passageFrom } from '../threshold.ts';
import { BACK, COMMON_DOOR, CORE, HOMES, backOf, hostWay, namedFor, partyWalls, readFloor, standsAlone, type Floor, type Way } from './lobbymix-who.ts';

const CLEAR = 0.36 + HALF * 0.6;
const PASSAGE = /\b(?:entrance|entry|door|doorway|access|passage|way)\s+(?:from|via|through|to|into)\s/i;

interface Hosted { spec: HeroSpec; broken: boolean }
export interface Around {
  heroes?: { of(id: string): readonly Hosted[]; pick(id: string, o: object, d: Entrance | undefined, near: () => undefined): Hosted | null };
  site?: { offers(t: { b: Building; e: Entrance }): boolean; beside?(id: string, d: Entrance): unknown };
  near?: (x: number, z: number, r: number) => Iterable<Building>;
  pick?: (P: Plan, e: Entrance) => Exit | undefined;
}

export interface Parted { shops: string[]; shut: { at: XZ; shop: string; from: string; kind: string }[]; added: number }
const done = new WeakMap<Plan, Parted>(), tried = new WeakSet<Plan>();
export const partedOn = (P: Plan) => done.get(P);

export function partShops(P: Plan, L: InteriorLayout, b: Building, ents: Entrance[], tenants: Business[] | undefined, generated: boolean, around: Around = {}) {
  if (!tenants?.length || P.exits.length < 2 || P.root < 0 || tried.has(P)) return;
  tried.add(P);
  try {
    const live = liveDoors(b, ents, generated, around);
    if (!live) return;
    const F = readFloor(P, L, b, ents, tenants, generated, live, around.pick);
    if (F) part(P, L, b, F, tenants);
  } catch (err) { console.warn(`[interiors] could not part the shops of ${b.id}`, err); }
}

export function liveDoors(b: Building, ents: Entrance[], generated: boolean, { heroes, site, near }: Around): ((e: Entrance) => boolean) | null {
  const hosted = (heroes?.of(b.id) ?? []).filter((h) => !h.broken);
  if (hosted.some((h) => h.spec.partial || !fittingOf(h.spec)?.only || h.spec.hops.some((k) => k.leave))) return null;
  if (!generated && near) {
    for (const e of b.entrances ?? []) if (e?.at && PASSAGE.test(e.name ?? '') && passageFrom(b, e, near(e.at[0], e.at[1], 6))) return null;
    for (const [x, z] of b.polygon[0].filter((_, i, l) => i % Math.max(1, Math.floor(l.length / 8)) === 0)) for (const o of near(x, z, 8)) {
      if (o.id !== b.id && o.entrances?.some((e) => e?.at && PASSAGE.test(e.name ?? '') && passageFrom(o, e, [b]) === b)) return null;
    }
  }
  if (!hosted.length) return () => true;
  if (ents.some((e) => site?.beside?.(b.id, e))) return null;
  return (e) => (!site || site.offers({ b, e })) && !heroes!.pick(b.id, {}, e, () => undefined);
}

interface Edge { a: number; b: number; d?: Door; shut: boolean; party?: boolean; add?: { w: Wall; t: number; width: number } }

function crossings(P: Plan) {
  const W = P.grid.w, R = P.cellRoom, out = new Map<number, [number, number]>();
  for (let k = 0; k < R.length; k++) {
    if (!P.reach[k]) continue;
    for (let j = 0; j < 2; j++) {
      const m = j ? k + W : k + 1;
      if (P.reach[m] && R[m] !== R[k]) { const q = key(R[k], R[m]); if (!out.has(q)) out.set(q, [R[k], R[m]]); }
    }
  }
  return out;
}
const key = (a: number, b: number) => (a < b ? a * 1e5 + b : b * 1e5 + a);

function bodies(n: number, edges: Edge[]) {
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (const e of edges) if (!e.shut) up[find(e.a)] = find(e.b);
  return find;
}

function part(P: Plan, L: InteriorLayout, b: Building, F: Floor, tenants: Business[]) {
  const { suites, of, ways } = F, rooms = P.rooms, n = rooms.length;
  const alone = suites.map((s, i) => standsAlone(P, s, of, tenants, ways));
  if (!alone.some(Boolean)) return;
  const fi = L.floors.indexOf(P.floor);
  for (const f of [L.floors[fi + 1], L.floors[fi - 1]]) for (const r of f?.rooms ?? []) {
    if (!r.tenant || r.kind === 'void') continue;
    const id = namedFor(r.tenant, tenants)?.id ?? `~${r.tenant.toLowerCase()}`, s = suites.findIndex((q) => q.id === id);
    if (s >= 0) alone[s] = false;
  }
  const side = (i: number) => (of[i] >= 0 && alone[of[i]] ? of[i] : -1);
  const party = partyWalls(P, F, tenants);
  const border = (a: number, b: number) => (side(a) < 0) !== (side(b) < 0) && !party.between(a, b);

  const base: Edge[] = [], seen = new Set<number>();
  for (const d of P.doors) if (d.b >= 0 && d.kind !== 'window') { base.push({ a: d.a, b: d.b, d, shut: false, party: party.between(d.a, d.b) }); seen.add(key(d.a, d.b)); }
  for (const [k, [a, b]] of crossings(P)) if (!seen.has(k)) base.push({ a, b, shut: false, party: party.between(a, b) });
  const own = (edges: Edge[]) => bodies(n, edges.filter((e) => !e.party));
  const shared = (i: number) => party.who[i] < 0 && !rooms[i].src.unit && !rooms[i].src.tenant && isCirculation(rooms[i].kind);
  const holder = rooms.map((r) => (of[r.i] >= 0 ? suites[of[r.i]].id : r.src.tenant && !isCirculation(r.kind) && !r.src.unit ? namedFor(r.src.tenant, tenants)?.id ?? `~${r.src.tenant.toLowerCase()}` : ''));
  const held = new Map<string, number[]>();
  for (const r of rooms) if (holder[r.i] && r.reached) (held.get(holder[r.i]) ?? held.set(holder[r.i], []).get(holder[r.i])!).push(r.i);

  const before = bodies(n, base), firm = own(base), served = new Set<number>(), hostDoors = new Set<number>();
  for (const w of ways) {
    if (!isWayIn(w.e)) continue;
    if (border(w.room, w.x.door.a)) alone[Math.max(side(w.room), side(w.x.door.a))] = false;
    served.add(w.room);
    if (hostWay(P, F, w, tenants)) hostDoors.add(w.room);
  }
  const wasServed = new Set([...served].map(before)), hosted = new Set([...hostDoors].map(before));
  const linked = new Set(P.links.map((l) => l.room));
  const core = (i: number) => CORE.has(rooms[i].kind) || linked.has(i);

  const keepers = new Set<number>();
  for (const c of wasServed) {
    if (hosted.has(c) || !rooms.some((r) => r.reached && shared(r.i) && before(r.i) === c)) continue;
    const here = ways.filter((w) => isWayIn(w.e) && before(w.room) === c);
    const rank = (w: Way) => {
      const s = of[w.room], name = w.e.name ?? '';
      const forAll = COMMON_DOOR.test(name) || (!!name && !namedFor(name, tenants) && w.e.kind !== 'storefront' && [b.name, L.name].some((q) => q && q.toLowerCase().includes(name.toLowerCase())));
      const stairs = P.links.filter((l) => firm(l.room) === firm(w.room));
      const far = Math.min(200, ...stairs.map((l) => Math.hypot(l.spot[0] - w.x.spot[0], l.spot[1] - w.x.spot[1])));
      const halls = rooms.some((r) => of[r.i] < 0 && !r.src.unit && isCirculation(r.kind) && firm(r.i) === firm(w.room));
      return (forAll ? 1000 : 0) + (s < 0 && isCirculation(rooms[w.room].kind) ? 800 : 0) + (halls ? 400 : 0) + (stairs.length ? 200 : 0) + (s < 0 || !alone[s] ? 300 : 0) + (w.e.main || w.x.out.main ? 50 : 0) - far;
    };
    const w = here.reduce((m, q) => (rank(q) > rank(m) ? q : m));
    if (of[w.room] >= 0) alone[of[w.room]] = false;
    hostDoors.add(w.room); keepers.add(w.room); hosted.add(c);
  }

  const solve = (): Edge[] | number => {
    const edges = base.map((e) => ({ ...e, shut: border(e.a, e.b) && hosted.has(before(e.a)) }));
    const reopen = (e: Edge) => { for (const q of edges) if (key(q.a, q.b) === key(e.a, e.b)) q.shut = false; };
    for (let guard = 0; guard < 40; guard++) {
      const find = bodies(n, edges), live = new Set([...served].map(find)), lost = new Map<number, number[]>();
      for (const r of rooms) if (r.reached && wasServed.has(before(r.i)) && !live.has(find(r.i))) { const c = find(r.i); (lost.get(c) ?? lost.set(c, []).get(c)!).push(r.i); }
      if (!lost.size) {
        const chiefs = ways.filter((w) => hostDoors.has(w.room) && (keepers.has(w.room) || COMMON_DOOR.test(w.e.name ?? '') || w.e.main || w.x.out.main || (!rooms[w.room].src.tenant && isCirculation(rooms[w.room].kind)))).map((w) => w.room);
        const now = own(edges);
        const blameFor = (is: (i: number) => number, i: number) => {
          const e = edges.find((q) => q.shut && (is(q.a) === is(i) || is(q.b) === is(i)));
          return e ? Math.max(side(e.a), side(e.b)) : alone.indexOf(true);
        };
        for (const [was, is] of [[before, find], [firm, now]]) for (const dir of ['up', 'down'] as const) for (const kind of ['', 'elevator', 'stairs']) {
          const ls = P.links.filter((l) => l[dir] && (!kind || l.kind === kind));
          if (!ls.length) continue;
          const had = (i: number) => ls.some((l) => was(l.room) === was(i)), has = (i: number) => ls.some((l) => is(l.room) === is(i));
          const all = [...hostDoors].filter(had), main = chiefs.filter(had);
          const cutOff = main.length ? main.find((i) => !has(i)) : all.some(has) ? undefined : all[0];
          if (cutOff !== undefined) return blameFor(is, cutOff);
        }
        for (const list of held.values()) for (let q = 1; q < list.length; q++) for (let m = 0; m < q; m++) {
          const [x, y] = [list[m], list[q]];
          if (before(x) !== before(y) || find(x) === find(y)) continue;
          if (Math.max(side(x), side(y)) >= 0) return Math.max(side(x), side(y));
          return blameFor(find, [...hostDoors].some((i) => find(i) === find(x)) ? y : x);
        }
        if (base.some((e) => e.party)) {
          const held = new Set([...served].map(firm)), holds = new Set([...served].map(now));
          const r = rooms.find((q) => q.reached && held.has(firm(q.i)) && !holds.has(now(q.i)));
          if (r) {
            const e = edges.find((q) => q.shut && (now(q.a) === now(r.i) || now(q.b) === now(r.i)));
            return e ? Math.max(side(e.a), side(e.b)) : alone.indexOf(true);
          }
        }
        return edges;
      }
      let mended = false;
      for (const stray of [...lost.values()].sort((p, q) => q.length - p.length)) {
        const c = find(stray[0]), inPart = (i: number) => find(i) === c, mine = side(stray[0]);
        const out = edges.filter((e) => e.shut && inPart(e.a) !== inPart(e.b));
        const other = (e: Edge) => (inPart(e.a) ? e.b : e.a);
        const toLive = out.filter((e) => live.has(find(other(e))));
        if (!toLive.length) continue;
        const owners = new Set(out.map((e) => side(other(e))));
        const blame = mine >= 0 ? mine : side(other(toLive[0]));
        if (mine < 0 && owners.size === 1) {
          const room = suites[blame].rooms.reduce((a, i) => a + rooms[i].area, 0);
          const plain = stray.every((i) => !core(i) && of[i] < 0 && backOf(rooms[i]) && BACK.has(rooms[i].kind)) && stray.reduce((a, i) => a + rooms[i].area, 0) <= Math.max(60, room);
          if (plain) { out.forEach(reopen); mended = true; break; }
        }
        const add = detour(P, stray, (i) => live.has(find(i)) && side(i) === mine && (mine >= 0 || party.who[i] < 0), core, (i) => mine >= 0 || party.who[i] < 0);
        if (add) { edges.push(add); mended = true; break; }
        if (mine < 0 && owners.size === 1 && stray.every((i) => core(i) || (BACK.has(rooms[i].kind) && !rooms[i].src.tenant))) {
          const here = P.links.filter((l) => inPart(l.room)), home = P.links.filter((l) => !inPart(l.room) && side(l.room) < 0 && [...hostDoors].some((i) => find(i) === find(l.room)));
          const spare = (['up', 'down'] as const).every((dir) => here.every((l) => !l[dir] || home.some((q) => q[dir] && q.kind === l.kind)));
          if (here.length && spare) { out.forEach(reopen); mended = true; break; }
        }
        return blame;
      }
      if (!mended) return alone.indexOf(true);
    }
    return alone.indexOf(true);
  };

  for (let tries = 0; tries <= suites.length; tries++) {
    if (!alone.some(Boolean)) return;
    const got = solve();
    if (typeof got === 'number') { if (got < 0) return; alone[got] = false; continue; }
    const shut = got.filter((e) => e.shut);
    if (!shut.length) return;
    if (apply(P, F, got, shut, served, side, party.between)) return;
    alone[alone.lastIndexOf(true)] = false;
  }
}

const THROUGH = new Set<Kind>(['restroom', 'bathroom', 'elevator', 'bedroom', 'dorm', 'reserved', 'locker']);
function detour(P: Plan, part: number[], ok: (i: number) => boolean, core: (i: number) => boolean, from: (i: number) => boolean): Edge | null {
  const inside = new Set(part), hall = (r: PRoom) => isCirculation(r.kind) && !r.src.unit;
  const priv = (r: PRoom) => !!r.src.unit || HOMES.has(r.kind);
  const open = part.some((j) => !priv(P.rooms[j]) && !THROUGH.has(P.rooms[j].kind));
  let best: Edge | null = null, top = -Infinity;
  for (const i of part) if (from(i)) for (const w of P.rooms[i].walls) {
    const o = w.left === i ? w.right : w.left;
    if (o < 0 || inside.has(o) || w.gap || w.len < 1.9 || !ok(o)) continue;
    const A = P.rooms[i], B = P.rooms[o];
    if (THROUGH.has(B.kind) || core(o) || B.faces || A.faces || priv(B) || [A, B].some((r) => r.src.kind === 'stage' || r.src.kind === 'pool' || r.src.kind === 'other')) continue;
    if (open ? priv(A) || (THROUGH.has(A.kind) && !core(i)) : !hall(B)) continue;
    if (core(i) && !hall(B)) continue;
    if (!hall(B) && !(BACK.has(A.kind) && BACK.has(B.kind)) && !(A.src.tenant && A.src.tenant === B.src.tenant)) continue;
    if (BACK.has(B.kind) && !BACK.has(A.kind)) continue;
    const s = Math.min(w.len, 6) + (hall(B) ? 20 : 0) + (hall(A) ? 10 : 0) - (BACK.has(B.kind) ? 15 : 0) - (B.src.tenant && B.src.tenant !== A.src.tenant ? 12 : 0);
    if (s <= top) continue;
    const width = Math.min(w.len - 0.5, Math.max(1.5, Math.min(2, wantedWidth(P, { a: i, b: o, w: 1.5, kind: 'door', wall: w } as Door))));
    for (const f of [0.5, 0.3, 0.7]) {
      const t = Math.min(w.len - width / 2 - 0.2, Math.max(width / 2 + 0.2, w.len * f));
      if (w.cuts.some((c) => c.t0 < t + width / 2 + 0.3 && c.t1 > t - width / 2 - 0.3)) continue;
      const at = on(w, t), nrm: XZ = [-w.dz, w.dx];
      const room = (sg: number, d: number, off = 0) => P.cellRoom[P.grid.idx(at[0] + nrm[0] * sg * d + w.dx * off, at[1] + nrm[1] * sg * d + w.dz * off)] ?? -1;
      if (![0.4, 1.2].every((d) => [-0.4, 0.4].every((off) => room(1, d, off) === w.left && room(-1, d, off) === w.right))) continue;
      top = s; best = { a: i, b: o, shut: false, add: { w, t, width } };
      break;
    }
  }
  return best;
}
const on = (w: Wall, t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];

function apply(P: Plan, F: Floor, edges: Edge[], shut: Edge[], served: Set<number>, side: (i: number) => number, party: (a: number, b: number) => boolean): boolean {
  const g = P.grid, R = P.cellRoom, find = bodies(P.rooms.length, edges);
  const apart = (a: number, b: number) => a >= 0 && b >= 0 && find(a) !== find(b);
  const cell = (p: XZ) => g.idx(p[0], p[1]);
  const was = {
    block: P.block.slice(), reach: P.reach, lanes: [...P.lanes], root: P.root, wings: P.wings, doors: P.doors,
    rooms: P.rooms.map((r) => ({ doors: r.doors, spot: r.spot })), cuts: new Map<Wall, Cut[]>(),
    exits: P.exits.map((x) => ({ spot: x.spot, land: x.land })), links: P.links.map((l) => ({ spot: l.spot, n: l.n })),
  };
  const undo = () => {
    P.block.set(was.block); P.reach = was.reach; P.root = was.root; P.wings = was.wings; P.doors = was.doors;
    P.lanes.clear(); for (const k of was.lanes) P.lanes.add(k);
    P.rooms.forEach((r, i) => { r.doors = was.rooms[i].doors; r.spot = was.rooms[i].spot; });
    for (const [w, c] of was.cuts) w.cuts = c;
    P.exits.forEach((x, i) => { x.spot = was.exits[i].spot; if (was.exits[i].land) x.land = was.exits[i].land; else delete x.land; });
    P.links.forEach((l, i) => { l.spot = was.links[i].spot; l.n = was.links[i].n; });
  };
  const fail = () => { undo(); return false; };
  const keepCuts = (w: Wall) => { if (!was.cuts.has(w)) was.cuts.set(w, w.cuts.slice()); };
  const hold = (k: number) => { if (k >= 0 && R[k] >= 0) { P.block[k] = 1; P.lanes.delete(k); } };

  try {
    const gone = new Set(shut.flatMap((e) => (e.d ? [e.d] : [])));
    const pairs = new Set(shut.map((e) => key(e.a, e.b)));
    const closed = (a: number, b: number) => a >= 0 && b >= 0 && (pairs.has(key(a, b)) || (apart(a, b) && (side(a) < 0) !== (side(b) < 0) && !party(a, b)));
    for (const w of P.walls) {
      if (!closed(w.left, w.right)) continue;
      if (w.cuts.some((c) => c.y0 < 0.1)) { keepCuts(w); w.cuts = w.cuts.filter((c) => c.y0 >= 0.1); }
      g.forRect(inset(rectOf([w.a, w.b]), -CLEAR), (k) => { if (segDist(g.cx(k), g.cz(k), w.a, w.b).d < CLEAR) hold(k); });
    }
    P.doors = P.doors.filter((d) => !gone.has(d));
    for (const r of P.rooms) if (r.doors.some((d) => gone.has(d))) r.doors = r.doors.filter((d) => !gone.has(d));
    const lane = (d: Door) => {
      for (const dir of [1, -1]) for (let s = 0; s <= 0.6 + d.gap; s += g.cell / 2) {
        const x = d.at[0] + d.n[0] * s * dir, z = d.at[1] + d.n[1] * s * dir, c = R[g.idx(x, z)] ?? -1;
        if (s > d.gap + 0.3 && c !== d.a && c !== d.b) break;
        for (let o = -0.2; o <= 0.21; o += g.cell / 2) {
          const k = g.idx(x - d.n[1] * o, z + d.n[0] * o);
          if (k >= 0 && (R[k] === d.a || R[k] === d.b)) { P.block[k] = 0; P.lanes.add(k); }
        }
      }
    };
    const added: Door[] = [];
    for (const e of edges) if (e.add) {
      const { w, t, width } = e.add, A = P.rooms[w.left], B = P.rooms[w.right], h = Math.min(headFor('door', width, Math.min(A.h, B.h)), P.height);
      keepCuts(w);
      w.cuts = [...w.cuts, { t0: t - width / 2, t1: t + width / 2, y0: 0, y1: h, kind: 'door' }];
      const left = !isCirculation(A.kind) || isCirculation(B.kind), sg = left ? 1 : -1;
      const d: Door = { at: on(w, t), n: [-w.dz * sg, w.dx * sg], w: width, h, kind: 'door', a: left ? w.left : w.right, b: left ? w.right : w.left, wall: w, gap: 0 };
      added.push(d);
      for (const i of [d.a, d.b]) P.rooms[i].doors = [...P.rooms[i].doors, d];
    }
    P.doors = [...P.doors, ...added];
    const touched = new Set(shut.flatMap((e) => [e.a, e.b]));
    for (const d of P.doors) if (d.b >= 0 && (touched.has(d.a) || touched.has(d.b) || added.includes(d))) lane(d);

    const starts = new Map<number, number>();
    const startAt = (p: XZ, i: number) => P.nearest(p[0], p[1], 4, (k) => P.free(k) && R[k] === i);
    for (const k of [was.root, ...was.wings]) {
      const i = R[k];
      if (i < 0 || starts.has(find(i))) continue;
      const c = P.free(k) ? k : startAt(P.pt(k), i);
      if (c >= 0) starts.set(find(i), c);
    }
    for (const w of F.ways) {
      const i = w.x.door.a;
      if (!served.has(w.room) || starts.has(find(i))) continue;
      const c = startAt(w.x.spot, i);
      if (c >= 0) starts.set(find(i), c);
    }
    const list = [...starts.values()].sort((p, q) => +(side(R[p]) >= 0) - +(side(R[q]) >= 0));
    if (!list.length) return fail();
    [P.root, ...P.wings] = list;
    P.reach = P.flood(list);

    const got = new Uint8Array(P.rooms.length);
    for (let k = 0; k < R.length; k++) {
      if (!P.reach[k]) continue;
      got[R[k]] = 1;
      for (let j = 0; j < 2; j++) { const m = j ? k + g.w : k + 1; if (P.reach[m] && R[m] !== R[k] && apart(R[k], R[m])) return fail(); }
    }
    const refit = (p: XZ, i: number): XZ | null => (P.reach[cell(p)] ? p : P.spotNear(p[0], p[1], i, 3));
    for (const r of P.rooms) {
      if (!r.reached) continue;
      if (!got[r.i]) return fail();
      if (!P.reach[cell(r.spot)]) {
        const k = P.nearest(r.spot[0], r.spot[1], Math.max(rw(r.box), rd(r.box)), (q) => R[q] === r.i && !!P.reach[q]);
        r.spot = P.pt(k);
      }
    }
    for (const x of P.exits) {
      if (!was.reach[cell(x.spot)]) continue;
      const s = refit(x.spot, R[cell(x.spot)]);
      if (!s) return fail();
      x.spot = s;
      if (x.land) {
        const i = R[cell(x.land)] ?? -1, l = i >= 0 && !apart(i, x.door.a) ? refit(x.land, i) : null;
        if (l) x.land = l; else delete x.land;
      }
    }
    for (const l of P.links) {
      if (!was.reach[cell(l.spot)]) continue;
      const s = refit(l.spot, l.room);
      if (!s) return fail();
      l.spot = s;
      const r = P.rooms[l.room];
      if (CORE.has(r.kind) && r.doors !== was.rooms[r.i].doors) {
        const d = r.doors.find((q) => q.kind !== 'exit');
        if (d) l.n = d.a === r.i ? [-d.n[0], -d.n[1]] : [d.n[0], d.n[1]];
      }
    }
    const walked = P.flood(F.ways.filter((w) => isWayIn(w.e)).map((w) => cell(w.x.spot))), ok = new Uint8Array(P.rooms.length);
    for (let q = 0; q < walked.length; q++) if (walked[q]) ok[R[q]] = 1;
    const short = P.rooms.filter((r) => r.reached && !ok[r.i]);
    if (short.length) {
      const old = bodies(P.rooms.length, edges.filter((e) => !e.add).map((e) => ({ ...e, shut: false }))), had = new Set([...served].map(old));
      if (short.some((r) => had.has(old(r.i)))) return fail();
    }
    const shops = new Set<string>(), report: Parted['shut'] = [];
    for (const e of shut) {
      const [s, o] = side(e.a) >= 0 ? [e.a, e.b] : [e.b, e.a], name = F.suites[side(s)].name;
      shops.add(name);
      if (e.d) report.push({ at: P.frame.toWorld(e.d.at[0], e.d.at[1]), shop: name, from: label(P.rooms[o]), kind: e.d.kind });
    }
    done.set(P, { shops: [...shops], shut: report, added: added.length });
    return true;
  } catch (err) { undo(); throw err; }
}
const label = (r: PRoom) => r.src.name || r.kind;
