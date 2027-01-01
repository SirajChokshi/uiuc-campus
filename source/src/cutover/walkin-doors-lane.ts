import { walkinOff } from './walkin-base-switch.ts';
import * as reader from './walkin-doors.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';

const on = (ctx: Ctx) => !walkinOff && ctx.config.params.get('walkin') !== 'off' && ctx.config.params.get('inside') !== 'off';

export const lane: Lane = {
  open(ctx: Ctx) { if (on(ctx)) void reader.loadDoors(ctx); },
  async start(ctx: Ctx) {
    if (!on(ctx)) return;
    const d = await reader.loadDoors(ctx);
    if (!d) return;
    cut.notes.walkinDoors = { buildings: d.buildings.length, source: d.index.source };
    (globalThis as Any).__walkinDoors = reader;
  },
};
