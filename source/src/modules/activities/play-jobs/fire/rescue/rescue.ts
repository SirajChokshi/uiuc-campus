import type { Ask, Call, KindDef, PlanCtx, Setting } from '../api.ts';
import { find, makeCall } from '../kit.ts';
import type { Variant } from './cast.ts';
import { layout } from './layout.ts';
import { liveRescue } from './live.ts';

export const VARIANTS: readonly Variant[] = ['door', 'cook', 'driver', 'roof', 'pair'];

type Try = [settings: Setting[], ask: Partial<Ask>, lax?: boolean];
const HOMES: Setting[] = ['dorm', 'apartments', 'house'];
const TRIES: Record<Variant, Try[]> = {
  door: [[HOMES, { width: 10 }], [[...HOMES, 'campus'], { width: 9 }, true]],
  cook: [[['kitchen'], { width: 10, rear: true }], [['kitchen'], { width: 10, rear: true }, true]],
  driver: [[['lot'], { bays: 4 }], [['lot', 'kerb'], { bays: 3 }, true]],
  roof: [[['lot'], { bays: 4 }], [['lot'], { bays: 4 }, true], [['kerb'], { bays: 3 }, true]],
  pair: [[HOMES, { width: 13 }], [[...HOMES, 'campus'], { width: 12 }, true]],
};

function attempt(c: PlanCtx, v: Variant, tries: Try[]): Call | null {
  for (const [settings, ask, lax] of tries) {
    const made = new Map<unknown, Call>();
    let budget = 8;
    const p = find(c, settings, { ...ask, accept: (q) => {
      if (budget-- <= 0) return false;
      const call = layout(c, v, q, lax);
      if (call) made.set(q, call);
      return !!call;
    } });
    const call = p && made.get(p);
    if (call) return makeCall(c, 'rescue', v, p, call.recipe, call.lines, { crowd: call.crowd });
  }
  return null;
}

export const rescue: KindDef = {
  kind: 'rescue', variants: VARIANTS,
  plan(c) {
    const asked = VARIANTS.find((v) => v === c.variant);
    if (asked) return attempt(c, asked, TRIES[asked]);
    const seen = new Set(c.before.filter((b) => b.kind === 'rescue').map((b) => b.variant));
    let order = VARIANTS.filter((v) => !seen.has(v)).map((v) => [c.rng(), v] as const).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
    if (c.level <= 1) order = order.filter((v) => v !== 'pair');
    if (c.rough) order = order.slice(0, 2);
    for (const v of order) { const call = attempt(c, v, TRIES[v].slice(0, 1)); if (call) return call; }
    for (const v of ['driver', 'door'] as Variant[]) { const call = attempt(c, v, TRIES[v].slice(1)); if (call) return call; }
    return null;
  },
  live: liveRescue,
};
