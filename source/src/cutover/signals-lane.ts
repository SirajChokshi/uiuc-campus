import type { Ctx } from '../core/types.ts';
import { baked, cut, type Any, type Lane } from './api.ts';
import { navData } from './nav.ts';
import { Heads, type Head, type Table } from './signals-heads.ts';

let table: Promise<Table | null> = Promise.resolve(null), heads: Heads | null = null;

const tick = (dt: number, ctx: Ctx) => heads?.update(dt, ctx.time, ctx.services as Any);

export const lane: Lane = {
  open(ctx) {
    table = baked(ctx, 'signals/heads.json').then((r) => r.json() as Promise<Table>).catch((e) => { console.warn('[signals] no recorded heads;', e?.message ?? e); return null; });
  },
  async start(ctx) {
    const S = cut.engine?.app?.signals, D = navData(), world = ctx.services.world;
    if (!S || !D || !world?.signal) return;
    const H = (heads = new Heads(await table, D.g, D.sig, world));
    S.bind((h: Head) => H.add(h, ctx.time));
    cut.notes.signals = { stats: H.stats, engine: S.stats, list: () => H.list() };
  },
  lateUpdate: tick,
  async settle() { if (cut.ctx) tick(1, cut.ctx); },
};
