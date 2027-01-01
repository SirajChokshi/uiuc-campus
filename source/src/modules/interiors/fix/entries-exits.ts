import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom, InteriorsEntrance } from '../api.ts';
import { seatedExit, seatsOf } from '../gen/exitseat.ts';
import { edgeDist, inPoly } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import type { Door, Entry, Exit, PRoom, Plan } from '../plan.ts';

const ADRIFT = 8;
const LEVEL = 2.5, RISER = 0.17;
const BESIDE = 30;
const UPPER = /upper|upstairs|ceremonial|sky|bridge|loft|balcony|mezzanine|deck|roof|terrace|link|tunnel/i;
const SHUT = new Set<Kind>(['storage', 'mechanical', 'kitchen_pro', 'kitchen', 'workshop', 'stairs', 'restroom', 'elevator', 'bathroom', 'dorm', 'bedroom', 'apartment', 'reserved', 'locker']);

const PUBLIC = new Set<Kind>(['lounge', 'library', 'gallery', 'dining', 'ballroom']);
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const same = (a: Entrance, b: Entrance) => a === b || gap(a.at, b.at) < 0.05;
const street = (e: InteriorsEntrance) => !e.kind && e.door !== 'overhead' && e.doorY === undefined && e.level === undefined && Number.isFinite(e.yaw) && !UPPER.test(e.name ?? '');

const lowered = new WeakMap<InteriorFloor[], { e: Entrance; floor: InteriorFloor; at: XZ }[]>();

export function settleEntries(b: Building, L: InteriorLayout, ents: Entrance[], g: InteriorFloor, now: Entry[], ground: (x: number, z: number) => number) {
  if (L.provenance?.status === 'fixture' || b.kind === 'stadium' || b.kind === 'arena' || L.floors.some((f) => f.rooms.some((r) => r.home))) return;
  if (g.basement || !now.length) return;
  const base = Number.isFinite(b.baseY) ? b.baseY : 0, gi = L.floors.indexOf(g);
  const floorOf = (e: Entrance) => now.find((q) => q.doors.includes(e))?.floor ?? g;
  const sill = (e: Entrance) => ground(e.at[0], e.at[1]) - base + (Number(e.steps) || 0) * RISER;
  const reach = (f: InteriorFloor, [x, z]: XZ, ok: (r: InteriorRoom) => boolean) => f.rooms.reduce((m, r) => (r.kind === 'void' || !ok(r) ? m : Math.min(m, inPoly(r.polygon, x, z) ? 0 : edgeDist(r.polygon, x, z))), Infinity);
  const open = (r: InteriorRoom) => { const k = normKind(r.kind, L.kind); return !r.unit && !r.tenant && (isCirculation(k) || PUBLIC.has(k)); };
  const moves: { e: Entrance; floor: InteriorFloor; at: XZ }[] = [];
  for (const q of now) {
    if (L.floors.indexOf(q.floor) <= gi) continue;
    for (const e of q.doors) {
      const y = sill(e);
      if (e.main || !street(e) || (e.steps ?? 0) >= 4 || !(q.floor.y - y > LEVEL)) continue;
      const [fx, fz] = yawForward(e.yaw);
      const mate = ents.filter((o) => {
        if (o === e || !street(o) || gap(o.at, e.at) > BESIDE) return false;
        const f = floorOf(o), [ox, oz] = yawForward(o.yaw);
        return L.floors.indexOf(f) <= gi && fx * ox + fz * oz > 0.9 && Math.abs(sill(o) - y) < 1 && Math.abs(f.y - y) < LEVEL && reach(f, e.at, open) <= 2.5;
      }).sort((m, n) => gap(m.at, e.at) - gap(n.at, e.at))[0];
      if (mate) moves.push({ e, floor: floorOf(mate), at: e.at });
    }
  }
  for (const m of moves.slice()) for (const q of now) if (L.floors.indexOf(q.floor) > gi) for (const e of q.doors) {
    if (!e.main && street(e) && (e.steps ?? 0) < 4 && gap(e.at, m.at) < 8 && !moves.some((o) => o.e === e)) moves.push({ e, floor: m.floor, at: m.at });
  }
  if (!moves.length) return;
  lowered.set(L.floors, moves);
  g.openings = g.openings.slice();
}

export function sendEntries(L: InteriorLayout, g: InteriorFloor, moves: { e: Entrance; floor: InteriorFloor; at: XZ }[]) {
  if (!moves.length) return;
  lowered.set(L.floors, [...(lowered.get(L.floors) ?? []).filter((o) => !moves.some((m) => same(m.e, o.e))), ...moves]);
  g.openings = (g.openings ?? []).slice();
}

