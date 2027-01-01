import type { Quality } from '../core/types.ts';

export type Preset = Exclude<Quality, 'ultra'>;

export function presetFor(q: string | null | undefined): Preset | null {
  return q === 'high' || q === 'medium' || q === 'low' ? q : null;
}

function lean(p: Preset): boolean {
  switch (p) {
    case 'high': return false;
    case 'medium': case 'low': return true;
    default: { const never: never = p; return never; }
  }
}

const MOVERS = ['daycar-people', 'tier.daycar-ground', 'daycar-paint2'];

export function lightMovers(q: Quality, params: URLSearchParams) {
  const eng = new URLSearchParams(params.get('eng') ?? ''), p = presetFor(eng.get('preset') ?? q);
  if (!p || !lean(p) || params.has('tier') || eng.has('tier')) return;
  for (const k of MOVERS) if (!params.has(k)) params.set(k, 'low');
}
