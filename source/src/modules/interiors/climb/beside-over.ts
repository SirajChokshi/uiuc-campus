import type { XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { inPoly } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { fittedOf, markFitted } from './beside-plan.ts';

export { fitAlone, keepOver, stackLater, trialWaits } from './beside-plan.ts';

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function leadsTo(p: Plan, L: InteriorLayout, i: number, at: XZ) {
  const f = L.floors[i], back = p.index > i ? 'down' : 'up';
  const k = p.links.find((l) => l.kind === 'elevator' && l[back] && gap(p.frame.toWorld(...l.at), at) < 2.5);
  if (!k) return false;
  const from = p.nearest(k.spot[0], k.spot[1], 2, (q) => p.free(q) && !!p.reach[q]);
  if (from < 0) return false;
  const part = p.flood([from]), has = (q: XZ) => { const c = p.nearest(q[0], q[1], 1, (n) => p.free(n)); return c >= 0 && !!part[c]; };
  const m = fittedOf(p.floor);
  if (m?.landings.some((q) => has(p.frame.toLocal(...q))) || p.exits.some((e) => has(e.spot))) return true;
  const own = new Set(fittedOf(f)?.over?.flatMap((o) => o.rooms) ?? []);
  const elsewhere = f.rooms.filter((r) => r.kind !== 'void' && !own.has(r.id) && r.polygon?.[0]?.length > 2);
  return p.links.some((l) => l !== k && l[back] && has(l.spot) && elsewhere.some((r) => inPoly(r.polygon, ...p.frame.toWorld(...l.at))));
}

export function settleOver(L: InteriorLayout, i: number, home: 'up' | 'down', build: (j: number) => Plan) {
  const f = L.floors[i], m = fittedOf(f);
  if (!m?.over?.length) return;
  const j = i + (home === 'up' ? -1 : 1), p = L.floors[j] ? build(j) : null;
  const lost = m.over.filter((o) => !p || !leadsTo(p, L, i, o.at));
  if (!lost.length) return;
  const ids = new Set(lost.flatMap((o) => o.rooms)), gone = f.rooms.filter((r) => ids.has(r.id) && r.polygon?.[0]?.length > 2).map((r) => r.polygon);
  const inside = (q: XZ) => gone.some((r) => inPoly(r, q[0], q[1]));
  f.rooms = f.rooms.filter((r) => !ids.has(r.id));
  f.openings = f.openings.filter((o) => !o.between?.some((id) => ids.has(id)));
  const low = L.floors[Math.min(i, j)];
  if (low?.links) low.links = low.links.filter((l) => !l?.at || !inside(l.at));
  markFitted(f, { ...m, held: [...m.held, ...gone], starts: m.starts.filter((q) => !inside(q)), over: m.over.filter((o) => !lost.includes(o)) });
}
