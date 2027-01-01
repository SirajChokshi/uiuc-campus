import { outer, type Peers } from '../core/hillclimb/walkin-leaf-outer.ts';
import type { Any, Lane } from './api.ts';
import { door, type View } from './door.ts';
import { walkinOff } from './walkin-base-switch.ts';

const one = <T>(found: () => Record<string, unknown>): T | null => { try { return (Object.values(found())[0] as T | undefined) ?? null; } catch { return null; } };
const baked = one<Any>(() => import.meta.glob('../core/hillclimb/walkin-doors.ts', { eager: true }));

export function peers(B: Any = baked, view: () => View | null = () => door.view): Peers {
  const of = (d: unknown): Any => { const b = B?.doors?.()?.door(d); return b && !b.refused ? b : null; };
  const gates = new WeakMap<object, Any>();
  return {
    seen() {
      const v = view();
      return v?.live ? { eyeInside: v.eye === 'inside', gate: v.spec.openings?.[0] ?? null } : null;
    },
    gate(d) {
      const b = of(d);
      if (!b?.fit?.door || !B.gateOf) return null;
      let g = gates.get(b);
      if (!g) gates.set(b, (g = B.gateOf(b.fit.door, b.axes)));
      return g;
    },
    models: () => B?.doors?.()?.modelEntries?.(),
    sillReady(d: Any) {
      const b = of(d);
      if (!b || b.geo === undefined || !B.fillSill) return 'none';
      return B.doors().facesNow(d.spec.id) ? 'ready' : 'wait';
    },
    sill(d: Any, axes, region, add) {
      const b = of(d), F = b && B.doors().facesNow(d.spec.id);
      return F && B.fillSill ? B.fillSill(F, b, axes, region, { add: (v: ArrayLike<number>, k: number) => add(v, k) }) : 0;
    },
  };
}

export const lane: Lane = {
  start(ctx) {
    if (walkinOff || ctx.config.capture) return;
    outer.peers = peers();
  },
};