export function lowerEntries(L: InteriorLayout, g: InteriorFloor, ents: Entrance[], list: Entry[]) {
  const moves = lowered.get(L.floors);
  if (!moves) return;
  for (const e of ents) {
    const m = moves.find((q) => same(q.e, e));
    if (!m) continue;
    const f = m.floor;
    for (const q of list) q.doors = q.doors.filter((d) => d !== e);
    if (f === g) continue;
    const at = (f.openings ?? []).filter((c) => c?.kind === 'exit' && c.at && gap(c.at, m.at) < 5).sort((a, b) => gap(a.at, m.at) - gap(b.at, m.at))[0]?.at ?? m.at;
    const had = list.find((q) => q.floor === f && q.at === at);
    if (had) had.doors.push(e); else list.push({ floor: f, at, doors: [e] });
  }
  for (let i = list.length - 1; i >= 0; i--) if (!list[i].doors.length) list.splice(i, 1);
}

export function tidyExits(p: Plan, ents: Entrance[], bound: Map<Door, Entrance[]>) {
  const S = seatsOf(p.floor);
  if (!S || p.exits.length < 2 || S.kept.some((e) => Number.isFinite(e.yaw))) return;
  const off = (x: Exit, e: Entrance = x.out) => gap(p.frame.toWorld(x.door.at[0], x.door.at[1]), e.at);
  const serves = (x: Exit, e: Entrance) => same(x.out, e) || !!x.also?.some((o) => same(o, e));
  const nearest = (f: (x: Exit) => number) => p.exits.reduce((m, x) => (f(x) < f(m) ? x : m));
  const used = new Set<Exit>();
  for (const e of ents) {
    const seated = seatedExit(p, e);
    if (seated) { used.add(seated); continue; }
    const slots = p.exits.flatMap((x, i) => (serves(x, e) ? [i] : []));
    if (!slots.length) {
      const near = nearest((x) => gap(x.out.at, e.at)), close = off(nearest((x) => off(x, e)), e);
      for (const x of p.exits) if (gap(near.out.at, e.at) > 15 ? off(x, e) < close + 16 : serves(x, near.out)) used.add(x);
      continue;
    }
    const first = p.exits[slots[0]], mine = slots.map((i) => p.exits[i]).sort((m, n) => off(m, e) - off(n, e));
    if (off(first, e) > ADRIFT && off(mine[0], e) <= ADRIFT && mine.every((x) => same(x.out, e) && !x.also) && fits(p, e, mine[0], first)) {
      slots.forEach((i, k) => (p.exits[i] = mine[k]));
      used.add(mine[0]);
    } else used.add(first);
  }
  const blind = (x: Exit) => !x.also && ents.length > 0 && !ents.some((e) => same(e, x.out)) && !S.doors.some((e) => same(e, x.out)) && !S.kept.some((e) => gap(e.at, x.out.at) < 12);
  const spare = (x: Exit) => !used.has(x) && !bound.has(x.door) && ((ents.includes(x.out) && off(x) > ADRIFT) || blind(x));
  const parts = p.wings.length ? [p.root, ...p.wings].map((k) => p.flood([k])) : [p.reach];
  const on = (m: Uint8Array, x: Exit) => !!m[p.grid.idx(x.spot[0], x.spot[1])];
  const gone = new Set(p.exits.filter((x) => spare(x) && parts.some((m) => on(m, x) && p.exits.some((o) => !spare(o) && on(m, o)))));
  if (!gone.size) return;
  for (const { door: d } of gone) {
    const w = d.wall, t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz;
    w.cuts = w.cuts.filter((c) => c.kind !== 'exit' || Math.abs((c.t0 + c.t1) / 2 - t) > 0.01);
    p.rooms[d.a].doors = p.rooms[d.a].doors.filter((o) => o !== d);
  }
  const doors = new Set([...gone].map((x) => x.door));
  p.doors = p.doors.filter((d) => !doors.has(d));
  p.exits = p.exits.filter((x) => !gone.has(x));
}

function fits(p: Plan, e: Entrance, a: Exit, b: Exit) {
  const room = (x: Exit) => p.rooms[p.roomAt(...(x.land ?? x.spot))] ?? p.rooms[x.door.a];
  const A = room(a), B = room(b);
  if (A === B) return true;
  if (named(e, p.rooms[a.door.a]) && !SHUT.has(A.kind)) return true;
  if (e.kind === 'storefront' || (A.src.tenant ?? '') !== (B.src.tenant ?? '') || (p.rooms[a.door.a].src.tenant ?? '') !== (p.rooms[b.door.a].src.tenant ?? '')) return false;
  if (e.kind) return true;
  if (/warehouse|workshop|garage|auto|storage|util|agri|farm|barn|greenhouse|industrial|parking/.test(p.host) && SHUT.has(B.kind)) return true;
  return !SHUT.has(A.kind) && !A.src.unit && !/trash|refuse|garbage/i.test(A.src.name ?? '');
}

const slug = (s: string | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const named = (e: Entrance, r: PRoom) => !!slug(e.name) && !!r.src.tenant && (slug(r.src.tenant) === slug(e.name) || slug(r.src.name) === slug(e.name));
