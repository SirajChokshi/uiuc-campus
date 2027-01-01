import { outlook } from '../core/outlook.ts';
import { cut, type Any, type Lane } from './api.ts';
import { attach, configure, hiddenCars, instreet } from './instreet.ts';


const walks = Object.values(import.meta.glob<Any>('../core/hillclimb/walkin-street-hooks.ts', { eager: true }))[0];
const kept = () => !!(walks?.keepsRoot?.('vehicles') || (globalThis as Any).__door?.street?.keep?.());

let joined = false, tune: string | null = null;

function join(ctx: Any) {
  const I: Any = (globalThis as Any).__inlight;
  if (joined || !I) return;
  joined = true;
  const S = (cut.engine?.app ?? I.E?.app)?.instreet;
  const cars = () => ctx.services.vehicles?.all;
  if (S && attach(I, S, () => hiddenCars(outlook, kept(), cars), tune)) cut.notes.instreet = instreet.stats;
}

export const lane: Lane = {
  open(ctx) { configure(ctx.config.params.get('instreet')); tune = ctx.config.params.get('instreet.tune'); },
  start(ctx) { join(ctx); },
  lateUpdate(_dt, ctx) { if (!joined) join(ctx); },
};
