
import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { stairFlights } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { isWayIn, sameDoor } from '../gen/exitseat.ts';
import { nameMatch } from '../gen/storefronts.ts';
import { edgeDist, inPoly, polyArea, rCenter, rd, rw, type Rect } from '../geom.ts';
import { isCirculation, normKind, tenantKind, useOf, type Kind, type Use } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, entryFloor, frameFor, groundFloor, type Door, type PRoom } from '../plan.ts';
import { hallsBetween, lay, openOnto, type Rules } from './coreway-hall.ts';
import { Edit, across, beside, gap, hold, isCore, shared, type Survey } from './coreway-edit.ts';
import { wayIn } from './stairway.ts';
import { setTies, tiesOf, type Tie } from './stairway-tie.ts';

const HOSTS = new Set<Use>(['apartments', 'dorm', 'office', 'commercial', 'academic', 'research', 'library', 'arts', 'civic', 'medical']);
const SKIP = /greek|house$|warehouse|industrial|utility|restaurant|fast_food|cafe|^bar$|retail|parking|event/;
const WORKS = /garage|parking|service|loading|dock|staff|employee|deliver|drive-?(up|in|way)|tunnel|bridge|patio|terrace|deck|roof|courtyard|pool|secured|restricted/i;
const PRIVATE = /private|mezzanine|loft|staff|kitchen|service|freight|cellar|basement|garage|townhouse|duplex|clinic|patient|team|coach/i;
const HOME = new Set<Kind>(['living', 'bedroom', 'apartment', 'dorm']);
const WORK = new Set<Kind>(['office', 'open_office', 'meeting']);
const PLANT = new Set<Kind>(['storage', 'mechanical']);
const LONG = 24, SHORT = 14;

const SHOP = new Set<Kind>(['shop', 'cafe', 'restaurant', 'bar', 'salon', 'bank', 'counter']);
const LET = /restaurant|retail|leas|vacant|commercial|tenant (space|suite)|cafe|café/i;
const OWNED = new Set(['osm:way/621872387', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);

interface Geo { buildingsNear(x: number, z: number, r: number): Iterable<Building> }
export interface Mend { door: Entrance; how: 'doorway' | 'passage'; at: XZ; len: number }
const mended = new WeakMap<InteriorFloor, Mend[]>();
export const waysOf = (f: InteriorFloor) => mended.get(f) ?? [];
interface Work { site: { L: InteriorLayout; f: InteriorFloor; here: Entrance[]; tenants: Business[] }; survey(P?: Plan): Survey }

type Way = 'stairs' | 'elevator';
const idOf = (P: Plan, i: number) => P.rooms[i].src.id;
const find = (P: Plan, id: string) => P.rooms.find((r) => r.src.id === id);
const apart = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));
const flights = (P: Plan) => stairFlights(P).map((s) => idOf(P, s.link.room));

const common = (k: Kind, r: InteriorRoom) => !r.unit && !r.home && (isCirculation(k) || k === 'stairs' || k === 'elevator' || (k === 'lounge' && !/sauna|tanning|steam|spa\b|massage/i.test(r.name ?? '')) || k === 'garage' || k === 'gallery' || k === 'dining' || k === 'counter' || (k === 'library' && /lounge/.test(r.kind)));

function maybe(L: InteriorLayout, ents: Entrance[]) {
  const f = groundFloor(L), i = L.floors.indexOf(f);
  if (i < 0 || i >= L.floors.length - 1 || f.basement || SKIP.test(L.kind ?? '') || L.provenance?.status !== 'inferred') return false;
  const kind = new Map<string, Kind>(), up = new Map<string, string>();
  const top = (k: string): string => { let q = k; while (up.has(q)) q = up.get(q)!; return q; };
  for (const r of f.rooms) { const k = normKind(r.kind, L.kind); if (common(k, r) && r.kind !== 'void') kind.set(r.id, k); }
  let said = 0;
  for (const o of f.openings ?? []) {
    if (o.between?.length !== 2) continue;
    said++;
    const [a, b] = o.between;
    if (kind.has(a) && kind.has(b) && top(a) !== top(b)) up.set(top(a), top(b));
  }
  if (!said) return true;
  const halls = f.rooms.filter((r) => kind.has(r.id) && isCirculation(kind.get(r.id)!));
  if (!halls.length) return false;
  const parts = new Set<string>();
  for (const e of ents) {
    if (!isWayIn(e)) continue;
    const near = halls.map((r) => ({ r, d: edgeDist(r.polygon, e.at[0], e.at[1]) })).sort((m, n) => m.d - n.d);
    for (const q of near) if (q.d < near[0].d + (near[0].d < 2 ? 1.5 : 8)) parts.add(top(q.r.id));
  }
  return (['stairs', 'elevator'] as const).some((w) => {
    const all = [...kind].filter(([, k]) => k === w);
    return all.length > 0 && !all.some(([id]) => parts.has(top(id)));
  });
}

