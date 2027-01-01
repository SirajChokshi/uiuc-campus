import type { FinaleKind, Host, Incident, Kind, PlanCtx, Slice, Spot } from '../../play-remix/parade/api.ts';
import type { Tuning } from '../../play-remix/parade/rules.ts';
import { allowedVariants, kindAllowed, peacefulJobs, variantAllowed } from './variants.ts';

const JOB = 'jobs-parade';

export const paradeAllows = (kind: string, variant?: string) => variantAllowed(JOB, kind, variant);
export const paradeKindAllows = (kind: string, variants?: readonly string[]) => kindAllowed(JOB, kind, variants);
export const paradeVariants = <T extends string>(kind: string, list: readonly T[]) => allowedVariants(JOB, kind, list);
export const paradeFights = () => paradeAllows('cannon');
export const floatsBreak = () => paradeAllows('float-damage');

function guard<T extends Kind | FinaleKind>(k: T): T {
  const variants = paradeVariants(k.id, k.variants);
  if (variants.length === k.variants.length) return k;
  const ok = (s: Spot | null): s is Spot => !!s && paradeAllows(k.id, s.variant);
  const weight = (k as Kind).weight;
  return {
    ...k, variants, weight: weight && Math.max(1, (weight * variants.length) / k.variants.length),
    plan(p: PlanCtx): Spot | null {
      const asked = p.variant && variants.includes(p.variant) ? p.variant : undefined;
      const own = k.plan({ ...p, variant: asked });
      if (ok(own)) return own;
      const fresh = variants.filter((v) => !p.used.includes(v)), rest = variants.filter((v) => p.used.includes(v));
      for (const variant of asked ? [asked] : [...fresh, ...rest]) {
        const spot = k.plan({ ...p, variant });
        if (ok(spot)) return spot;
      }
      return null;
    },
  };
}

const kept = <T extends Kind | FinaleKind>(list: readonly T[] | undefined) => list?.filter((k) => paradeKindAllows(k.id, k.variants)).map(guard);

export const peacefulSlices = (slices: Slice[]): Slice[] => (paradeFights() ? slices : slices.map((s) => ({ ...s, kinds: kept(s.kinds), finales: kept(s.finales) })));

export const incidentAllowed = (k: { id: string; raid?: boolean }, spot: Spot) =>
  (!k.raid || paradeAllows('raid')) && paradeAllows(k.id, spot.variant);

export const peacefulTuning = (t: Tuning): Tuning => (paradeFights() ? t : { ...t, raids: 0, incidents: t.incidents + 1, crowds: t.crowds + 2, pairs: t.pairs * 0.5 });

export const PARADE_WORDS = {
  blurb: 'Lead the club floats through campus. Cheer the crowds, clear the way, fetch what the floats forgot and finish with a grand finale.',
  goal: 'cheer every crowd, help the floats along and nail the finale',
  brief: (t: Tuning) => `${t.floats} floats, ${t.incidents} helpful errands and a grand finale.`,
  open: 'Let’s give every crowd a show!',
  idle: 'Stay with the floats and cheer the crowds',
  handled: 'Errands handled',
  done: 'errands done',
};

export const busyWay = (trouble: readonly string[]) => trouble.map((k) => (k === 'prank' ? 'errand' : k)).filter((k) => paradeAllows(k));
export const busyNote = (note: string) => note.replace(/trouble likely|trouble ahead/i, 'more to do');

export function guardIncident<T extends Kind | FinaleKind>(k: T): T {
  const plan = k.plan.bind(k), make = k.make.bind(k);
  return {
    ...k,
    plan(p: PlanCtx): Spot | null {
      if (!peacefulJobs()) return plan(p);
      if (!paradeKindAllows(k.id, k.variants)) return null;
      const variant = p.variant && !paradeAllows(k.id, p.variant) ? undefined : p.variant;
      const s = plan(variant === p.variant ? p : { ...p, variant });
      if (!s || incidentAllowed(k, s)) return s;
      for (const v of paradeVariants(k.id, k.variants)) {
        const q = plan({ ...p, variant: v });
        if (q && incidentAllowed(k, q)) return q;
      }
      return null;
    },
    make(h: Host, spot: Spot): Incident {
      if (incidentAllowed(k, spot)) return make(h, spot);
      return { begin() { h.done({ score: 0, title: '', skip: true }); }, tick() {}, goal: () => '' };
    },
  };
}
