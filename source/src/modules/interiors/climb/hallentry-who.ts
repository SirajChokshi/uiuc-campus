import type { Building, Entrance } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { exactKind, isCirculation, normKind, type Kind } from '../kinds.ts';
import type { Door, Exit, PRoom, Plan } from '../plan.ts';

export type Host = 'flats' | 'lodging';

const FLATS = /^(apartments?|mixed_use|residential|condo\w*|senior_living|student_housing)$/;
const LODGING = /^(dorm|residence_hall|hotel|motel)$/;
const HOME = new Set<Kind>(['apartment', 'living', 'bedroom', 'dorm', 'kitchen', 'bathroom', 'dining_room']);
const COMMON = /commun|common|shared|resident lounge|clubhouse|public/i;
const OWN_DOOR = /\bunit\b|\bapt\.? ?#?\d|apartment #?\d|private|patio|terrace|balcony|deck|townho|director|manager|caretaker|superintendent|kitchen|loading|dock|receiving|deliver|freight|garage|drive|tunnel|bridge|skywalk|connector/i;
const ROW = /town ?ho(use|me)|row ?ho(use|me)|bi-?level|duplex|triplex|maisonette|(lower|upper) level/i;
const SHARED_NAME = /lobby|corridor|hall|stair|shared|common|main|building|residen|apartments|flats|exit/i;

export const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const said = (r: InteriorRoom) => `${r.name ?? ''} ${r.use ?? ''}`;

export function hostOf(L: InteriorLayout, b: Building): Host | null {
  if (L.provenance?.status !== 'inferred' || fitSkips(b.id) || b.id === 'osm:way/621872387') return null;
  const kind = String(L.kind ?? '').toLowerCase();
  const host: Host | null = FLATS.test(kind) ? 'flats' : LODGING.test(kind) ? 'lodging' : null;
  if (!host) return null;
  let homes = 0;
  for (const f of L.floors) {
    const units = new Set<string>();
    for (const r of f.rooms) {
      if (r.home || r.kind === 'reserved') return null;
      if (isHome(r, normKind(r.kind, kind), host, kind)) units.add(r.unit ?? r.id);
    }
    homes += units.size;
  }
  if (host === 'flats' && /town ?ho(use|me)|row ?ho(use|me)/i.test(`${b.name ?? ''} ${L.name ?? ''}`)) return null;
  return homes >= 3 ? host : null;
}

export function isHome(r: InteriorRoom, k: Kind, host: Host, kind = '') {
  if (r.kind === 'void' || k === 'stairs' || k === 'elevator') return false;
  if (r.unit) return true;
  if (k === 'apartment') return true;
  if (host === 'lodging') return k === 'dorm' || k === 'bedroom';
  return HOME.has(k) && kind !== 'mixed_use' && !r.tenant && !COMMON.test(said(r));
}

export const isHall = (r: PRoom) => isCirculation(r.kind) && !r.src.unit && !r.src.home && r.src.kind !== 'void'
  && (!!exactKind(r.src.kind) || /hall|corr|lobb|vestib|foyer|entr|atrium|recept|passag|landing|breezeway/i.test(r.src.kind));
export const isCore = (r: PRoom) => r.kind === 'stairs' || r.kind === 'elevator';

export function isShared(e: Entrance) {
  if (!Number.isFinite(e.yaw) || e.door === 'overhead') return false;
  if (e.kind && !/^(exit|service|side|rear|back|entrance|entry)$/.test(e.kind)) return false;
  return !OWN_DOOR.test(e.name ?? '');
}
export const namedShared = (e: Entrance) => SHARED_NAME.test(e.name ?? '');

export function ownDoors(L: InteriorLayout, f: InteriorFloor, doors: Entrance[]) {
  const kind = String(L.kind ?? '');
  const homes = f.rooms.filter((r) => isHome(r, normKind(r.kind, kind), 'flats', kind));
  if (!homes.length) return false;
  const halls = f.rooms.some((r) => !r.unit && r.kind !== 'void' && isCirculation(normKind(r.kind, kind)));
  if (halls) return false;
  const units = (l: InteriorRoom[]) => new Set(l.map((r) => r.unit ?? r.id)).size, n = units(homes);
  if (units(homes.filter((r) => ROW.test(said(r)))) * 2 >= n) return true;
  if (units(homes.filter((r) => /loft/i.test(said(r)))) * 2 >= n && homes.some((r) => /^\d+ \w|\bloft \d/i.test(r.name ?? ''))) return true;
  return L.floors.length === 1 && doors.length >= Math.max(2, n * 0.6);
}

export function spread(P: Plan, from: Iterable<number>, ok: (i: number) => boolean = () => true) {
  const seen = new Set<number>();
  for (const i of from) if (i >= 0 && ok(i)) seen.add(i);
  for (const i of seen) for (const d of P.rooms[i].doors) if (d.b >= 0) { const o = across(d, i); if (ok(o)) seen.add(o); }
  return seen;
}

export const landed = (P: Plan, x: Exit): PRoom => (x.land && P.rooms[P.roomAt(x.land[0], x.land[1])]) || P.rooms[x.door.a];
