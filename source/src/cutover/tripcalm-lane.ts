import { pacingOf } from '../core/pipelines.ts';
import { calmWork, onTrip, rush, samples, walking } from '../core/seamless/tripcalm.ts';
import { intentOf } from '../core/spawn-guard.ts';
import type { Ctx } from '../core/types.ts';
import { covered } from '../core/warmup.ts';
import { cut, type Any, type Lane } from './api.ts';
import { doorexpo } from './doorexpo.ts';
import { homeOf } from './exitwarm-find.ts';
import { homeHooks } from './inbind-hooks.ts';
import { extra, widen } from './tripcalm-find.ts';
import { Inside } from './tripcalm-home.ts';
import { tripcalm } from './tripcalm-hooks.ts';
import { TripCalm } from './tripcalm.ts';

let calm: TripCalm | null = null;
let end: (() => void) | null = null;
let rest = () => {};

function door(home: Any, x: number, z: number, vx: number, vz: number) {
  let d = Infinity, back = false;
  const speed = Math.hypot(vx, vz);
  for (const q of home.entrances ?? []) {
    const dx = q.at[0] - x, dz = q.at[1] - z, e = Math.hypot(dx, dz);
    if (e >= d) continue;
    d = e;
    back = speed > 0.5 && e > 0.5 && (vx * dx + vz * dz) / (speed * e) >= 0.5;
  }
  return { d, back };
}

export const lane: Lane = {
  start(ctx: Ctx) {
    const S: Any = ctx.services, env: Any = S.env, G: Any = globalThis;
    if (ctx.config.capture || !cut.engine || !env) return;
    const homes = (): Any[] => homeHooks.side?.estates ?? [];
    const home = () => (homeHooks.side ? homes().find((e) => e.here) ?? null : homeOf(ctx.scene));
    const hidden = () => covered() && !!S.homes?.busy;
    const I = new Inside(ctx.renderer, {
      pace: () => pacingOf(ctx.renderer),
      ahead: () => homeHooks.ahead?.(),
      queue: () => (G.__inbind?.failed ? null : G.__inbind?.q),
      wake: () => homeHooks.side?.shaders?.update(1),
    });
    const c = (calm = new TripCalm({
      hidden,
      within: () => !!env.within,
      home,
      way: () => tripcalm.way,
      indoor: (x, z) => intentOf(ctx, x, z) === 'indoor',
      also: (h, way) => I.step(h, way),
      extra,
      begun: (x, z) => { I.rest(); end = rush({ x, z }, hidden); },
    }));
    I.left = () => (S.homes?.busy ? null : c.gone);
    rest = () => I.rest();
    cut.notes.tripcalm = Object.assign(c.stats, { inside: I.stats, work: calmWork });
    tripcalm.widen = (list, h) => (c.widens ? widen(ctx, list, h, homes(), doorexpo.on.door, samples) : list);
    tripcalm.drives = () => c.drives;
    tripcalm.widens = () => c.widens;
    const leave = homeHooks.leave;
    homeHooks.leave = () => c.leave(() => leave?.());
    const arrive = homeHooks.arrive;
    if (arrive) homeHooks.arrive = () => c.landed(arrive);
    tripcalm.leaving = (h, d, back) => c.leaving(h, d, back);
    onTrip(() => (ms) => {
      const R = G.game?.reclaim, end = performance.now() + ms;
      if (typeof R?.sweep !== 'function') return false;
      for (;;) {
        const was = R.stats.released;
        R.sweep();
        if (R.stats.released === was || R.due > R.clock) return 'wait';
        if (performance.now() > end) return true;
      }
    });
    walking.out = (o) => {
      const h = c.gone;
      if (!h) return false;
      if (o === h) return true;
      for (let p = o as Any; p; p = p.parent) if (p === h.group) return true;
      return false;
    };
  },
  async settle(x, z) { calm?.settle(x, z); },
  lateUpdate(dt, ctx) {
    const S: Any = ctx.services, p = S.player?.position;
    if (!calm || !p) return;
    calm.tick(dt, p.x, p.z, !!S.homes?.busy);
    if (end && !(covered() && S.homes?.busy)) { end(); end = null; }
    const h = calm.gone;
    if (h) {
      rest();
      const v = S.player.velocity, { d, back } = door(h, p.x, p.z, v?.x ?? 0, v?.z ?? 0);
      calm.leaving(h, d, back);
    }
  },
};
