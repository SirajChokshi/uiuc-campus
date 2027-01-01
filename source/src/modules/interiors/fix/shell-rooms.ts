

import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { Geo } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { roofsOf } from '../gen/contain-ceilings.ts';
import { rebuilt } from '../gen/contain-rebuilt.ts';
import { wings, type Body } from '../gen/contain-shell.ts';
import { containIn } from '../gen/contain.ts';
import { envelopeOf } from '../gen/fit-envelope.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { documented } from '../gen/fit-stack-kept.ts';
import { exteriorOf, type Outside } from '../gen/overhang-shells.ts';
import { HEADROOM, ceilingUnder, clearOver, outdoors, roofOver, type Roofs } from '../gen/shellfit-ceilings.ts';
import { Grid, edgeDist, inPoly, polyArea, rArea, rectOf } from '../geom.ts';
import { normKind } from '../kinds.ts';
import { clearHeight, entryFloor, groundFloor } from '../plan.ts';
import { fitKeepingStoreys, savedStorey } from './shell-storeys.ts';

type Routed = InteriorFloor & { route?: unknown };

const AIRY = /stadium|arena|parking|canopy|skybridge|press_box/;
const SLIM = /chimney|smokestack|spire|steeple/;
const KEPT = new Set(['osm:way/1276521987', 'osm:way/236353762', 'osm:way/406509766']);
const TRUST = 0.6, REMAIN = 0.6;
const FAR = 8, ASTRAY = 4;
const DECK = /\b(amenity|seating|rescue|lounge|leisure|recreation)\s+deck\b/i, STEP = 1.5;
const WHOLE = 0.6, TALLER = 0.15;
const STRANDED = 0.4;
const LIP = 0.6;

const solid = (r: InteriorRoom) => r.kind !== 'void';
const indoors = (r: InteriorRoom) => solid(r) && !outdoors(r);
const sum = (polys: Polygon[]) => polys.reduce((s, p) => s + polyArea(p), 0);
const away = (rooms: InteriorRoom[], [x, z]: XZ) => rooms.reduce((m, r) => (m && solid(r) ? Math.min(m, inPoly(r.polygon, x, z) ? 0 : edgeDist(r.polygon, x, z)) : m), Infinity);

export const housable = (L: InteriorLayout, b: Building) => !!L.floors?.length && !rebuilt(b.id) && !savedStorey(b.id) && !fitSkips(b.id) && !KEPT.has(b.id)
  && L.provenance?.status !== 'fixture' && L.provenance?.status !== 'verified' && !AIRY.test(`${b.kind} ${L.kind ?? ''}`)
  && !L.floors.some((f) => f.rooms.some((r) => r.home || r.kind === 'reserved'));

function bodiesOf(b: Building, geo?: Geo) {
  const own = envelopeOf(b), out: Body[] = [], walled: Body[] = [];
  if (own.source !== 'baked') return { shell: out, walled };
  for (const o of [b, ...(geo ? wings(b, geo) : [])]) for (const m of envelopeOf(o).masses) {
    if (m.kind === 'porch' || SLIM.test(m.kind)) continue;
    const eave = m.eave - own.base, peak = Math.max(eave, m.top - own.base);
    const body: Body = { poly: m.outline, box: m.box, eave, peak, roof: peak === eave ? () => eave : (x, z) => m.roofAt(x, z) - own.base };
    out.push(body);
    const lip = peak === eave ? Math.min(LIP, Math.max(0, Number(m.roof?.parapet) || 0)) : 0, top = eave + lip;
    walled.push(lip ? { ...body, eave: top, peak: top, roof: () => top } : body);
  }
  return { shell: out, walled };
}

export function houseRooms(ctx: Outside & { geo?: Geo }, b: Building, L: InteriorLayout, ents: Entrance[], generated: boolean, grade: Map<number, number>, skip: boolean) {
  if (skip || ctx.data?.manifest?.fixture || !housable(L, b) || ctx.services?.heroes?.get?.(b.id) || exteriorOf(ctx, b.id) !== '') return;
  if (!generated && (grade.get(groundFloor(L).level) ?? 0) < -1) return;
  const undo = snapshot(L);
  try { const { shell, walled } = bodiesOf(b, ctx.geo); houseIn(L, b, ents, generated, shell, walled); } catch (err) {
    undo();
    console.warn(`[interiors] could not keep the rooms of ${b.id} inside its exterior`, err);
  }
}

const restore = (f: Routed, was: Routed) => { Object.assign(f, was); if (!('route' in was)) delete f.route; if (!('links' in was)) delete f.links; };

function snapshot(L: InteriorLayout) {
  const floors = L.floors, list = floors.slice();
  const saved = list.map((f) => ({ f, was: { ...f }, rooms: f.rooms.map((r) => [r, r.polygon, r.furniture, r.space] as const) }));
  return () => {
    floors.splice(0, floors.length, ...list);
    L.floors = floors;
    for (const { f, was, rooms } of saved) {
      restore(f, was);
      for (const [r, polygon, furniture, space] of rooms) {
        r.polygon = polygon;
        if (furniture) r.furniture = furniture;
        if (space) r.space = space; else delete r.space;
      }
    }
  };
}

