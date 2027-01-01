import type { Building, Entrance, Opening, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { isWayIn, seatedExit } from '../gen/exitseat.ts';
import { nameMatch } from '../gen/storefronts.ts';
import { segDist } from '../geom.ts';
import { reachBeside } from '../climb/beside-plan.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Cut, Door, Exit, PRoom, Plan, Wall } from '../plan.ts';
import { doorY } from '../threshold.ts';
import { partAround } from './partywalls-around.ts';

export interface PartyBench {
  cut(w: Wall, t: number, width: number, kind: Opening['kind']): Door | null;
  bound: Map<Door, Entrance[]>;
  through: Map<Door, number>;
  arrivals: Map<Door, { room: number }>;
  given: Entrance[];
  open(x: number, z: number): boolean;
}

const HOSTS = /^(commercial|residential|office|hotel|medical|retail|mixed|mixed_use)$/;
const SHARED_USE = /dining_hall|food|mall|market_hall|civic|transit|community|academic|lab|warehouse|industrial|museum|theater|theatre|worship|union|dorm/;
const GUESTS: Record<string, string> = { smithburgerco: 'collectivepour', baskinrobbins: 'dunkin' };
const RECEPTION = /waiting|reception|check.?in/i;
const CORE = new Set<Kind>(['stairs', 'elevator', 'reserved', 'garage']);
const BACK = new Set<Kind>(['storage', 'mechanical', 'kitchen_pro', 'kitchen', 'restroom', 'bathroom', 'locker']);
const WET = new Set<Kind>(['restroom', 'bathroom']);
const HOMELY = new Set<Kind>(['living', 'bedroom', 'bathroom', 'apartment', 'dorm', 'dining_room']);
const EMPTY = '#vacant';
const VACANT = /\b(vacant|unconfirmed|unidentified|unleased|leasable)\b|no confirmed tenant|(tenant|occupant) unknown|for lease/i;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const along = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
const on = (w: Wall, t: number, off = 0): XZ => [w.a[0] + w.dx * t - w.dz * off, w.a[1] + w.dz * t + w.dx * off];
const pair = (a: number, b: number) => (a < b ? a * 1e5 + b : b * 1e5 + a);
const spoken = (t: string) => (/^[a-z0-9-]+$/.test(t) ? t.replace(/-\d+$/, '').replace(/-/g, ' ') : t);

export function premises(t: string) {
  const k = spoken(t).normalize('NFD').toLowerCase().replace(/&/g, ' and ').replace(/[\u0300-\u036f'’]/g, '').replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');
  return GUESTS[k] ?? k;
}

const isId = (t: string) => /^[a-z0-9-]+$/.test(t);
const wordsOf = (t: string) => spoken(t).normalize('NFD').toLowerCase().replace(/[\u0300-\u036f'’]/g, '').split(/[^a-z0-9]+/).filter((w) => w && !/^(the|and|of|at|inc|llc)$/.test(w));
function alias(id: string, name: string) {
  const A = wordsOf(id), B = wordsOf(name);
  if (A.length > 2 && A[0].length <= 2 && A[0] !== B[0]) A.shift();
  if (!A.length || !B.length || A[0] !== B[0]) return false;
  const [s, l] = A.length <= B.length ? [A, B] : [B, A];
  if (s.every((w) => l.includes(w))) return s.length > 1 || s[0].length >= 5;
  return s.length > 1 && A.at(-1) === B.at(-1);
}

export function holders(p: Plan, doors: Entrance[] = []): string[] {
  const of = p.rooms.map((r) => (r.src.tenant && !r.src.home && !CORE.has(r.kind) ? premises(r.src.tenant) : ''));
  const keys = [...new Set(of.filter(Boolean))].sort((m, n) => m.length - n.length);
  for (const k of keys) if (k.length >= 8) for (let i = 0; i < of.length; i++) if (of[i] !== k && of[i].startsWith(k)) of[i] = k;
  const tags = [...new Set(p.rooms.filter((r) => of[r.i]).map((r) => r.src.tenant!))];
  for (const name of tags.filter((t) => !isId(t))) {
    const ids = tags.filter((t) => isId(t) && alias(t, name));
    if (ids.length !== 1) continue;
    const from = of[p.rooms.findIndex((r) => r.src.tenant === name && of[r.i])], to = of[p.rooms.findIndex((r) => r.src.tenant === ids[0] && of[r.i])];
    if (from !== to) for (let i = 0; i < of.length; i++) if (of[i] === from) of[i] = to;
  }
  for (const e of doors) if (e.kind === 'storefront' && e.name && premises(e.name)) for (const r of p.rooms) {
    if (!r.src.tenant && !r.src.unit && !r.src.home && !CORE.has(r.kind) && !isCirculation(r.kind) && r.src.name && premises(r.src.name) === premises(e.name) && !VACANT.test(`${r.src.name} ${r.src.use ?? ''}`)) of[r.i] = premises(e.name);
  }
  const names = new Map<string, string[]>();
  p.rooms.forEach((r, i) => { if (of[i]) names.set(of[i], [...(names.get(of[i]) ?? []), spoken(r.src.tenant ?? r.src.name!)]); });
  if (names.size < 2) return of;
  const beside = (i: number) => p.rooms[i].doors.filter((d) => d.b >= 0).map((d) => p.rooms[across(d, i)]);
  for (const k of names.keys()) {
    const mine = p.rooms.filter((r) => of[r.i] === k), halls = mine.filter((r) => isCirculation(r.kind));
    if (!halls.length) continue;
    const shared = halls.some((r) => /resid|hotel|apartment|building lobby/i.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`));
    const own = mine.filter((r) => !isCirculation(r.kind) && beside(r.i).some((o) => halls.includes(o))).length >= 2
      || (mine.length > halls.length && halls.some((r) => RECEPTION.test(`${r.src.kind} ${r.src.name ?? ''}`)));
    const common = halls.length === mine.length || shared
      || halls.some((r) => beside(r.i).some((o) => !of[o.i] && (CORE.has(o.kind) || (!own && isCirculation(o.kind) && !o.src.unit))));
    if (common) for (const r of halls) of[r.i] = '';
  }
  const units = new Map<string, string>();
  p.rooms.forEach((r, i) => { if (of[i] && r.src.unit) units.set(r.src.unit, of[i]); });
  const named = (r: PRoom) => {
    const hits = [...names].filter(([k, l]) => k.length >= 5 && l.some((n) => nameMatch(n, r.src.name) >= 2));
    return hits.length === 1 ? hits[0][0] : '';
  };
  for (const r of p.rooms) {
    if (r.src.tenant || r.src.home || CORE.has(r.kind) || isCirculation(r.kind)) continue;
    if (r.src.unit) of[r.i] = units.get(r.src.unit) ?? '';
    else if (r.src.name && named(r)) of[r.i] = named(r);
    else if (VACANT.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`)) of[r.i] = EMPTY;
  }
  return of;
}

const common = (p: Plan, of: string[], i: number) => !of[i] && isCirculation(p.rooms[i].kind) && !p.rooms[i].src.unit && !p.rooms[i].src.home;

function added({ bound, given }: PartyBench): Map<Entrance, Door> {
  const out = new Map<Entrance, Door>();
  for (const [d, list] of bound) for (const e of list) if (e.kind === 'storefront' && d.kind === 'exit' && !given.some((g) => g === e || gap(g.at, e.at) < 0.05)) out.set(e, d);
  return out;
}

export const toldWays = new WeakMap<InteriorFloor, { e: XZ; at: XZ }[]>();

function waysIn(p: Plan, k: PartyBench): Map<Entrance, Door> {
  const { bound, given, open } = k;
  const exits: Exit[] = p.doors.filter((d) => d.kind === 'exit').map((door) => {
    const at = p.frame.toWorld(door.at[0], door.at[1]), tie = bound.get(door);
    if (tie) return { door, spot: door.at, out: tie[0], also: tie.slice(1) };
    const e = given.slice().sort((m, n) => gap(m.at, at) - gap(n.at, at))[0];
    const walled = !open(...p.frame.toWorld(door.at[0] - door.n[0] * 1.8, door.at[1] - door.n[1] * 1.8));
    return { door, spot: door.at, out: e && (gap(e.at, at) < 25 || walled) ? e : { at, yaw: 0 } };
  });
  const shim = { floor: p.floor, exits } as Plan, live = new Map<Entrance, Door>();
  for (const e of given) {
    if (!isWayIn(e) || /tunnel|bridge|\bvia\b|passage|walkway/i.test(e.name ?? '')) continue;
    const off = (x: Exit) => Math.min(...[x.out, ...(x.also ?? [])].map((q) => gap(q.at, e.at)));
    const far = exits.every((x) => off(x) > 15);
    const rank = (x: Exit) => {
      const k = p.rooms[x.door.a].kind;
      return (far ? gap(e.at, p.frame.toWorld(x.door.at[0], x.door.at[1])) + (isCirculation(k) ? -6 : BACK.has(k) || CORE.has(k) || k === 'workshop' ? 10 : 0) : off(x))
        + ((doorY(e) ?? 0) === (doorY(x.out) ?? 0) ? 0 : 5);
    };
    const told = toldWays.get(p.floor)?.find((q) => gap(q.e, e.at) < 0.05);
    const known = told && exits.filter((q) => gap(q.door.at, told.at) < 1.5).sort((m, n) => gap(m.door.at, told.at) - gap(n.door.at, told.at))[0];
    const x = known ?? seatedExit(shim, e) ?? exits.reduce<Exit | undefined>((m, q) => (!m || rank(q) < rank(m) ? q : m), undefined);
    if (x) live.set(e, x.door);
  }
  for (const [e, d] of added(k)) live.set(e, d);
  return live;
}

interface Shut { d: Door; cuts: [Wall, Cut][] }
const twins = (p: Plan, d: Door) => (d.gap ? p.walls.filter((w) => w !== d.wall && w.gap && pair(w.left, w.right) === pair(d.a, d.b) && Math.abs(w.dx * d.wall.dx + w.dz * d.wall.dz) >= 0.95 && segDist(d.at[0], d.at[1], w.a, w.b).d <= d.gap + 0.3) : []);

function shut(p: Plan, d: Door): Shut | null {
  const t = along(d.wall, d.at), c = d.wall.cuts.find((q) => q.y0 < 0.1 && Math.abs((q.t0 + q.t1) / 2 - t) < 0.02);
  if (!c) return null;
  const cuts: [Wall, Cut][] = [[d.wall, c]];
  for (const w of twins(p, d)) {
    const s = along(w, d.at);
    for (const q of w.cuts) if (q.y0 < 0.1 && q.t1 > s - d.w / 2 + 0.05 && q.t0 < s + d.w / 2 - 0.05) cuts.push([w, q]);
  }
  for (const [w, q] of cuts) w.cuts = w.cuts.filter((o) => o !== q);
  p.doors = p.doors.filter((o) => o !== d);
  for (const i of [d.a, d.b]) p.rooms[i].doors = p.rooms[i].doors.filter((o) => o !== d);
  return { d, cuts };
}
function reopen(p: Plan, { d, cuts }: Shut) {
  for (const [w, q] of cuts) w.cuts.push(q);
  p.doors.push(d);
  p.rooms[d.a].doors.push(d); p.rooms[d.b].doors.push(d);
}

function open(p: Plan, cut: PartyBench['cut'], w: Wall, width: number): Door | null {
  const half = Math.min(width, w.len - 0.24) / 2;
  let best = -1, bs = -Infinity;
  for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const t = Math.min(w.len - half - 0.12, Math.max(half + 0.12, w.len * f));
    if (w.cuts.some((c) => c.t0 < t + half + 0.1 && c.t1 > t - half - 0.1)) continue;
    let s = -Math.abs(f - 0.5);
    for (const [i, sg] of [[w.left, 1], [w.right, -1]]) for (const o of [-0.4, 0, 0.4]) for (const k of [0.5, 1, 1.5]) if (p.roomAt(...on(w, t + o, sg * (k + (w.gap ?? 0)))) === i) s += 1;
    if (s > bs) { bs = s; best = t; }
  }
  const d = best < 0 ? null : cut(w, best, half * 2, 'door');
  if (d) for (const o of twins(p, d)) {
    const t = along(o, d.at), t0 = Math.max(0, t - d.w / 2), t1 = Math.min(o.len, t + d.w / 2);
    if (t1 > t0) o.cuts.push({ t0, t1, y0: 0, y1: d.h, kind: d.kind });
  }
  return d;
}

function wayOn(p: Plan, from: number, to: number): Door[] {
  const via = new Map<number, Door | null>([[from, null]]), todo = [from];
  for (const i of todo) for (const d of p.rooms[i].doors) if (d.b >= 0 && !via.has(across(d, i))) { via.set(across(d, i), d); todo.push(across(d, i)); }
  const out: Door[] = [];
  for (let i = to, d = via.get(i); d; d = via.get(i)) { out.push(d); i = across(d, i); }
  return out;
}

interface Parted { live: Set<Door>; of: string[]; kept: Set<number>; shut: Set<number> }
const parted = new WeakMap<Plan, Parted>();

export interface Survey { of: string[]; roots: number[]; ways: Map<Entrance, Door>; left: Door[]; fixed: Set<Door> }
const surveys = new WeakMap<Plan, Survey>();
export const surveyOf = (p: Plan) => surveys.get(p);
export const VACANT_HOLD = EMPTY;

export function breaches(p: Plan, a: number, b: number) {
  const s = parted.get(p);
  return !!s && a !== b && (s.shut.has(pair(a, b)) || !!s.of[a] && !!s.of[b] && s.of[a] !== s.of[b] && !s.kept.has(pair(a, b)));
}

export const letApart = (b: Building, host: string) => HOSTS.test(b.kind ?? '') && !SHARED_USE.test(host);

export function sealPartyWalls(p: Plan, L: InteriorLayout, b: Building, bench: () => PartyBench) {
  if (!letApart(b, p.host) || L.provenance?.status === 'verified') return;
  const upstairs = !p.doors.some((d) => d.kind === 'exit');
  if (p.rooms.some((r) => r.src.home || r.kind === 'reserved') || (upstairs && !upper.has(p.floor))) return;
  if (!p.rooms.some((r) => r.src.tenant)) return;
  const k = bench(), of = holders(p, [...k.given, ...added(k).keys()]), all = [...new Set(of.filter(Boolean))];
  if (all.length < 2) return;
  const brands = (b.name ?? '').split(/\s*[/+]\s*/);
  if (brands.length === 2 && all.length === 2) return;
  const crosses = (a: number, c: number) => a >= 0 && c >= 0 && !!of[a] && !!of[c] && of[a] !== of[c];
  const fixed = new Set<Door>();
  const found = p.doors.filter((d) => d.b >= 0 && d.kind !== 'exit' && d.kind !== 'window' && crosses(d.a, d.b) && p.rooms[d.a].faces?.door !== d && p.rooms[d.b].faces?.door !== d);
  const ways = upstairs ? new Map<Entrance, Door>() : waysIn(p, k), live = [...new Set(ways.values())];
  const roots = upstairs ? stairsOn(p, L) : live.map((d) => d.a);
  if (!roots.length) return;
  for (const [e, d] of ways) {
    if (!e.name || !of[d.a]) continue;
    const lead = (n: string | undefined) => (n ?? '').toLowerCase().replace(/^the\s+/, '').split(/[^a-z0-9'’]+/)[0].replace(/['’]/g, '');
    const sure = (key: string) => Math.max(0, ...p.rooms.filter((r) => of[r.i] === key && key !== EMPTY).flatMap((r) => [spoken(r.src.tenant ?? ''), r.src.name ?? '']).map((n) => nameMatch(e.name, n) || (lead(n).length >= 4 && lead(n) === lead(e.name) ? 1 : 0)));
    if (sure(of[d.a])) continue;
    const to = all.find((q) => sure(q) >= 2);
    if (!to || live.some((x) => of[x.a] === to)) continue;
    const path = p.rooms.filter((r) => of[r.i] === to).map((r) => wayOn(p, d.a, r.i)).filter((l) => l.length).sort((m, n) => m.length - n.length)[0];
    for (const q of path ?? []) fixed.add(q);
  }
  for (const d of p.doors) if (d.kind === 'exit') {
    const to = k.through.get(d) ?? k.arrivals.get(d)?.room;
    if (to !== undefined && to !== d.a) for (const q of wayOn(p, d.a, to)) fixed.add(q);
  }

  const up = p.rooms.map((r) => r.i), find = (i: number): number => (up[i] === i ? i : (up[i] = find(up[i])));
  const join = (a: number, c: number) => { up[find(a)] = find(c); };
  const spare = (d: Door) => of[d.a] === EMPTY || of[d.b] === EMPTY;
  const closed = found.filter((d) => !fixed.has(d) && !spare(d)).map((d) => shut(p, d)).filter((s): s is Shut => !!s);
  for (const d of p.doors) if (d.b >= 0) join(d.a, d.b);
  const served = () => new Set(roots.map(find));
  const owed = new Set(closed.flatMap(({ d }) => [find(d.a), find(d.b)]));
  const isOwed = (i: number) => owed.has(find(i));
  const link = (a: number, c: number) => { const o = isOwed(a) || isOwed(c); join(a, c); if (o) owed.add(find(a)); };

  const R = (i: number) => p.rooms[i];
  const usable = (i: number) => R(i).kind !== 'reserved' && R(i).kind !== 'elevator' && R(i).src.kind !== 'stage' && R(i).src.kind !== 'pool';
  const walls = p.walls.filter((w) => w.left >= 0 && w.right >= 0 && w.len >= 1.3 && !crosses(w.left, w.right) && usable(w.left) && usable(w.right));
  const rough = (i: number) => (WET.has(R(i).kind) ? 12 : BACK.has(R(i).kind) ? 5 : isCirculation(R(i).kind) ? -6 : 0);
  type Way = { a: number; b: number; cost: number; make: () => boolean };
  const fresh = (cost: (lost: number, got: number, w: Wall) => number, width: number): Way[] => walls.flatMap((w) => [[w.left, w.right], [w.right, w.left]].flatMap(([a, c]) => {
    const v = cost(a, c, w);
    return v < Infinity ? [{ a, b: c, cost: v + rough(a) + rough(c) - Math.min(w.len, 6) * 0.5 + (w.gap ? 4 : 0), make: () => !!open(p, k.cut, w, width) }] : [];
  }));
  const mend = (ways: Way[]) => {
    ways.sort((m, n) => m.cost - n.cost);
    for (let more = true; more;) {
      more = false;
      const got = served();
      for (const q of ways) if (isOwed(q.a) && !got.has(find(q.a)) && got.has(find(q.b)) && q.make()) { link(q.a, q.b); more = true; break; }
    }
  };
  const kin = fresh((a, c) => (of[a] && of[a] === of[c] ? 0 : Infinity), 1.5);
  for (const q of kin.sort((m, n) => m.cost - n.cost)) {
    const got = served();
    if (find(q.a) !== find(q.b) && (isOwed(q.a) || isOwed(q.b)) && !(got.has(find(q.a)) && got.has(find(q.b))) && q.make()) link(q.a, q.b);
  }
  const plain = (i: number) => !of[i] && !R(i).src.unit && !HOMELY.has(R(i).kind) && R(i).kind !== 'stairs';
  mend(fresh((a, c) => ((common(p, of, c) && (of[a] || plain(a) || R(a).kind === 'stairs')) || (common(p, of, a) && (of[c] || plain(c))) ? 0 : Infinity), 1.6));
  const sole = (i: number, key: string) => (R(i).kind === 'stairs' || (plain(i) && !isCirculation(R(i).kind) && !WET.has(R(i).kind))) && R(i).doors.length > 0 && R(i).doors.every((d) => d.b >= 0 && of[across(d, i)] === key);
  for (const r of p.rooms) {
    if (!of[r.i] || !isOwed(r.i) || served().has(find(r.i))) continue;
    const key = of[r.i];
    mend(fresh((a, c) => (of[a] === key && sole(c, key) ? 0 : Infinity), 1.5));
  }
  const kept = new Set([...fixed].map((d) => pair(d.a, d.b)));
  const left = new Set(closed);
  mend(closed.flatMap((s) => [[s.d.a, s.d.b], [s.d.b, s.d.a]].map(([a, c]) => ({ a, b: c, cost: rough(a) + rough(c) - Math.min(s.d.w, 4) * 0.2, make: () => { reopen(p, s); left.delete(s); kept.add(pair(a, c)); return true; } }))));
  for (const d of found.filter((q) => spare(q) && !fixed.has(q))) {
    const s = shut(p, d);
    if (!s) continue;
    const got = new Set(roots);
    for (const i of got) for (const o of R(i).doors) if (o.b >= 0) got.add(across(o, i));
    if (got.has(d.a) && got.has(d.b)) left.add(s); else { reopen(p, s); kept.add(pair(d.a, d.b)); }
  }
  const around = upstairs ? [] : partAround(p, { of, empty: EMPTY, live, fixed, shut: (d) => !!shut(p, d), open: (w) => open(p, k.cut, w, 1.5) });
  surveys.set(p, { of, roots, ways, fixed, left: p.doors.filter((d) => d.b >= 0 && crosses(d.a, d.b) && !spare(d)) });
  if (!left.size && !around.length) return;
  parted.set(p, { live: new Set(live), of, kept, shut: new Set(around.map(([a, c]) => pair(a, c))) });
}

export const upper = new WeakMap<InteriorFloor, boolean>();
function stairsOn(p: Plan, L: InteriorLayout) {
  const list = (!upper.get(p.floor) ? L.floors[p.index - 1] : p.floor)?.links ?? [];
  return [...new Set(list.filter((l) => l?.at).map((l) => p.roomAt(...p.frame.toLocal(l.at[0], l.at[1]))).filter((i) => i >= 0))];
}

export function reachApart(p: Plan, join: () => void) {
  if (reachBeside(p, join)) return true;
  const s = parted.get(p);
  if (!s) return false;
  if (upper.has(p.floor)) {
    const home = upper.get(p.floor) ? 'up' : 'down';
    const ways = p.links.filter((l) => l[home] && l.room >= 0).map((l) => p.nearest(l.at[0], l.at[1], 4, (q) => p.free(q) && p.cellRoom[q] === l.room)).filter((q) => q >= 0);
    if (ways.length && !ways.some((q) => p.reach[q])) { p.root = ways[0]; p.reach = p.flood([p.root]); }
    for (const q of ways) if (!p.reach[q]) { p.wings.push(q); p.reach = p.flood(p.starts()); }
    if (!p.wings.length) return false;
    join();
    return true;
  }
  const into = (i: number) => (k: number) => p.free(k) && p.cellRoom[k] === i;
  const parts: { k: number; m: Uint8Array; n: number }[] = [];
  const stairs = p.links.filter((l) => l.room >= 0).map((l) => p.nearest(l.at[0], l.at[1], 4, into(l.room)));
  for (const x of p.exits.slice().sort((m, n) => +!!n.out.main - +!!m.out.main)) {
    if (!s.live.has(x.door)) continue;
    const { at, n, a } = x.door, k = p.nearest(at[0] + n[0] * 1.2, at[1] + n[1] * 1.2, 6, into(a));
    if (k < 0 || parts.some((q) => q.m[k])) continue;
    const m = p.flood([k]);
    let size = 0;
    for (let q = 0; q < m.length; q++) size += m[q];
    parts.push({ k, m, n: size + (stairs.some((q) => q >= 0 && m[q]) ? p.grid.n : 0) });
  }
  if (!parts.length) return false;
  const top = parts.reduce((m, q, i) => (q.n > parts[m].n * 1.5 ? i : m), 0);
  if (top) parts.unshift(...parts.splice(top, 1));
  [p.root, ...p.wings] = parts.map((q) => q.k);
  p.reach = p.flood(p.starts());
  join();
  return true;
}
