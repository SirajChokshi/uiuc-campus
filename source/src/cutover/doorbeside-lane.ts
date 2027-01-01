import { unloadStats } from '../core/unload/index.ts';
import { covers } from '../modules/interiors/hero-spec.ts';
import { cut, type Any, type Lane } from './api.ts';
import { Beside, besideStats } from './doorbeside.ts';

let of: Any = null, now: Beside | null = null;

export const lane: Lane = {
  start() { cut.notes.doorbeside = besideStats; },
  lateUpdate() {
    const G = globalThis as Any, W = G.__inwalk;
    if (!W?.O?.shown || typeof W.kinds?.elsewhere !== 'function' || typeof W.kinds.leads !== 'function') return;
    if (W !== of) { of = W; now = new Beside(W, (spec, at) => covers(spec, { at }), unloadStats); }
    now?.joinChooser(G.__dxgenlight);
  },
};
