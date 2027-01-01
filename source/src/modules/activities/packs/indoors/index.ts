import type { Almanac } from '../../lore.ts';
import { keepInside } from '../../nprompt/kept-inside.ts';
import { definePack } from '../../packs.ts';
import { Counters } from './counters.ts';

let lore: Almanac | undefined, counters: Counters | null = null;

export default definePack({
  patch(_list, world) { lore = world.pc.lore; },
  indoors(host, link) {
    const life = host.ctx.services.indoorlife;
    if (!life) return null;
    counters = new Counters(host, link, life, lore);
    counters.install();
    return keepInside(counters, link, host.ctx);
  },
  update(dt) { counters?.update(dt); },
  app: { label: 'Building directory', detail: 'Shops and traditions inside', available: () => !!counters?.available, open: () => counters?.open() },
});
