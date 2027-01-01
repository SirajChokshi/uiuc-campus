import { host, stats, type Reader } from '../modules/interiors/hillclimb/walkin-dh-cut2.ts';
import { join, using } from '../modules/interiors/hillclimb/walkin-dh-cut2-part.ts';
import { cut, type Any, type Lane } from './api.ts';
import { collide } from './collide.ts';
import { door } from './door.ts';
import { walkinOff } from './walkin-base-switch.ts';
import { doorExt } from './door-ext.ts';
import { tellDoors } from '../core/hillclimb/walkin-rest-authored.ts';
import { drawSteps, Street } from './walkin-dh-cut2.ts';
import { tellBakedDoors } from './walkin-rest-cut2.ts';

const reader = (Object.values(import.meta.glob<Any>('../core/hillclimb/walkin-doors.ts', { eager: true }))[0] ?? null) as (Reader & { loadDoors(ctx: Any): Promise<Any> }) | null;

export const lane: Lane = {
  async open(ctx) {
    if (walkinOff || ctx.config.capture || ctx.config.params.get('dhcut') === 'off') return;
    const G = globalThis as Any;
    host.on = {
      reader,
      solid: {
        stands: (id) => { const p = ctx.services.player.position; return !collide.live || (collide.stands(p.x, p.z) && !collide.isHidden(id)); },
        find: (id) => collide.find(id),
      },
      clear: (C, outside) => G.__doorgen?.clear?.(C, { take: 'ground', outside, by: 'doorheight' }) ?? null,
    };
    const notes = (cut.notes.doorheight = { baked: false, stats, drawn: null as unknown });
    void reader?.loadDoors(ctx).then((D) => {
      notes.baked = !!D;
      const heroes = (ctx.services.interiors as Any)?.heroes;
      if (D && heroes) join(ctx, heroes);
    });
    const street = new Street(ctx.scene);
    doorExt.hooks.push(street.hook);
    (notes as Any).street = street.stats;
    door.onView((v) => {
      street.clear();
      if (!v?.spec || !using.c) return;
      notes.drawn = drawSteps(v, () => using.gate, street);
    });
    await tellBakedDoors(ctx, tellDoors);
  },
};
