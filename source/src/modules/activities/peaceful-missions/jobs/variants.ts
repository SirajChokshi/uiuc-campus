import { allows } from '../../../../core/peaceful.ts';
import { classify, missionAllowed, stepAllowed, type Verdict } from '../index.ts';
import { JOBS } from '../jobs.ts';

const UNLISTED: [RegExp, Verdict][] = [
  [/(^|[-_])(arson\w*|arrest|bounty|police|suspect|vigilante|tail|corner|speeder|dodger|split|prank\w*)([-_]|$)/, 'chase'],
  [/(^|[-_])(rob\w*|hijack\w*|loot|snatch\w*|borrower|shoplift\w*|hotwire|smuggl\w*|chop)([-_]|$)/, 'theft'],
  [/(^|[-_])(siege|pincer|blockade|swarm|showdown|stand|defend|defense|rival|raider|lure|kazoo\w*)([-_]|$)/, 'raid'],
  [/(^|[-_])(kidnap\w*|hostage|sabotage|saboteur|ram|ramming|crash|wreck|riot)([-_]|$)/, 'harm'],
  [/(^|[-_])(escape|evade|fugitive|getaway)([-_]|$)/, 'getaway'],
];
const words = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
const unlisted = (s: string): Verdict => {
  const k = words(s), v = classify({ id: `variant-${k}`, kind: k });
  if (v !== 'friendly') return v;
  return UNLISTED.find(([r]) => r.test(k))?.[1] ?? 'friendly';
};

export function classifyVariant(job: string, kind: string, variant?: string): Verdict {
  const whole = classify(job);
  if (whole !== 'friendly' && !Object.hasOwn(JOBS, `${job}:${kind}`)) return whole;
  const k = `${job}:${kind}`, v = variant ? `${k}:${variant}` : '';
  if (v && Object.hasOwn(JOBS, v)) return JOBS[v];
  const own = Object.hasOwn(JOBS, k) ? JOBS[k] : unlisted(kind);
  if (own !== 'friendly' || !variant) return own;
  return unlisted(variant);
}

export function variantAllowed(job: string, kind: string, variant?: string, text?: string): boolean {
  if (allows('mission')) return true;
  return missionAllowed(job) && classifyVariant(job, kind, variant) === 'friendly' && (!text || stepAllowed(job, text));
}

export const jobAllowed = (job: string) => missionAllowed(job);

export function allowedVariants<T extends string>(job: string, kind: string, list: readonly T[]): readonly T[] {
  return allows('mission') || list.every((v) => variantAllowed(job, kind, v)) ? list : list.filter((v) => variantAllowed(job, kind, v));
}

export const kindAllowed = (job: string, kind: string, list: readonly string[] = []) =>
  variantAllowed(job, kind) && (!list.length || allowedVariants(job, kind, list).length > 0);

export const peacefulJobs = () => !allows('mission');

interface Planned { kind: string; variant?: string; title?: string; goal?: string; pitch?: string }

export function plannedAllowed(job: string, p: Planned) {
  if (allows('mission')) return true;
  if (!variantAllowed(job, p.kind, p.variant)) return false;
  if (Object.hasOwn(JOBS, `${job}:${p.kind}:${p.variant}`) || (!p.variant && Object.hasOwn(JOBS, `${job}:${p.kind}`))) return true;
  return [p.title, p.goal, p.pitch].every((t) => !t || stepAllowed(job, t));
}

export function planAllowedVariant<T extends Planned>(job: string, kind: string, list: readonly string[], asked: string | undefined, plan: (variant: string | undefined) => T | null): T | null {
  if (allows('mission')) return plan(asked);
  if (!kindAllowed(job, kind, list)) return null;
  const open = allowedVariants(job, kind, list), want = asked && variantAllowed(job, kind, asked) ? asked : undefined;
  const first = plan(want);
  if (!first || plannedAllowed(job, first)) return first;
  for (const v of open) {
    if (v === first.variant) continue;
    const q = plan(v);
    if (q && plannedAllowed(job, q)) return q;
  }
  return null;
}

export function allowedKinds(job: string, kinds: Record<string, readonly string[]>) {
  if (allows('mission')) return kinds;
  return Object.fromEntries(Object.entries(kinds).filter(([k, l]) => kindAllowed(job, k, l)).map(([k, l]) => [k, allowedVariants(job, k, l)]));
}

export function keepPlanned<T extends Planned>(job: string, list: T[]) {
  if (allows('mission')) return true;
  const open = list.filter((p) => plannedAllowed(job, p));
  if (open.length !== list.length) list.splice(0, list.length, ...open);
  return open.length > 0;
}

export function allowedForce<T extends { id?: string; kind?: string; variant?: string }>(job: string, f: T | null): T | null {
  if (!f || allows('mission')) return f;
  const kind = f.kind ?? f.id ?? '';
  if (!variantAllowed(job, kind)) return null;
  return f.variant && !variantAllowed(job, kind, f.variant) ? { ...f, variant: undefined } : f;
}
