import { doorway } from '../core/hillclimb/walkin-view-hooks.ts';
import { cut, type Any, type Lane } from './api.ts';
import { door } from './door.ts';

const one = (found: Record<string, unknown>): Any => Object.values(found)[0] ?? null;
const doors = one(import.meta.glob(['../core/hillclimb/walkin-doors.ts', './walkin-doors.ts'], { eager: true }));
const cam = one(import.meta.glob('../core/hillclimb/walkin-cam-sides.ts', { eager: true }));
const ahead = one(import.meta.glob('../core/hillclimb/walkin-ahead-host.ts', { eager: true }));
const light = one(import.meta.glob('./walkin-light.ts', { eager: true }));
const leaf = one(import.meta.glob('../core/hillclimb/walkin-leaf-outer.ts', { eager: true }));

export const lane: Lane = {
  open(ctx) {
    const q = ctx.config.params, G = globalThis as Any, D: Any = door;
    if (q.get('walkin') === 'off' || q.get('walkinview') === 'off' || ctx.config.capture) return;
    if (!D.usable && D.why !== 'starting') return;
    doorway.offer = { door: D, notes: cut.notes, peers: {
      doors, sides: cam?.sides, ahead: ahead?.ahead, outer: leaf?.outer,
      light: () => light?.walkinLight?.(ctx) ?? G.__walkinLight,
      peeks: () => !!G.__peek?.usable,
      lit: () => !!G.__doorlight?.usable,
      fine: () => G.__doorview ?? null,
    } };
  },
};
