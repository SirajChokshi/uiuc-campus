import type { XZ } from '../../../../core/data.ts';
import type { PackHost } from '../../packs.ts';
import { questWorld } from '../index.ts';

export const dashKey = (p: XZ) => `dash:${Math.round(p[0] / 20)},${Math.round(p[1] / 20)}`;

let due = -1, wait = 0;

export function watchDashes(h: PackHost) {
  due = -1;
  h.ctx.events.on('activity:start', (e) => { due = e.activity?.kind === 'dash' ? 0 : -1; wait = 0; });
  h.ctx.events.on('activity:end', () => { due = -1; });
}

export function tendDash(dt: number, h: PackHost) {
  if (due < 0 || (wait -= dt) > 0) return;
  wait = 0.5;
  if ((due += 0.5) > 20) { due = -1; return; }
  const me = h.here, bike = h.car ?? h.ctx.services.vehicles?.near(me[0], me[1], 25).find((v) => v.owner === 'activities' && (v.kind === 'bike' || v.kind === 'scooter'));
  if (!bike) return;
  due = -1;
  if (bike.kind !== 'bike' && bike.kind !== 'scooter') return;
  const at: XZ = [bike.position.x, bike.position.z];
  questWorld(h.ctx).take({ key: dashKey(at), area: { at, r: 6 } }).clear({ parked: true });
}