function survey(P: Plan, tenants: Business[]): Survey {
  const trade = tenants.filter((t) => tenantKind(t));
  const owner = P.rooms.map((r): string | undefined => {
    if (r.src.unit || isCirculation(r.kind) || isCore(r)) return undefined;
    const who = r.src.tenant, t = who ? trade.find((q) => q.id === who || q.name === who || nameMatch(who, q.name) >= 2) : undefined;
    if (t) return t.id;
    return SHOP.has(r.kind) || (r.kind === 'dining' && !who && (r.src.kind === 'dining_room' || LET.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`))) ? '' : undefined;
  });
  const reach = (from: Iterable<number>, ok: (i: number) => boolean) => {
    const seen = new Set<number>();
    for (const i of from) if (ok(i)) seen.add(i);
    for (const i of seen) for (const o of beside(P.rooms[i])) if (ok(o)) seen.add(o);
    return seen;
  };
  return { P, exit: (e) => wayIn(P, e), owner, reach, hall: (i) => shared(P.rooms[i]), walk: (i) => owner[i] === undefined && common(P.rooms[i].kind, P.rooms[i].src) };
}

const ups = (P: Plan) => P.links.filter((l) => l.up && l.kind !== 'ramp' && P.rooms[l.room]?.reached);

function fronts(w: Work, S: Survey) {
  const trade = w.site.tenants.filter((t) => tenantKind(t));
  return w.site.here.filter((e) => isWayIn(e) && e.kind !== 'storefront' && !WORKS.test(e.name ?? '') && !trade.some((t) => nameMatch(e.name, t.name) >= 2))
    .sort((m, n) => +!!n.main - +!!m.main)
    .flatMap((e) => { const x = S.exit(e); return x && S.hall(x.door.a) && !WORKS.test(S.P.rooms[x.door.a].src.name ?? '') ? [{ e, i: x.door.a }] : []; });
}

export interface Lack { e: Entrance; kind: Way; cores: PRoom[];   only: boolean }

export function lacking(w: Work, S: Survey): Lack[] {
  const { P } = S, doors = fronts(w, S), all = ups(P);
  if (!doors.length || !all.length) return [];
  const free = S.reach(doors.map((d) => d.i), S.walk), only = !all.some((l) => free.has(l.room));
  if (only && w.site.here.some((e) => { const x = isWayIn(e) && !WORKS.test(e.name ?? '') ? S.exit(e) : undefined; return !!x && S.owner[x.door.a] === undefined && all.some((l) => S.reach([x.door.a], S.walk).has(l.room)); })) return [];
  const out: Lack[] = [];
  for (const kind of ['stairs', 'elevator'] as const) {
    const mine = all.filter((l) => l.kind === kind);
    if (!mine.length || mine.some((l) => free.has(l.room))) continue;
    const near = (r: PRoom) => Math.min(...[...free].filter(S.hall).map((i) => apart(P.rooms[i].box, r.box)));
    const cores = mine.map((l) => P.rooms[l.room]).filter((r) => r.kind === kind && !PRIVATE.test(r.src.name ?? '') && r.area >= 3 && Math.min(rw(r.inner), rd(r.inner)) >= 1.5 && crossed(S, free, r.i));
    if (!cores.length) continue;
    cores.sort((m, n) => near(m) - near(n));
    const best = doors.filter((q) => S.reach([q.i], () => true).has(cores[0].i)).sort((m, n) => (+!!n.e.main - +!!m.e.main) || gap(P.rooms[m.i].spot, cores[0].spot) - gap(P.rooms[n.i].spot, cores[0].spot))[0] ?? doors[0];
    out.push({ e: best.e, kind, cores, only });
  }
  return out;
}

function crossed(S: Survey, free: Set<number>, to: number) {
  const { P } = S, prev = new Map<number, number>(), cost = new Map<number, number>();
  const open: number[] = [];
  for (const i of free) { cost.set(i, 0); open.push(i); }
  while (open.length) {
    open.sort((m, n) => cost.get(m)! - cost.get(n)!);
    const i = open.shift()!;
    if (i === to) break;
    for (const o of beside(P.rooms[i])) {
      const c = cost.get(i)! + (S.walk(o) ? 0.01 : 1);
      if (c < (cost.get(o) ?? Infinity)) { cost.set(o, c); prev.set(o, i); open.push(o); }
    }
  }
  if (!prev.has(to)) return false;
  for (let i = prev.get(to)!; !free.has(i); i = prev.get(i)!) {
    const r = P.rooms[i];
    if (S.walk(i)) continue;
    if (S.owner[r.i] !== undefined && !WORK.has(r.kind) && !PLANT.has(r.kind)) return false;
  }
  return true;
}

function homes(P: Plan) {
  const of = new Map<number, string>();
  for (const r of P.rooms) {
    if (r.src.unit) { of.set(r.i, r.src.unit); continue; }
    if (!HOME.has(r.kind) || of.has(r.i)) continue;
    of.set(r.i, r.src.id);
    for (const o of beside(r)) { const q = P.rooms[o]; if (!q.src.unit && (q.kind === 'bathroom' || (r.kind === 'apartment' && q.kind === 'bedroom'))) of.set(o, r.src.id); }
  }
  return of;
}

function price(r: PRoom, S: Survey) {
  const k = r.kind;
  if (r.faces || r.src.verified || r.src.furniture?.length || r.src.space?.layout) return Infinity;
  if (k === 'restroom') return !r.src.unit && !r.src.name && r.area >= 18 && S.owner[r.i] === undefined ? 3 : Infinity;
  if (r.src.home || S.walk(r.i)) return Infinity;
  if (PLANT.has(k)) return r.src.kind === 'server_room' || r.src.kind === 'loading_dock' || r.area > 300 || /receiv|loading|dock|holding|service level|plenum/i.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`) ? Infinity : k === 'storage' ? 1 : 1.4;
  if (k === 'open_office') return 1.6;
  if (k === 'office') return 2.2;
  if (k === 'meeting') return r.area < 120 ? 3 : Infinity;
  if (k === 'laundry' || k === 'mailroom') return 3;
  if (k === 'apartment' || k === 'living') return r.area >= 28 ? 3 : Infinity;
  if (k === 'dorm') return 4;
  return Infinity;
}

function cut(r: PRoom, left: number, wide: number): 'keep' | 'drop' | null {
  const k = r.kind, plain = !r.src.tenant && !r.src.unit && !r.src.name;
  if (k === 'restroom') return left >= 8 && wide >= 2 ? 'keep' : null;
  if (HOME.has(k)) return left >= Math.max(k === 'dorm' ? 11 : 24, r.area * 0.6) && wide >= 2.8 ? 'keep' : null;
  if (PLANT.has(k)) return left >= 8 && wide >= 2 ? 'keep' : plain && r.area <= 45 ? 'drop' : null;
  if (left >= 10 && wide >= 2.4 && left >= r.area * 0.5) return 'keep';
  return plain && WORK.has(k) && r.area <= 30 ? 'drop' : null;
}

function fits(A: Survey, B: Survey) {
  const now = new Map(B.P.rooms.map((r) => [r.src.id, r.i])), of = homes(A.P);
  const group = (i: number) => of.get(i) ?? (A.owner[i] ? `#${A.owner[i]}` : undefined);
  const seen = new Set<number>();
  for (const r of A.P.rooms) {
    const g = group(r.i), part = partOf(r);
    if (!g || seen.has(r.i)) continue;
    if (part) {
      seen.add(r.i);
      const q = now.get(part.main.src.id);
      if (part.main === r && (q === undefined || (partOf(B.P.rooms[q])?.made[0] ?? 0) < Math.min(part.made[0], Math.max(1, part.made[0] - 1)))) return false;
      continue;
    }
    const was = A.reach([r.i], (k) => group(k) === g);
    for (const k of was) seen.add(k);
    const left = new Set([...was].flatMap((k) => now.get(idOf(A.P, k)) ?? []));
    if (left.size < 2) continue;
    for (const k of B.reach([[...left][0]], (k) => left.has(k))) left.delete(k);
    if (left.size) return false;
  }
  return B.P.links.length >= A.P.links.length;
}

function sound(w: Work, A: Survey, B: Survey) {
  const now = new Map(B.P.rooms.map((r) => [r.src.id, r])), up = flights(B.P);
  if (!fits(A, B) || flights(A.P).some((id) => !up.includes(id))) return false;
  if (A.P.rooms.some((r) => r.reached && (partOf(r)?.main ?? r) === r && now.get(r.src.id)?.reached === false)) return false;
  return w.site.here.every((o) => { const p = A.exit(o), q = B.exit(o); return !p || (!!q && idOf(A.P, p.door.a) === idOf(B.P, q.door.a)); });
}

const reachFrom = (S: Survey, e: Entrance) => { const x = S.exit(e); return x ? S.reach([x.door.a], S.walk) : new Set<number>(); };
const served = (S: Survey, e: Entrance, aim: Set<string>) => [...reachFrom(S, e)].some((i) => aim.has(idOf(S.P, i)));

function pin(w: Work, S: Survey, e: Entrance) {
  const had = tiesOf(w.site.f), list: Tie[] = [];
  for (const o of w.site.here) {
    const q = S.exit(o), old = had.find((t) => sameDoor(t.door, o));
    if (old) list.push(old);
    else if (q) list.push({ door: o, room: idOf(S.P, q.door.a), at: S.P.frame.toWorld(...q.door.at), ...(sameDoor(o, e) ? { own: true } : {}) });
  }
  setTies(w.site.f, list);
}

function attempt(w: Work, S: Survey, e: Entrance, edit: (E: Edit) => boolean, ok: (T: Survey) => boolean): Survey | null {
  const { f } = w.site, undo = hold(f), had = tiesOf(f), E = new Edit(S.P);
  if (edit(E)) {
    E.commit(); pin(w, S, e);
    const T = w.survey();
    if (sound(w, S, T) && ok(T)) return T;
  }
  undo(); setTies(f, had);
  return null;
}

const stays = (S: Survey, r: number, gone: number) => [...S.reach([r], (i) => i !== gone)].some((i) => S.walk(i) || S.P.exits.some((x) => x.door.a === i));

function settle(w: Work, S: Survey, e: Entrance): Survey {
  for (const l of ups(S.P)) {
    const id = idOf(S.P, l.room), r = find(S.P, id);
    if (!r || !isCore(r) || PRIVATE.test(r.src.name ?? '')) continue;
    const free = reachFrom(S, e), halls = [...free].filter(S.hall);
    const inner = beside(r).filter((i) => !S.walk(i));
    if (free.has(r.i) && !inner.length) continue;
    if (!halls.some((i) => apart(S.P.rooms[i].box, r.box) < 0.3)) continue;
    const cells = (E: Edit) => halls.map((i) => E.get(idOf(S.P, i))!);
    const ok = (T: Survey) => served(T, e, new Set([id]));
    const T = (inner.every((i) => stays(S, i, r.i)) && attempt(w, S, e, (E) => {
      const k = E.get(id)!, list = cells(E);
      if (free.has(r.i)) { for (const i of inner) E.shut(id, idOf(S.P, i)); return true; }
      return openOnto(E, k, list);
    }, ok)) || (!free.has(r.i) && attempt(w, S, e, (E) => {
      const k = E.get(id)!, c = cells(E).find((q) => (E.seam(k, q, 0.25)?.len ?? 0) >= 1.5);
      return !!c && E.door(k, c, undefined, 1.3, 'door', true);
    }, ok));
    if (T) S = T;
  }
  return S;
}

function facing(x: Door, d: Door) {
  const v: XZ = [d.at[0] - x.at[0], d.at[1] - x.at[1]], ahead = v[0] * x.n[0] + v[1] * x.n[1], side = Math.abs(v[0] * x.n[1] - v[1] * x.n[0]);
  return ahead > 0 && ahead < 16 && side < 1.6 + ahead * 0.1 && Math.abs(d.n[0] * x.n[0] + d.n[1] * x.n[1]) > 0.8;
}

function screen(w: Work, S: Survey, e: Entrance): Survey {
  const x = S.exit(e);
  if (!x) return S;
  const { P } = S, free = reachFrom(S, e);
  for (const r of P.rooms) {
    if (r.kind !== 'restroom' || r.src.unit || S.owner[r.i] !== undefined) continue;
    const seen = r.doors.find((d) => d.b >= 0 && free.has(across(d, r.i)) && facing(x.door, d));
    if (!seen) continue;
    const was = idOf(P, across(seen, r.i)), halls = [...free].filter((i) => S.hall(i) && i !== across(seen, r.i)).map((i) => idOf(P, i));
    const T = attempt(w, S, e, (E) => {
      const c = E.get(r.src.id)!;
      const to = halls.map((id) => E.get(id)!).map((h) => ({ h, s: E.seam(c, h, 0.25) })).filter((q) => q.s && q.s.len >= 1.8).sort((m, n) => n.s!.len - m.s!.len)[0];
      if (!to) return false;
      E.shut(c.id, was);
      return E.door(c, to.h, to.s!.mid, 1.1);
    }, (U) => { const y = U.exit(e)!, q = find(U.P, r.src.id); return !!q && q.doors.every((d) => d.b < 0 || !facing(y.door, d)); });
    if (T) return T;
  }
  return S;
}

function closeHomes(w: Work, S: Survey, e: Entrance, before: Survey): Survey {
  const { P } = S, of = homes(P), free = reachFrom(S, e), old = homes(before.P);
  const drop: [string, string][] = [];
  for (const g of new Set(old.values())) {
    const ways = before.P.doors.filter((d) => d.b >= 0 && (old.get(d.a) === g) !== (old.get(d.b) === g) && before.walk(old.get(d.a) === g ? d.b : d.a));
    if (ways.length < 2) continue;
    const now = P.doors.filter((d) => d.b >= 0 && (of.get(d.a) === g) !== (of.get(d.b) === g)).map((d) => (of.get(d.a) === g ? { d, a: d.a, b: d.b } : { d, a: d.b, b: d.a })).filter((q) => free.has(q.b));
    if (now.length < 2) continue;
    const rank = (q: { a: number; b: number }) => (S.hall(q.b) ? 0 : 10) + (P.rooms[q.a].kind === 'bedroom' || P.rooms[q.a].kind === 'bathroom' ? 5 : 0) + (P.rooms[q.b].kind === 'corridor' ? 0 : 1);
    now.sort((m, n) => rank(m) - rank(n));
    for (const q of now.slice(1)) drop.push([idOf(P, q.a), idOf(P, q.b)]);
  }
  return (drop.length && attempt(w, S, e, (E) => { for (const [a, b] of drop) E.shut(a, b); return true; }, () => true)) || S;
}

function connect(w: Work, S: Survey, e: Entrance, aim: Set<string>, most: number): { S: Survey; mend: Mend } | null {
  const { P } = S, x = S.exit(e)!, from = new Set([...reachFrom(S, e)].filter(S.hall));
  const cores = P.rooms.filter((r) => aim.has(r.src.id)).map((r) => r.i), to = S.reach(cores, (i) => S.hall(i) || cores.includes(i));
  const ok = (T: Survey) => served(T, e, aim);
  const walls = P.walls.filter((q) => q.left >= 0 && q.right >= 0 && q.len >= 1.6 && ((from.has(q.left) && to.has(q.right)) || (from.has(q.right) && to.has(q.left))))
    .map((q) => (from.has(q.left) ? { q, a: q.left, b: q.right } : { q, a: q.right, b: q.left })).sort((m, n) => +S.hall(n.b) - +S.hall(m.b) || n.q.len - m.q.len);
  for (const { q, a, b } of walls.slice(0, 3)) {
    const at: XZ = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2];
    const T = attempt(w, S, e, (E) => {
      const A = E.get(idOf(P, a))!, B = E.get(idOf(P, b))!;
      return isCore(B) ? openOnto(E, B, [A]) : E.door(A, B, at, Math.min(q.len, 3), 'open');
    }, ok) ?? (isCore(P.rooms[b]) ? attempt(w, S, e, (E) => E.door(E.get(idOf(P, a))!, E.get(idOf(P, b))!, at, 1.3, 'door'), ok) : null);
    if (T) return { S: T, mend: { door: e, how: 'doorway', at: P.frame.toWorld(...at), len: 0 } };
  }
  const of = homes(P);
  const R: Rules = { price: (r) => price(r, S), cut, group: (i) => of.get(i) ?? (S.owner[i] ? `#${S.owner[i]}` : undefined) };
  for (const h of hallsBetween(S, from, to, cores, x.door, most, R).slice(0, 5)) {
    const T = attempt(w, S, e, (E) => lay(E, S, h, w.site.L, cores, R), ok);
    if (T) return { S: T, mend: { door: e, how: 'passage', at: P.frame.toWorld(...rCenter(h.rects[0])), len: h.len } };
  }
  return null;
}

function frame(w: Work, S: Survey, e: Entrance, before: Survey): Survey {
  const { P } = before, was = reachFrom(before, e), wide: [string, string][] = [];
  for (const d of P.doors) {
    if (d.b < 0 || (d.kind !== 'open' && d.w <= 1.8) || was.has(d.a) === was.has(d.b)) continue;
    const [a, b] = was.has(d.a) ? [d.a, d.b] : [d.b, d.a], r = P.rooms[b];
    if (before.hall(a) && (WORK.has(r.kind) || PLANT.has(r.kind)) && beside(r).length > 1) wide.push([idOf(P, a), r.src.id]);
  }
  return (wide.length && attempt(w, S, e, (E) => {
    let any = false;
    for (const q of E.ways) if (wide.some(([a, b]) => (q.a === a && q.b === b) || (q.a === b && q.b === a))) { const { height: _, ...o } = q.o; q.o = { ...o, kind: 'door', width: 1.4 }; any = true; }
    return any;
  }, () => true)) || S;
}

function run(w: Work, first: Survey): Mend[] {
  let S = first, todo = lacking(w, S);
  const done: Mend[] = [];
  for (let n = 0; n < 2 && todo.length; n++) {
    const l = todo[0], aim = new Set((l.only ? todo.flatMap((q) => q.cores) : l.cores).map((r) => r.src.id));
    const m = connect(w, S, l.e, aim, l.only ? LONG : SHORT);
    if (!m) break;
    done.push(m.mend);
    S = closeHomes(w, settle(w, m.S, l.e), l.e, first);
    todo = lacking(w, S);
  }
  if (done.length) screen(w, frame(w, S, done[0].door, first), done[0].door);
  return done;
}

export function coreway(L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, tenants: Business[] = [], geo?: Geo): InteriorLayout {
  if (L.floors.length < 2 || OWNED.has(b.id) || !maybe(L, ents)) return L;
  const f = groundFloor(L), i = L.floors.indexOf(f), foot = footprintOf(b);
  if (f.under?.length || f.rooms.some((r) => r.home || r.kind === 'reserved') || !HOSTS.has(useOf(b, tenants, polyArea(foot)))) return L;
  const y = (Number.isFinite(b.baseY) ? b.baseY : 0) + f.y;
  const open = (x: number, z: number) => !geo || ![...geo.buildingsNear(x, z, 0)].some((o) => o !== b && o.kind !== 'canopy' && o.baseY + o.height > y + 1 && inPoly(o.polygon, x, z));
  const make = () => new Plan(L, i, b, frameFor(f, foot), ents, generated, open);
  let undo: (() => void) | undefined;
  const had = tiesOf(f);
  try {
    const P = make();
    undo = hold(f);
    const here = generated ? ents : ents.filter((e) => entryFloor(L, ents, e, b.entrances) === f);
    const w: Work = { site: { L, f, here, tenants }, survey: (Q = make()) => survey(Q, tenants) };
    const done = run(w, w.survey(P));
    if (done.length) mended.set(f, done);
  } catch (err) {
    undo?.(); setTies(f, had);
    console.warn(`[interiors] could not join the lobby to the stairs in ${b.id}`, err);
  }
  return L;
}
