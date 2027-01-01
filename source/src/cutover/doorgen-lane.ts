import { cut, type Any, type Lane } from './api.ts';
import { doorgen, startDoorgen } from './doorgen.ts';
import { fittedStats } from './doorgen-fitted.ts';
import { startRooms, tickRooms } from './doorgen-rooms.ts';
import { joinWalk, walkStats } from './doorgen-walk.ts';

const door: Any = Object.values(import.meta.glob<Any>('./door.ts', { eager: true, import: 'door' }))[0];
if (door && !door.keep) door.keep = doorgen.keep;

let walk: Any = null, on = false;

export const lane: Lane = {
  start(ctx) {
    startDoorgen(ctx);
    if (!doorgen.usable) return;
    cut.notes.doorgen.fitted = fittedStats;
    startRooms(ctx, door);
    cut.notes.doorgen.walk = walkStats;
    on = true;
  },
  lateUpdate() {
    tickRooms();
    const W = (globalThis as Any).__inwalk;
    if (on && W && W !== walk) { walk = W; if (!joinWalk(W, null)) console.warn('[doorgen] could not join inwalk'); }
  },
};
