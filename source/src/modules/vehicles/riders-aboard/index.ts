import type { Ctx } from '../../../core/types.ts';
import { frameId, keepAboard, riderId, riderMover, type RiderMover } from '../riders-shared/mover.ts';
import { addRiderTicker, isDown, ownerOf } from '../riders-shared/punch.ts';
import type { Car } from '../vehicle.ts';

const REACH = 60;
const seated = new Map<Car, { id: string; at: { x: number; y: number; z: number }; seen: number }>();
let turn = 0, last: RiderMover | null = null;

function aboard(ctx: Ctx, all: readonly Car[]) {
  const m = riderMover(ctx);
  if (!m) return;
  if (m !== last) { seated.clear(); last = m; }
  const me = ctx.services.player?.position;
  if (!me) return;
  turn++;
  for (const v of all) {
    if (!v.alive || !v.spec?.two || isDown(v)) continue;
    if (Math.abs(v.position.x - me.x) > REACH || Math.abs(v.position.z - me.z) > REACH) continue;
    const o = ownerOf(v);
    if (o ? !o.mover?.(v) : v.driver !== 'ai' || v.unoccupied || !v.rider) continue;
    const id = o?.mover?.(v) ?? riderId(v);
    let s = seated.get(v);
    if (!s || s.id !== id) seated.set(v, (s = { id, at: { x: 0, y: 0, z: 0 }, seen: 0 }));
    s.seen = turn;
    s.at.x = v.position.x; s.at.y = v.position.y; s.at.z = v.position.z;
    keepAboard(m, id, v, s.at, v.rider ?? v, () => v.alive);
  }
  for (const [v, s] of seated) {
    if (s.seen === turn) continue;
    seated.delete(v);
    if (isDown(v)) continue;
    const b = m.get(s.id);
    if (!b || b.aboard !== frameId(v)) continue;
    if (b.at === s.at) m.remove(s.id);
    else m.alight(b, frameId(v));
  }
}
addRiderTicker(aboard);
