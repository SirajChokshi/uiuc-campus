import { cut, type Any, type Lane } from './api.ts';
import { hider } from './hide.ts';
import { holdStops } from './stopfix.ts';

export const lane: Lane = {
  start(ctx) {
    const S = ctx.services as Any, H = hider()?.hiding;
    if (H && S.transit && S.env?.movers?.outside?.hidden?.has('transit:stops')) cut.notes.stopfix = holdStops(S.transit, H);
  },
};
