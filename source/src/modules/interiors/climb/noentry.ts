import type { Building, Business, Entrance } from '../../../core/data.ts';
import type { InteriorLayout, InteriorRoom } from '../api.ts';
import { polyArea } from '../geom.ts';
import { isCirculation, normKind, useOf } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, frameFor, groundFloor, type PRoom } from '../plan.ts';

const known = new WeakMap<Building, boolean>();

const service = (e: Entrance) => e.door === 'overhead' || /garage|loading|vehicle|dock|service|gate/.test((e.kind ?? '').toLowerCase());

function judge(b: Building, tenants: Business[]): boolean {
  if (b.name || !b.address || b.landmark || tenants.length || !/resid|apart/i.test(b.kind ?? '')) return false;
  const doors = (b.entrances ?? []).filter((e) => e?.at);
  const front = doors.find((e) => e.main) ?? doors[0];
  if (!front || front.door !== 'glass' || service(front)) return false;
  if ((b.levels || 1) < 2 || (b.units !== undefined && b.units < 6)) return false;
  const area = polyArea(footprintOf(b));
  return area >= 200 && useOf(b, tenants, area) === 'apartments';
}

export function opensUnnamed(b: Building, tenants: Business[] = []): boolean {
  let yes = known.get(b);
  if (yes === undefined) {
    try { yes = judge(b, tenants); } catch (err) { console.warn('[interiors] noentry', err); yes = false; }
    known.set(b, yes);
  }
  return yes;
}

export const shutUnnamed = (b: Building, e: Entrance) => known.get(b) === true && service(e);

export function shareEntrance(L: InteriorLayout, b: Building, ents: Entrance[]): InteriorLayout {
  try {
    if (!known.get(b) || !ents.length) return L;
    const f = groundFloor(L), plan = new Plan(L, L.floors.indexOf(f), b, frameFor(f, footprintOf(b)), ents, true);
    const shared = (r: PRoom) => !r.src.unit && !r.src.tenant && (isCirculation(normKind(r.src.kind, L.kind)) || r.kind === 'stairs');
    const become = (r: InteriorRoom, k: string, name: string) => { r.kind = k; r.name = name; delete r.unit; delete r.number; delete r.use; };
    const has = (k: string) => plan.rooms.some((r) => r.src.kind === k);
    let laundry = has('laundry'), mail = has('mailroom');
    for (const e of plan.exits) {
      const start = plan.rooms[e.door.a];
      if (!start || shared(start) || start.src.tenant || start.src.home) continue;
      const unit = start.src.unit, from = new Map<PRoom, PRoom | null>([[start, null]]), todo = [start];
      let end: PRoom | undefined;
      for (let i = 0; i < todo.length && !end; i++) for (const d of todo[i].doors) {
        const r = plan.rooms[d.a === todo[i].i ? d.b : d.a];
        if (!r || from.has(r) || r.src.tenant || r.src.home || (!shared(r) && r.src.unit !== unit)) continue;
        from.set(r, todo[i]);
        if (shared(r)) { end = r; break; }
        todo.push(r);
      }
      if (!end) continue;
      for (let r = from.get(end); r; r = from.get(r)) {
        if (r.area >= 20 && (r === start || r.kind !== 'hall')) become(r.src, 'lobby', 'Lobby');
        else become(r.src, 'corridor', r === start ? 'Entrance' : 'Hall');
      }
      if (unit) for (const r of plan.rooms) {
        if (r.src.unit !== unit) continue;
        if (isCirculation(r.kind)) become(r.src, 'corridor', 'Hall');
        else if (r.kind === 'bathroom') become(r.src, 'bathroom', 'Bathroom');
        else if ((r.kind === 'living' || r.kind === 'apartment') && r.area >= 14) become(r.src, 'lounge', 'Lounge');
        else if (!laundry && r.area >= 9) { laundry = true; become(r.src, 'laundry', 'Laundry'); }
        else if (!mail && r.area >= 8) { mail = true; become(r.src, 'mailroom', 'Mailroom'); }
        else become(r.src, 'storage', 'Storage');
      }
    }
  } catch (err) { console.warn('[interiors] noentry', err); }
  return L;
}
