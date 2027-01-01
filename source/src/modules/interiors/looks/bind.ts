import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import type { Look } from '../character.ts';
import { seatAmenity } from '../fix/rooms-amenities.ts';
import { clamp, edgeDist, inPoly, polyArea, rCenter, rd, rectOf, rw } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { AREAS } from './areas.ts';
import { areaOf, compass, type BuildingLooks, type Space, type Was } from './spec.ts';

const CACHE = new Map<string, Promise<Record<string, BuildingLooks>>>();
const KNOWN = new Set(AREAS);

export async function looksFor(b: Building, url: (path: string) => string): Promise<BuildingLooks | null> {
  if (!KNOWN.size || !b.polygon?.[0]?.length) return null;
  const a = areaOf(b.polygon);
  let p = CACHE.get(a);
  if (p) CACHE.delete(a);
  else p = fetch(url(`modules/interiors/looks/${a}.json`)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Record<string, BuildingLooks>>; });
  CACHE.set(a, p);
  for (const k of CACHE.keys()) { if (CACHE.size <= 3) break; CACHE.delete(k); }
  try { return (await p)[b.id] ?? null; }
  catch (e) { CACHE.delete(a); console.warn(`[interiors] no looks for area ${a}`, e); return null; }
}

const floorBox = (f: InteriorFloor) => rectOf(f.outline?.[0] ?? f.rooms.flatMap((r) => r.polygon[0]));
export const floorAt = (L: InteriorLayout, level: number) => L.floors.reduce((a, f) => (Math.abs(f.level - level) < Math.abs(a.level - level) ? f : a), L.floors[0]);
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function leadWith(looks: BuildingLooks | null, b: Building, ents: Entrance[]): Entrance[] {
  const d = compass(looks?.circulation?.mainEntrance);
  if (!d || ents.length < 2) return ents;
  const c = rCenter(rectOf(b.polygon[0]));
  const score = (e: Entrance) => { const o = yawForward(e.yaw || 0); return (e.at[0] - c[0]) * d[0] + (e.at[1] - c[1]) * d[1] + (o[0] * d[0] + o[1] * d[1]) * 20; };
  const best = ents.reduce((m, e) => (score(e) > score(m) ? e : m));
  return [best, ...ents.filter((e) => e !== best)];
}

export function kindOfSpace(s: Space, L: InteriorLayout): { raw: string; kind: Kind } {
  const raw = s.kinds?.[0] ?? s.rooms?.[0]?.kind ?? s.name.toLowerCase().replace(/\W+/g, '_');
  return { raw, kind: normKind(raw, L.kind) };
}

export function areaOfSpace(s: Space, floorArea: number, usual: number) {
  const p = s.place ?? { levels: [] };
  return clamp(p.size ? p.size[0] * p.size[1] : p.share ? p.share * floorArea : s.seats ? s.seats * 2.2 + 10 : s.rooms?.[0]?.area ?? usual, 6, floorArea * 0.85);
}

const SHUT = new Set<Kind>(['restroom', 'bathroom', 'stairs', 'elevator', 'mechanical', 'storage', 'reserved']);
const kin = (a: Kind, b: Kind) => a === b || (isCirculation(a) && isCirculation(b));

export function goalOf(s: Space, f: InteriorFloor, ents: Entrance[], L: InteriorLayout): XZ | null {
  const p = s.place;
  if (!p) return s.rooms?.[0]?.at ?? null;
  if (p.at) return p.at;
  const box = floorBox(f), c = rCenter(box);
  if (p.side === 'center') return c;
  const d = compass(p.side);
  if (d) return [c[0] + d[0] * rw(box) * 0.38, c[1] + d[1] * rd(box) * 0.38];
  if (s.rooms?.[0]) return s.rooms[0].at;
  if ((p.from === 'entrance' || kindOfSpace(s, L).kind === 'lobby') && ents[0]) return ents[0].at;
  return null;
}

interface Cand { f: InteriorFloor; r: InteriorRoom; kind: Kind; c: XZ; area: number }

const EVERYWHERE = new Set(['glass_walls', 'curtain_wall', 'interior_windows', 'lockers', 'benches', 'plants', 'living_wall', 'columns', 'tiered_seating', 'rugs', 'curtains', 'screens', 'brick_accent', 'arches', 'bookcases', 'windows_tall', 'stained_glass', 'chandeliers', 'column_rows']);

