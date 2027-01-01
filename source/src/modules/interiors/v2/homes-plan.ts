import type { InteriorRoom } from '../api.ts';
import { partOf, splitApartments } from '../gen/apartments.ts';
import { polyArea } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import type { Plan, PRoom } from '../plan.ts';
import type { Site } from './pass.ts';

export const isGuest = (r: PRoom) => r.kind === 'bedroom' && (r.src.kind === 'hotel_room' || r.src.furnishingSet === 'hotel_room');

const GREEK = /fraternity|sorority|^(alpha|beta|gamma|delta|epsilon|zeta|theta|kappa|lambda|sigma|phi|chi|psi|omega|acacia|tau|pi)\b/i;
const houses = new WeakMap<object, boolean>();
export function sharedHouse(s: Site) {
  let v = houses.get(s.L);
  if (v === undefined) houses.set(s.L, (v = isShared(s)));
  return v;
}
function isShared(s: Site) {
  if (s.use !== 'house' && s.use !== 'dorm' && s.use !== 'apartments') return false;
  const name = s.b.name ?? '', kind = `${s.L.kind ?? ''} ${s.b.kind ?? ''}`;
  if (/greek/.test(kind) || /co-?op\b/i.test(name) || (GREEK.test(name) && !/apart/i.test(name))) return true;
  return s.use === 'dorm' && /\bhouse\b/i.test(name) && polyArea(footprintOf(s.b)) < 1000;
}

export const free = (r: PRoom) => !r.src.space && !r.look && !r.faces && !r.src.home && !Array.isArray(r.src.furniture);

export function divide(s: Site, plan: Plan) {
  if (plan.rooms.some((r) => r.kind === 'reserved' || r.src.home)) return;
  if (s.generated) {
    if (plan.rooms.some((r) => r.src.kind === 'apartment_unit')) splitApartments(plan, { finishes: s.L.finishes, looks: s.L.looks, relay: true });
    if (s.use === 'hotel') for (const r of plan.rooms) if (r.kind === 'bedroom' && !r.src.unit && !r.src.tenant && free(r)) r.src = { ...r.src, furnishingSet: 'hotel_room' };
  }
  if (s.use === 'hotel') { guests(s, plan); return; }
  if (s.generated) return;
  const house = sharedHouse(s);
  if (!house && s.use !== 'house') return;
  for (const r of plan.rooms) {
    if (r.kind !== 'dining' || !free(r) || !/^dining_(room|hall)$/.test(r.src.kind)) continue;
    if (r.src.tenant && !(house && /dining/i.test(r.src.name ?? '') && !/restaurant|cafe|food|bar/.test(s.tenant(r.src.tenant)?.category ?? ''))) continue;
    if (/restaurant|cafe|commercial|tenant|retail|vacant/i.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`)) continue;
    r.kind = 'dining_room';
  }
}

function guests(s: Site, plan: Plan) {
  const was = new Map<PRoom, { src: InteriorRoom; kind: Kind }>();
  for (const r of plan.rooms) {
    if (!isGuest(r) || !r.reached || r.area < 20 || !free(r) || r.src.unit || r.doors.length !== 1) continue;
    const d = r.doors[0], o = plan.rooms[d.a === r.i ? d.b : d.a];
    if (!o || !isCirculation(o.kind)) continue;
    was.set(r, { src: r.src, kind: r.kind });
    r.src = { ...r.src, kind: 'apartment_unit', name: undefined, capacity: undefined, use: r.area >= 70 ? 'one-bedroom' : 'studio' };
    r.kind = 'apartment';
  }
  if (!was.size) return;
  const from = plan.rooms.length;
  try {
    splitApartments(plan, { finishes: s.L.finishes, looks: s.L.looks, skip: plan.rooms.filter((r) => !was.has(r)).map((r) => r.src.id), relay: true });
  } finally {
    for (const [r, old] of was) {
      r.kind = old.kind;
      const part = partOf(r);
      r.src = part ? { ...old.src, unit: r.src.unit, polygon: r.src.polygon } : old.src;
      if (part) part.unit = old.src;
    }
    for (const r of plan.rooms.slice(from)) {
      const part = partOf(r)!, old = was.get(part.main)!.src;
      part.unit = old;
      delete r.src.use;
      if (old.use) r.src.use = old.use;
      if (old.name) { r.src.name = `${old.name}: ${r.label}`; r.label = r.src.name; }
    }
  }
}
