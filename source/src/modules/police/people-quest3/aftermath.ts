
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../activities/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';

export const LINGER = 30;
const NEAR = 300;

const ENDS = new Set<string | undefined>(['won', 'failed', 'quit', undefined]);

interface Cast { seen: Set<Vehicle>; until: number; live: boolean }

const casts = new WeakMap<object, Cast>();

export function watchAftermath(ctx: Ctx) {
  const ev = ctx.events;
  if (!ev?.on) return;
  const c: Cast = { seen: new Set(), until: 0, live: false };
  casts.set(ctx, c);
  ev.on('activity:start', () => { c.seen.clear(); c.live = true; c.until = 0; });
  ev.on('activity:end', (e) => {
    note(ctx, c);
    c.live = false;
    if (ENDS.has(e.cause) && !((ctx.services.police?.level ?? 0) > 0)) c.until = ctx.time + LINGER;
    else { c.seen.clear(); c.until = 0; }
  });
  ev.on('police:level', (e) => { if (e.level > 0 && !c.live) { c.seen.clear(); c.until = 0; } });
}

function note(ctx: Ctx, c: Cast) {
  const S = ctx.services, p = S.player?.position;
  if (!p) return;
  for (const v of S.vehicles?.near(p.x, p.z, NEAR) ?? []) if (v.owner === 'activities' && v.driver !== 'player') c.seen.add(v);
}

export function noteCast(ctx: Ctx) {
  const c = casts.get(ctx);
  if (c?.live) note(ctx, c);
}

export function leftover(ctx: Ctx, v: Vehicle) {
  const c = casts.get(ctx);
  if (!c || c.live || ctx.time >= c.until) return false;
  return c.seen.has(v);
}