export function bind(L: InteriorLayout, looks: BuildingLooks, ents: Entrance[], tenantName: (id: string) => string | undefined = () => undefined) {
  L.looks = looks;
  const all: Cand[] = L.floors.flatMap((f) => f.rooms.filter((r) => r.kind !== 'void' && r.kind !== 'reserved' && !r.home).map((r) => ({ f, r, kind: normKind(r.kind, L.kind), c: rCenter(rectOf(r.polygon[0])), area: polyArea(r.polygon) })));
  const free = (q: Cand) => !q.r.space;
  const wants = (s: Space) => new Set((s.kinds?.length ? s.kinds : (s.rooms ?? []).map((w) => w.kind)).map((k) => normKind(k, L.kind)));
  const off = (q: Cand, p: XZ) => (inPoly(q.r.polygon, p[0], p[1]) ? gap(q.c, p) * 0.2 : 4 + edgeDist(q.r.polygon, p[0], p[1]));
  const pick = (list: Cand[], cost: (q: Cand) => number) => { let best: Cand | undefined, bs = Infinity; for (const q of list) if (free(q)) { const v = cost(q); if (v < bs) { bs = v; best = q; } } return best; };

  for (const s of looks.spaces) if (s.place) {
    const kind = kindOfSpace(s, L).kind;
    for (const f of new Set(s.place.levels.map((l) => floorAt(L, l)))) {
      const here = all.filter((q) => q.f === f), goal = goalOf(s, f, ents, L) ?? rCenter(floorBox(f));
      const want = areaOfSpace(s, here.reduce((n, q) => n + q.area, 0), 60);
      for (let n = here.filter((q) => q.r.space === s).length; n < (s.place.count ?? 1); n++) {
        const cost = (c: Cand) => off(c, goal) + (c.kind === kind ? 0 : kin(c.kind, kind) ? 12 : 30) + Math.abs(Math.log(c.area / want)) * 8 + (c.r.tenant && c.r.tenant !== s.tenant ? 20 : 0);
        const q = seatAmenity(pick(here.filter((c) => c.kind === kind || (!SHUT.has(c.kind) && !c.r.unit)), cost), s, kindOfSpace(s, L), here, want, L.kind, cost);
        if (!q) break;
        q.r.space = s;
      }
    }
  }
  for (const s of looks.spaces) if (s.rooms && !s.place) {
    const take = (w: Was) => {
      const kind = normKind(w.kind, L.kind), f = floorAt(L, w.level);
      const q = all.find((c) => free(c) && c.f === f && c.r.id === w.id && kin(c.kind, kind))
        ?? pick(all.filter((c) => c.f === f && (c.kind === kind || (!SHUT.has(c.kind) && !c.r.unit)) && off(c, w.at) < 4 + Math.max(12, Math.sqrt(w.area) * 1.5)), (c) => off(c, w.at) + (c.kind === kind ? 0 : 10) + Math.abs(Math.log(c.area / Math.max(1, w.area))) * 3);
      if (q) q.r.space = s;
    };
    s.rooms.forEach(take);
  }
  for (const s of looks.spaces) if (s.tenant && !s.place && !s.rooms) {
    const name = tenantName(s.tenant) ?? s.tenant, ks = wants(s);
    const mine = all.filter((q) => free(q) && (q.r.tenant === s.tenant || q.r.tenant === name || q.r.name === name));
    const fit = mine.filter((q) => !ks.size || ks.has(q.kind));
    for (const q of fit.length ? fit : mine) q.r.space = s;
  }
  for (const s of looks.spaces) if (s.shared && s.kinds) {
    const raw = new Set(s.kinds.map((k) => k.toLowerCase())), exact = all.filter((q) => raw.has(q.r.kind.toLowerCase()));
    const ks = new Set(s.kinds.filter((k) => !exact.some((q) => q.r.kind.toLowerCase() === k.toLowerCase())).map((k) => normKind(k, L.kind)));
    for (const q of all) if (free(q) && (raw.has(q.r.kind.toLowerCase()) || ks.has(q.kind))) q.r.space = s;
  }

  const leads = new Map<Space, Cand[]>();
  for (const q of all) if (q.r.space) {
    const l = leads.get(q.r.space) ?? []; leads.set(q.r.space, l);
    const i = l.findIndex((o) => o.f === q.f);
    if (i < 0) l.push(q); else if (q.area > l[i].area) l[i] = q;
  }
  for (const [s, l] of leads) {
    if (!s.shared || !(s.signs || s.stair || (s.spanLevels ?? 1) > 1 || s.features?.some((g) => !EVERYWHERE.has(g.feature)))) continue;
    const rest: Space = { ...s, signs: undefined, stair: undefined, spanLevels: undefined, features: s.features?.filter((g) => EVERYWHERE.has(g.feature)) };
    for (const q of all) if (q.r.space === s && !l.includes(q)) { q.r.space = rest; q.r.spaceOf = s.name; }
  }
  for (const q of all) if (q.r.space && !q.r.space.shared && !q.r.space.tenant && !q.r.name && !q.r.number && (q.kind === 'lobby' || !isCirculation(q.kind)) && (q.r.space.rooms?.length ?? 1) <= 2) q.r.name = q.r.space.name;
}

export function dress(s: Space, base: Look | undefined, kind: Kind, floorH: number): Look {
  const look: Look = { ...base, ...s.look }, sf = s.surfaces;
  const c = (authored: number | undefined, skin: number | undefined, old: number | undefined) => skin ?? authored ?? old;
  const set = <K extends keyof Look>(k: K, v: Look[K] | undefined) => { if (v === undefined) delete look[k]; else look[k] = v; };
  for (const k of ['drape', 'rail', 'accent'] as const) if (look[k] === 0) delete look[k];
  set('fc', c(s.look?.fc, s.look?.weave ? undefined : sf?.floor?.color, s.look?.floor ? undefined : base?.fc));
  set('wc', c(s.look?.wc, sf?.wall?.color, s.look?.wall ? undefined : base?.wc));
  set('cc', c(s.look?.cc, sf?.ceiling?.color, s.look?.ceiling ? undefined : base?.cc));
  if (base?.weave && !s.look?.weave && (s.look?.floor || sf?.floor)) set('weave', undefined);
  if (s.layout || (look.set === 'foyer' && kind !== 'lobby')) set('set', undefined);
  const items = [...new Set([...(s.look?.items ?? []), ...(s.furniture ?? []).map((p) => p.kind)])];
  if (items.length) look.items = [...new Set([...items, ...(s.layout ? [] : base?.items ?? [])])];
  const n = s.spanLevels ?? 1;
  if (n > 1) look.height = Math.min(24, Math.max(look.height ?? 0, (floorH + 0.3) * n - 0.3));
  for (const g of s.features ?? []) {
    if (g.on || g.size) continue;
    if (g.feature === 'windows_tall') look.tall = true;
    if (g.feature === 'stained_glass') look.stained = true;
  }
  return look;
}
