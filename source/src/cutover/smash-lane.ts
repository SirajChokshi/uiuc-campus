import { cut, type Any, type Lane } from './api.ts';
import { hider } from './hide.ts';
import { stats } from './smash-plants.ts';
import { joinAdopted } from './smash-props.ts';

export const lane: Lane = {
  open(ctx) {
    cut.notes.smash = stats;
    joinAdopted(() => ((ctx.services as Any).env?.movers?.outside?.hidden?.has('transit:stops') ? hider() : null));
  },
};
