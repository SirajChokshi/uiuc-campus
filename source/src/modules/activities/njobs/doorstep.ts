import type { Step } from '../plan.ts';

export function outsideText(s: Step, inside: string | undefined, giving: boolean) {
  if (!inside || s.site?.buildingId !== inside) return undefined;
  return giving ? 'Head outside to meet your customer' : `Head outside to collect from ${s.site.name}`;
}
