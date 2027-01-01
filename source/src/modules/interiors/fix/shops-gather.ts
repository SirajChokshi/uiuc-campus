
import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { fixed } from '../climb/clear-b-doors.ts';
import { liveDoors, partShops, partedOn, type Around } from '../climb/lobbymix.ts';
import { TRADE, across, gap, hostWay, namedFor, readFloor, standsAlone, streetTrade, type Floor, type Suite } from '../climb/lobbymix-who.ts';
import { isWayIn } from '../gen/exitseat.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { rd, rw } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { isBackstage, type Door, type PRoom, type Plan } from '../plan.ts';
import { doorway } from './rooms-arms-shape.ts';

const done = new WeakSet<InteriorFloor>();
const gathered = new WeakMap<InteriorFloor, string[]>();
export const gatheredOn = (f: InteriorFloor) => gathered.get(f) ?? [];

const wet = (k: Kind) => k === 'restroom' || k === 'bathroom';
const area = (l: PRoom[]) => l.reduce((s, r) => s + r.area, 0);
const pliable = (r: PRoom) => !fixed(r) && !r.src.verified && !r.src.unit && !r.src.number && (!r.src.space || !!r.src.spaceOf || !!r.src.space.shared || !!r.src.space.derived);

export function gatherShops(p: Plan, L: InteriorLayout, b: Building, ents: Entrance[], tenants: Business[] | undefined, generated: boolean, around: Around, build: () => Plan): Plan {
  const f = p.floor;
  if (done.has(f) || !tenants?.some(streetTrade) || p.exits.length < 2 || p.root < 0) return p;
  done.add(f);
  if (fitSkips(b.id) || (f as { curated?: unknown }).curated) return p;
  const was = { rooms: f.rooms, openings: f.openings };
  try {
    const held = f.rooms.map((r) => r.tenant).filter(Boolean);
    if (new Set(held).size === held.length) return p;
    const live = liveDoors(b, ents, generated, around);
    if (!live) return p;
    const F = readFloor(p, L, b, ents, tenants, generated, live, around.pick);
    if (!F || !F.ways.some((w) => hostWay(p, F, w, tenants))) return p;
    const known = new Set(f.rooms);
    let todo = F.suites.flatMap((s, i) => {
      if (s.rooms.length < 2 || !standsAlone(p, s, F.of, tenants, F.ways)) return [];
      const m = mend(p, L, F, s, i);
      return m && [...m.rooms.keys()].every((r) => known.has(r)) ? [m] : [];
    });
    for (let round = 0; round < 2 && todo.length; round++) {
      const swap = new Map(todo.flatMap((m) => [...m.rooms]));
      f.rooms = was.rooms.map((r) => swap.get(r) ?? r);
      f.openings = todo.reduce((l, m) => m.doors(l), was.openings ?? []);
      const q = build();
      if (!steady(p, q, ents, around)) break;
      partShops(q, L, b, ents, tenants, generated, around);
      const apart = partedOn(q)?.shops ?? [], ok = todo.filter((m) => apart.includes(m.shop));
      if (ok.length === todo.length) { gathered.set(f, ok.map((m) => m.shop)); return q; }
      todo = ok;
    }
  } catch (err) { console.warn(`[interiors] could not gather the shops of ${b.id}`, err); }
  Object.assign(f, was);
  return p;
}

function steady(p: Plan, q: Plan, ents: Entrance[], { pick }: Around) {
  const by = new Map(q.rooms.map((r) => [r.src.id, r]));
  const into = (P: Plan, e: Entrance) => { const x = pick?.(P, e); return x && P.rooms[x.door.a].src.id; };
  return q.exits.length === p.exits.length && q.links.length === p.links.length
    && p.exits.every((x) => q.exits.some((o) => gap(o.door.at, x.door.at) < 0.5 && q.rooms[o.door.a].src.id === p.rooms[x.door.a].src.id))
    && p.rooms.every((r) => !r.reached || by.get(r.src.id)?.reached)
    && ents.every((e) => into(p, e) === into(q, e));
}

