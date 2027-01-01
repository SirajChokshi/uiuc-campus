import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Session } from '../../packs.ts';
import { questSet, questWorld } from '../index.ts';

const swept = new WeakMap<object, Set<string>>();

export function sweepArea(s: Session, p: XZ, r: number, keep: (v: Vehicle) => boolean = () => false, must?: Vehicle | null) {
  const ctx = s.ctx, vs = ctx.services.vehicles;
  if (!vs) return;
  let done = swept.get(s);
  if (!done) swept.set(s, (done = new Set()));
  const id = `${Math.round(p[0])},${Math.round(p[1])},${r}`, W = questWorld(ctx);
  if (!done.has(id)) {
    done.add(id);
    const area = { at: [p[0], p[1]] as XZ, r };
    questSet(ctx, { key: `trip:${s.activity?.id ?? 'trip'}`, area }).clear({ parked: true, stay: false }, area);
  }
  for (const v of vs.near(p[0], p[1], r)) {
    if (v === must || v.driver === 'player' || (v.owner !== 'vehicles' && v.owner !== 'traffic') || keep(v)) continue;
    const under = must !== undefined && Math.hypot(v.position.x - p[0], v.position.z - p[1]) < 4.5;
    if (under || (v.owner === 'traffic' && !W.seen([v.position.x, v.position.z], 3))) vs.remove(v);
  }
}
