import { definePack } from '../../packs.ts';
import { keepTurns } from '../../play-fix/orient/turns.ts';
import { cast } from '../../play-remix/orient/index.ts';
import { tendTroupes } from '../../play-world/orient/cast.ts';

export default definePack({
  setup(h) { keepTurns(h, ['explore-compass']); cast(h); },
  update(dt, h) { tendTroupes(h.ctx, dt); },
});