function cover({ E }: Roofs, rooms: InteriorRoom[], y: number) {
  let all = 0, held = 0, on = 0;
  for (const r of rooms) E.grid.fill(r.polygon, (k) => {
    all++;
    if (E.top[k] >= y + HEADROOM) held++; else if (Math.abs(E.top[k] - y) <= STEP) on++;
  });
  return { held: all ? held / all : 1, on: all ? on / all : 0 };
}

export function houseIn(L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, shell: Body[], walled = shell) {
  if (!shell.length || !L.floors.length) return;
  const floors = L.floors, g = groundFloor(L), gi = floors.indexOf(g);
  if (g.basement || g.level < 0 || g.under?.length) return;
  const rooms = floors.slice(gi).flatMap((f) => f.rooms.filter(solid));
  if (!rooms.length) return;
  const R = roofsOf(shell, rooms);
  if (cover(R, g.rooms.filter(indoors), g.y).held < TRUST) return;

  for (const f of floors.slice(gi + 1)) for (const r of f.rooms) {
    if (r.name && DECK.test(r.name) && !r.unit && indoors(r) && cover(R, [r], f.y).on >= 0.6) r.space = { name: r.name, derived: true, ...r.space, ceilingShape: 'open_air' };
  }
  cutBack(L, b, ents, generated, walled, gi);

  for (let i = gi; i < floors.length; i++) {
    const f = floors[i], next = floors[i + 1], h = clearHeight(L, i, generated);
    roofOver(f, R);
    if (shell.every((m) => m.eave >= f.y + h)) continue;
    const caps = f.rooms.filter(indoors).map((r) => ({ a: polyArea(r.polygon), h: ceilingUnder(R, clearOver(R, r.polygon, f.y), h) })).sort((p, q) => q.h - p.h);
    const total = caps.reduce((s, c) => s + c.a, 0);
    let seen = 0;
    const usual = caps.find((c) => (seen += c.a) >= total * (1 - WHOLE))?.h ?? h;
    if (usual < h && caps.reduce((s, c) => s + (c.h > usual + 1.5 ? c.a : 0), 0) < total * TALLER) {
      f.height = next && !f.stack?.fitted && Math.abs(next.y - f.y - usual) < 0.06 ? usual - 0.1 : usual;
    }
  }
}

function cutBack(L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, shell: Body[], gi: number) {
  const floors = L.floors, g = floors[gi];
  const floorOf = (e: Entrance) => (generated ? g : entryFloor(L, ents, e, b.entrances));
  const doors = ents.map(floorOf), gaps = ents.map((e, i) => away(doors[i].rooms, e.at));
  const tenantsOf = () => new Set(floors.flatMap((f) => f.rooms.map((r) => r.tenant).filter(Boolean)));
  const tenants = tenantsOf(), undo = snapshot(L);
  const before = floors.map((f) => ({ was: { ...f }, rooms: new Map(f.rooms.map((r) => [r, { polygon: r.polygon, furniture: r.furniture }])) }));
  fitKeepingStoreys((M, o, e, made, s) => containIn(M, o, e, made, s, false), L, b, ents, generated, shell);
  if (L.floors !== floors) { const left = L.floors; floors.splice(0, floors.length, ...left); L.floors = floors; }

  const now = tenantsOf(), old = before[gi];
  const harmed = [...tenants].some((t) => !now.has(t))
    || (floors.length < before.length && documented(L))
    || (g.rooms !== old.was.rooms && sum(g.rooms.filter(indoors).map((r) => r.polygon)) < sum(old.was.rooms.filter(indoors).map((r) => old.rooms.get(r)!.polygon)) * REMAIN)
    || ents.some((e, i) => {
      if (floorOf(e) !== doors[i]) return true;
      const d = away(doors[i].rooms, e.at);
      return d > FAR && d > gaps[i] + ASTRAY;
    });
  if (harmed) return undo();

  for (let i = gi; i < floors.length; i++) {
    const f = floors[i], { was, rooms } = before[i], lo = floors[i - 1];
    if (f.rooms === was.rooms) continue;
    const mine = ents.filter((_, n) => doors[n] === f).map((e) => e.at);
    if (gather(f, i > gi ? lo : undefined, was.rooms.map((r) => ({ r, polygon: rooms.get(r)!.polygon })), mine, generated)) continue;
    Object.assign(f, { rooms: was.rooms, openings: was.openings, ...((was as Routed).route ? { route: (was as Routed).route } : {}) });
    for (const [r, q] of rooms) { r.polygon = q.polygon; if (q.furniture) r.furniture = q.furniture; }
    if (lo && i > gi) lo.links = before[i - 1].was.links;
  }
  reuseWells(L, before.map((q) => q.was.links ?? []), gi);
}

type Link = NonNullable<InteriorFloor['links']>[number];

