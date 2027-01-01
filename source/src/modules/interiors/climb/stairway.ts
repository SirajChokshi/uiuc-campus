
import type { Building, Business, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { stairFlights } from '../furnish.ts';
import { isWayIn, rayOf, sameDoor, seatedExit } from '../gen/exitseat.ts';
import { frontsOf, nameMatch, sharesDoor } from '../gen/storefronts.ts';
import { edgeDist, inPoly, nearestEdge, polyArea, rCenter, rd, rectOf, rw, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, tenantKind, useOf, type Kind, type Use } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, entryFloor, exitGap, frameFor, groundFloor, isBackstage, type Door, type Exit, type PRoom } from '../plan.ts';
import { doorY } from '../threshold.ts';
import { DIRS, Floor, route, type Lot, type Route, type Start } from './stairway-route.ts';
import { breadth, join, seams, split, squareFront } from './stairway-shape.ts';
import { setTies, tiesOf, whenFitted, type Tie } from './stairway-tie.ts';

const OWNED = new Set(['osm:way/621872387', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const SHOP = new Set<Kind>(['shop', 'cafe', 'restaurant', 'bar', 'salon', 'bank']);
const FRONT = new Set<Kind>([...SHOP, 'counter', 'dining']);
const HOME = new Set<Kind>(['living', 'bedroom', 'apartment', 'dorm', 'dining_room']);
const BACK = new Set<Kind>(['storage', 'kitchen_pro', 'kitchen', 'restroom', 'bathroom']);
const HOSTS = new Set<Use>(['apartments', 'house', 'commercial', 'office']);
const RESIDENTS = /resid|apartment|\bapts?\b|lobby|stair|tenant|\bflats\b|condo|upstairs|upper floor|common entrance|building entrance/i;
const WORKS = /garage|parking|service|loading|dock|staff|employee|deliver|drive|tunnel|bridge|patio|terrace|deck|roof|courtyard|pool/i;

const ROOMY = 5;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);

export interface Mend { door: Entrance; how: 'door' | 'doorway' | 'passage'; at: XZ; len: number }
const mended = new WeakMap<InteriorFloor, Mend[]>();
export const mendsOf = (f: InteriorFloor) => mended.get(f) ?? [];

interface Geo { buildingsNear(x: number, z: number, r: number): Iterable<Building> }

export function stairwayLater(L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, tenants: Business[] | undefined, geo?: Geo): InteriorLayout {
  if (tenants?.length && L.floors.length > 1 && !OWNED.has(b.id)) whenFitted(L, () => stairway(L, b, ents, generated, tenants, geo));
  return L;
}

export function stairway(L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, tenants: Business[] | undefined, geo?: Geo): InteriorLayout {
  if (!tenants?.length || L.floors.length < 2 || OWNED.has(b.id)) return L;
  const f = groundFloor(L), i = L.floors.indexOf(f);
  if (i < 0 || i === L.floors.length - 1 || f.basement || f.under?.length || mended.has(f)) return L;
  const was = { rooms: f.rooms, openings: f.openings };
  try {
    const shops = tenants.filter((t) => SHOP.has(tenantKind(t)!) && !Math.round(Number(t.level) || 0) && t.category !== 'campus_dining');
    if (!shops.length || L.provenance?.status === 'fixture' || L.provenance?.status === 'verified') return L;
    if (!L.floors.slice(i + 1).some((q) => q.rooms.some((r) => HOME.has(normKind(r.kind, L.kind)) && normKind(r.kind, L.kind) !== 'dining_room'))) return L;
    const area = polyArea(footprintOf(b)), use = useOf(b, tenants, area);
    if (!HOSTS.has(use) || !(use === 'apartments' || use === 'house' || (b.units ?? 0) > 0 || L.kind === 'mixed_use')) return L;
    if (f.rooms.some((r) => r.home || r.kind === 'reserved')) return L;
    const here = generated ? ents : ents.filter((e) => entryFloor(L, ents, e, b.entrances) === f);
    const doors = sharedDoors(b, tenants, shops, here, use, area);
    if (!doors.length) return L;
    const y = (Number.isFinite(b.baseY) ? b.baseY : 0) + f.y;
    const open = (x: number, z: number) => !geo || ![...geo.buildingsNear(x, z, 0)].some((o) => o !== b && o.kind !== 'canopy' && o.baseY + o.height > y + 1 && inPoly(o.polygon, x, z));
    const make = () => new Plan(L, i, b, frameFor(f, footprintOf(b)), ents, generated, open);
    const site: Site = { L, b, f, ents, here, tenants, generated, make, floors: ents.map((e) => (generated ? f : entryFloor(L, ents, e, b.entrances))) };
    let S = survey(site, make());
    if (!S.cores.size) return L;
    const done: Mend[] = [];
    const served = (s: Survey, e: Entrance) => {
      const x = s.exit(e);
      if (!x) return true;
      if (s.goal.has(x.door.a)) return true;
      if (s.owner[x.door.a] !== undefined) return false;
      const free = s.reach([x.door.a], (i) => s.owner[i] === undefined);
      return [...s.cores].some((i) => free.has(i));
    };
    const todo = doors.filter((d) => !served(S, d.e));
    const any = doors.some((d) => served(S, d.e));
    for (const d of any ? todo.filter((q) => q.sure === 3) : todo) {
      if (served(S, d.e)) continue;
      const m = mend(site, S, d.e);
      if (!m) continue;
      done.push(m.mend); S = m.after;
      if (d.sure < 3) break;
    }
    if (done.length) mended.set(f, done);
  } catch (err) {
    Object.assign(f, was); setTies(f, []);
    console.warn(`[interiors] could not open a way to the stairs in ${b.id}`, err);
  }
  return L;
}

interface Site { L: InteriorLayout; b: Building; f: InteriorFloor; ents: Entrance[]; here: Entrance[]; tenants: Business[]; generated: boolean; make: () => Plan; floors: InteriorFloor[] }

function sharedDoors(b: Building, tenants: Business[], shops: Business[], ents: Entrance[], use: Use, area: number) {
  const claims = new Map(frontsOf(tenants, ents, sharesDoor(use, area, true)).map((c) => [c.door, c]));
  const trade = tenants.filter((t) => tenantKind(t));
  const named = (e: Entrance) => trade.some((t) => nameMatch(e.name, t.name) >= 1 || nameMatch(e.name, t.id.replace(/-/g, ' ')) >= 2);
  const solo = shops.length === 1 && (shops[0].storefront === 'whole_building' || nameMatch(shops[0].name, b.name) >= 2);
  const out: { e: Entrance; sure: number }[] = [];
  for (const e of ents) {
    if (!isWayIn(e) || !Number.isFinite(e.yaw) || WORKS.test(e.name ?? '')) continue;
    let sure = 0;
    if (e.name) {
      if (RESIDENTS.test(e.name) && !trade.some((t) => nameMatch(e.name, t.name) === 3)) sure = 3;
      else if (!named(e) && e.kind !== 'storefront' && (nameMatch(e.name, b.name) >= 2 || tenants.some((t) => !tenantKind(t) && nameMatch(e.name, t.name) >= 2))) sure = 2;
    } else if (!e.kind && !claims.has(e) && (use === 'apartments' || (b.units ?? 0) > 0) && claims.size > 0) sure = 1;
    if (sure && (!solo || sure === 3)) out.push({ e, sure });
  }
  out.sort((m, n) => n.sure - m.sure || +!!n.e.main - +!!m.e.main);
  return out[0]?.sure > 1 ? out.filter((d) => d.sure > 1) : out;
}

export function wayIn(P: Plan, door: Entrance): Exit | undefined {
  const tied = seatedExit(P, door);
  if (tied) return tied;
  const far = P.exits.length > 0 && P.exits.every((q) => exitGap(q, door) > 15);
  const rank = (q: Exit) => {
    const k = P.rooms[q.door.a].kind, works = !!door.kind && door.kind !== 'storefront';
    return (far ? gap(door.at, P.frame.toWorld(q.door.at[0], q.door.at[1])) + (isCirculation(k) ? -6 : isBackstage(k) && !works ? 10 : 0) : exitGap(q, door)) + ((doorY(door) ?? 0) === (doorY(q.out) ?? 0) ? 0 : 5);
  };
  return P.exits.reduce<Exit | undefined>((m, q) => (!m || rank(q) < rank(m) ? q : m), undefined);
}

interface Survey {
  P: Plan; exit: (e: Entrance) => Exit | undefined;
    owner: (string | undefined)[];
  hall: (i: number) => boolean; walk: (i: number) => boolean;
  cores: Set<number>; goal: Set<number>; reach: (from: Iterable<number>, ok: (i: number) => boolean) => Set<number>;
}

function survey({ tenants }: Site, P: Plan): Survey {
  const find = (s: string | undefined) => (s ? tenants.find((t) => t.id === s || t.name === s) ?? tenants.find((t) => tenantKind(t) && nameMatch(s, t.name) >= 2) : undefined);
  const own = (r: PRoom) => !r.src.unit && !r.src.home;
  const owner = P.rooms.map((r): string | undefined => {
    if (!own(r) || isCirculation(r.kind) || r.kind === 'stairs' || r.kind === 'elevator') return undefined;
    const t = find(r.src.tenant) ?? (FRONT.has(r.kind) ? find(r.src.name) : undefined);
    if (t) return tenantKind(t) ? t.id : undefined;
    return SHOP.has(r.kind) || r.kind === 'counter' ? '' : undefined;
  });
  const nb = (i: number) => P.rooms[i].doors.filter((d) => d.b >= 0).map((d) => across(d, i));
  for (let pass = 0; pass < 3; pass++) for (const r of P.rooms) {
    if (owner[r.i] !== undefined || !own(r) || !(BACK.has(r.kind) || r.kind === 'dining' || r.kind === 'game_room')) continue;
    const os = nb(r.i), ids = new Set(os.map((o) => owner[o]).filter((o) => o !== undefined));
    if (ids.size === 1 && os.every((o) => owner[o] !== undefined || BACK.has(P.rooms[o].kind))) owner[r.i] = [...ids][0];
  }
  const hall = (i: number) => { const r = P.rooms[i]; return isCirculation(r.kind) && own(r); };
  const core = (i: number) => P.rooms[i].kind === 'stairs' || P.rooms[i].kind === 'elevator';
  const walk = (i: number) => {
    const r = P.rooms[i];
    if (!own(r) || owner[i] !== undefined) return false;
    if (hall(i) || core(i)) return true;
    return r.kind === 'lounge' || r.kind === 'garage' || (r.kind === 'library' && /lounge/.test(r.src.kind)) || r.kind === 'dining';
  };
  const reach = (from: Iterable<number>, ok: (i: number) => boolean) => {
    const seen = new Set<number>();
    for (const i of from) if (ok(i)) seen.add(i);
    for (const i of seen) for (const o of nb(i)) if (ok(o)) seen.add(o);
    return seen;
  };
  const ups = P.links.filter((l) => l.up && l.kind !== 'ramp' && l.room >= 0 && P.rooms[l.room].reached);
  const fit = ups.filter((l) => { const r = P.rooms[l.room]; return r.kind !== 'stairs' || Math.min(rw(r.inner), rd(r.inner)) >= 1.5; });
  const cores = new Set((fit.length ? fit : ups).map((l) => l.room));
  const free = (i: number) => walk(i) || (cores.has(i) && owner[i] === undefined);
  return { P, exit: (e) => wayIn(P, e), owner, hall, walk: free, cores, goal: reach(cores, free), reach };
}

const isCore = (r: PRoom) => r.kind === 'stairs' || r.kind === 'elevator';

function price(S: Survey, i: number) {
  const r = S.P.rooms[i], k = r.kind;
  if (isCore(r) || r.faces || r.src.home || r.src.verified || k === 'reserved' || k === 'restroom' || k === 'bathroom' || k === 'garage') return Infinity;
  if (S.P.links.some((l) => l.room === i || inPoly(r.poly, l.at[0], l.at[1]))) return Infinity;
  if (r.src.unit || HOME.has(k)) return 6;
  if (S.hall(i)) return 0.4;
  if (k === 'storage') return 1;
  if (k === 'mechanical') return 1.8;
  if (S.owner[i] === '') return 1.4;
  if (S.owner[i] !== undefined) return BACK.has(k) ? 2.2 : 2.6;
  if (k === 'kitchen' || k === 'kitchen_pro') return 3;
  return 2;
}

function mend(site: Site, S: Survey, e: Entrance): { mend: Mend; after: Survey } | null {
  const { P } = S, { f } = site, x = S.exit(e);
  if (!x) return null;
  const F = P.frame, W = (p: XZ) => F.toWorld(p[0], p[1]), here = F.toLocal(e.at[0], e.at[1]);
  const was = { rooms: f.rooms, openings: f.openings }, had = tiesOf(f);
  const attempt = (how: Mend['how'], at: XZ, len: number, change: () => Tie | null | void) => {
    const undo = () => { Object.assign(f, was); setTies(f, had); };
    try {
      const t = change();
      if (t === null) { undo(); return null; }
      const pins: Tie[] = [];
      for (const o of site.here) {
        const q = S.exit(o);
        if (q && !sameDoor(o, e)) pins.push({ door: o, room: P.rooms[q.door.a].src.id, at: W(q.door.at), own: had.some((h) => h.own && sameDoor(h.door, o)) });
      }
      setTies(f, [...pins, { ...(t ?? tie(P.rooms[x.door.a].src.id, x.door.at)), own: true }]);
      let after = survey(site, site.make());
      if (sound(site, S, after, e)) {
        const lost = flights(P).filter((id) => !flights(after.P).includes(id));
        if (lost.length) {
          const tried = f.openings;
          for (const l of refit(S, after, lost)) {
            f.openings = l;
            const again = survey(site, site.make());
            if (sound(site, S, again, e) && lost.every((id) => flights(again.P).includes(id))) { after = again; break; }
            f.openings = tried;
          }
        }
        if (lost.every((id) => flights(after.P).includes(id))) return { mend: { door: e, how, at: W(at), len }, after };
      }
    } catch (err) { console.warn(`[interiors] stairway ${how} failed in ${site.b.id}`, err); }
    undo();
    return null;
  };
  const inside = S.walk(x.door.a);
  if (inside && P.rooms[x.door.a].kind === 'garage') return null;
  const from = inside ? S.reach([x.door.a], (i) => S.walk(i) && P.rooms[i].kind !== 'garage') : new Set<number>();
  const lean = (i: number) => (!S.goal.has(i) || P.rooms[i].kind === 'garage' ? Infinity : S.hall(i) ? 0 : isCore(P.rooms[i]) ? (!S.cores.has(i) ? Infinity : P.rooms[i].kind === 'elevator' ? 5 : 3) : 6);
  const tie = (room: string, at: XZ): Tie => ({ door: e, room, at: W(at) });

  if (!inside) {
    const near = P.exits.filter((q) => S.goal.has(q.door.a) && S.hall(q.door.a) && gap(q.door.at, here) < 12 && !had.some((t) => t.room === P.rooms[q.door.a].src.id && gap(t.at, W(q.door.at)) < 1))
      .sort((m, n) => gap(m.door.at, here) - gap(n.door.at, here));
    for (const q of near.slice(0, 2)) {
      const got = attempt('door', q.door.at, 0, () => tie(P.rooms[q.door.a].src.id, q.door.at));
      if (got) return got;
    }
  }

  if (inside) {
    const walls = P.walls.filter((w) => w.left >= 0 && w.right >= 0 && w.len >= 1.5 && ((from.has(w.left) && S.goal.has(w.right)) || (from.has(w.right) && S.goal.has(w.left))))
      .map((w) => (from.has(w.left) ? { w, a: w.left, b: w.right } : { w, a: w.right, b: w.left })).filter((c) => lean(c.b) < Infinity).sort((m, n) => lean(m.b) - lean(n.b) || n.w.len - m.w.len);
    for (const { w, a, b } of walls.slice(0, 2)) {
      const at: XZ = [w.a[0] + w.dx * w.len / 2, w.a[1] + w.dz * w.len / 2];
      const got = attempt('doorway', at, 0, () => { const l = kept(site, S, new Set(P.rooms.map((r) => r.i))); tidy(site, S, l, new Set([a, b]), e); f.openings = [link(S, F, a, b, at, Math.min(w.len, 2.4)), ...l]; });
      if (got) return got;
    }
  }

  const keep: Rect[] = [];
  for (const o of site.here) {
    if (sameDoor(o, e)) continue;
    const q = S.exit(o);
    if (!q || q === x) continue;
    const { at, n } = q.door, s = q.door.w / 2 + 0.3;
    keep.push(rectOf([[at[0] - n[1] * s, at[1] + n[0] * s], [at[0] + n[0] * 2.2 + n[1] * s, at[1] + n[1] * 2.2 - n[0] * s]]));
  }
  const lots: Lot[] = P.rooms.map((r) => ({ poly: r.poly, box: r.box, cost: from.has(r.i) || S.goal.has(r.i) ? Infinity : price(S, r.i), whole: !!S.owner[r.i] }));
  for (const gentle of [true, false]) {
    for (const width of [2.4, 1.8]) {
      const own = gentle ? lots.map((l, i) => (shopFloor(S, i) && l.cost < Infinity ? { ...l, cost: l.cost + squeeze(P.rooms[i], width) } : l)) : lots;
      const floor = new Floor(own, keep);
      let starts = inside ? edges(P, from, lots, width) : mouths(P, e, lots, width, gentle);
      for (let k = 0; k < 3; k++) {
        const R = route(floor, starts, lean, width, !inside);
        if (!R) break;
        const got = attempt('passage', R.pts[0], R.len, () => carve(site, S, R, e, inside, floor, gentle));
        if (got) return got;
        starts = starts.filter((q) => q.dir !== R.start.dir || gap(q.at, R.start.at) > 1.5);
      }
    }
  }
  return null;
}

const shopFloor = (S: Survey, i: number) => !!S.owner[i] && !BACK.has(S.P.rooms[i].kind);
const breadthOf = (r: PRoom) => Math.min(rw(r.inner), rd(r.inner));
const cramps = (was: number, left: number) => left < Math.min(ROOMY, was * 0.85) - 0.05;
function squeeze(r: PRoom, width: number) {
  const was = breadthOf(r), left = was - width;
  return cramps(was, left) ? 2 + 3 * (ROOMY - Math.max(0, left)) : 0;
}

const dirOf = (x: number, z: number) => (Math.abs(x) > Math.abs(z) ? (x > 0 ? 0 : 1) : z > 0 ? 2 : 3);

function edges(P: Plan, from: Set<number>, lots: Lot[], width: number): Start[] {
  const out: Start[] = [], h = width / 2;
  for (const w of P.walls) {
    if (w.left < 0 || w.right < 0 || w.len < 1.5 || from.has(w.left) === from.has(w.right)) continue;
    const a = from.has(w.left) ? w.left : w.right, b = a === w.left ? w.right : w.left;
    if (lots[b].cost === Infinity || (Math.abs(w.dx) > 0.05 && Math.abs(w.dz) > 0.05)) continue;
    const sg = a === w.left ? -1 : 1, dir = dirOf(-w.dz * sg, w.dx * sg), m = Math.min(h, w.len / 2);
    const n = Math.max(0, Math.floor((w.len - 2 * m) / 1.5));
    for (let k = 0; k <= n; k++) {
      const t = n ? m + ((w.len - 2 * m) * k) / n : w.len / 2;
      out.push({ at: [w.a[0] + w.dx * t, w.a[1] + w.dz * t], dir, cost: isCore(P.rooms[a]) ? 8 : 0, from: a });
    }
  }
  return out.length > 60 ? out.filter((_, i) => i % Math.ceil(out.length / 60) === 0) : out;
}

function mouths(P: Plan, e: Entrance, lots: Lot[], width: number, beside = false): Start[] {
  const ray = rayOf(P.frame, e), out: Start[] = [];
  const main = dirOf(ray.n[0], ray.n[1]), askew = Math.min(Math.abs(ray.n[0]), Math.abs(ray.n[1])) > 0.25;
  const dirs = askew ? [main, dirOf(main < 2 ? 0 : ray.n[0], main < 2 ? ray.n[1] : 0)] : [main];
  for (const dir of dirs) {
    const [dx, dz] = DIRS[dir];
    let hit: XZ | null = null;
    for (let t = -1.5; t < 6 && !hit; t += 0.1) {
      const p: XZ = [ray.at[0] + dx * t, ray.at[1] + dz * t];
      if (P.roomAt(p[0], p[1]) >= 0) hit = p;
    }
    if (!hit) continue;
    const i = P.roomAt(hit[0] + dx * 0.3, hit[1] + dz * 0.3);
    if (i < 0 || lots[i].cost === Infinity) continue;
    const n = nearestEdge(P.rooms[i].poly, hit[0], hit[1]), at: XZ = dx ? [n.x, hit[1]] : [hit[0], n.z];
    const side = dx ? 1 : 0, box = P.rooms[i].box, h = width / 2;
    const shifts = [0, (side ? box.z0 : box.x0) + h - at[side], (side ? box.z1 : box.x1) - h - at[side]].filter((s, k) => !k || (Math.abs(s) > 0.1 && Math.abs(s) < 3));
    for (const s of shifts) out.push({ at: dx ? [at[0], at[1] + s] : [at[0] + s, at[1]], dir, cost: (s ? Math.abs(s) * 1.2 : 2) + (dir === main ? 0 : 6), from: -1 });
    if (beside) for (const sg of [-1, 1]) {
      const c = (sg < 0 ? (side ? box.z0 : box.x0) : side ? box.z1 : box.x1) + sg * h, s = c - at[side];
      if (Math.abs(s) > 4.5) continue;
      const q: XZ = dx ? [at[0], c] : [c, at[1]], j = P.roomAt(q[0] + dx * 0.5, q[1] + dz * 0.5);
      if (j < 0 || j === i || lots[j].cost === Infinity) continue;
      out.push({ at: q, dir, cost: Math.abs(s) * 1.2 + (dir === main ? 0 : 6), from: -1 });
    }
  }
  for (const w of P.walls) {
    if ((w.left < 0) === (w.right < 0)) continue;
    const i = Math.max(w.left, w.right), r = P.rooms[i], short = Math.min(rw(r.box), rd(r.box));
    if (lots[i].cost > 2 || short > 3.4 || Math.max(rw(r.box), rd(r.box)) < 2 * short) continue;
    const c = rCenter(r.box), deep = rd(r.box) > rw(r.box), mid: XZ = [w.a[0] + w.dx * w.len / 2, w.a[1] + w.dz * w.len / 2];
    const at: XZ = deep ? [c[0], mid[1] < c[1] ? r.box.z0 : r.box.z1] : [mid[0] < c[0] ? r.box.x0 : r.box.x1, c[1]];
    const dir = dirOf(c[0] - at[0], c[1] - at[1]);
    if (gap(at, ray.at) > 9 || out.some((o) => o.dir === dir && gap(o.at, at) < 0.2)) continue;
    out.push({ at, dir, cost: gap(at, ray.at) * 0.8, from: -1 });
  }
  return out;
}

const opening = (F: Frame2, at: XZ, n: XZ, width: number, kind: InteriorOpening['kind'], between?: string[]): InteriorOpening =>
  ({ at: F.toWorld(at[0], at[1]), yaw: yawFromDir(n[0], n[1]) + F.angle, width, kind, ...(between ? { between } : {}) });

function link(S: Survey, F: Frame2, a: number, b: number, at: XZ, width: number, ids?: [string, string]): InteriorOpening {
  const A = S.P.rooms[a], B = S.P.rooms[b], wide = (!A || S.hall(a)) && (!B || S.hall(b));
  const o = opening(F, at, [0, 1], wide ? Math.max(1.4, width) : 1.3, wide ? 'open' : 'door', ids ?? [A.src.id, B.src.id]);
  return wide ? { ...o, height: S.P.height } : o;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function kept(site: Site, S: Survey, near: Set<number>): InteriorOpening[] {
  const { P } = S, out = (site.f.openings ?? []).map((o) => ({ ...o }));
  const said = new Set<string>();
  for (const o of out) {
    if (o.kind === 'exit' || o.kind === 'window') continue;
    if (o.between?.length !== 2) {
      const at = P.frame.toLocal(o.at[0], o.at[1]), d = P.doors.filter((q) => q.b >= 0 && gap(q.at, at) < 1.6).sort((m, n) => gap(m.at, at) - gap(n.at, at))[0];
      if (d) o.between = [P.rooms[d.a].src.id, P.rooms[d.b].src.id];
    }
    if (o.between?.length === 2) said.add(pairKey(o.between[0], o.between[1]));
  }
  for (const d of P.doors) {
    if (d.b < 0 || !(near.has(d.a) || near.has(d.b))) continue;
    const A = P.rooms[d.a].src.id, B = P.rooms[d.b].src.id, k = pairKey(A, B);
    if (said.has(k)) continue;
    said.add(k);
    out.push({ ...opening(P.frame, d.at, d.n, d.w, d.kind, [A, B]), ...(d.kind === 'open' ? { height: d.h } : {}) });
  }
  return out;
}

function squared(rects: Rect[], open: PRoom[], floor: Floor, may: (i: number) => boolean): Rect[] {
  return rects.map((r) => {
    const q = { ...r }, flat = rw(r) > rd(r);
    for (const side of flat ? (['z0', 'z1'] as const) : (['x0', 'x1'] as const)) {
      const sg = side[1] === '0' ? -1 : 1;
      let to = r[side];
      for (const o of open) {
        const b = o.box, over = flat ? Math.min(b.x1, r.x1) - Math.max(b.x0, r.x0) : Math.min(b.z1, r.z1) - Math.max(b.z0, r.z0);
        if (over < 0.5 || (flat ? b.z0 >= r.z1 || b.z1 <= r.z0 : b.x0 >= r.x1 || b.x1 <= r.x0)) continue;
        const d = (b[side] - r[side]) * sg;
        if (d > 0.01 && d < 1.2 && d > Math.abs(to - r[side])) to = b[side];
      }
      if (to === r[side]) continue;
      const strip: Rect = { ...r, [side]: to, [side[0] + (sg < 0 ? '1' : '0')]: r[side] };
      let ok = true;
      for (let u = 0.1; u < 1 && ok; u += 0.1) {
        const x = flat ? strip.x0 + rw(strip) * u : (strip.x0 + strip.x1) / 2, z = flat ? (strip.z0 + strip.z1) / 2 : strip.z0 + rd(strip) * u, i = floor.at(x, z);
        if (i >= 0 && !may(i)) ok = false;
      }
      if (ok) q[side] = to;
    }
    return q;
  });
}

function matched(R: Route, S: Survey): Rect[] {
  const out = R.rects.map((r) => ({ ...r }));
  const fit = (r: Rect, i: number, at: XZ) => {
    const o = i >= 0 ? S.P.rooms[i] : undefined;
    if (!o || !S.hall(i)) return;
    const b = o.inner;
    for (const [lo, hi, on] of [['x0', 'x1', Math.abs(at[1] - b.z0) < 0.3 || Math.abs(at[1] - b.z1) < 0.3], ['z0', 'z1', Math.abs(at[0] - b.x0) < 0.3 || Math.abs(at[0] - b.x1) < 0.3]] as const) {
      if (!on || b[hi] - b[lo] > 3.6 || b[hi] - b[lo] < 1.6) continue;
      if (Math.abs(b[lo] - r[lo]) < 0.9 && Math.abs(b[hi] - r[hi]) < 0.9) { r[lo] = b[lo]; r[hi] = b[hi]; }
    }
  };
  fit(out[0], R.start.from, R.start.at);
  fit(out[out.length - 1], R.to, R.meet);
  return out;
}

function hostOf(S: Survey, R: Route, way: Polygon, inside: boolean): PRoom | undefined {
  const ends = [R.to, ...(inside ? [R.start.from] : [])].map((i) => S.P.rooms[i]).filter((r) => S.hall(r.i) && !r.faces && !r.src.tenant && !r.src.space?.layout && !r.src.space?.features?.some((g) => g.on || g.size) && !S.P.links.some((l) => l.room === r.i));
  const met = ends.map((r) => ({ r, len: seams(r.poly, way, 0.05)[0]?.len ?? 0 })).filter((q) => q.len >= 1.3);
  const narrow = (r: PRoom, len: number) => { const s = Math.min(rw(r.inner), rd(r.inner)); return s <= 3.6 && Math.abs(s - len) < 0.3; };
  return (met.find((q) => narrow(q.r, q.len)) ?? met.find((q) => q.r.kind === 'corridor'))?.r;
}

function carve(site: Site, S: Survey, R: Route, e: Entrance, inside: boolean, floor: Floor, gentle: boolean): Tie | null | void {
  const { P } = S, { f } = site, F = P.frame;
  const ids = new Set(f.rooms.map((r) => r.id));
  const fresh = (s: string) => { let id = s; while (ids.has(id)) id += '_'; ids.add(id); return id; };
  const open = P.rooms.filter((r) => floor.lots[r.i].cost < Infinity);
  const taken: Polygon[] = [], cut = new Set<number>(), next = new Map<InteriorRoom, InteriorRoom[]>(), left = new Map<number, Polygon>();
  const extra: { id: string; p: Polygon }[] = [], crossed: number[] = [];
  const may = (i: number) => floor.lots[i].cost < Infinity;
  const rects = squared(matched(R, S), open, floor, may);

  for (const r of P.rooms) {
    const parts = split(r.poly, rects);
    if (!parts) continue;
    const got = parts.inside.reduce((s, p) => s + polyArea(p), 0);
    if (!open.includes(r)) { if (parts.inside.some((p) => polyArea(p) > 0.6 && breadth(p) > 0.5)) return null; continue; }
    if (got < 0.5) continue;
    if (S.hall(r.i) && r.kind === 'corridor') { crossed.push(r.i); continue; }
    const shop = !!S.owner[r.i] && !BACK.has(r.kind);
    const good = parts.outside.filter((p) => polyArea(p) >= 6 && breadth(p) >= 2), rest = parts.outside.filter((p) => !good.includes(p));
    const main = good[0], size = main ? polyArea(main) : 0;
    cut.add(r.i);
    const strip = !shop && !r.src.unit && r.area <= 45 && got > r.area * 0.5 && Math.min(rw(r.box), rd(r.box)) < 3.6;
    if (strip || !main || (shop && (size < 14 || size < r.area * 0.5)) || (r.src.unit && size < 8)) {
      if (shop || r.src.unit || r.area > 45 || (S.owner[r.i] && r.area > 20)) return null;
      taken.push(r.poly); next.set(r.src, [] as InteriorRoom[]);
      continue;
    }
    if (good.length > 1 && (shop || r.src.unit || polyArea(good[1]) > 12)) return null;
    if (gentle && shop && cramps(breadthOf(r), breadth(main))) return null;
    taken.push(...parts.inside);
    for (const p of rest) if (parts.inside.some((q) => seams(p, q).length)) taken.push(p);
    left.set(r.i, main);
    const furniture = r.src.furniture?.filter((q) => inPoly(main, ...F.toLocal(q.at[0], q.at[1])));
    const list: InteriorRoom[] = [{ ...r.src, polygon: F.polyToWorld(main), ...(furniture ? { furniture } : {}) }];
    for (const p of good.slice(1)) {
      const id = fresh(`${r.src.id}-b`);
      list.push({ id, kind: 'storage', polygon: F.polyToWorld(p) }); extra.push({ id, p });
    }
    next.set(r.src, list);
  }
  if (!taken.length) return null;

  let one = join(taken);
  if (one && !inside) one = squareFront(one, R.start.at, DIRS[R.start.dir], 1.2);
  const pieces = one ? [one] : taken;
  const like = [R.to, R.start.from].filter((i) => i >= 0 && S.hall(i)).map((i) => P.rooms[i]).sort((m, n) => +(n.kind === 'corridor') - +(m.kind === 'corridor'))[0]
    ?? P.rooms.find((r) => S.hall(r.i) && r.kind === 'corridor') ?? P.rooms.find((r) => S.hall(r.i));
  const look: Partial<InteriorRoom> = {};
  if (like) for (const k of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (like.src[k]) look[k] = like.src[k];
  const worn = like?.src.space;
  if (worn) { look.space = { name: worn.name, kinds: ['corridor'], look: worn.look && { ...worn.look, height: undefined, set: undefined }, surfaces: worn.surfaces, ceilingShape: worn.ceilingShape, light: worn.light }; look.spaceOf = worn.name; }
  const host = one && !crossed.length ? hostOf(S, R, one, inside) : undefined;
  const grown = host && join([host.poly, one!]);
  const way = grown && host ? [{ id: host.src.id, p: pieces[0] }] : pieces.map((p) => ({ id: fresh('stairway'), p }));
  if (grown && host) next.set(host.src, [{ ...host.src, polygon: F.polyToWorld(grown) }]);
  const rooms: InteriorRoom[] = f.rooms.flatMap((r) => next.get(r) ?? [r]);
  if (!grown) for (const w of way) rooms.push({ ...look, id: w.id, kind: 'corridor', polygon: F.polyToWorld(w.p) });

  const chain = [...way, ...crossed.map((i) => ({ id: P.rooms[i].src.id, p: P.rooms[i].poly }))];
  const meet = (p: Polygon) => chain.flatMap((w) => seams(w.p, p, 0.2).slice(0, 1).map((s) => ({ w, s }))).sort((m, n) => n.s.len - m.s.len)[0];
  const end = meet(P.rooms[R.to].poly);
  if (!end || end.s.len < 1.3) return null;
  const added: InteriorOpening[] = [];
  const toward = (s: { a: XZ; b: XZ; mid: XZ; len: number }, want: XZ): XZ => {
    const m = Math.min(0.8, s.len / 2), ux = (s.b[0] - s.a[0]) / s.len, uz = (s.b[1] - s.a[1]) / s.len;
    const t = Math.min(s.len - m, Math.max(m, (want[0] - s.a[0]) * ux + (want[1] - s.a[1]) * uz));
    return [s.a[0] + ux * t, s.a[1] + uz * t];
  };
  if (end.w.id !== P.rooms[R.to].src.id) added.push(link(S, F, -1, R.to, toward(end.s, R.meet), end.s.len, [end.w.id, P.rooms[R.to].src.id]));
  if (inside) {
    const a = meet(P.rooms[R.start.from].poly);
    if (!a || a.s.len < 1.3) return null;
    if (a.w.id !== P.rooms[R.start.from].src.id) added.push(link(S, F, R.start.from, -1, toward(a.s, R.start.at), a.s.len, [P.rooms[R.start.from].src.id, a.w.id]));
  }
  for (let i = 0; i < chain.length; i++) for (let j = i + 1; j < chain.length; j++) {
    const s = seams(chain[i].p, chain[j].p, 0.2)[0];
    if (s && s.len >= 0.8) added.push({ ...opening(F, s.mid, [0, 1], s.len, 'open', [chain[i].id, chain[j].id]), height: P.height });
  }

  const near = new Set(P.rooms.map((r) => r.i));
  const byId = new Map(P.rooms.map((r) => [r.src.id, r.i]));
  const shapeOf = (i: number) => (cut.has(i) ? left.get(i) : P.rooms[i].poly);
  const inWay = (p: XZ, pad = 0) => way.some((w) => inPoly(w.p, p[0], p[1]) || (pad > 0 && edgeDist(w.p, p[0], p[1]) < pad));
  const out: InteriorOpening[] = [];
  for (const o of kept(site, S, near)) {
    const at = F.toLocal(o.at[0], o.at[1]);
    if (o.kind === 'exit') { if (!inWay(at, 0.8)) out.push(o); continue; }
    if (o.kind === 'window') { out.push(o); continue; }
    let pair = o.between?.length === 2 ? o.between.map((id) => byId.get(id)) : undefined;
    if (!pair || pair.some((i) => i === undefined)) {
      const d = P.doors.find((q) => q.b >= 0 && gap(q.at, at) < 1.6);
      pair = d ? [d.a, d.b] : undefined;
    }
    if (!pair) { if (!inWay(at, 0.3)) out.push(o); continue; }
    const [a, b] = pair as number[];
    if (!cut.has(a) && !cut.has(b)) { out.push(o); continue; }
    const A = shapeOf(a), B = shapeOf(b);
    if (!A || !B) continue;
    const s = seams(A, B, 0.3).filter((q) => q.len >= 1.4).sort((m, n) => gap(toward(m, at), at) - gap(toward(n, at), at))[0];
    if (s) out.push({ ...o, at: F.toWorld(...toward(s, at)), width: Math.min(Number(o.width) || 1.2, s.len), between: [P.rooms[a].src.id, P.rooms[b].src.id] });
  }
  tidy(site, S, out, new Set([R.to, ...(inside ? [R.start.from] : [])]), e);
  const linked = (a: number, b: number) => out.some((o) => o.between?.includes(P.rooms[a].src.id) && o.between.includes(P.rooms[b].src.id));
  for (const d of P.doors) if (d.b >= 0 && S.owner[d.a] && S.owner[d.a] === S.owner[d.b] && (cut.has(d.a) || cut.has(d.b)) && shapeOf(d.a) && shapeOf(d.b) && !linked(d.a, d.b)) return null;
  const joined = (id: string) => out.some((o) => o.between?.includes(id)) || P.rooms[byId.get(id) ?? -1]?.doors.some((d) => d.b >= 0 && !cut.has(d.a) && !cut.has(d.b));
  const strays = [...[...left].map(([i, p]) => ({ id: P.rooms[i].src.id, p, i })), ...extra.map((q) => ({ ...q, i: -1 }))];
  for (const q of strays) {
    if (joined(q.id)) continue;
    const m = meet(q.p);
    if (m && m.s.len >= 1.4) out.push(opening(F, m.s.mid, [0, 1], 1.3, 'door', [q.id, m.w.id]));
  }

  let tie: Tie | undefined;
  if (!inside) {
    const [dx, dz] = DIRS[R.start.dir], probe: XZ = [R.pts[0][0], R.pts[0][1]];
    const w = chain.find((q) => inPoly(q.p, probe[0], probe[1])) ?? way[0];
    let t = 0;
    while (t < 6 && inPoly(w.p, probe[0] - dx * (t + 0.05), probe[1] - dz * (t + 0.05))) t += 0.05;
    const at: XZ = [probe[0] - dx * t, probe[1] - dz * t];
    added.push(opening(F, at, [-dx, -dz], 1.6, 'exit', [w.id]));
    tie = { door: e, room: w.id, at: F.toWorld(at[0], at[1]) };
  }
  f.rooms = rooms;
  f.openings = [...added, ...out];
  return tie;
}

function tidy(site: Site, S: Survey, out: InteriorOpening[], ends: Set<number>, e: Entrance) {
  const { P } = S, byId = new Map(P.rooms.map((r) => [r.src.id, r.i]));
  const way = S.reach(ends, S.walk);
  const others = site.here.filter((o) => !sameDoor(o, e));
  const fronted = new Set(others.map((o) => S.exit(o)).filter((x): x is Exit => !!x).map((x) => S.owner[x.door.a]).filter(Boolean));
  const pair = (o: InteriorOpening) => (o.kind !== 'exit' && o.kind !== 'window' && o.between?.length === 2 ? o.between.map((id) => byId.get(id) ?? -1) : [-1, -1]);
  const drop = new Set<InteriorOpening>();
  for (const o of out) {
    let [a, b] = pair(o);
    if (a < 0 || b < 0) continue;
    if (!way.has(a)) [a, b] = [b, a];
    const who = S.owner[b];
    if (!way.has(a) || who === undefined) continue;
    if (isCore(P.rooms[a])) {
      const other = P.rooms[b].doors.some((d) => (d.b >= 0 ? !way.has(across(d, b)) : fronted.has(who) && others.some((q) => S.exit(q)?.door === d)));
      if (other) drop.add(o);
    } else if (o.kind === 'open' && fronted.has(who)) { o.kind = 'door'; o.width = 1.3; delete o.height; }
  }
  if (drop.size) { const rest = out.filter((o) => !drop.has(o)); out.length = 0; out.push(...rest); }
}

const flights = (P: Plan) => stairFlights(P).map((s) => P.rooms[s.link.room].src.id);

function* refit(A: Survey, B: Survey, lost: string[]): Generator<InteriorOpening[]> {
  const list = B.P.floor.openings;
  const had = new Set(A.P.doors.filter((d) => d.b >= 0).map((d) => pairKey(A.P.rooms[d.a].src.id, A.P.rooms[d.b].src.id)));
  const mine = (o: InteriorOpening) => o.kind !== 'exit' && o.kind !== 'window' && o.between?.length === 2 && o.between.some((id) => lost.includes(id));
  const old = (o: InteriorOpening) => mine(o) && had.has(pairKey(o.between![0], o.between![1]));
  if (!list.some((o) => mine(o) && !old(o))) return;
  yield [...list.filter(old), ...list.filter((o) => !old(o))];
  const { P } = B, id = (i: number) => P.rooms[i].src.id, well = new Set(P.rooms.filter((r) => lost.includes(r.src.id)).map((r) => r.i));
  const side = (fresh: boolean) => B.reach(P.doors.filter((d) => d.b >= 0 && well.has(d.a) !== well.has(d.b) && had.has(pairKey(id(d.a), id(d.b))) !== fresh).map((d) => (well.has(d.a) ? d.b : d.a)), (i) => !well.has(i));
  const near = side(true), far = side(false);
  const walls = P.walls.filter((w) => w.left >= 0 && w.right >= 0 && w.len >= 1.6 && ((near.has(w.left) && far.has(w.right)) || (near.has(w.right) && far.has(w.left))))
    .map((w) => (near.has(w.left) ? { w, a: w.left, b: w.right } : { w, a: w.right, b: w.left })).filter((q) => B.hall(q.a) && !['restroom', 'bathroom', 'elevator', 'stairs'].includes(P.rooms[q.b].kind))
    .sort((m, n) => +B.hall(n.b) - +B.hall(m.b) || n.w.len - m.w.len);
  const rest = list.filter((o) => !old(o));
  if (walls[0]) {
    const { w, a, b } = walls[0];
    yield [...rest, opening(P.frame, [w.a[0] + w.dx * w.len / 2, w.a[1] + w.dz * w.len / 2], [0, 1], 1.3, 'door', [id(a), id(b)])];
  } else yield rest;
}

function sound(site: Site, A: Survey, B: Survey, e: Entrance) {
  const x = B.exit(e);
  if (!x || !B.goal.has(x.door.a)) return false;
  if (B.cores.size < A.cores.size && B.P.links.filter((l) => l.up).length < A.P.links.filter((l) => l.up).length) return false;
  if (!site.generated && site.ents.some((o, i) => entryFloor(site.L, site.ents, o, site.b.entrances) !== site.floors[i])) return false;
  for (const o of site.here) {
    if (sameDoor(o, e)) continue;
    const p = A.exit(o), q = B.exit(o);
    if (!p) continue;
    if (!q) return false;
    const was = A.P.rooms[p.door.a], now = B.P.rooms[q.door.a];
    if (was.src.id === now.src.id || (A.owner[was.i] && A.owner[was.i] === B.owner[now.i])) continue;
    if (A.walk(was.i) && B.walk(now.i)) continue;
    return false;
  }
  const gaps = (S: Survey) => S.P.doors.filter((d) => d.b >= 0 && d.kind === 'open' && ((S.hall(d.a) && S.owner[d.b] !== undefined) || (S.hall(d.b) && S.owner[d.a] !== undefined)))
    .map((d) => pairKey(S.P.rooms[d.a].src.id, S.P.rooms[d.b].src.id));
  const known = new Set(gaps(A));
  if (gaps(B).some((k) => !known.has(k))) return false;
  const now = new Map(B.P.rooms.map((r) => [r.src.id, r]));
  for (const r of A.P.rooms) {
    const q = now.get(r.src.id);
    if (r.reached && q && !q.reached) return false;
    if (!q && A.owner[r.i] && !BACK.has(r.kind)) return false;
  }
  return true;
}
