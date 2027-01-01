import { defineModule } from '../../core/types.ts';
import { StuckHint } from './ntrap/hint.ts';
import { watchFacing } from './nprompt/gaze.ts';
import { Player } from './player.ts';
import { Bearings } from './ncol3/condition.ts';
import { watchDoorsteps } from './nprompt/doorstep.ts';

let player: Player;
let bearings: Bearings;

export default defineModule({
  name: 'player',
  order: 70,
  init(ctx) {
    new StuckHint(ctx);
    player = new Player(ctx);
    watchDoorsteps(ctx);
    ctx.services.player = player;
    watchFacing(ctx);
    bearings = new Bearings(ctx);
  },
  start() { player.start(); },
  update(dt) { player.update(dt); bearings.update(dt); },
  lateUpdate(dt) { player.lateUpdate(dt); player.melee.draw(dt); player.tellEyes(); },
});
