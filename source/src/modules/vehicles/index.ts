import { defineModule } from '../../core/types.ts';
import { Fleet } from './fleet.ts';
import { Takedowns } from './takedown/system.ts';
import { loadPeace } from './peaceful-car/parts.ts';

let fleet: Fleet;
let takedowns: Takedowns;

export default defineModule({
  name: 'vehicles',
  order: 60,
  async init(ctx) {
    fleet = new Fleet(ctx);
    ctx.services.vehicles = fleet;
    ctx.services.takedown = takedowns = new Takedowns(ctx);
    loadPeace(ctx, fleet);
    await fleet.load();
  },
  start() { fleet.start(); },
  update(dt) { fleet.update(dt); takedowns.update(dt); },
  lateUpdate(dt) { fleet.lateUpdate(dt); },
});
