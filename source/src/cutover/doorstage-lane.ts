import type { Ctx } from '../core/types.ts';
import { baked, cut, type Lane } from './api.ts';
import { startDoorstage } from './doorstage.ts';
import { SEATS_FILE, seatStats, useSeats, type SeatSet } from './doorstage-seats.ts';
import { unzip } from './ground-zip.ts';

declare const __DOORSTAGE_SEATS__: boolean | undefined;

async function load(ctx: Ctx) {
  try {
    const r = await baked(ctx, SEATS_FILE);
    useSeats(JSON.parse(new TextDecoder().decode(await unzip(await r.arrayBuffer()))) as SeatSet);
    cut.notes.doorstageSeats = seatStats;
  } catch (e) { console.warn('[doorstage] no baked doorways', e); }
}

let loading: Promise<void> | null = null;

export const lane: Lane = {
  open(ctx) {
    const q = ctx.config.params;
    if (typeof __DOORSTAGE_SEATS__ === 'undefined' || !__DOORSTAGE_SEATS__ || q.get('doorstage') === 'off' || q.get('doorseats') === 'off' || q.get('inside') === 'off') return;
    loading = load(ctx);
  },
  async start(ctx) {
    startDoorstage(ctx);
    await loading;
  },
};
