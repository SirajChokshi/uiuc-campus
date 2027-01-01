import { baked, cut, type Any, type StandIn } from './api.ts';
import { compactNav } from './mmphys-lane.ts';
import { unpack, unzip } from './nav-data.ts';
import type { NavData } from './nav-serve.ts';
import { retime } from './signals-timing.ts';

let served: NavData | null = null;
export const navData = () => served;

export const nav: Record<string, StandIn> = {
  world: {
    async init(ctx) {
      const t = performance.now();
      const { data: D, nav: answers } = compactNav(ctx, unpack(await unzip(await (await baked(ctx, 'nav/nav.bin')).arrayBuffer())));
      const S = ctx.services as Any;
      const retimed = retime(D.sig, ctx.data.roads ?? []);
      served = D;
      Object.assign((S.world ??= {}), answers);
      cut.notes.nav = { ms: Math.round(performance.now() - t), edges: D.g.edges.length, signals: D.sig.list.length, ...(retimed && { retimed }) };
    },
  },
};
