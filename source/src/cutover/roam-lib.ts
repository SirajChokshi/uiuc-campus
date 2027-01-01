import type { AwayRef } from '../core/pack-away.ts';
import type { Ctx } from '../core/types.ts';
import type { Any, Engine } from './api.ts';

export function shareLibrary(ctx: Ctx) {
  const P = ctx.assets?.packed;
  if ((globalThis as { __shipped?: unknown }).__shipped) return;
  (globalThis as { __slateLib?: unknown }).__slateLib = P && ((key: string) => {
    const p = P.place(key);
    if (!p) return p;
    const at = [new URL(p[0], location.href).href, p[1], p[2]], away = (P as { awayOf?: (k: string) => AwayRef | undefined }).awayOf?.(key);
    return away ? [...at, away] : at;
  });
}

const TAIL = 2;

export function steadyView<E extends Engine | null>(ctx: Ctx, opening: Promise<E>): Promise<E> {
  return opening.then((e) => {
    const app = (e as Any)?.app;
    if (!e || !app?.roam) return e;
    const settle = e.settle.bind(e), follow = e.follow.bind(e), stats = e.stats.bind(e);
    let until = -Infinity, seen = false;
    const hold = () => {
      const t = ctx.time;
      if ((ctx.services.player as Any)?.boarding) until = t + TAIL;
      const on = t < until && until - t <= TAIL;
      if (!app.loader.passing) app.passing = on;
    };
    e.follow = (dt) => { seen = true; hold(); follow(dt); };
    e.stats = () => {
      const s = stats(), R = s.render, G = s.load?.roam;
      if (!R || !G) return s;
      return { ...s, geoUsedMB: R.geoUsedMB, geoCapMB: G.geoCap, texUsedMB: R.texUsedMB, lateRaises: G.late, cellsCut: G.cut, cellsShed: G.shed, lod: G.lod };
    };
    e.settle = (x, z) => {
      const p: Any = ctx.services.player;
      if (seen && p?.position) { hold(); app.frame.car.set([p.position.x, p.position.y, p.position.z, p.vehicle?.yaw ?? p.yaw ?? 0]); }
      return settle(x, z);
    };
    return e;
  });
}
