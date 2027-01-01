
import { useApart, type Baked } from '../core/hillclimb/walkin-cross-host.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Lane } from './api.ts';
import { outside } from './build-bounds.ts';
import { door } from './door.ts';
import type { Detail } from './things-detail.ts';
import { thingsData } from './things-kit.ts';
import { walkinOff } from './walkin-base-switch.ts';
import { apart } from './walkin-cross.ts';

const EDGE = 8;
const reader = Object.values(import.meta.glob<{ loadDoors(ctx: Ctx): Promise<Baked | null> }>('./walkin-doors.ts', { eager: true }))[0];

export const lane: Lane = {
  async open(ctx) {
    if (walkinOff || ctx.config.capture) return;
    let detail: Detail | undefined, facts: Baked | null = null;
    const read = reader?.loadDoors(ctx).then((f) => { facts = f; }, () => {});
    try { detail = (await thingsData(ctx)).detail; } catch {   }
    await read;
    cut.notes.walkinCross = { baked: !!facts };
    useApart(apart(ctx, {
      door,
      baked: () => facts,
      covers: (x, z) => !outside(x, z, EDGE),
      known: (id) => { const c = detail?.of(id)?.[0]; return !c || !!c.bytes || !c.len; },
    }));
  },
};
