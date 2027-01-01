import type { Ctx } from '../core/types.ts';
import { catalog } from '../modules/streetlife/library.ts';
import { cut, type Any, type Lane } from './api.ts';
import { collide } from './collide.ts';
import { hider } from './hide.ts';
import { Clearing } from './lively-clutter.ts';
import { Parting } from './lively-part.ts';

interface Extra {
  stats: Record<string, number>;
  gather(key: string, x: number, y: number, z: number, model?: string): number;
  part(x: number, y: number, z: number, w: number): number;
}

let clearing: Clearing | undefined, parting: Parting | undefined, hooked = false;

function clear(ctx: Ctx, X: Extra) {
  const S = ctx.services as Any, E = hider()!, H = E.hiding!, away = new Set<string>();
  const sizes = new Map(catalog(ctx.assets?.entries?.values() ?? []).map(({ v }) => [v.id, v]));
  const loose = S.streetlife.loose;
  if (loose) S.streetlife.loose = (x: number, z: number, r?: number) => {
    const l = loose(x, z, r);
    return away.size ? l.filter((o: { key: string }) => !away.has(o.key.split('#')[0])) : l;
  };
  return new Clearing({
    near: (x, z, r) => S.streetlife.near(x, z, r),
    cars: (x, z, r) => S.vehicles.near(x, z, r),
    size: (m) => (m ? sizes.get(m) : undefined),
    known: (id) => collide.find(id).length > 0 || H.has(id) || H.has(`p:${id}`),
    drop(it, id) {
      away.add(id);
      const key = `lively:${it.x},${it.z}`;
      X.gather(key, it.x, it.y, it.z, it.model);
      E.hide(key, true);
      collide.setEnabled(id, false);
    },
  });
}

export const lane: Lane = {
  start(ctx) {
    const X = (hider()?.hiding as Any)?.lively as Extra | undefined, S = ctx.services as Any;
    if (!X || ctx.config.params.get('lively') === 'off') return;
    const F = S.vehicles;
    if (S.streetlife?.near && F?.near) {
      const c = (clearing = clear(ctx, X));

      if (typeof F.scan === 'function') {
        const scan = F.scan;
        F.scan = function (this: Any) { const p = S.player?.position; if (p) c.look(p.x, p.z); return scan.call(this); };
        hooked = true;
      }
    }
    if (S.nature?.shrubsAround) parting = new Parting((x, z) => S.nature.shrubsAround(x, z), X.part);
    cut.notes.lively = { clutter: clearing?.stats, gone: clearing?.gone, part: parting?.stats, engine: X.stats };
  },
  lateUpdate(dt, ctx) {
    const p = (ctx.services as Any).player;
    if (!p) return;
    if (!hooked) clearing?.look(p.position.x, p.position.z);
    parting?.update(dt, p.mode === 'foot' ? p.position : undefined);
  },
};
