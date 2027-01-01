import type { GigDef } from '../../play-remix/repo/contract.ts';
import { allowedVariants, kindAllowed, peacefulJobs, planAllowedVariant, plannedAllowed, variantAllowed } from './variants.ts';

const JOB = 'garage-pickup';

export const pickupAllows = (o: { kind: string; variant?: string; title?: string; goal?: string; pitch?: string }) => plannedAllowed(JOB, o);
export const pickupKindAllows = (kind: string, variant?: string) => variantAllowed(JOB, kind, variant);

export function allowedPickups(defs: readonly GigDef[]): readonly GigDef[] {
  if (!peacefulJobs()) return defs;
  return defs.filter((d) => kindAllowed(JOB, d.kind, d.variants)).map(guardPickup);
}

const guarded = new WeakSet<GigDef>();
export function guardPickup(d: GigDef): GigDef {
  if (guarded.has(d)) return d;
  const plan = d.plan.bind(d), make = d.make.bind(d);
  const g: GigDef = {
    ...d, get variants() { return allowedVariants(JOB, d.kind, d.variants); },
    plan: (b) => planAllowedVariant(JOB, d.kind, d.variants, b.variant, (variant) => plan(variant === b.variant ? b : { ...b, variant })),
    make: (r, o) => {
      if (pickupAllows(o) && pickupKindAllows(d.kind, o.variant)) return make(r, o);
      throw new Error('This pickup is not available');
    },
  };
  guarded.add(g);
  return g;
}

export const pickupBlurb = (blurb: string) => (peacefulJobs() ? blurb.replace('joyriders, ', 'rush jobs, ') : blurb);