interface Mend { shop: string; rooms: Map<InteriorRoom, InteriorRoom>; doors: (l: InteriorOpening[]) => InteriorOpening[] }

function mend(p: Plan, L: InteriorLayout, F: Floor, s: Suite, si: number): Mend | null {
  const parts: PRoom[][] = [], seen = new Set<number>();
  for (const i of s.rooms) {
    if (seen.has(i) || !p.rooms[i].reached) continue;
    const part = [p.rooms[i]];
    seen.add(i);
    for (const r of part) for (const d of r.doors) {
      const o = across(d, r.i);
      if (d.b >= 0 && d.kind !== 'window' && F.of[o] === si && !seen.has(o)) { seen.add(o); part.push(p.rooms[o]); }
    }
    parts.push(part);
  }
  if (parts.length < 2) return null;
  const front = (l: PRoom[]) => s.ways.some((w) => isWayIn(w.e) && !isBackstage(p.rooms[w.room].kind) && l.includes(p.rooms[w.room]));
  const sales = (l: PRoom[]) => l.filter((r) => TRADE.has(r.kind)).sort((m, n) => n.area - m.area);
  const homes = parts.filter(front).sort((m, n) => area(sales(n)) - area(sales(m)));
  if (homes.length !== 1) return null;
  const home = homes[0].slice(), chief = sales(home)[0];
  if (!chief) return null;
  let strays = parts.filter((l) => l !== homes[0]);

  const W = (at: XZ) => p.frame.toWorld(at[0], at[1]);
  const added: InteriorOpening[] = [];
  for (let grew = true; grew;) {
    grew = false;
    for (const l of strays) {
      let best: { a: PRoom; b: PRoom; at: XZ; n: XZ; len: number; v: number } | undefined;
      for (const a of home) for (const b of l) {
        if (wet(a.kind) || a.faces || b.faces) continue;
        const e = doorway(a.poly, b.poly, undefined, 1.9, 1.2, 1.2);
        if (!e) continue;
        const v = Math.min(e.len, 6) + (TRADE.has(a.kind) ? 10 : 0) + (TRADE.has(b.kind) ? 5 : 0);
        if (!best || v > best.v) best = { a, b, ...e, v };
      }
      if (!best) continue;
      const open = TRADE.has(best.a.kind) && TRADE.has(best.b.kind);
      added.push({ at: W(best.at), yaw: yawFromDir(best.n[0], best.n[1]) + p.frame.angle, width: open ? Math.min(3, best.len) : 1.5, kind: open ? 'open' : 'door', between: [best.a.src.id, best.b.src.id] });
      home.push(...l); strays = strays.filter((o) => o !== l); grew = true;
      break;
    }
  }

  const rooms = new Map<InteriorRoom, InteriorRoom>(), freed = new Map<string, boolean>();
  if (strays.length) {
    const gone = strays.flat(), kept = area(sales(home)), lost = area(sales(gone));
    if (kept < 40 || kept < lost * 0.8) return null;
    const cooks = (l: PRoom[]) => l.some((r) => r.kind === 'kitchen' || r.kind === 'kitchen_pro');
    if (cooks(gone) && !cooks(home)) return null;
    if (!gone.every((r) => pliable(r) && !r.doors.some((d) => d.b < 0))) return null;
    const hall = (i: number) => F.of[i] < 0 && isCirculation(p.rooms[i].kind) && !p.rooms[i].src.unit && !p.rooms[i].src.tenant;
    if (!strays.every((l) => l.some((r) => r.doors.some((d) => d.b >= 0 && hall(across(d, r.i)))))) return null;

    const rich = sales(gone).find((r) => r.src.use || r.src.furnishings?.length || r.src.furnishingSet);
    if (rich && !chief.src.use && !chief.src.furnishings?.length && !chief.src.furnishingSet && !chief.src.space) {
      const { capacity, id, polygon, tenant, name } = chief.src;
      rooms.set(chief.src, { ...rich.src, id, polygon, tenant: tenant ?? rich.src.tenant, name: name ?? rich.src.name, capacity });
    }
    const taken = new Set<Kind>(p.rooms.filter((r) => F.of[r.i] < 0 && !r.src.tenant && !r.src.unit).map((r) => r.kind));
    const finish = (kind: string) => {
      const k = normKind(kind, L.kind);
      return p.floor.rooms.find((o) => o.finish && !o.tenant && normKind(o.kind, L.kind) === k)?.finish
        ?? Object.keys(L.finishes ?? {}).find((n) => (k === 'storage' ? /service|storage/ : /resid|lounge|common/).test(n));
    };
    const scraps = F.host !== 'homes' ? [] : p.rooms.filter((r) => F.of[r.i] < 0 && r.kind === 'dining' && r.reached && !r.src.tenant && !r.src.name && !r.src.use && !r.src.furnishings?.length && !r.src.space && pliable(r)
      && r.doors.length > 0 && r.doors.every((d) => d.b >= 0 && hall(across(d, r.i))) && !p.links.some((l) => l.room === r.i));
    for (const r of [...gone.slice().sort((m, n) => n.area - m.area), ...scraps]) {
      const { id, polygon } = r.src;
      if (!TRADE.has(r.kind) && !isCirculation(r.kind)) {
        const rest = { ...r.src }, name = rest.name;
        for (const k of ['tenant', 'name', 'use', 'space', 'spaceOf'] as const) delete rest[k];
        if (name && !(s.t ? namedFor(name, [s.t], 1) : name.toLowerCase().includes(s.name.toLowerCase()))) rest.name = name;
        rooms.set(r.src, rest);
        freed.set(id, false);
        continue;
      }
      if (isCirculation(r.kind)) { rooms.set(r.src, { id, polygon, kind: r.src.kind, ...(r.src.finish ? { finish: r.src.finish } : {}) }); continue; }
      const broad = Math.min(rw(r.inner), rd(r.inner)) >= 3.5;
      let kind = 'storage', name: string | undefined;
      if (F.host === 'homes' && broad && r.area >= 28) {
        if (!taken.has('lounge')) { kind = 'lounge'; name = "Residents' lounge"; }
        else if (!taken.has('fitness') && r.area >= 35) { kind = 'fitness_room'; name = 'Fitness room'; }
        else if (r.area <= 45) { kind = 'study_room'; name = 'Study room'; }
      } else if (F.host === 'offices' && broad && r.area >= 14) { kind = 'conference_room'; name = 'Meeting room'; }
      taken.add(normKind(kind, L.kind));
      const fin = finish(kind);
      rooms.set(r.src, { id, polygon, kind, ...(name ? { name } : {}), ...(fin ? { finish: fin } : {}) });
      freed.set(id, kind === 'lounge');
    }
  }

  const ids = (d: Door) => [p.rooms[d.a].src.id, p.rooms[d.b].src.id];
  const recut = p.doors.filter((d) => d.b >= 0 && d.kind === 'open' && ids(d).some((i) => freed.has(i)) && !ids(d).every((i) => freed.has(i)));
  return {
    shop: s.name, rooms,
    doors: (l) => [
      ...l.filter((o) => !o?.at || o.kind === 'exit' || o.kind === 'window' || !recut.some((d) => (o.between?.length === 2 ? ids(d).every((i) => o.between!.includes(i)) : gap(p.frame.toLocal(o.at[0], o.at[1]), d.at) < 1.5))),
      ...recut.map((d): InteriorOpening => {
        const lounge = ids(d).some((i) => freed.get(i));
        return { at: W(d.at), yaw: yawFromDir(d.n[0], d.n[1]) + p.frame.angle, width: lounge ? Math.min(d.w, 2.4) : 1.8, kind: lounge ? 'open' : 'door', between: ids(d) };
      }),
      ...added,
    ],
  };
}
