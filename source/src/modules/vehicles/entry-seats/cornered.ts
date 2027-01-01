import type { Plan } from '../carin/api.ts';

export function cornered(plan: Plan, shut: () => boolean) {
  if (plan.style === 'scramble' && shut()) plan.style = 'yield';
}
