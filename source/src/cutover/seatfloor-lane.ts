import type { Ctx } from '../core/types.ts';
import { baked, cut, type Any, type Lane } from './api.ts';
import { unzip } from './ground-zip.ts';
import { clearing, startClearing } from './seatfloor-clear.ts';
import { SILLS_FILE, seen, useSills, type SillSet } from './seatfloor-sills.ts';

declare const __SEATFLOOR__: { sills: boolean; clear: boolean; wired: boolean } | undefined;
const has = typeof __SEATFLOOR__ === 'undefined' ? { sills: false, clear: false, wired: false } : __SEATFLOOR__;
const notes: Any = { buildings: 0 };

async function load(ctx: Ctx) {
  try {
    const r = await baked(ctx, SILLS_FILE), set: SillSet = JSON.parse(new TextDecoder().decode(await unzip(await r.arrayBuffer())));
    useSills(set);
    notes.buildings = Object.keys(set.b).length;
  } catch (e) { console.warn('[seatfloor] no baked thresholds; floors stay unseated', e); }
}

export const lane: Lane = !has.sills && !has.clear ? {} : {
  async open(ctx) {
    cut.notes.seatfloor = notes;
    if (has.sills && ctx.config.params.get('inside') !== 'off') await load(ctx);
  },
  start(ctx) {
    const q = ctx.config.params, env: Any = ctx.services.env;
    if (!has.clear || !cut.engine || !env?.movers || q.get('inlight') === 'off' || q.get('inside') === 'off') return;
    const C = startClearing(ctx, has.wired);
    notes.cleared = C.stats;
    notes.shared = C === (globalThis as Any).__doorgen?.cleared;
    (globalThis as Any).__seatfloor = { cleared: C, seen, clearing };
  },
};
