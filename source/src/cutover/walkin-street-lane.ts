import { streetHost } from '../core/hillclimb/walkin-street-host.ts';
import { cut, type Any, type Lane } from './api.ts';
import { door } from './door.ts';
import { walkinOff } from './walkin-base-switch.ts';
import { streetWorld, type Offered } from './walkin-street.ts';

const prep = Object.values(import.meta.glob<Offered['prep']>('./doorprep.ts', { eager: true, import: 'doorprep' }))[0];
const step = Object.values(import.meta.glob<Offered['step']>('./instep.ts', { eager: true, import: 'instep' }))[0];

export const lane: Lane = {
  open(ctx) {
    if (walkinOff || ctx.config.capture) return;
    const G = globalThis as Any, o: Offered = { door };
    streetHost.now = streetWorld(() => {
      o.prep = prep ?? G.__doorprep; o.step = step ?? G.__instep; o.frame = G.__inlight;
      return o;
    });
    cut.notes.walkinStreet = streetHost;
  },
};