function reuseWells(L: InteriorLayout, was: Link[][], gi: number) {
  const F = L.floors;
  const core = (r: InteriorRoom) => /^(stairs|elevator)$/.test(normKind(r.kind, L.kind));
  const by = (r: InteriorRoom, l: Link) => !!l?.at && (inPoly(r.polygon, l.at[0], l.at[1]) || edgeDist(r.polygon, l.at[0], l.at[1]) < 1.5);
  for (let i = gi; i < F.length; i++) {
    const f = F[i], up = F[i + 1] ? f.links ?? [] : [], down = F[i - 1]?.links ?? [];
    const old = [...(was[i] ?? []), ...(was[i - 1] ?? [])], now = [...up, ...down];
    if (old.every((l) => now.includes(l))) continue;
    if ((F[i + 1] && !up.length) || (F[i - 1] && !down.length)) continue;
    const idle = (r: InteriorRoom) => core(r) && !r.tenant && !r.unit && !r.furniture && (!r.space || r.space.derived || r.spaceOf) && polyArea(r.polygon) <= 40
      && old.some((l) => by(r, l)) && !now.some((l) => by(r, l) || (l?.at && edgeDist(r.polygon, l.at[0], l.at[1]) < 4 && !f.rooms.some((q) => core(q) && by(q, l))));
    if (!f.rooms.some(idle)) continue;
    f.rooms = f.rooms.map((r) => {
      if (!idle(r)) return r;
      const { name: _n, use: _u, furnishingSet: _s, furnishings: _f, ...rest } = r;
      return { ...rest, kind: 'storage' };
    });
  }
}

interface Part { rooms: InteriorRoom[]; area: number; cells: number[] }

function partsOf(list: { r: InteriorRoom; polygon: Polygon }[], g: Grid) {
  const own = new Int32Array(g.n).fill(-1), of = new Int32Array(g.n).fill(-1);
  list.forEach((q, i) => g.fill(q.polygon, (k) => (own[k] = i)));
  const parts: Part[] = [];
  for (let s = 0; s < g.n; s++) {
    if (own[s] < 0 || of[s] >= 0) continue;
    const id = parts.length, cells = [s], count = new Map<number, number>();
    of[s] = id;
    for (let h = 0; h < cells.length; h++) {
      const k = cells[h];
      count.set(own[k], (count.get(own[k]) ?? 0) + 1);
      for (const m of [k - 1, k + 1, k - g.w, k + g.w]) if (own[m] >= 0 && of[m] < 0) { of[m] = id; cells.push(m); }
    }
    parts.push({ rooms: [...count.keys()].map((i) => list[i].r), area: cells.length * g.cell * g.cell, cells });
  }
  const at = ([x, z]: XZ, reach = 1.5): Part | undefined => {
    let best: Part | undefined, d = Infinity;
    g.forRect({ x0: x - reach, z0: z - reach, x1: x + reach, z1: z + reach }, (k) => {
      if (of[k] < 0) return;
      const e = Math.hypot(g.cx(k) - x, g.cz(k) - z);
      if (e < d) { d = e; best = parts[of[k]]; }
    });
    return best;
  };
  return { parts: parts.slice().sort((p, q) => q.area - p.area), at };
}

function gather(f: InteriorFloor, lo: InteriorFloor | undefined, was: { r: InteriorRoom; polygon: Polygon }[], doors: XZ[], generated: boolean) {
  const old = was.filter((q) => solid(q.r)), box = rectOf(old.flatMap((q) => q.polygon[0]));
  const g = new Grid(box, Math.max(0.4, Math.sqrt(rArea(box) / 40000)), 1);
  const now = partsOf(f.rooms.filter(solid).map((r) => ({ r, polygon: r.polygon })), g);
  if (now.parts.length < 2) return true;
  const then = partsOf(old, g), links = lo?.links ?? [];
  const served = (p: Part) => [...links.map((l) => l.at), ...doors].some((at) => now.at(at) === p);
  const main = now.parts.find(served) ?? now.parts[0], home = then.at([g.cx(main.cells[0]), g.cz(main.cells[0])]);
  const total = now.parts.reduce((s, p) => s + p.area, 0), gone = new Set<InteriorRoom>();
  let lost = 0;
  for (const p of now.parts) {
    if (p === main || p.area < 2 || then.at([g.cx(p.cells[0]), g.cz(p.cells[0])]) !== home) continue;
    if (doors.some((at) => now.at(at, 4) === p) || (!generated && served(p))) continue;
    if (p.rooms.some((r) => r.tenant) || (f.links ?? []).some((l) => now.at(l.at) === p)) return false;
    lost += p.area;
    for (const r of p.rooms) gone.add(r);
  }
  if (lost > total * STRANDED) return false;
  if (gone.size) {
    for (const r of main.rooms) gone.delete(r);
    const ids = new Set([...gone].map((r) => r.id));
    f.rooms = f.rooms.filter((r) => !gone.has(r));
    const kept = links.filter((l) => !now.parts.some((p) => p !== main && p.rooms.every((r) => gone.has(r)) && now.at(l.at) === p));
    if (lo && kept.length && kept.length < links.length) lo.links = kept;
    f.openings = f.openings.filter((o) => o.kind === 'exit' || !o.between?.some((id) => ids.has(id)));
  }
  return true;
}
