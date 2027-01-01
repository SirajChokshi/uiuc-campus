import { cut, type Any, type Lane } from './api.ts';
import { follow, reuse } from './ingc.ts';

export const lane: Lane = {
  open(ctx) {
    follow(ctx);
    cut.notes.ingc = reuse;
    (globalThis as Any).__alOwn = () => ({ ...reuse });
  },
  start(ctx) { follow(ctx); },
  lateUpdate(_dt, ctx) { follow(ctx); },
};
