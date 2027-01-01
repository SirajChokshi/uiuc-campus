import type { Ctx } from '../core/types.ts';
import type {} from '../modules/propfx/api.ts';
import { divide, type Chunk } from '../modules/propfx/fracture.ts';
import { TIERS } from '../modules/propfx/system.ts';
import type {} from '../modules/propphys/api.ts';
import { cut, type Lane } from './api.ts';
import { hider } from './hide.ts';
import { Shatter, type Divider, type Shatterer } from './shatter.ts';

const PATIENCE = 5000, LINGER = 20000;
let S: Shatter | null = null;

function divider(rnd: () => number): Divider {
  let w: Worker | null = null, broken = typeof Worker === 'undefined', idle = 0;
  const close = () => { w?.terminate(); w = null; };
  return (pos, count, want) => {
    if (broken) return Promise.resolve(divide({ pos: pos.slice(), count }, want, rnd));
    clearTimeout(idle);
    return new Promise<Chunk[] | null>((ok) => {
      const fail = () => { clearTimeout(late); broken = true; close(); ok(divide({ pos: pos.slice(), count }, want, rnd)); };
      const late = window.setTimeout(fail, PATIENCE);
      try {
        w ??= new Worker(new URL('./shatter-work.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e) => { clearTimeout(late); idle = window.setTimeout(close, LINGER); ok(e.data); };
        w.onerror = fail;
        const copy = pos.slice();
        w.postMessage({ pos: copy, count, want, seed: rnd() }, [copy.buffer]);
      } catch { fail(); }
    });
  };
}

export const lane: Lane = {
  start(ctx: Ctx) {
    const E = hider(), engine = E?.app?.shatter as Shatterer | undefined, { propphys, propfx, world } = ctx.services;
    if (!E || !engine || !propphys || !propfx || !world?.breakables || !((TIERS[ctx.config.quality] ?? TIERS.high).splits > 0)) return;
    const rnd = ctx.rng('shatter');
    S = new Shatter(E, engine, propphys, world.breakables, rnd, divider(rnd));
    cut.notes.shatter = Object.assign(S.stats, { engine: engine.stats, ready: (key: string) => S!.ready(key), list: () => S!.list(), last: () => S!.last });
  },
  lateUpdate(dt, ctx) {
    if (!S) return;
    const p = ctx.services.player.position;
    S.update(dt, p.x, p.z);
  },
};
