
import { ahead } from '../core/hillclimb/walkin-ahead-host.ts';
import { walkinOff } from './walkin-base-switch.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { Host } from './walkin-ahead.ts';
import { doorOf } from './walkin-ahead-door.ts';

let host: Host | null = null;

function offer(ctx: Ctx) {
  const p = ctx.config.params;
  if (host || walkinOff || ctx.config.capture || ['inlight', 'inside'].some((k) => p.get(k) === 'off') || (ctx.renderer as Any)?.backend?.isWebGPUBackend !== true) return;
  const door = doorOf();
  if (!door) return;
  const h = (host = new Host(ctx, door));
  ahead.host = h;
  (globalThis as Any).__walkinBinds = h.floors;
  Object.defineProperty(cut.notes, 'walkinAhead', { configurable: true, enumerable: true, get: () => h.stats() });
}

export const lane: Lane = {
  open: offer, start: offer,
  lateUpdate(dt, ctx) {
    if (!host) return;
    const P = ctx.services.player;
    if (P?.vehicle || P?.mode === 'drive' || P?.mode === 'ride') { if (host.floors.busy) host.floors.clear(); return; }
    host.idle(dt);
  },
};
