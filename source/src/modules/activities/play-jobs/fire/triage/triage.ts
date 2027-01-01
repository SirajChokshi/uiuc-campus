import { shuffled } from '../../../packs/jobs/shift.ts';
import type { Call, KindDef, PlanCtx } from '../api.ts';
import { live } from './live.ts';
import { jump, kerbLot, lot, row } from './scenes.ts';

const SCENES: Record<string, (c: PlanCtx) => Call | null> = { lot, row, jump };
const VARIANTS = Object.keys(SCENES);

export const triage: KindDef = {
  kind: 'triage', variants: VARIANTS,
  plan(c) {
    if (c.variant && Object.hasOwn(SCENES, c.variant)) return SCENES[c.variant](c) ?? (c.variant === 'lot' ? kerbLot(c) : null);
    const seen = new Set(c.before.filter((b) => b.kind === 'triage').map((b) => b.variant));
    const pool = shuffled(VARIANTS, c.rng).sort((a, b) => Number(seen.has(a)) - Number(seen.has(b)));
    for (const v of c.rough ? pool.slice(0, 2) : pool) { const call = SCENES[v](c); if (call) return call; }
    return kerbLot(c);
  },
  live,
};
