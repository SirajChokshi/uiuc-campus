import { dx } from '../core/dx-sim1.ts';
import type { Any, Lane } from './api.ts';
import { Doors } from './dxcamb.ts';

let doors: Doors | null = null;

export const lane: Lane = {
  start(ctx) {
    const P: Any = ctx.services.player;
    if (ctx.config.capture || !P?.cam || !P.gait || !P.legs || !P.body) return;
    doors = new Doors(ctx, dx('camb'));
    (globalThis as Any).__dxcamb = doors;
  },
  lateUpdate() { doors?.tick(); },
};
