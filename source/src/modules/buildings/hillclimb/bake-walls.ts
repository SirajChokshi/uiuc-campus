import { linkBake, loadBake } from '../../../core/hillclimb/sim/bake.ts';
import type { Ctx } from '../../../core/types.ts';
import type { WallLink } from '../../streetlife/hillclimb/bake-layout.ts';
import { isCampusGarage } from '../fixes/campus-center-garage.ts';
import { hasDecks, noteDeck } from '../fixes/night-spill.ts';
import { hasCampus } from '../fixes/pc-campus.ts';
import type { City } from '../model.ts';
import { isChapel } from '../realism/sites-chapel.ts';
import { hasSite } from '../sites/_registry.ts';

export function linkWalls(ctx: Ctx, city: City, claimed: ReadonlySet<string>, covered: ReadonlySet<string>) {
  void loadBake(ctx);
  linkBake<WallLink>(ctx, 'walls', {
    open: (id) => city.models.has(id) && !claimed.has(id) && !covered.has(id),
    authored: (id) => { const m = city.models.get(id); return !!m && (hasSite(id) || !!m.site || isChapel(m.b) || hasCampus(m) || isCampusGarage(m.b)); },
    decked: (id) => { const m = city.models.get(id); return !!m && hasDecks(m); },
    deck: (id) => { const m = city.models.get(id); if (m) noteDeck(m); },
  });
}
