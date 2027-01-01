import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import type { Activity, Plan } from '../plan.ts';

export function leadOut(a: Activity, plan: Plan, here: XZ, indoors: boolean) {
  if (!indoors || plan.from || a.kind === 'intro' || plan.steps[0]?.script?.indoors) return false;
  const v = plan.vehicle;
  if (a.dynamic) {
    if (!v?.seat) return false;
    plan.from = v.at;
    return true;
  }
  return !!(plan.course || plan.script?.meet || v?.seat) && dist(here, a.at) <= 80;
}
