import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { yields } from '../int-interiors/hall-audience.ts';

interface Seat { at: readonly [number, number]; floor: number }
interface Sitter { position: V3; state: string; anim?: string; npc?: { hidden?: boolean } | null }

const TAKEN = 0.35;
const AGAIN = 0.3;

const looked = new WeakMap<Seat, { at: number; free: boolean }>();

export function seatFree(ctx: Ctx, q: Seat) {
  const was = looked.get(q);
  if (was && ctx.time >= was.at && ctx.time < was.at + AGAIN) return was.free;
  const list = ctx.services.pedestrians?.near(q.at[0], q.at[1], TAKEN) as Sitter[] | undefined;
  const free = !list?.some((p) => (p.state === 'sit' || (p.state === 'npc' && !!p.anim?.startsWith('sit'))) && !p.npc?.hidden && !yields(p.position)
    && Math.abs(p.position.y - q.floor) < 1 && Math.hypot(p.position.x - q.at[0], p.position.z - q.at[1]) < TAKEN);
  looked.set(q, { at: ctx.time, free });
  return free;
}
