import { portalsFor } from '../../core/portals.ts';
import { defineModule } from '../../core/types.ts';
import type {} from './api.ts';
import { Crossings } from './crossing.ts';

let svc: Crossings;
export default defineModule({
  name: 'portals',
  order: 125,
  init(ctx) {
    ctx.services.portals = svc = new Crossings(ctx);
    portalsFor(ctx).crossing = (c, go) => svc.cross(c, go);
  },
  lateUpdate(dt) { svc.update(dt); },
});
