import './api.ts';
import { defineModule } from '../../core/types.ts';
import { Activities } from './director.ts';
import { guardSky } from './nstory/sky.ts';
import type { Pack } from './packs.ts';
import { keyOffers } from './keys-offers/index.ts';

import.meta.glob('./cabby-ui/**/*.css', { eager: true });

const packs = Object.values(import.meta.glob<Pack>('./packs/*/index.ts', { eager: true, import: 'default' }));

let game: Activities;
let offers: (dt: number) => void = () => {};

export default defineModule({
  name: 'activities',
  order: 110,
  init(ctx) { ctx.services.activities = game = new Activities(ctx, packs); guardSky(ctx); },
  start(ctx) { game.setup(); offers = keyOffers(ctx, game); },
  update(dt) { game.update(dt); offers(dt); },
  lateUpdate(dt) { game.draw(dt); },
});
