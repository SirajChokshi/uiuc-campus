
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import { depthOf, Once, passingOf, reach } from '../../../core/hillclimb/walkin-folk-reach.ts';
import type { Ctx } from '../../../core/types.ts';

interface Overlay { locateAt?(at: unknown, dt: number): void; toast(t: string, sec?: number, over?: boolean): void; }

const CLEAR = 1, DWELL = 1.2;
const ECHO = 1.5;

export function steadyHud(ctx: Ctx, H = new Hooks()) {
  quietEchoes(ctx); steadyPlace(ctx, H);
}

export function quietEchoes(ctx: Ctx) {
  const P = passingOf(ctx), o = reach<Overlay>(ctx, 'hudoverlay'), hud = ctx.services.hud;
  const once = new Once(30);
  const allow = (t: string) => {
    const d = P.crossing ?? (ctx.time - P.when < ECHO ? P.last : null);
    return !d || once.fresh(`${d.hero}|${t}`, ctx.time);
  };
  if (o && typeof o.toast === 'function') {
    const toast = o.toast.bind(o);
    o.toast = (t, sec, over) => { if (over || allow(String(t))) toast(t, sec, over); };
  } else if (hud?.toast) {
    const toast = hud.toast.bind(hud);
    hud.toast = (t, sec) => { if (allow(String(t))) toast(t, sec); };
  }
}

export function steadyPlace(ctx: Ctx, H = new Hooks()) {
  const P = passingOf(ctx), o = reach<Overlay>(ctx, 'hudoverlay');
  if (o && typeof o.locateAt === 'function') {
    const locate = o.locateAt.bind(o);
    let shown: string | null = null;
    H.put(o, 'locateAt', (at, dt) => {
      const now = ctx.services.interiors?.inside?.building.id ?? null, d = P.last;
      if (now !== shown && d && ctx.time - P.when < DWELL && (now ?? shown) === d.building) {
        const p = ctx.services.player.position, k = depthOf(d, p.x, p.z) * (now ? -1 : 1);
        if (k < CLEAR) return;
      }
      shown = now;
      locate(at, dt);
    });
  }
}
