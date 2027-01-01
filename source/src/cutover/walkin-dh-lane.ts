import type { Ctx } from '../core/types.ts';
import { doorsteps } from '../modules/interiors/hillclimb/walkin-dh-cut-doors.ts';
import { openTerrain } from '../modules/player/body.ts';
import { baked, cut, type Any, type Lane } from './api.ts';
import { unzip } from './ground-zip.ts';
import { thingsData } from './things-kit.ts';
import { records, seatOff } from './walkin-dh-switch.ts';
import { FILE, cutter, follow, install, readTable, rejoin, route, stats } from './walkin-dh.ts';

declare const __WALKIN_DH__: { data: boolean; clear: boolean } | undefined;
const has = typeof __WALKIN_DH__ === 'undefined' ? { data: false, clear: false } : __WALKIN_DH__;
const stoop: Any = Object.values(import.meta.glob<Any>('../modules/interiors/hillclimb/walkin-dh-stoop.ts', { eager: true }))[0];

let loading: Promise<void> | null = null, found: Promise<void> | null = null, tick: (() => void) | null = null, joined = false;

export const lane: Lane = {
  open(ctx: Ctx) {
    if (!seatOff && !ctx.config.capture) found = thingsData(ctx).then(({ detail }) => {
      if (!detail) return;
      records.settled = (id) => { const c = detail.of(id)?.[0]; return !c || !!c.bytes || !c.len; };
      records.fetch = (x, z) => { detail.load(x, z, 30).catch(() => {}); };
    }, () => {});
    if (ctx.config.capture || !has.data) return;
    loading = baked(ctx, FILE).then((r) => r.arrayBuffer()).then(unzip).then((b) => { install(readTable(b), null); }, (e) => { console.warn('[walkin] no baked doorsteps', e); });
  },
  async start(ctx: Ctx) {
    if (ctx.config.capture) return;
    await loading; await found;
    const G = (globalThis as Any).__doorgen, can = G?.usable && typeof G.clear === 'function';
    const W = globalThis as Any, engine = () => { const E: Any = cut.engine; return !!W.__doorpatioGround && !!(E?.hiding?.give && E.app?.carve?.doorpatio && E.app.loader?.bases); };
    if (can) route(G, engine);
    install(doorsteps.table, can ? cutter(G, () => W.__doorpatioGround, engine) : null);
    const T = doorsteps.table;
    if (T && typeof stoop?.useStoops === 'function') stoop.useStoops((id: string) => { const l = T.of(id); return l.length ? l : null; }, ctx.services);
    const clear = () => { if (can) tick ??= follow(ctx, openTerrain); return !!tick; };
    if (has.clear) clear();
    cut.notes.walkinDh = stats;
    (globalThis as Any).__walkinDh = { table: T, stats, clear };
  },
  lateUpdate() {
    if (!joined) { const W = globalThis as Any; if (W.__inlight && W.__doorgen?.cleared?.I) joined = rejoin(W.__inlight, W.__doorgen.cleared); }
    tick?.();
  },
};
