import { splitApartments } from '../gen/apartments.ts';
import type { Plan } from '../plan.ts';
import type { Site } from './pass.ts';

export function loneFlats(s: Site, plan: Plan) {
  if (!s.generated || plan.rooms.some((r) => r.kind === 'reserved' || r.src.home)) return;
  const units = new Map<string, number>();
  for (const r of plan.rooms) if (r.src.unit) units.set(r.src.unit, (units.get(r.src.unit) ?? 0) + 1);
  let any = false;
  for (const r of plan.rooms) {
    if ((r.kind !== 'living' && r.kind !== 'apartment') || !r.src.unit || units.get(r.src.unit) !== 1 || r.src.tenant || !/^Apt /.test(r.src.name ?? '')) continue;
    r.kind = 'apartment';
    r.src = { ...r.src, kind: 'apartment_unit' };
    any = true;
  }
  if (any) splitApartments(plan, { keep: [], finishes: s.L.finishes, homes: [], relay: true });
}
