import { besideBound } from '../core/seamless/cuthop-ahead.ts';
import type { Ctx } from '../core/types.ts';
import { onFade } from '../core/seamless/lock.ts';
import { beyondStats, newScreen, onWholeWait, watchSettles } from '../core/seamless/popfix-near-wait.ts';
import { tripDecodeStats } from '../core/seamless/tripload-decode.ts';
import { besideRules } from '../core/seamless/tripflow-frame.ts';
import { nearAhead, nearLift, nearStats } from '../modules/homes/seamless/popfix-near.ts';
import { nearLoadStats } from '../modules/homes/seamless/popfix-near-load.ts';
import { cut, type Any, type Lane } from './api.ts';
import { landing } from './build-bounds.ts';
import { releaseTrip } from './ldqtnet-hold.ts';
import { links } from './play-links.ts';
import { BesideShaders, besideStats, WAIT } from './popfix-near-shaders.ts';

const KINDS = new Set(['travel', 'mission', 'arrest', 'bus', 'recover']);

export const lane: Lane = {
  start(ctx: Ctx) {
    if (ctx.config.capture) return;
    cut.notes.popfixNear = nearStats; cut.notes.tripDecode = tripDecodeStats; cut.notes.popfixNearLoad = nearLoadStats; cut.notes.popfixNearWait = beyondStats;
    const shaders = BesideShaders.of(ctx);
    if (shaders) {
      cut.notes.popfixNearShaders = besideStats;
      besideRules.ms = WAIT;
      besideRules.run = (live) => shaders.wait(live);
    }
    const tell = (x: number, z: number) => {
      const from = ctx.services.player?.position;
      if (!Number.isFinite(x + z) || !from || Math.hypot(x - from.x, z - from.z) < 60) return;
      const [a, b] = landing(x, z) ?? [x, z];
      try { nearAhead(a, b); shaders?.expect(a, b); } catch (e) { console.warn('[popfix]', e); }
    };
    onFade((on) => { if (on) newScreen(); else { shaders?.lift(); nearLift(); } });
    onWholeWait(() => releaseTrip('home beside'));
    watchSettles(ctx.chunks);
    besideBound(tell);
    const before = links.expectArrival;
    links.expectArrival = (find) => {
      before?.(find);
      try { const { at } = find(); tell(at[0], at[1]); } catch (e) { console.warn('[popfix]', e); }
    };
    const hud: Any = ctx.services.hud, trip = hud?.trip;
    if (typeof trip === 'function') hud.trip = (t: Any) => {
      if (t?.to && KINDS.has(t.kind)) tell(t.to[0], t.to[1]);
      return trip.call(hud, t);
    };
  },
};
